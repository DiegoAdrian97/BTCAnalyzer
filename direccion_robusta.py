"""Validación temporal de la logística de BTC. Solo se importa en entrenamiento."""
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

import medir_retador as M

PERIODOS = (1, 2, 4, 8, 24, 72, 168)
VERSION = "logistica_robusta_v1"


def transformar(v, X, nombres):
    cols = M.columnas(nombres)["sin_taker"]
    nom = [nombres[i] for i in cols]
    z = X[:, cols].copy()
    with np.errstate(divide="ignore", invalid="ignore"):
        for k in PERIODOS:
            i = nom.index(f"ret_{k}")
            z[:, i] = np.tanh(z[:, i] / (X[:, nombres.index("vol_168")] * np.sqrt(k)))
            nom[i] = f"impulso_{k}"
    pos = (v["c"] - v["l"]) / np.maximum(v["h"] - v["l"], .001)
    return np.column_stack([z, pos]), nom + ["pos_cierre"]


def ajustar(X, y, tr, recorte):
    sc = StandardScaler().fit(X[tr])
    z = sc.transform(X[tr])
    lr = LogisticRegression(C=.1, max_iter=1000).fit(np.clip(z, -recorte, recorte), y[tr])
    return sc, lr


def predecir(par, x, recorte):
    sc, lr = par
    return lr.predict_proba(np.clip(sc.transform(x), -recorte, recorte))[:, 1]


def pendiente(p, y, h):
    """Mínimos cuadrados con regularización hacia 1, sin invertir ni ampliar el sesgo."""
    d = p[-180*24:] - .5
    if len(d) < 90*24:
        return 1.
    return float(np.clip((d @ (y[-len(d):] - .5) + h/4) / (d @ d + h/4), 0, 1))


def calibrar(p, y, h, umbral=None):
    salida = p.copy()
    for i in range(0, len(p), 24):
        # A la fecha i solo vencieron las predicciones hasta i-h inclusive.
        b = max(0, i-h+1)
        factor = pendiente(p[:b], y[:b], h)
        salida[i:i+24] = .5 + factor * (p[i:i+24] - .5)
        if umbral is not None:
            umbral[i:i+24] = np.maximum(.03, umbral[i:i+24]*factor)
    return salida


def medir(v, X, nom, h, perfil=False, matriz=None):
    z, rasgos = transformar(v, X, nom) if matriz is None else matriz
    base = X[:, M.columnas(nom)["perfil" if perfil else "sin_taker"]]
    c = v["c"]
    meses = M._meses(v["t"])
    y = np.zeros(len(c))
    y[:-h] = c[h:] > c[:-h]
    partes = []
    for mes in range(meses[0]+24, meses[-1]+1):
        inicio, fin = np.searchsorted(meses, [mes, mes+1])
        tr = np.arange(M.WARM, inicio-2*h+1)
        te = np.arange(inicio, min(fin, len(c)-h))
        if not len(te):
            continue
        previo = ajustar(base, y, tr, np.inf)
        nuevo = ajustar(z, y, tr, 2)
        previa = predecir(previo, base[te], np.inf)
        nueva = predecir(nuevo, z[te], 2)
        u0 = np.quantile(abs(predecir(previo,base[tr],np.inf)-.5),.90)
        u1 = np.quantile(abs(predecir(nuevo,z[tr],2)-.5),.90)
        normal = y[max(0,inicio-M.ANIO-h+1):inicio-h+1].mean()
        partes.append(np.column_stack([te, previa, nueva, np.full(len(te), normal), np.full(len(te),u0), np.full(len(te),u1)]))
    a = np.concatenate(partes)
    idx = a[:,0].astype(int)
    real = y[idx]
    p = calibrar(a[:,2], real, h, a[:,5])
    return dict(idx=idx, t=v["t"][idx]+M.HMS, anterior=a[:,1], candidata=p, normal=a[:,3],
                u_anterior=a[:,4], u_candidata=a[:,5], y=real, precio=c[idx], cierre=c[idx+h], cruda=a[:,2], matriz=z, rasgos=rasgos, etiquetas=y)


def resumen(r, mask, h):
    y = r["y"][mask]
    e = {k: (r[k][mask]-y)**2 for k in ("anterior","candidata","normal")}
    out = {"n": int(len(y))}
    for k, errores in e.items():
        out[k] = {"brier": float(errores.mean()), "acierto": float(((r[k][mask] > .5) == y).mean())}
        if k != "normal":
            senal = abs(r[k][mask]-.5) >= r["u_"+k][mask]
            aciertos = (r[k][mask][senal] > .5) == y[senal]
            out[k].update(senales=int(senal.sum()), correctas=int(aciertos.sum()))
        if k != "candidata":
            out[k]["ventaja"] = float(1 - e["candidata"].sum()/errores.sum())
            out[k]["ic90"] = M._bloques(e["candidata"], errores, 168, 2000, np.random.default_rng(92+h))
    return out


def actualizar(filas, modelo):
    """Solo reemplaza el modelo aprobado de 1 h si gana frente a él y a la tasa base."""
    v = M.armar(filas)
    ref = modelo["H"].get("1")
    if not ref or v["huecos"] or len(v["c"]) < 5*M.ANIO:
        return {"activo": False, "motivo": "sin referencia o sin historia continua suficiente"}
    v["taker"] = False
    X, nom = M.rasgos(v)
    if not np.isfinite(X[M.WARM:]).all():
        return {"activo": False, "motivo": "rasgos incompletos"}
    r = medir(v, X, nom, 1, ref["variante"] == "logistica_perfil")
    muestra = r["t"] > r["t"][-1] - 2*M.ANIO*M.HMS
    s = resumen(r, muestra, 1)
    f = pendiente(r["cruda"], r["y"], 1)
    s["factor"] = f
    s["activo"] = bool(f > 0 and s["candidata"]["brier"] < .25 and
                       all(s[k]["ic90"][0] > 0 for k in ("anterior", "normal")))
    if s["activo"]:
        tr = np.arange(M.WARM, len(v["c"])-1)
        sc, lr = ajustar(r["matriz"], r["etiquetas"], tr, 2)
        u = np.quantile(abs(predecir((sc,lr), r["matriz"][tr], 2)-.5), .90)
        modelo["H"]["1"] = dict(variante=VERSION, rasgos=r["rasgos"], media=sc.mean_.tolist(),
            escala=sc.scale_.tolist(), coef=lr.coef_[0].tolist(), intercepto=float(lr.intercept_[0]),
            normal=ref["normal"], u10=float(max(.03, u*f)), factor_oos=f,
            ventaja=s["normal"]["ventaja"]*100, ic90=[x*100 for x in s["normal"]["ic90"]], n_ef=s["n"])
        import adaptativo
        s["adaptativo"] = adaptativo.evaluar(r, v)
        modelo["H"]["1"]["adaptativo"] = s["adaptativo"]
    return s

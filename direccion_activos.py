"""Entrenamiento por símbolo. Nunca reutiliza parámetros de otro mercado."""
import numpy as np
import direccion_robusta as D
import medir_retador as M

ACTIVOS = ("XRP","SOL")
VERSION = "logistica_activo_v1"


def datos_continuos(simbolo, filas, descargar):
    """Completa días omitidos por el ZIP mensual con archivos diarios reales."""
    por_t = {b[0]: b for b in filas}
    tiempos = sorted(por_t)
    faltan = {M.datetime.fromtimestamp(t/1000,M.timezone.utc).date()
              for i,j in zip(tiempos,tiempos[1:]) for t in range(i+M.HMS,j,M.HMS)}
    if len(faltan)>14:
        raise ValueError("faltan más de 14 días")
    for dia in sorted(faltan):
        for b in descargar(simbolo,dia):
            if tiempos[0]<b[0]<tiempos[-1]:
                por_t.setdefault(b[0],b)
    return [por_t[t] for t in sorted(por_t)]


def diario(sym,dia):
    return M._zip(f"https://data.binance.vision/data/futures/um/daily/klines/{sym}/1h/{sym}-1h-{dia}.zip")


def matriz(v,X,nom,balance=False):
    z,nombres=D.transformar(v,X,nom)
    # En XRP son frecuentes los rangos menores a 0,001 USDT.
    rango=v["h"]-v["l"]
    z[:,-1]=np.divide(v["c"]-v["l"],rango,out=np.full(len(rango),.5),where=rango>0)
    if not balance:
        return z,nombres
    signos=np.sign(X[:,nom.index("ret_1")])
    cols=[M._roll(signos,w,lambda a:a.mean(1)) for w in (3,12,48)]
    for w in (4,12):
        hi=M._roll(v["h"],w,lambda a:a.max(1))
        lo=M._roll(v["l"],w,lambda a:a.min(1))
        cols.append(np.divide(v["c"]-lo,hi-lo,out=np.full(len(lo),.5),where=hi>lo))
    return np.column_stack([z]+cols),nombres+["balance_3","balance_12","balance_48","pos_4","pos_12"]


def preparar(filas):
    v=M.armar(filas)
    v["taker"]=False
    if v["huecos"] or len(v["c"])<5*M.ANIO or len(filas)!=len(v["c"]):
        raise ValueError("faltan velas o hay duplicados")
    X,nom=M.rasgos(v)
    if not np.isfinite(X[M.WARM:]).all():
        raise ValueError("rasgos incompletos")
    return v,X,nom


def aprobar(s,factor):
    return (factor>0 and s["n"]>=2*M.ANIO and s["normal"]["ic90"][0]>0
            and s["candidata"]["brier"]<.25)


def entrenar(moneda,filas,guardar=None):
    """Compara ambos horizontes con la tasa base propia. El orden temporal es común."""
    if moneda not in ACTIVOS:
        raise ValueError("activo no configurado")
    v,x,nom=preparar(filas)
    modelos={"moneda":moneda,"hasta":int(v["t"][-1]+M.HMS),"H":{}}
    metricas={}
    z,nombres=matriz(v,x,nom,True)
    for h in (1,4):
        r=D.medir(v,x,nom,h,matriz=(z,nombres))
        if guardar:
            guardar(moneda,h,r)
        mask=r["t"]>r["t"][-1]-2*M.ANIO*M.HMS
        s=D.resumen(r,mask,h)
        factor=D.pendiente(r["cruda"],r["y"],h)
        s["activo"]=bool(aprobar(s,factor))
        metricas[str(h)]=s
        if not s["activo"]:
            continue
        tr=np.arange(M.WARM,len(v["c"])-h)
        sc,lr=D.ajustar(z,r["etiquetas"],tr,2)
        u=np.quantile(abs(D.predecir((sc,lr),z[tr],2)-.5),.90)
        modelos["H"][str(h)]=dict(variante=VERSION,moneda=moneda,rasgos=nombres,
            media=sc.mean_.tolist(),escala=sc.scale_.tolist(),coef=lr.coef_[0].tolist(),
            intercepto=float(lr.intercept_[0]),normal=float(r["etiquetas"][tr[-M.ANIO:]].mean()*100),
            u10=float(max(.03,u*factor)),factor_oos=factor,ventaja=s["normal"]["ventaja"]*100,
            ic90=[a*100 for a in s["normal"]["ic90"]],n_ef=s["n"]//h)
        if h == 1:
            import adaptativo
            s["adaptativo"] = adaptativo.evaluar(r, v)
            modelos["H"]["1"]["adaptativo"] = s["adaptativo"]
    return modelos,metricas


def actualizar(modelo,obtener=M.velas,descargar=diario):
    """Cada activo falla de forma independiente. Sin datos válidos queda el análisis histórico."""
    modelo["activos"]={}
    resultado={}
    for moneda in ACTIVOS:
        sym=moneda+"USDT"
        try:
            filas=datos_continuos(sym,obtener(sym),descargar)
            if not filas or not 0<=modelo["actualizado"]-filas[-1][0]-M.HMS<=7*24*M.HMS:
                raise ValueError("serie desactualizada")
            bloque,resultado[moneda]=entrenar(moneda,filas)
            modelo["activos"][moneda]=bloque
        except (ValueError,RuntimeError,OSError,IndexError) as exc:
            resultado[moneda]={"error":type(exc).__name__}
            print(f"{moneda}: sin modelo actualizado ({type(exc).__name__})")
    return resultado

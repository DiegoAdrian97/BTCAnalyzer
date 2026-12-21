"""Distribución conjunta de dos cierres respecto del precio de origen."""
import math

PARES = [
    ("5 min","15 min","5m",1,3,5), ("15 min","4 horas","5m",3,48,5),
    ("1 hora","4 horas","5m",12,48,5), ("4 horas","1 día","1h",4,24,60),
    ("1 día","1 semana","4h",6,42,240), ("1 semana","1 mes","1d",7,30,1440)]
LADOS = {"Sesgo alcista":1,"Sesgo bajista":-1}


def cuantil(xs,q):
    return sorted(xs)[int(q*(len(xs)-1))]


def escenarios(c,a,b,p,q,precio):
    """Bloques completos y disjuntos. Cada trayectoria pesa una sola vez."""
    if any(r.get("contexto_motivo") or r.get("sin_ventaja_vivo") or
           r.get("sube") is None or not 0 < r["sube"] < 100 for r in (p,q)):
        return None
    if len(c)<40*b+1 or not precio or min(c)<=0:
        return None
    bloques = list(range(len(c)-1-b, -1, -b))[:360]
    pares = [(1 if c[i+a]>c[i] else -1,1 if c[i+b]>c[i] else -1) for i in bloques]
    n = len(pares)
    x = sum(u for u,v in pares)/n
    y = sum(v for u,v in pares)/n
    den = math.sqrt(max(0,(1-x*x)*(1-y*y)))
    if den < .01:
        return None
    rho = (sum(u*v for u,v in pares)/n-x*y)/den
    # Reducción hacia la dependencia de dos retornos gaussianos con tramo compartido.
    prior = 2/math.pi*math.asin(math.sqrt(a/b))
    corr = (rho*n+400*prior)/(n+400) if b==48 else (rho*n+100*prior)/(n+100)
    s,t = p["sube"]/100,q["sube"]/100
    # Cotas de Fréchet. Las cuatro celdas conservan ambos marginales.
    uu = min(s,t,max(0,s+t-1,s*t+corr*math.sqrt(s*(1-s)*t*(1-t))))
    probs = [uu,s-uu,t-uu,1-s-t+uu]
    opciones = [(1,1),(1,-1),(-1,1),(-1,-1)]
    d,e = LADOS.get(p["veredicto"]), LADOS.get(q["veredicto"])
    cambios = [abs(math.log(c[j]/c[j-1])) for j in range(1,len(c))]
    escala = math.sqrt(min(1.6,max(.5,(sum(cambios[-b:])/b)/(sum(cambios)/len(cambios) or 1))))
    rutas = []
    for k,(u,v) in enumerate(opciones):
        idx = [i for i,par in zip(bloques,pares) if par==(u,v)]
        prob = max(0,probs[k])
        if len(idx)<10 or prob<=0:
            continue
        def nivel(h):
            return precio*cuantil([c[i+h]/c[i] for i in idx],.5)
        res = dict(k=k,u=u,v=v,prob=prob,casos=len(idx),ventana=None,
                   primero=precio+(nivel(a)-precio)*escala,segundo=precio+(nivel(b)-precio)*escala)
        if u!=v and len(idx)>=20:
            giros = [max(range(1,b),key=lambda j:u*c[i+j]) for i in idx]
            if b==48:
                # También se observan los mínimos de la trayectoria de signo opuesto.
                giros.extend(max(range(1,b),key=lambda j:-u*c[i+j])
                             for i,par in zip(bloques,pares) if par==(-u,-v))
            paso = max(1,min(a,math.ceil(b/12)))
            lo = cuantil(giros,.2)//paso*paso
            hi = min(b,math.ceil(cuantil(giros,.8)/paso)*paso)
            if b==48:
                lo = math.floor(cuantil(giros,.2)/paso+.5)*paso
                hi = min(b,max(lo+paso,math.floor(cuantil(giros,.8)/paso+.5)*paso))
            if hi-lo<=.65*b:
                res["ventana"] = [lo, max(lo+1,hi)]
        rutas.append(res)
    orden = sorted(range(4),key=lambda k:-round(probs[k],12))
    rutas.sort(key=lambda r:orden.index(r["k"]))
    compatibles = [k for k in orden if (not d or opciones[k][0]==d) and (not e or opciones[k][1]==e)]
    k = compatibles[0]
    if len(compatibles)>1 and probs[k]-probs[compatibles[1]]<.005:
        k = None
    return dict(rutas=rutas,orden=orden,elegida=k,probs=probs,rho=rho,n=n,escala=escala,precio=precio,a=a,b=b)


def crear(rows,candles,precio,ahora):
    plazos = {r["plazo"]:r for r in rows if r.get("tabla")=="plazo"}
    for ini,fin,tf,a,b,m in PARES:
        if ini not in plazos or fin not in plazos:
            continue
        velas = candles.get(tf,[])[-360*b-1:]
        paso = m*60000
        if not velas or not 0<=ahora-velas[-1][0]-paso<paso or any(y[0]-x[0]!=paso for x,y in zip(velas,velas[1:])):
            continue
        r = escenarios([x[4] for x in velas],a,b,plazos[ini],plazos[fin],precio)
        if r and r["rutas"]:
            yield dict(tabla="trayectoria",inicio=ini,fin=fin,minutos=m,origen=ahora,**r)


def cierre_cuantil(barras,sube):
    """Mediana de la mezcla de magnitudes positivas y negativas a una hora."""
    if len(barras)<721 or not 0<sube<100:
        return None
    ult=barras[-721:]
    if any(b[0]-a[0]!=3600000 or a[4]<=0 or b[4]<=0 for a,b in zip(ult,ult[1:])):
        return None
    signo=1 if sube>=50 else -1
    masa=max(sube,100-sube)/100
    magnitudes=[signo*(b[4]/a[4]-1) for a,b in zip(ult,ult[1:])]
    muestra=[x for x in magnitudes if x>0]
    if len(muestra)<100:
        return None
    return ult[-1][4]*(1+signo*cuantil([0]+muestra,1-.5/masa))

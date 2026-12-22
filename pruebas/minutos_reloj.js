// Se evalúa tanto el horizonte exacto como el cierre registrado por la app.
const fs = require('fs'), A = require('../JavascriptVersion/analisis.js');
const [base, minuto, s] = process.argv.slice(2), k = Number(minuto);
const {modelos, ajustes} = JSON.parse(fs.readFileSync(base+'/'+s+'.json'));
function leer(nombre) {
  const raw=fs.readFileSync(base+'/'+nombre+'.bin');
  return new Float64Array(raw.buffer,raw.byteOffset,raw.length/8);
}
const min=leer(s+'min'), datos=leer(s), horas=[];
for(let i=0;i<datos.length;i+=72) {
  const b=Array.from({length:12},(_,k)=>datos.subarray(i+6*k,i+6*k+6));
  horas.push([b[0][0],b[0][1],Math.max(...b.map(x=>x[2])),Math.min(...b.map(x=>x[3])),
    b[11][4],b.reduce((total,x)=>total+x[5],0)]);
}
const inicio=Date.UTC(2025,0,1), hora=3600000;
const salida=fs.createWriteStream(base+'/'+s+'min'+k+'.csv');
for(let i=0;i+65<=min.length/6;i+=60) {
  const t=min[i*6], d=new Date(t), j=35*24+i/60, nativa=horas.slice(j-721,j);
  const m=modelos[Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)][1];
  const semana=inicio+Math.floor((t-inicio)/(168*hora))*168*hora;
  const ajuste={activo:true,hasta:semana-hora,pesos:ajustes[semana],ic90:[1,1],especialistas:[{},{},{}]};
  const o=nativa.at(-1)[4];
  let c=o, hi=o, lo=o;
  for(let l=i;l<i+k;l++){
    c=min[6*l+4]; hi=Math.max(hi,min[6*l+2]); lo=Math.min(lo,min[6*l+3]);
  }
  const previa=A.velasDireccion(nativa,[[t,o,hi,lo,c,0]],c,t+k*60000);
  const [nueva,peso]=A.continuidadHora(previa,t+k*60000);
  function prob(b) {
    const p=A.probRasgos(m,b,s,A.rasgosDireccion(b));
    return s==='BTC' ? A.adaptarHora(p,b,ajuste,{}) : p;
  }
  const p=prob(previa), q=prob(nueva), mezcla=p+peso*(q-p);
  salida.write([t,k,c,min[6*(i+k+59)+4],min[6*(i+64)+4],p,q,m.u10,
    A.cierreCuantil(previa, Math.round(1000*p)/10),A.cierreCuantil(nueva,Math.round(1000*q)/10),
    mezcla,A.cierreCuantil(previa,Math.round(1000*mezcla)/10)].join(',')+'\n');
}
salida.end();

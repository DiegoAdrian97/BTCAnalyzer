// Compara la hora incompleta con ventanas de 60 minutos en los mismos instantes.
const fs = require('fs'), A = require('../JavascriptVersion/analisis.js');
const [s, base, desde, hasta] = process.argv.slice(2);
const {modelos, ajustes} = JSON.parse(fs.readFileSync(base+'/'+s+'.json'));
const raw = fs.readFileSync(base+'/'+s+'.bin');
const datos = new Float64Array(raw.buffer, raw.byteOffset, raw.length/8);
const barras = Array.from({length:datos.length/6}, (_,i)=>Array.from(datos.subarray(i*6,i*6+6)));
const hora = 3600000, inicio = Date.UTC(2025,0,1);
const moviles = barras.map((v,i) => {
  if (i<11) return null;
  const b=barras.slice(i-11,i+1);
  return [b[0][0],b[0][1],Math.max(...b.map(x=>x[2])),Math.min(...b.map(x=>x[3])),
    v[4],b.reduce((total,x)=>total+x[5],0)];
});
const salida=fs.createWriteStream(base+'/'+s+desde+'_'+hasta+'.csv');
for (let i=35*288+Number(desde); i<barras.length; i++) {
  const t=barras[i][0], minuto=i%12;
  if (minuto<Number(desde) || minuto>=Number(hasta)) continue;
  const d=new Date(t), ms=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);
  const m=modelos[ms], semana=inicio+Math.floor((t-inicio)/(168*hora))*168*hora;
  const ajuste={activo:true,hasta:semana-hora,pesos:ajustes[semana],ic90:[1,1],especialistas:[{},{},{}]};
  const c=barras[i-1][4], j=i-minuto;
  const nativa=[], rodada=[];
  for(let k=719; k>=0; k--) {
    nativa.push(moviles[j-1-k*12]);
    rodada.push(moviles[i-1-k*12]);
  }
  const previa=A.velasDireccion(nativa,barras.slice(j,i),c,t);
  const x=A.rasgosDireccion(previa), y=A.rasgosDireccion(rodada);
  for(const h of Object.keys(m)) {
    const fin=i+12*h-1;
    if(fin>=barras.length) continue;
    const prob=(b,z)=>{
      const p=A.probRasgos(m[h],b,s,z);
      if (!Number.isFinite(p)) throw Error('pronóstico inválido');
      return h==='1' && s==='BTC' ? A.adaptarHora(p,b,ajuste,{}) : p;
    };
    salida.write([t,h,c,barras[fin][4],prob(previa,x),prob(rodada,y),m[h].u10].join(',')+'\n');
  }
}
salida.end();

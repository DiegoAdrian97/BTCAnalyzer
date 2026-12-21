// Prueba el armado completo del dashboard con dos mercados de distinta escala, sin red.
const assert = require('node:assert/strict');
const A = require('../JavascriptVersion/analisis.js');
global.MODELO_DIRECCION = require('../JavascriptVersion/modelo_direccion.json');
const now = Date.UTC(2026,11,20,12,15);
let state = 123;
function rand() {
  state = (Math.imul(state,1664525)+1013904223)>>>0;
  return state/4294967296;
}
for (const [moneda,price] of [['XRP',.53],['SOL',136],['XRP',.48]]) {
  const candles={};
  for (const [tf,ms] of Object.entries(A.TF_MS)) {
    const fin=Math.floor(now/ms)*ms;
    let p=price;
    candles[tf]=Array.from({length:1600},(_,i)=>{
      const close=p;
      p=close*(1+(rand()-.5)*.012);
      return [fin-(i+1)*ms,p,Math.max(p,close)*1.002,Math.min(p,close)*.998,close,100+rand()*180];
    }).reverse();
  }
  const {rows,log}=A.analizar({moneda,candles,price,now,escenarios:false,live5m:null});
  const modelos=global.MODELO_DIRECCION.activos[moneda]?.H || {};
  for (const [plazo,h] of [['1 hora',1],['4 horas',4]]) {
    const p=rows.find(r=>r.tabla==='plazo' && r.plazo===plazo);
    assert.equal(p.fuente_sube==='modelo',!!modelos[h]);
    const c=log.find(e=>e[1]===p.tf && e[2]===p.velas)[7].contexto;
    assert.equal(c.activo,moneda);
    assert.equal(c.modelo,!!modelos[h]);
    if (modelos[h]) assert.equal(p.sube_casos!=null,true);
  }
  assert(rows.some(r=>r.tabla==='trayectoria'));
  console.log(moneda,'OK');
}

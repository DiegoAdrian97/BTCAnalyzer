// Prueba local de la página generada, sin consultar precios ni cuentas.
// npm install --no-save playwright && npx playwright install chromium
// node pruebas/interfaz_mobile.js (CHROMIUM_PATH opcional)
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { central, integrarContexto, escenarios } = require('../JavascriptVersion/analisis.js');
const web = path.resolve(__dirname, '../JavascriptVersion');
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/analisis_btc.json'), 'utf8'));
const resumen = fixture.rows.find(r => r.tabla === 'resumen');
const candles = {};
for (const r of fixture.rows) if (r.tabla === 'vela') (candles[r.tf] ??= []).push(r);
if (!fixture.rows.some(r => r.tabla === 'central')) fixture.rows.push(...central(fixture.rows, resumen.precio, candles, Date.parse(resumen.fecha)));
// Conflicto entre familias independientes. La portada conserva la probabilidad del modelo.
const cuatro = fixture.rows.filter(r => r.plazo === '4 horas' && ['central','plazo'].includes(r.tabla));
Object.assign(cuatro.find(r => r.tabla === 'plazo'), { veredicto:'Sesgo alcista', sube:58, baja:42 });
Object.assign(cuatro.find(r => r.tabla === 'central'), { direccion_silenciada:false, contexto_puntos:{flujo:-1, derivados:-1}, volumen_actual:2.1 });
integrarContexto(cuatro, Date.parse(resumen.fecha));
const spot=resumen.precio;
const serie=Array.from({length:8640},(_,i)=>spot*(1+.01*Math.sin(i*.047)+.003*Math.cos(i*.31)));
const rutas=escenarios(serie,3,48,{sube:58,veredicto:'Sesgo alcista'},{sube:41,veredicto:'Sesgo bajista'},spot);
assert(rutas.rutas.length===4);
fixture.rows.push({tabla:'trayectoria',inicio:'15 min',fin:'4 horas',minutos:5,...rutas});
const worker = 'postMessage(' + JSON.stringify({ tipo:'analisis', sym:'BTCUSDT', rows:fixture.rows }) + ')';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args:['--no-sandbox'] });
  try {
    for (const [width, colorScheme] of [[320,'dark'],[390,'dark'],[390,'light'],[430,'light'],[1000,'light'],[1280,'dark'],[1440,'dark'],[1920,'light']]) {
      const mobile = width < 1000;
      const page = await browser.newPage({ viewport:{width,height:844}, colorScheme, isMobile:mobile, hasTouch:mobile, serviceWorkers:'block' });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname !== 'localhost') return route.abort();
        const relative = url.pathname.slice(1), file = path.resolve(web, relative);
        if (relative === 'worker.js') return route.fulfill({contentType:'application/javascript',body:worker});
        if (file.startsWith(web + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
        return route.abort();
      });
      await page.goto('http://localhost/index.html');
      await page.locator('#respuesta:not([hidden])').waitFor({ state:'attached' });
      const visible = id => page.locator(id).isVisible();
      assert(!(await visible('#grafico')));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (mobile) {
        assert(await visible('#pulse'));
        assert(!(await visible('#respuesta')));
        assert(!(await visible('#spark')));
        const row = page.locator('#pulse-list [data-period="4 horas"]');
        await row.tap();
        assert.equal(await row.getAttribute('aria-pressed'), 'true');
        const period = fixture.rows.find(r => r.tabla === 'plazo' && r.plazo === '4 horas');
        assert.equal(await row.locator('b').first().textContent(), Math.round(period.sube) + '%');
        assert.equal(await page.locator('#pulse-call').textContent(),await page.locator('#rs-dir').textContent());
        await page.locator('#pulse-history').tap();
        assert(await visible('#spark'));
        await page.locator('#pulse-history').tap();
        await page.locator('#pulse-explain').tap();
      } else {
        assert(await visible('#desk-line'));
        assert(await visible('#pulse-list'));
        assert(!(await visible('#rs-bar .native-dial')));
        for (const range of ['7 d','30 d','90 d','24 h']) {
          const button = page.locator('#desk-period button').getByText(range,{exact:true});
          await button.click();
          assert.equal(await button.getAttribute('aria-pressed'),'true');
          await page.locator('#desk-line').focus();
          await page.keyboard.press('ArrowLeft');
          await page.locator('#desk-hover').waitFor({timeout:3000});
          assert.match(await page.locator('#desk-hover').textContent(), /USDT/);
          await page.keyboard.press('Escape');
        }
        await page.locator('#pulse-list [data-period="4 horas"]').click();
        assert.equal(await page.locator('#pulse-unit').textContent(),'4 horas · USDT');
        await page.locator('#pulse-explain').click();
      }
      assert.equal(await page.locator('#pulse-call').textContent(),'Señal en pausa');
      assert.match(await page.locator('#pulse-evidence').textContent(),/En contra: flujo, derivados/);
      assert(await visible('#esencial'));
      await page.locator('[data-tab="resumen"]').click();
      await page.locator('[data-tab="grafico"]').click();
      assert(await visible('#grafico'));
      await page.locator('#tfs [data-tf="15m"]').click();
      await page.locator('#casos-toggle').click();
      assert.equal(await page.locator('.ruta-fila').count(),3);
      assert.match(await page.locator('#casos-lista').textContent(),/Otros casos/);
      assert.equal(await page.locator('#casos-toggle').getAttribute('aria-pressed'),'true');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (process.env.CAPTURAS) await page.locator('#grafico').screenshot({path:process.env.CAPTURAS+'/graf'+width+'.png'});
      await page.locator('#casos-toggle').click();
      assert(!(await visible('#casos-lista')));
      await page.locator('#tfs [data-tf="4h"]').click();
      await page.locator('#fs-btn').click();
      assert(await page.locator('#grafico').evaluate(e => e.classList.contains('ab-fs')));
      await page.locator('#fs-btn').click();
      await page.locator('[data-tab="analisis"]').click();
      assert.equal(await page.locator('#pulse-call').textContent(),'Señal en pausa');
      assert.match(await page.locator('#pulse-evidence').textContent(),/En contra: flujo, derivados/);
      assert(await visible('#esencial'));
      await page.locator('#detalle-tec > summary').click();
      assert(await page.locator('#detalle-tec').evaluate(e => e.open));
      await page.locator('[data-tab="resumen"]').click();
      assert(!(await visible('#grafico')));
      await page.locator('#act-btn').click();
      assert(await visible('#act-panel'));
      await page.keyboard.press('Escape');
      await page.locator('#nt-btn').click();
      assert(await visible('#nt-pop'));
      await page.locator('#nt-btn').click();
      if (mobile) {
        await page.locator('#native-settings-toggle').click();
        assert(await visible('#vigilia-btn'));
      }
      await page.locator('#tema-btn').click();
      assert.equal(await page.locator('html').getAttribute('data-theme'),colorScheme === 'dark' ? 'light' : 'dark');
      assert.deepEqual(errors, []);
      console.log(width, colorScheme, 'OK');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });

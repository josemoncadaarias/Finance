// Renders every mockup to docs/mockups/*.png.
//   MOCK_DEPS=<dir with playwright-core and @fontsource/roboto> node docs/mockups/src/render.mjs [filter]
// MOCK_CHROME points at a Chromium binary when Playwright's own is not installed.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { page } from './lib.mjs';
import G1 from './screens-1.mjs';
import G2 from './screens-2.mjs';
import G3 from './screens-3.mjs';
import G4 from './screens-4.mjs';
import G5 from './screens-5.mjs';
import G6 from './screens-6.mjs';
import G7 from './screens-7.mjs';
import G8 from './screens-8.mjs';
import G9 from './screens-9.mjs';
import G10 from './screens-10.mjs';
import G11 from './screens-11.mjs';
import G12 from './screens-12.mjs';
import G13 from './screens-13.mjs';
import G14 from './screens-14.mjs';
import G15 from './screens-15.mjs';
import G16 from './screens-16.mjs';
import G17 from './screens-17.mjs';
import G21 from './screens-21.mjs';
import G22 from './screens-22.mjs';
import G23 from './screens-23.mjs';
import G24 from './screens-24.mjs';
import G25 from './screens-25.mjs';
import G26 from './screens-26.mjs';
import G27 from './screens-27.mjs';
import G28 from './screens-28.mjs';
import G29 from './screens-29.mjs';
import G30 from './screens-30.mjs';
import G31 from './screens-31.mjs';
import G32 from './screens-32.mjs';
import G33 from './screens-33.mjs';
import G34 from './screens-34.mjs';
import G35 from './screens-35.mjs';
import G37 from './screens-37.mjs';
import G38 from './screens-38.mjs';
import G39 from './screens-39.mjs';
import G40 from './screens-40.mjs';
import G41 from './screens-41.mjs';
import G42 from './screens-42.mjs';
import G43 from './screens-43.mjs';
import G44 from './screens-44.mjs';
import G45 from './screens-45.mjs';
import G46 from './screens-46.mjs';
import G47 from './screens-47.mjs';
import G48 from './screens-48.mjs';
import G49 from './screens-49.mjs';
import G50 from './screens-50.mjs';
import G51 from './screens-51.mjs';
import G52 from './screens-52.mjs';
import G53 from './screens-53.mjs';
import G54 from './screens-54.mjs';
import G55 from './screens-55.mjs';
import G56 from './screens-56.mjs';
import G57 from './screens-57.mjs';
import G58 from './screens-58.mjs';
import G59 from './screens-59.mjs';
import G60 from './screens-60.mjs';
import G61 from './screens-61.mjs';

const require = createRequire((process.env.MOCK_DEPS ?? process.cwd()) + '/');
const { chromium } = require('playwright-core');
const out = new URL('../', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

// The accent, three candidates side by side, for Jose to choose.
const swatch = (name, hex, hex2, note) => `<div style="flex:1;background:#111b2f;border:1px solid #1f2c47;border-radius:20px;padding:14px">
 <div style="height:64px;border-radius:14px;background:linear-gradient(135deg,${hex},${hex2})"></div>
 <b style="display:block;margin-top:10px;font-size:15px">${name}</b><div style="color:#8e9ab2;font-size:12px">${hex}</div>
 <div style="margin-top:10px;height:40px;border-radius:13px;background:linear-gradient(135deg,${hex},${hex2});display:grid;place-items:center;font-weight:700;font-size:13px">Guardar</div>
 <div style="margin-top:8px;height:36px;border-radius:12px;background:${hex}33;color:${hex};display:grid;place-items:center;font-weight:600;font-size:13px">Inicio</div>
 <div style="color:#aab4c8;font-size:12px;margin-top:10px;line-height:1.35">${note}</div></div>`;
const accents = `<div style="padding:20px 16px"><div style="font-size:21px;font-weight:700">El azul de la app</div>
 <div style="color:#8e9ab2;font-size:13px;margin:4px 0 16px">Sacado de la billetera del ícono, más claro para fondo oscuro. Hoy: ${'#4d8dff'} (el azul por defecto de Ionic).</div>
 <div style="display:flex;gap:10px">${swatch('Zafiro', '#6378ff', '#4a5ef0', 'Recomendado. El azul del ícono, con un toque violeta: propio y tranquilo.')}${swatch('Cobalto', '#3f7bf2', '#2f5fd8', 'Más cerca del de hoy, un poco más profundo.')}</div>
 <div style="display:flex;gap:10px;margin-top:10px">${swatch('Índigo', '#7c6cff', '#6352f0', 'Más violeta: se distingue de todos los bancos.')}${swatch('Hoy', '#4d8dff', '#3a6fe0', 'El que tiene la app ahora.')}</div></div>`;

const all = { '00-azul-opciones': accents, ...G1, ...G2, ...G3, ...G4, ...G5, ...G6, ...G7, ...G8, ...G9, ...G10, ...G11, ...G12, ...G13, ...G14, ...G15, ...G16, ...G17, ...G21, ...G22, ...G23, ...G24, ...G25, ...G26, ...G27, ...G28, ...G29, ...G30, ...G31, ...G32, ...G33, ...G34, ...G35, ...G37, ...G38, ...G39, ...G40, ...G41, ...G42, ...G43, ...G44, ...G45, ...G46, ...G47, ...G48, ...G49, ...G50, ...G51, ...G52, ...G53, ...G54, ...G55, ...G56, ...G57, ...G58, ...G59, ...G60, ...G61 };
const only = process.argv[2];
const browser = await chromium.launch({ executablePath: process.env.MOCK_CHROME });
const p = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
let n = 0;
for (const [name, body] of Object.entries(all)) {
  if (only && !name.includes(only)) continue;
  // Group 58 is the phone held sideways.
  const land = name.startsWith('58');
  await p.setViewportSize(land ? { width: 915, height: 466 } : { width: 412, height: 915 });
  await p.setContent(page(body));
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: `${out}${name}.jpg`, type: 'jpeg', quality: 86 });
  n++;
}
await browser.close();
console.log(`${n} mockups in ${out}`);

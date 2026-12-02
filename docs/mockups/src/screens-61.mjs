// Group 61 - the 4x1000 (GMF) on savings accounts (Jose, 2026-12-02).
// Proposed, not built. Each savings account in pesos says how its bank
// charges the 4x1000: it charges, a "depósito de bajo monto" (exempt up to
// 65 UVT a month), "marcada como exenta" (exempt up to 350 UVT a month, only
// ONE account at a time) or it does not charge. Saving a spending writes the
// 4x1000 as a movement of its own, tied to it. Jose's rules: amounts with
// their cents, and NOTHING about the 4x1000 on screen while an exempt account
// is still inside its free range. Names and figures invented (UVT 2026:
// 52.374 -> 350 UVT = 18.330.900, 65 UVT = 3.404.310).
import { ic, C, tint, top, ci, sq, accIcon, catIcon, chev, down, sw, tabs, status } from './lib.mjs';

const S = {};
const st = status.replace('class="status"', 'class="status" style="padding:6px 6px"');
const note = t => `<div class="sub" style="margin:10px 4px 0;font-size:12.5px;line-height:1.4">${t}</div>`;
const tax = (size = 34) => sq('receipt-outline', C.gry, size);

// ---------------------------------------------------------------------------
// The account form (2f), with one row more for a savings account in pesos.
const saveBar = t => `<div class="bar-top" style="position:absolute;left:0;right:0;top:0">${st}<div class="tt">${ic('close', 'back')}<h1>${t}</h1><div class="chip" style="padding:7px 14px;background:linear-gradient(135deg,var(--pr),var(--pr2));border:0;color:#fff;font-weight:500">${ic('checkmark', '', 'width:18px;height:18px')}Guardar</div></div></div>`;
const centred = (html, gap = 6) => html.replace('display:grid', `display:grid;margin:0 auto ${gap}px`);
const face = name => `<div style="display:flex;align-items:center;gap:14px"><div style="position:relative;flex:none">${ci('leaf-outline', C.grn, 60)}<span style="position:absolute;right:-4px;bottom:-4px;width:24px;height:24px;border-radius:50%;background:var(--pr);display:grid;place-items:center;color:#fff">${ic('create-outline', '', 'width:13px;height:13px')}</span></div>
  <div class="field" style="flex:1;min-width:0"><div class="lab">Nombre</div><div class="v one">${name}</div></div></div>`;
const types = `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:12px">${[['wallet-outline', C.blu, 'Bancaria'], ['card-outline', C.yel, 'Tarjeta'], ['cash-outline', C.lim, 'Efectivo'], ['trending-up-outline', C.gold, 'Inversión']]
  .map(([i, c, t], n) => `<div style="background:${n === 0 ? tint(c, .16) : 'var(--s1)'};border:1px solid ${n === 0 ? c : '#1f2c47'};border-radius:16px;padding:10px 4px;text-align:center;font-size:12.5px;${n === 0 ? '' : 'color:var(--mu)'}">${centred(ci(i, c, 34))}${t}</div>`).join('')}</div>`;
const val = (k, v, extra = '', sub = '') => `<div class="row"><div class="tx"><span class="k">${k}</span><b class="one">${v}</b>${sub ? `<small style="white-space:normal">${sub}</small>` : ''}</div>${extra}</div>`;
const cop = '<span class="mu" style="font-size:13px">COP</span>';
const gmfRow = (v, sub) => `<div class="row">${tax(36)}<div class="tx"><span class="k">4x1000</span><b class="one">${v}</b>${sub ? `<small style="white-space:normal">${sub}</small>` : ''}</div>${chev()}</div>`;
const accountForm = (gmf, title = 'Editar cuenta') => `${saveBar(title)}<main style="padding-top:92px">
 ${face('Ahorro Verde')}${types}
 <div class="list" style="margin-top:12px">${val('Moneda', 'COP · Peso colombiano', down())}${val('Saldo inicial', '1.250.000,00', cop)}${val('Abierta el', 'Lunes 3 de marzo de 2025', down())}</div>
 <div class="list" style="margin-top:12px">${gmf}</div>
 <div class="list" style="margin-top:12px"><div class="row"><div class="tx"><b>Cuenta para el patrimonio</b><small>Apágalo para brókers o dinero apartado que no quieres sumar</small></div>${sw(true)}</div></div>
 </main>`;

// 61a - an account marked exempt: the row says it, and how much of this
// month's free range is used.
S['61a-cuenta-marcada-exenta'] = accountForm(gmfRow('Marcada como exenta',
  'Este mes llevas $&nbsp;4.250.000,00 de $&nbsp;18.330.900,00 sin 4x1000'));

// 61b - an account set up before this: "Sin configurar". The app charges
// nothing there until the person chooses.
S['61b-cuenta-sin-configurar'] = accountForm(gmfRow('Sin configurar',
  'Elige cómo te cobra el banco. Mientras tanto la app no registra el 4x1000 de esta cuenta'));

// 61c - the sheet: the four ways, each said in one line.
const opt = (icon, color, t, sub, on, dim = false) => `<div class="row" style="${dim ? 'opacity:.5' : ''}">${ci(icon, color, 38)}<div class="tx"><b style="white-space:normal">${t}</b><small style="white-space:normal">${sub}</small></div>${on ? `<span class="tick on">${ic('checkmark')}</span>` : '<span class="tick"></span>'}</div>`;
const sheet = (body, title) => `<div class="scrim"></div><div class="sheet"><div class="grab"></div>
 <div class="sh"><span class="p" style="font-size:15px">Cancelar</span><span style="flex:1"></span></div>
 <h2 style="font-size:19px;text-align:center;margin:0 0 12px">${title}</h2>${body}<div style="height:8px"></div></div>`;
const ways = marked => `<div class="list">
 ${opt('cash-outline', C.red, 'Cobra 4x1000', 'Cada gasto o retiro paga $&nbsp;4 por cada $&nbsp;1.000', marked === 'taxed')}
 ${opt('phone-portrait-outline', C.cya, 'Depósito de bajo monto', 'Las cuentas digitales simplificadas. Sin 4x1000 hasta $&nbsp;3.404.310,00 al mes', marked === 'low')}
 ${opt('shield-checkmark-outline', C.grn, 'Marcada como exenta', 'Sin 4x1000 hasta $&nbsp;18.330.900,00 al mes. Solo puedes tener una cuenta marcada', marked === 'exempt')}
 ${opt('remove-circle-outline', C.gry, 'No cobra 4x1000', 'Por ejemplo, una cuenta en otro país', marked === 'none')}</div>
 ${note('Los topes salen de la UVT de cada año (350 y 65 UVT). Revisa en tu banco cuál de estas tiene tu cuenta.')}`;
S['61c-elegir-como-cobra'] = accountForm(gmfRow('Sin configurar', '')) + sheet(ways('exempt'), '¿Cómo te cobra el 4x1000 esta cuenta?');

// 61d - marking a second one: the app asks, as the bank would.
S['61d-ya-hay-una-marcada'] = accountForm(gmfRow('Cobra 4x1000', ''), 'Editar cuenta').replace('Ahorro Verde', 'Banco Azul').replace("ci('leaf-outline'", "ci('wallet-outline'") + `<div class="scrim"></div><div class="dialog" style="text-align:center">
 ${centred(ci('shield-checkmark-outline', C.grn, 56), 12)}<b style="font-size:18px;display:block">¿Marcar Banco Azul como exenta?</b>
 <div class="sub" style="margin-top:8px;font-size:14px">Ahorro Verde ya está marcada como exenta, y solo puede haber una cuenta marcada. Si marcas Banco Azul, Ahorro Verde pasa a cobrar 4x1000.</div>
 <div class="sub" style="margin-top:8px;font-size:13px">Haz el mismo cambio en tus bancos: la app no lo hace por ti.</div>
 <div class="btn" style="margin-top:16px">Marcar Banco Azul</div><div class="btn ghost" style="margin-top:8px">Cancelar</div></div>`;

// ---------------------------------------------------------------------------
// The movement form.
const amount = v => `<div class="lab" style="margin-top:14px">Monto</div>
 <div style="display:flex;align-items:center;gap:6px;font-size:34px;font-weight:700;margin:4px 0 6px"><span class="mu">$</span>${v}<span style="width:3px;height:36px;background:var(--pr);border-radius:2px"></span></div>`;
const seg = on => `<div class="seg">${[['arrow-up', 'Gasto', 'red'], ['arrow-down', 'Ingreso', 'grn'], ['swap-horizontal', 'Transferir', 'blu']].map(([i, t, c]) => `<div class="${t === on ? `on ${c}` : ''}">${ic(i)}${t}</div>`).join('')}</div>`;
const end = (side, acc, name) => `<div style="display:flex;gap:12px;padding:12px 14px;align-items:center">
 <span class="mu" style="width:46px;font-size:12.5px">${side}</span>
 <div style="flex:1;min-width:0;display:flex;align-items:center;gap:10px">${accIcon(acc, 34)}<b style="font-weight:500">${name}</b></div>${chev()}</div>`;
// THE line: small, under the account, with its switch and an (i).
const gmfLine = (on, main, sub = '') => `<div style="display:flex;align-items:center;gap:10px;margin:8px 2px 0;padding:9px 12px;border-radius:14px;background:var(--s1);border:1px solid #17223b">
 ${tax(30)}<div style="flex:1;min-width:0;line-height:1.35"><span class="mu" style="font-size:11.5px;letter-spacing:.3px;display:block">Impuesto 4x1000</span><span style="font-size:14px">${main}</span>${sub ? `<br><span class="mu" style="font-size:12.5px">${sub}</span>` : ''}</div>
 ${ic('information-circle-outline', 'mu', 'width:20px;height:20px;flex:none')}${sw(on)}</div>`;
const rest = (cat = 'mercado', catName = 'Mercado', noteText = 'Mercado semana') => `<div class="list" style="margin-top:12px">
 <div class="row">${catIcon(cat, 34)}<div class="tx"><small>Categoría</small><b>${catName}</b></div>${chev()}</div>
 <div class="row">${ci('document-text-outline', C.cya, 34)}<div class="tx"><small>Nota</small><b>${noteText}</b></div></div>
 <div class="row">${ci('calendar-outline', C.cya, 34)}<div class="tx"><small>Fecha</small><b>Hoy, miércoles 2 de diciembre</b></div>${chev()}</div></div>`;
const save = `<div class="btn" style="height:48px;margin-top:14px">Guardar</div>`;
const form = (title, kind, body) => `${top(title, { left: 'x' })}<main>${seg(kind)}${body}</main>`;
const spend = (acc, name, v, line, cat, catName, noteText, after = '') => form('Nuevo gasto', 'Gasto', `${amount(v)}
 <div class="list" style="margin-top:10px">${end('Desde', acc, name)}</div>${line}${rest(cat, catName, noteText)}${after}${save}`);

// 61e - an account that charges: one line, on by default.
S['61e-gasto-cobra-4x1000'] = spend('azul', 'Banco Azul', '45.900', gmfLine(true, 'Se cobran <b>$&nbsp;183,60</b>', 'Queda como un movimiento aparte'), 'mercado', 'Mercado', 'Mercado semana');

// 61f - an exempt account still inside its free range: NOTHING is shown
// (Jose: "no es necesario"). The form is the ordinary one.
S['61f-exenta-dentro-del-tope'] = spend('verde', 'Ahorro Verde', '45.900', '', 'mercado', 'Mercado', 'Mercado semana',
  note('Ahorro Verde está marcada como exenta y este mes aún le quedan $&nbsp;14.080.900,00 libres: el formulario no dice nada del 4x1000. Lo mismo para un depósito de bajo monto dentro de su tope.'));

// 61g - an exempt account that this spending takes past its range: only
// then the line shows, with what goes over.
S['61g-exenta-pasa-el-tope'] = spend('verde', 'Ahorro Verde', '650.000', gmfLine(true, 'Se cobran <b>$&nbsp;1.400,00</b>', 'Pasas tu tope exento del mes por $&nbsp;350.000,00'), 'vivienda', 'Vivienda', 'Nevera');

// 61h - the line tapped: how it is worked out, the category it goes to, and
// whether it is on by itself. Small; one sheet.
const kv = (k, v, cls = '') => `<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;font-size:14px"><span class="mu">${k}</span><b class="${cls}" style="font-weight:500">${v}</b></div>`;
S['61h-detalle-del-4x1000'] = S['61g-exenta-pasa-el-tope'] + sheet(`<div class="card" style="padding:10px 14px">
 ${kv('Sin 4x1000 este mes, hasta', '$&nbsp;18.330.900,00')}
 ${kv('Ya usaste', '$&nbsp;18.030.900,00')}
 ${kv('Este gasto', '$&nbsp;650.000,00')}
 <div style="border-top:1px solid var(--line);margin:4px 0"></div>
 ${kv('Paga 4x1000 sobre', '$&nbsp;350.000,00')}
 ${kv('4x1000 (0,4 %)', '$&nbsp;1.400,00', 'r')}</div>
 <div class="list" style="margin-top:12px">
  <div class="row">${tax(36)}<div class="tx"><small>Se registra en la categoría</small><b>4x1000</b></div>${chev()}</div>
  <div class="row"><div class="tx"><b style="white-space:normal">Registrar el 4x1000 siempre</b><small style="white-space:normal">Apagado, cada gasto empieza sin cobrarlo y lo enciendes cuando quieras</small></div>${sw(true)}</div></div>
 ${note('El interruptor del formulario solo cambia este gasto.')}`, 'Cómo se calcula el 4x1000');

// 61i - a transfer: to your own account in another bank it charges; between
// the currencies of one account (same bank) it does not, and says nothing.
S['61i-transferencia-a-otro-banco'] = form('Nueva transferencia', 'Transferir', `${amount('2.000.000')}
 <div class="list" style="margin-top:10px">${end('Desde', 'azul', 'Banco Azul')}<div style="border-top:1px solid var(--line)"></div>${end('Hacia', 'coral', 'Tarjeta Coral')}</div>
 ${gmfLine(true, 'Se cobran <b>$&nbsp;8.000,00</b>', 'Queda como un movimiento aparte')}
 <div class="list" style="margin-top:12px"><div class="row">${ci('document-text-outline', C.cya, 34)}<div class="tx"><small>Nota</small><b>Pago tarjeta</b></div></div></div>${save}
 ${note('Pagar una tarjeta o pasar a otra cuenta tuya en otro banco paga 4x1000. Entre cuentas tuyas del mismo banco no paga, y entonces no aparece nada.')}`);

// 61j - saved: Inicio lists the 4x1000 right under its spending, said as
// belonging to it.
const mrow = (icon, t, sub, v, cls, extra = '') => `<div class="row" style="gap:10px">${icon}<div class="tx"><b class="one" style="font-weight:500">${t}</b><small>${sub}</small>${extra}</div><div class="am ${cls}">${v}</div></div>`;
S['61j-guardado-en-la-lista'] = `${top('Banco Azul', { sub: 'Movimientos de hoy' })}<main>
 <div class="list" style="margin-top:8px"><div class="row" style="background:var(--s2);padding:9px 14px"><div class="tx"><b style="font-size:14.5px">Hoy, miércoles 2</b><small>2 movimientos</small></div><span class="r" style="font-weight:600">−46.083,60</span></div>
 ${mrow(catIcon('mercado', 40), 'Mercado semana', 'Mercado', '−45.900,00', 'r')}
 ${mrow(tax(40), '4x1000 de Mercado semana', '4x1000 · va con el gasto de arriba', '−183,60', 'r')}</div>
 ${note('Si corriges el gasto, su 4x1000 se calcula de nuevo. Si lo borras o le das Deshacer, se va con él.')}
 <div style="height:110px"></div></main>${tabs('Inicio')}`;

// 61k - deleting the spending says the 4x1000 goes too.
S['61k-borrar-gasto-con-4x1000'] = spend('azul', 'Banco Azul', '45.900', gmfLine(true, 'Se cobran <b>$&nbsp;183,60</b>', 'Queda como un movimiento aparte'), 'mercado', 'Mercado', 'Mercado semana')
  .replace('Nuevo gasto', 'Editar gasto') + `<div class="scrim"></div><div class="dialog" style="text-align:center">
 ${centred(ci('trash-outline', C.red, 56), 12)}<b style="font-size:18px;display:block">¿Borrar este gasto?</b>
 <div class="sub" style="margin-top:8px;font-size:14px">También se borra su 4x1000 de $&nbsp;183,60.</div>
 <div class="btn danger" style="margin-top:16px">Borrar</div><div class="btn ghost" style="margin-top:8px">Cancelar</div></div>`;

export default S;

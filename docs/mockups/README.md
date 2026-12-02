# Mockups of the redesign

Pictures of how every screen would look, drawn to agree the direction with
Jose before any code changes. **They are not the app** and every figure in
them is invented. What each screen must still do is
`docs/08-redesign-checklist.md`; where a mockup leaves something out, the
checklist wins.

## Status

Agreed group by group (see the table in CLAUDE.md, "How the redesign is
agreed"). Files starting with a digit are the current version of their
group (v4 and later). The "+" sits in the middle of the floating bar from v5, in every file that draws the bar; `b*`, `c*`, `d*` are v3 drafts, kept until their group
is redone, and superseded by Jose's review of 2026-09-28.

`6-recorrido-importar.jpg` shows importing a statement step by step. `2s-recorrido-cuentas.jpg` shows the Cuentas tab step by step: Saldos, an account in Inicio, Rendimientos, an account's products.

Every list of movements is in folding sections (by day or category), only the first open, with the round open-all / close-all button (`1o`, `1p`, `4d2`). Every screen with a long list carries the two arrows (up, down) on the right above the bar, as the app shows them today.

## The files

| File | Screen |
|---|---|
| `00-azul-opciones` | The accent: Zafiro (recommended), Cobalto, Índigo, and today's |
| `1a`–`1n` | Group 1 (v5): Inicio (transfers apart, the donut with a capped legend), one account with products (its two quick buttons), one account with a long name (ellipsis and sliding), the "+" sheet, the movement form for spending, writing a note, a transfer, a move between products, two currencies, the account, product and category lists, editing and deleting |
| `2a`–`2r` | Group 2 (v4): Cuentas (net worth, sorting, a multi-currency account, a card, one set aside), where net worth comes from, currencies and rates, typing a rate, adding a currency, a new account by hand and from a statement (reading it, and the form it fills), editing a card (top and bottom, the limit and its history), deleting, the icon, colour and own image, the archived, no accounts yet, an account whose face is its own image (`2q`) and its colour behind that image (`2r`) |
| `3a`–`3j` | Group 3 (v4): Categorías closed and open, which list for a new one, editing (Para locked), a new one, the investment-return switch, the face's icon, colour and own image, the archived |
| `4t01`–`4t13` | Group 4: every transfer with products, each end compact (account and product on two lines, two shapes) - the (i) help opened (`4t01b`), choosing on one side the product the other holds and the other side moving (`4t10a`, `4t10b`), long names and their slide (`4t12`, `4t13`), between two products of one account, choosing the product it leaves from, product to an account, account to a product, choosing the product it lands in, between two accounts with products, into a product set aside from net worth, into another currency, after "Invertir", the same product on both ends, editing one |
| `4a`–`4zz` | Group 4 (v5): Rendimientos in the Cuentas tab, adding an account; an account's page with its selector (Productos, Movimientos, Pagos, Días), one day corrected or set to zero, stopping it; a product with its selector (Producto, Saldo said as a sum, Tasa, a new rate, Bonificación and a new one), deleting it and choosing where its balance goes; a CDT (CDT, Al vencer and choosing where it pays, Pagos); a new product's Saldo; a product's own income and expense with "¿Qué cambia?" as one row opening a sheet, and the note |
| `5a`–`5s` | Group 5 (v5): the report. Movimientos: as it opens, each section open in turn (compared with before, what changed, where the money went, charges repeated each month, spending month by month), the (i) of a section, choosing the period, exporting. Rendimientos: the period in figures, against inflation, worth knowing, the balance against last month's close, yields so far with the estimated part, which account earned most, against the period before. From Lukas: income and spending month by month (`5q`) and the balance ahead (`5r`); a long category name sliding (`5s`) |
| `10a`–`10f` | **Proposals, not approved** (2026-09-28): reading bank movements, compared with Lukas's iPhone "atajos" - Tus bancos (one card per bank the phone has been seen to receive from, with App / SMS / Correo), choosing which SMS senders to read, teaching the app one bank's message, saving from a notification of this app's own, Por revisar with where each movement was seen, and what "Instalar atajo" would be on an iPhone |
| `11a`–`11o` | **Proposals, not approved** (2026-09-29): debts and plans - Cuentas with a third face, Deudas (what is owed, what it costs this month, the next payments, what is owed TO the person), adding a debt (a loan, a mortgage, a card, money lent), a loan's terms (rate E.A. or M.V. with the usury ceiling, the installment worked out beside the bank's), a loan's summary, its schedule and paying capital ahead (reduce the term or the installment, side by side), the order to pay several debts, a card's cut-off and payment days and the statement they allow, paying an installment split into capital, interest and insurance, Planes (spending limits per category and savings goals, in the Reporte tab), a new limit, a new goal, and what Inicio says this week |
| `12a`–`12i` | **Part 1 of debts, for approval** (2026-10-01): Más with "Tus finanzas", Cuentas → Deudas with one card and no loans, the card's two optional days, and its statement due, part paid, paid, overdue, without days and with nothing owed |
| `13a`–`13k` | **Part 2 of debts, loans, for approval** (2026-10-01; invented loan: 60,000,000 at 16.5% E.A., 60 monthly installments, 23 paid, every figure worked out): Deudas with a card and a loan, "Nueva deuda", the loan's form, one begun before the app, its Resumen and Cuotas, paying an installment and paying other figures than the worked-out ones, an installment overdue, a loan paid off, Saldos with the loan |
| `13l`–`13r` | **Paying a loan ahead, v2 for approval** (2026-10-01): capital and interest on lines of their own in Cuotas (`13f`), abonar once with the three answers side by side (`13l`), how much each amount saves (`13m`), in the primas or every month (`13n`), registering it (`13o`), the schedule after it (`13p`), paying it all today (`13q`), an installment paid with default interest (`13r`) |
| `13s` | **How the loan screens lead to one another** (`src/flow-13.mjs`): Resumen → Abonar → Registrar el abono → Cuotas, and the other exits |
| `14a`–`14f` | **Part 3, plans, step 1: spending limits, for approval** (2026-10-01; invented figures): Planes in Más → Tus finanzas, Planes with no limit yet (the categories where the money goes most, one tap from a limit), Planes with limits in their colours, a new limit (the average of 3 months offered), one limit (the pace, the months before against the line, what counts this month), Inicio saying only when a limit is close or passed. Goals are step 2 |
| `14g`–`14k` | **A limit passed, made to stand out** (Jose: a red bar is not enough): Planes with a red card on top like an overdue card and the limit marked "Pasado" with its bar running past the mark; the sheet that says so the moment the movement that crosses it is saved; Inicio with the same red card on top; the phone's own notification (100 % in red, 80 % before it); the limit's page when passed, with a more realistic figure for next month |
| `14l`–`14p` | **The total of all limits passed** (v2, Jose: the solid red of v1 was too invasive): the same tinted red as one limit, saying it is the total, with each passed limit below as its own red card (as in `14g`), on Planes and on top of Inicio; the sheet at saving, the same as one limit's; the phone notification with its title in red; a red dot on Más. **Every notice at saving carries "No volver a mostrar esto"** (`14h`, `14n`), and the bell in Planes opens **Avisos** (`14p`): at saving, the phone notification and the 80 % one, each turned off and back on |
| `15a`–`15m` | **Part 3, plans, step 2: goals, for approval** (2026-10-01; invented figures). Planes is called Presupuestos, with Topes and Metas. A goal is a figure, an optional date and the account or product where the money sits; its progress is that balance. Más, no goals yet, the goals (on time, late, reached), a new goal, choosing where the money is (v2, Jose: several accounts or products per goal, summed, each in one goal only, a dollar one at today's rate; `15m` "Todas tus cuentas": what the net-worth accounts hold, less what other goals already hold, cards and loans out), what counts (all of it or only what comes in from today), an emergency fund as months of real spending, a goal on time, late (pay in or move the date), reached, paying in through the one transfer form, and Inicio saying only when a goal falls behind |
| `16i`–`16m` | **Option A with the icons around the donut** (Jose, 2026-10-02, from a picture of another app): each category's icon and percent around the ring, a thin line from its slice, spread evenly round all twelve places in the ring's order, each line in right angles along a lane of its own into the icon's side facing the ring, the percent a little below its icon (`16i`), a slice tapped (`16j`), fourteen categories - eight with a colour of their own, the rest one grey "6 categorías más" (`16k`) opened at the foot of the list (`16l`), the light theme (`16m`) |
| `17a`–`17f` | **"¿Qué cambia?" on a transfer between two accounts** (Jose, 2026-10-03; proposal, nothing built): moving what a product earned to another account without lowering net worth. Each end with products asks what it changes - the leaving end with a spending's answers, the arriving end with an income's - and one line says what the transfer does to net worth. Option A, a row per end under the route (`17a`); option B, a chip inside the end (`17b`); the leaving end's sheet (`17c`); two accounts with products, earnings moved still uncounted (`17d`); the arriving end's sheet (`17e`); the usual transfer, both ends on the default (`17f`) |
| `16a`–`16h` | **Proposal, for Jose to choose** (2026-10-02): the spending donut on Inicio. `16a` today and what goes wrong (Didi's logo orange, its slice lilac; two greys); **A, recommended** - a big donut, the total in the middle, the list under it with each row's bar in its slice's colour (`16b`), a slice tapped (`16c`), "2 categorías más" open (`16d`), the light theme (`16h`); **B** only bars, one stacked bar on top (`16e`); **C** the icons around the donut (`16f`); **D** half a donut (`16g`). Chart colours are a palette of their own validated for both themes (colour-blind separation, contrast): each category takes the one nearest its own colour, the next free one when taken; inside the card its icon wears that colour, and a picture of its own gets a ring of it |
| `6a`–`6z` | Group 6 (v5): Por revisar - the account on top, the batch and its list by day, the notices on rows, shops that repeat, the check's bubble; a movement checked in the one movement form (its note with suggestions, missing its category, maybe the same); choosing several by day and by shop, and saving them; the filter-and-order sheet, a filter on; the account list with Todas first; the "···" and discarding; squaring with the bank (its (i), its question); reading a statement - whose it is, the password, the stages, what was read (a toast), one that does not square, one that cannot be read; nothing to review |
| `7a`–`7m` | Group 7 (v4): Avisos del banco - the apps and their switches, the (i), what they said by day, choosing several apps, hiding, hidden apps, the "···" and forgetting everything, without permission and its (i), nothing yet, a search with nothing |
| `8a`–`8q` | Group 8 (v5): Más (replacing the drawer), language and appearance, Importar y exportar with its (i)'s, restoring and its question, Google signed out and in, saving alone, bringing the copy back, replacing another device's copy, changing account; appearance with the colour of the app |
| `9a`–`9y` | Group 9 (v4): the income-tax simulator - the sections closed with their casillas, the pinned verdict, Tu situación and the kind of work, rentas de trabajo and bringing the salary, rentas de capital, bringing the yields and Deshacer, casilla 59 both ways, the year's parameters and a later-year one, no UVT, deductions, the tax and its rates, withholding, the settlement and planning, the voluntary contribution, notes and sources, the spreadsheet, a refund |

## Regenerating them

The source is `src/` (plain HTML strings, one file per group of screens,
shared look in `lib.mjs`). It needs Playwright and the Roboto font, which
are not dependencies of the app, so install them in a folder of their own:

```
mkdir %TEMP%\mock-deps && cd %TEMP%\mock-deps
npm i playwright-core @fontsource/roboto
npx playwright install chromium
cd <repo>
set MOCK_DEPS=%TEMP%\mock-deps
node docs/mockups/src/render.mjs            (all)
node docs/mockups/src/render.mjs c0         (only the ones whose name has c0)
```

`MOCK_ACCENT` / `MOCK_ACCENT2` try another accent without touching the code;
`MOCK_CHROME` points at a Chromium binary if Playwright's own is not there.

## 29 - Cuentas: lo que tienes y lo que debes; la tarjeta en Inicio (2026-10-15, propuesta)

- `29a` Saldos con "Lo que tienes" y "Lo que debes" bajo el patrimonio (suman exactamente el patrimonio); la tarjeta dice "Disponible".
- `29b` Lo mismo con el patrimonio negativo.
- `29c` "¿De dónde sale?" partido en lo que tienes, lo que debes y el total.
- `29d` Inicio en una tarjeta, hoy. `29e` propuesta: "Cupo usado" con su %, cupo disponible y total, la factura por pagar. `29f` sin fechas de corte. `29g` sin cupo registrado.

## 30 - La dona con la cifra completa; Deudas con el total de cada clase (2026-10-15, propuesta)

- `30a` la dona hoy ("1,40 M"). `30b` opción 1: la cifra completa en el centro. `30c` opción 2: el valor bajo cada porcentaje. `30d` las dos (recomendada). `30e` al tocar una porción.
- `30f` Deudas hoy con varias tarjetas y préstamos. `30g` opción A: el total en el título de cada sección. `30h` opción B: dos cuadros, Tarjetas y Préstamos, dentro del "Debes hoy". `30i` A + B (recomendada).

## 31 - Personaliza tu vista (2026-10-15, propuesta)

- Parte 1, la app oculta sola lo que no usas: `31a` Deudas hoy sin préstamos, `31b` sin la sección Préstamos, `31c` Cuentas sin la pestaña Rendimientos cuando ninguna cuenta rinde.
- Parte 2, cada quien elige: `31d` la fila en Más → Preferencias, `31e` la lista de pantallas, `31f` los bloques de Inicio (interruptor y arrastrar), `31g` Deudas, `31h` las secciones del Reporte, `31i` Inicio con el gráfico oculto.

## 34 (cont.) - Finance Pro cuando ya pagaste (2026-10-16, propuesta)

- `34i` mensual en la prueba gratis: "Tu plan", cuándo empieza a cobrar, "Cambiar a anual". `34j` mensual pagando. `34k` anual (cambiar a mensual empieza al acabar el año). `34l` cancelada pero activa hasta su fecha, "Volver a activar". `34m` la pregunta antes de cambiar de plan. En todas, "Administrar en Google Play".
- `34n` nunca usó la prueba: "Empezar 7 días gratis" y el día en que empieza a cobrar. `34o` ya la usó o ya pagó: "Suscribirme · $ 70.000 al año", sin hablar de gratis. `34p` se le venció: "Tu Finance Pro terminó el ..." y "Volver a Finance Pro". Quién tiene prueba lo dice Google.

## 41 - El asistente busca en tus notas, abre movimientos y te conoce (2026-10-23, propuesta)

Después del chat de Lukas. Sin IA: las notas se buscan por sus palabras, como el buscador de Inicio.

- `41a` la bienvenida con tus datos: "Para ti, hoy" (tu categoría que más subió, tu "Puedes gastar hoy", algo de tus notas, tus pagos de la semana).
- `41b` "¿Cuándo fue el último mantenimiento de la moto?": el movimiento encontrado por su nota, la nota completa con lo que coincidió resaltado, las veces anteriores y cada cuánto pasa.
- `41c` tocar un movimiento de una respuesta abre el formulario de siempre; al cerrar se vuelve a la conversación.
- `41d` varias veces ("¿Cuándo pagué el SOAT?"): la más reciente primero, cada cuánto y cuánto subió.
- `41e` no lo encontró: lo dice, y ofrece lo parecido.
- `41f` una pregunta que no entendió: "¿Te referías a…?" con preguntas cercanas, que recuerda la elegida.
- `41g` "¿Cuál fue mi gasto más grande?": los 5 más grandes del periodo, cada uno se abre.
- `41h` "¿Cómo ahorro más?": solo con tus cifras (lo que más subió, gastos pequeños repetidos, pagos fijos) y lo que ahorrarías.
- Bajo cada respuesta, "También puedes preguntar" con 2 o 3 preguntas de seguimiento.

## 42 - Lo que más registras, desde el bombillo del asistente (2026-10-23, propuesta)

Los mismos hábitos de "Lo que más registras" del "+" (`core/compose/frequent.ts`), sin contarlos de otra forma.

- `42a` el bombillo abre primero con "Lo que más registras": cada fila dice qué es, la nota de siempre, cuántas veces, y el valor solo cuando casi siempre es el mismo.
- `42b` la bienvenida del asistente los muestra también, como tarjetas que se deslizan de lado.
- `42c` al tocar uno: el formulario de siempre listo (cuentas, productos, nota), el cursor en el monto y "Los últimos que usaste" como atajos.
- `42d` un gasto que se repite con notas distintas (misma cuenta y categoría) también cuenta: propone la nota que más escribes y ofrece las otras.
- `42e` fijar favoritos: salen siempre de primero, con su estrella. `42f` dejar presionado: Fijar arriba, Abrir el formulario, No mostrarlo aquí.

## 43 - El saldo inicial desde un extracto que cuadra (2026-10-29, propuesta)

Solo se ofrece, nunca se hace solo; solo con un extracto que cuadra; cambia una cifra y no escribe ningún movimiento.

- `43a` después de guardar el extracto, la cuenta no dice lo mismo que el banco: cuánto dice cada uno, la diferencia, "Ajustar el saldo inicial" o "Dejarlo así".
- `43b` la pregunta: saldo inicial hoy y nuevo, el saldo que queda, y que no cambia ningún movimiento.
- `43c` ajustado: la tarjeta dice que coinciden, con "Deshacer".
- `43d` un extracto que no cuadra no se usa para ajustar nada, y lo dice.
- `43e` un extracto más viejo leído después: el saldo inicial baja y el saldo de hoy no se mueve.

## 44 - Inicio enseña los primeros pasos (2026-10-29, propuesta)

- `44a` con la primera cuenta creada: la tarjeta "Primeros pasos", 1 de 5, el siguiente paso resaltado.
- `44b` al tocar un paso: para qué sirve y el botón que lleva a hacerlo.
- `44c` los pasos se marcan solos cuando pasan.
- `44d` los cinco hechos: "Ya sabes lo principal" y "Ocultar".
- `44e` la X: se pregunta, y se dice dónde volverlos a ver.

## 45 - Notificaciones del teléfono, sencilla (2026-10-29, propuesta)

Jose: "TIENE QUE SER SUPER SUPER SENCILLO Y CLARO DE ENTENDER". Una línea de estado, tus bancos y un botón para agregar otro; lo demás, a un toque.

- `45a` todo funcionando: "Funcionando · último aviso", Movimientos por revisar, Tus bancos (cada uno dice si lee su app, sus SMS o ambos), "Agregar un banco", "Ajustes de los avisos".
- `45b` un problema: se dice una sola vez arriba, con el único botón que lo arregla.
- `45c` la primera vez: "Elige tus bancos" y "Agregar un banco".
- `45d` "Agregar un banco": primero lo que te ha enviado mensajes con dinero, con "Activar"; un buscador; y "Ver las 31 apps" por si el banco no aparece.
- `45e` ajustes aparte: avisar al instante, leer SMS, avisos de Finance, apps ocultas.

## 46 - Movimientos por revisar, sencilla (2026-10-29, propuesta)

Jose: "es tanta información que el usuario se pierde... FÁCIL Y SENCILLO". Dos niveles: primero de dónde llegaron, luego uno a la vez.

- `46a` la lista de orígenes: cada extracto o banco en una fila, cuántos movimientos trae y, si hace falta, qué falta.
- `46b` un extracto: si cuadra, en una frase que explica qué significa; "Guardar los 15 listos"; primero los que necesitan algo, luego los listos (los demás en "Ver los otros 12"); al final "2 ya los tenías registrados".
- `46c` al elegir la categoría de un comercio que se repite: "¿Les pongo Transporte a todos?" (reemplaza la sección "Movimientos que se repiten").
- `46d` un extracto que no cuadra: se dice una vez, con qué hacer.
- `46e` todo guardado: lo que pasó y, solo entonces, si la cuenta no dice lo mismo que el banco, la pregunta del saldo inicial.

## 47 - Productos e intereses de una cuenta, sencilla (2026-10-29, propuesta)

Jose, con cuatro capturas de Banco Índigo: "confusas o enredadas y con mucha info". Tres pestañas en vez de cuatro: Productos | Movimientos | Intereses (v2: Movimientos se queda, porque Inicio no muestra los traslados entre productos de una cuenta ni lo guardado solo en un producto).

- `47a` Productos: arriba lo que te pagaron este mes y lo que ganas hoy; cada producto con su nombre completo, su saldo y una línea; al final "Agregar un producto".
- `47b` el menú "···": Resumen de intereses, Editar la cuenta, Volver a calcular, Dejar de calcular.
- `47c` Intereses: Pagos y Días juntos, una fila por día con lo de todos los productos.
- `47d` un día abierto: cada producto, lo que ganó, la retención y lo que te llegó; "El banco pagó otra cifra".
- `47e` un banco que paga al mes, con bonificación pendiente: lo que lleva ganado y cuánto falta gastar.
- `47f` una bonificación que no se ganó, dicha claro.
- `47g` un CDT: nada día a día, lo que lleva ganado y su único pago.
- `47h` una cuenta recién agregada: el primer pago llega mañana.
- `47i` sin retención: se dice una vez.
- `47j` lista larga: sin flechas encima de las cifras, un solo botón "Arriba".
- `47k` calculando los intereses de hoy.
- `47l` una cuenta con un solo producto.
- `47m` Movimientos: una lista por día con todo, también los traslados entre productos y lo de "Solo el producto".
- `47n` elegir un producto para ver solo lo suyo.
- `47o` una cuenta con un solo producto: sin filtro.
- `47p` un mes sin movimientos.
- `47q` un mes largo: aparece la búsqueda.

## 48 - Salir de tus deudas: un plan para varias deudas (2026-10-29, propuesta)

Deudas inventadas: Tarjeta Coral 4.200.000 al 28,5 % (le paga 220.000 al mes), Libre inversión 18.000.000 al 22 % (cuota 690.000), Crédito del carro 42.000.000 al 16,5 % (cuota 1.180.000), Crédito de estudio 2.500.000 al 12 % (cuota 150.000). Cifras calculadas mes a mes desde noviembre de 2026.

- `48a` Deudas: una tarjeta lleva al plan, con su resultado en una frase.
- `48b` el plan, "Pagar menos intereses": cuánto pones de más (la app sugiere lo que te sobra), cuándo quedas sin deudas, cuánto te ahorras, cuándo se acaba cada una y el orden.
- `48c` "Cerrar una pronto": la más pequeña primero, y cuánto más de intereses cuesta.
- `48d` el (i): cuál me conviene.
- `48e` cambiar cuánto pones: lo que logra cada valor, lado a lado.
- `48f` tocar una deuda: qué pagarle este mes y el botón para hacerlo.
- `48g` un crédito de vivienda, aparte: sigue con su cuota.
- `48h` una deuda sin tasa: se ordena con la máxima legal y se pide.
- `48i` no te sobra nada: se dice claro y se muestra pagando solo las cuotas.
- `48j` una sola deuda: sin orden que elegir.
- `48k` sin deudas.
- `48l` el asistente lleva al plan.

## 49 - Un Inicio más tranquilo (2026-10-29, propuesta, v2)

Jose: "demasiada info junta que hace perder al usuario". v2 tras su revisión: el gráfico queda como está (son capturas de la app), ninguna cifra se pierde y los botones rápidos no se mueven.

- `49a` una cuenta: Pendientes en una línea; el saldo con Entró · Salió y, en azul, Recibido · Enviado (cada una solo si tiene algo); el ojo, los productos y editar, como hoy.
- `49b` más abajo: la lista de categorías como hoy, y debajo, con su título, Ingresos y Entre tus cuentas.
- `49b2` una tarjeta más abajo: Devoluciones y los pagos a la tarjeta, cada uno con su título.
- `49c` una tarjeta: lo que debes, "Usas el 14 % · te quedan X de Y" en una línea, cuándo pagar, Salió · Recibido.
- `49d` una tarjeta en cada caso: vencida, pasada del cupo, saldo a favor, sin deuda, sin cupo.
- `49e` todas las cuentas: patrimonio, Entró · Salió y lo movido entre tus cuentas.
- `49f` al tocar Pendientes: pagos, topes, metas y recordatorios.
- `49g` qué cambia y qué se queda igual.

## 50 - Cubrir un producto que quedaría en negativo (2026-10-29, propuesta)

Jose: un gasto sale del producto habitual, que suele estar en 0, y luego él pasa a mano el mismo dinero desde un bolsillo. Propuesta: una línea pequeña bajo la cuenta, solo cuando el producto no alcanza. Al guardar se escriben las mismas dos cosas que él hace a mano: el gasto y el paso entre productos. No se guarda nada nuevo.

- `50a` el monto pasa lo que tiene el producto: "Cuenta principal queda en −$ 20.000 · Cubrir con Bolsillo Viajes", apagado.
- `50b` encendido: qué se va a pasar al guardar.
- `50c` el producto tenía algo: solo se pasa lo que falta.
- `50d` al tocar el bolsillo: con cuál cubrir (solo los que alcanzan; primero de donde sueles pasar) y "Cubrir siempre en esta cuenta".
- `50e` por costumbre ya sale encendido.
- `50f` ningún producto alcanza: solo lo dice.
- `50g` una transferencia (pagar la tarjeta) funciona igual.
- `50h` ya guardado: el gasto con una línea "Cubierto con Bolsillo Viajes".

## 51 - Puedes gastar hoy, desde lo que recibes (2026-10-31, propuesta)

Jose: la app decía que se podían gastar 230 millones en un mes mientras una meta de 500 millones seguía abierta. Propuesta: la cifra sale de lo que la persona recibe en un mes normal (promedio de los 3 meses completos anteriores), menos un porcentaje para ahorrar (20 % por defecto), menos lo ya gastado, menos los pagos fijos y cuotas que faltan. Los ahorros acumulados no cuentan. Un solo ajuste nuevo, sin campos en las categorías.

- `51a` Inicio: la misma fila, "Para cada día, hasta el 31 de octubre".
- `51b` al tocarla: cómo se calcula, en cinco líneas, y que los ahorros no se cuentan.
- `51c` una meta con fecha pide más que el 20 %: se separa lo que pide la meta.
- `51d` ya se gastó más de lo que alcanza: en rojo, con cuánto.
- `51e` sin ingresos registrados: lo dice y ofrece registrar uno.
- `51f` el ajuste "Cuánto ahorrar cada mes" (10, 20, 30 % u otro).
- `51g` dónde vive: Más → Preferencias.

## 52 - ¿Me alcanza? para una compra grande (2026-10-31, propuesta)

Jose: con 230 millones libres y una meta de 500 millones abierta, la app no puede decir "sí" a un apartamento de 230 millones. Propuesta: una compra que cabe en el mes se responde con el mes (como en 51); una más grande se mira con los ahorros, pero nunca con todos: se dejan un colchón de 6 meses de gastos (cero si el fondo de emergencia ya lo cubre) y la mitad de lo que queda para las metas en curso.

- `52a` unos tenis: cabe en el mes.
- `52b` un viaje de 8 millones: te alcanza con tus ahorros.
- `52c` cómo se calcula lo que puedes usar para una compra grande.
- `52d` el mismo cálculo sin fondo de emergencia: el colchón se separa aquí.
- `52e` un carro de 90 millones: te alcanza, pero se lleva el 85 %.
- `52f` un apartamento de 230 millones: no te alcanza todavía, cuánto falta y "Crear una meta".
- `52g` qué cambia y qué se queda igual.

## 53 - El aviso de «Guardado» (2026-11-01, propuesta)

Jose: después de guardar un movimiento, un aviso arriba, encima de todo, con una barra que se acaba; sirve de seguro para corregirlo o borrarlo si fue un error. El identificador es la billetera del ícono de la app, un poco más grande que el aviso, con sus tarjetas saliendo por encima del borde.

- `53a` un gasto guardado, sobre Inicio: qué se guardó, el valor, "Deshacer" y la barra verde.
- `53b` un ingreso.
- `53c` una transferencia, en el azul de las transferencias.
- `53d` con el dedo encima, la barra se detiene; al soltar se abre ese movimiento en el formulario de siempre.
- `53e` después de "Deshacer": el gasto se borró, con "Recuperar" unos segundos. **Descartado** por Jose (2026-11-01): Deshacer quita el movimiento y el aviso se cierra, sin un segundo aviso.
- `53f` cómo funciona, en cuatro líneas.

## 54 - Puedes gastar hoy en una sola cuenta (2026-11-01, propuesta)

Jose: con una cuenta elegida arriba, "Puedes gastar hoy" mostraba la cifra de todas las cuentas. Propuesta: Todas las cuentas queda igual (51); con una sola cuenta, la cifra sale de esa cuenta.

- `54a` y `54b` una cuenta de nómina: lo que le entra cada mes, menos el 20 % de sus ingresos, lo que ya salió de ella y los pagos que sueles hacer desde ella.
- `54c` y `54d` una billetera que se llena con transferencias y tiene poco: nunca más de lo que tiene hoy.
- `54e` una cuenta de ahorro a la que no le entra dinero cada mes: no da cifra por día, dice cuánto tiene. **Cambiado** por Jose (2026-11-01): una cuenta que solo recibe transferencias también se gasta; su cifra sale de su saldo, menos lo de sus metas y sus pagos (así se construyó, también para la billetera de `54c`).
- `54f` y `54g` una tarjeta: lo que sueles gastar con ella al mes, menos lo gastado; el cupo no cuenta como dinero tuyo.
- `54h` qué cambia, por tipo de cuenta.

## 55 - Preguntas de seguimiento en el asistente (2026-11-06, construido el mismo día)

Lo que la persona no dice se toma de su pregunta anterior, y cada respuesta a un seguimiento dice en una línea la pregunta completa que se entendió ("Entendí: ...", con "Cambiar"). Sin IA.

- `55a` cambia el periodo ("¿y el mes pasado?"). `55b` cambia la categoría ("¿y en mercado?") y suma dos ("¿y los dos juntos?"). `55c` cambia la cuenta ("¿y en Ahorro Verde?", "¿y en total?").
- `55d` "¿por qué?" después de "¿Cómo voy?". `55e` registrar seguido ("y 12 mil en la panadería" con la cuenta y el día del anterior; "con la Coral" cambia solo el que aún no se guarda).
- `55f` "Cambiar": cada pieza dice si vino de la pregunta anterior o se dijo ahora, y "preguntar de cero". `55g` un seguimiento que no se puede ubicar pregunta con cuál sigue.
- Construido con dos diferencias: las piezas de `55f` no se cambian una por una ("Escribir la pregunta completa" pone la pregunta en la caja), y la elección de `55g` no se recuerda.

## 56 - Lo de arriba de Inicio en un solo bloque que se pliega (2026-11-09, propuesta)

Pendientes, el saldo con su barra y cifras, y "Puedes gastar hoy" ocupan casi la mitad de la pantalla antes del gráfico.

- `56a` hoy, para comparar.
- Opción A (recomendada): una sola tarjeta plegada. `56b` la cifra y una línea con lo pendiente; `56c` abierta en su sitio, con todo lo de hoy; `56d` en rojo cuando algo está vencido; `56e` sin pendientes.
- Opción B: `56f` la cifra en el encabezado y una fila de chips; `56g` un chip abre lo mismo que su bloque de hoy.
- Opción C: `56h` igual que hoy, se reduce a una línea al bajar por la lista.
- `56i` las tres medidas: cuánto de la pantalla queda para el gráfico.

## 57 - Bancos que la app encuentra sola (2026-11-11, construido)

- `57a` el aviso del teléfono la primera vez que una app de banco que nadie activó dice que se movió dinero: "Desde ahora Finance lee sus avisos", con "No es mi banco".
- `57c` al revisar ese movimiento, el formulario pregunta una vez "¿A qué cuenta llegan los avisos de {banco}?".
- `57d` Notificaciones del teléfono: "Encontramos N bancos nuevos" hasta "Entendido", y "Nuevo" en cada uno.
- `57e` la página del banco: desde cuándo se lee y "No es mi banco".
- `57g` Inicio invita a permitir leer los avisos cuando falta ese permiso.
- Descartados por Jose, por simplicidad: preguntar antes de leer (57b) y un ajuste para elegir (57f).
| `58a`–`58l` | **The phone held sideways, a proposal for Jose's word** (2026-11-18, after a video of Lukas turning his phone; nothing built). Drawn at 915 × 412 with a note under each screen. The floating bar becomes a rail on the left (height is what is short sideways), and each screen spreads into columns: Inicio (balance and attention, the donut, the movements), a movement opening beside the list in the same form, typing the amount with the keyboard up, the Reporte as a dashboard, Cuentas with the account tapped on the right, Deudas with its plan, an account's products with interest by month, Por revisar answered row by row beside the list, the assistant with its answer in large, Bolsa de valores with the return chart large, Más in four columns, the "+" in two columns |

## 59 - Un widget en la pantalla de inicio del celular (2026-11-25, opción A construida el mismo día)

Un cuadrito de Finance entre los íconos del celular: dice "Hoy puedes gastar" sin abrir la app, y sus botones abren el formulario de siempre. Nada se guarda desde el widget.

- `59a` Opción A (recomendada): mediano, la cifra y tres botones (Gasto, Ingreso, el asistente) y el ojo.
- `59b` Opción B: pequeño, la cifra y un botón de gasto.
- `59c` Opción C: grande, además el próximo pago y los dos últimos movimientos.
- `59d` con los montos ocultos. `59e` cuando el mes ya no alcanza, en rojo.
- `59f` cómo se pone: la lista de widgets de Android.

## 60 - Cómo un iPhone conecta sus bancos, rediseñado (2026-11-26, propuesta para Jose)

La pantalla "Notificaciones del teléfono" en iPhone, después de ver su primera foto en el simulador: menos espacio vacío, menos texto, y cada paso con un dibujo de lo que se ve en la app Atajos (bocetos propios, sin imágenes de Apple).

- `60a` Opción A (recomendada): arriba una línea y el camino en tres íconos (SMS o Apple Pay → Atajos → Por revisar); dos tarjetas, cada una con su estado y "Configurar paso a paso".
- `60b`-`60e` la guía paso a paso, un paso por pantalla con su dibujo: Automatización, Mensaje, el número del banco y "Ejecutar inmediatamente", la acción de Finance.
- `60f` al terminar: qué va a pasar y "Configurar otro banco".
- `60g` cuando ya llegó un mensaje: la tarjeta dice "Funcionando" y la hora del último.
- `60h` Opción B: todos los pasos en la misma pantalla, numerados con un dibujo pequeño al lado, SMS y Apple Pay en dos pestañas.

## 61 - El 4x1000 en las cuentas de ahorro (2026-12-02, construido el mismo día)

Cada cuenta de ahorros en pesos dice cómo le cobra el banco el 4x1000 (Cobra, Depósito de bajo monto hasta 65 UVT al mes, Marcada como exenta hasta 350 UVT al mes, No cobra). Solo una cuenta puede estar marcada. Al guardar un gasto, el 4x1000 queda como un movimiento aparte, unido a él, con sus centavos. Si la cuenta es exenta y sigue dentro de su tope, no se muestra nada.

- `61a` la cuenta marcada: la fila "4x1000" y cuánto del tope lleva el mes. `61b` una cuenta de antes, "Sin configurar": no se cobra nada hasta elegir.
- `61c` la hoja con las cuatro opciones. `61d` marcar una segunda: la app pregunta y desmarca la anterior.
- `61e` gasto en una cuenta que cobra: una línea con su interruptor encendido. `61f` cuenta exenta dentro del tope: nada. `61g` el gasto que pasa el tope: solo entonces aparece, con lo que sobra.
- `61h` tocar la línea: cómo se calcula, la categoría por defecto y "Registrar el 4x1000 siempre".
- `61i` transferencia a otro banco o pago de tarjeta: cobra; entre cuentas del mismo banco no aparece.
- `61j` guardado: el 4x1000 debajo de su gasto. `61k` borrar el gasto borra su 4x1000.

/**
 * The words of the 4x1000 (Jose, 2026-12-02, mockups 61a-61k): how an
 * account is charged, the line of the movement form and its sheet. Spread
 * into both dictionaries like `translations-ui.ts`. Written by
 * `.claude/skills/app-copy`.
 */

export const GMF_ES = {
  'gmf.label': '4x1000',
  'gmf.tax': 'Impuesto 4x1000',
  'gmf.kind.unset': 'Sin configurar',
  'gmf.kind.taxed': 'Cobra 4x1000',
  'gmf.kind.low': 'Depósito de bajo monto',
  'gmf.kind.exempt': 'Marcada como exenta',
  'gmf.kind.none': 'No cobra 4x1000',
  'gmf.line.unset': 'Elige cómo te cobra el banco. Mientras tanto, la app no registra el 4x1000 de esta cuenta',
  'gmf.line.taxed': 'Cada gasto o retiro paga $\u00a04 por cada $\u00a01.000',
  'gmf.line.none': 'Los gastos de esta cuenta no pagan 4x1000',
  'gmf.line.used': 'Este mes llevas {used} de {range} sin 4x1000',
  'gmf.line.range': 'Sin 4x1000 hasta {range} al mes',
  'gmf.sheet.title': '¿Cómo te cobra el 4x1000 esta cuenta?',
  'gmf.opt.taxed': 'Cada gasto o retiro paga $\u00a04 por cada $\u00a01.000',
  'gmf.opt.low': 'Las cuentas digitales simplificadas. Sin 4x1000 hasta {range} al mes',
  'gmf.opt.exempt': 'Sin 4x1000 hasta {range} al mes. Solo puedes tener una cuenta marcada',
  'gmf.opt.none': 'Por ejemplo, una cuenta en otro país',
  'gmf.sheet.note': 'Los topes salen de la UVT de cada año (350 y 65 UVT). Revisa en tu banco cuál de estas opciones tiene tu cuenta. Desde 2027, el dinero que pasas a otra de tus cuentas en pesos no paga 4x1000, aunque esté en otro banco.',
  'gmf.mark.title': '¿Marcar {account} como exenta?',
  'gmf.mark.body': '{other} ya está marcada como exenta, y solo puede haber una cuenta marcada. Si marcas {account}, {other} pasa a cobrar 4x1000. Haz el mismo cambio en tus bancos: la app no lo hace por ti.',
  'gmf.mark.confirm': 'Marcar {account}',
  'gmf.thisAccount': 'esta cuenta',

  'gmf.charge': 'Se cobran {amount}',
  'gmf.charge.apart': 'Queda como un movimiento aparte',
  'gmf.charge.receipt': 'Lo cobró el banco, según el recibo',
  'gmf.info.receiptCharge': '4x1000 que dice el recibo',
  'gmf.info.receipt': 'El recibo trae el 4x1000 aparte. Se guarda con el valor exacto que cobró el banco, y el gasto queda sin él.',
  'gmf.charge.over': 'Pasas tu tope exento del mes por {amount}',
  'gmf.charge.off': 'No se registra en este movimiento',
  'gmf.info': 'Cómo se calcula el 4x1000',
  'gmf.info.range': 'Sin 4x1000 este mes, hasta',
  'gmf.info.used': 'Ya usaste',
  'gmf.info.amount': 'Este movimiento',
  'gmf.info.taxable': 'Paga 4x1000 sobre',
  'gmf.info.charge': '4x1000 (0,4 %)',
  'gmf.info.category': 'Se registra en la categoría',
  'gmf.info.always': 'Registrar el 4x1000 siempre',
  'gmf.info.always.hint': 'Apagado, cada movimiento empieza sin cobrarlo y lo enciendes cuando quieras',
  'gmf.info.switch': 'El interruptor del formulario solo cambia este movimiento.',
  'gmf.info.pickCategory': 'Categoría del 4x1000',
  'gmf.note': '4x1000 de {note}',
  'gmf.noteBare': '4x1000',
  'gmf.delete.also': 'También se borra su 4x1000 de {amount}.',
} as const;

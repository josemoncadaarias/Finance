/**
 * Formulario 210, as a screen: every section, every box, in the order of the
 * spreadsheet it replaces.
 *
 * This is the Spanish of the tax module, and the source every other language
 * is laid over: `tax-form.en.ts` holds the English, matched row by row, and
 * `tax-words.ts` picks one. Spanish is what the DIAN's form speaks, so nothing
 * here is ever reworded to suit a translation.
 *
 * In English the DIAN's own terms are not translated away. A row that lands in
 * a box of the form keeps its Spanish label - the words printed beside that
 * casilla - with an English `gloss` beside it: an English "non-constitutive
 * income" on its own would be a phrase nobody could find on the form.
 * Everything this app wrote in its own voice is simply English.
 *
 * The screen renders this and nothing else, so a line added to the form next
 * year is a line added here - and, the tests insist, in `tax-form.en.ts`.
 * Each row says whether the person types it or the simulation works it out,
 * and which box of the form it lands in.
 */

import { DEPENDENTS_INSIDE_CAP_REFORM, REFORM_FROM_YEAR, underReform } from './law';
import type { EmploymentKind, TaxInputs, TaxResult } from './types';

export type FieldFormat = 'money' | 'percent' | 'uvt' | 'count';

type NumericKeys<T> = {
  [K in keyof T]-?: T[K] extends number | undefined ? K : never;
}[keyof T];

export type InputKey = Exclude<NumericKeys<TaxInputs>, 'year' | 'formRevision'>;
export type ResultKey = NumericKeys<TaxResult>;

export type SpecialRow =
  | 'references'
  | 'inflationReference'
  | 'inflationaryMode'
  | 'employment'
  | 'salaryPrefill'
  | 'yieldsPrefill'
  /** "Traer el 4x1000 de {year}" (2026-12-30). */
  | 'gmfPrefill'
  | 'rateTable'
  | 'monthlySalary'
  | 'monthlyWithholding'
  /** Each month's payslip as it reaches the account (`payslipOf`). */
  | 'payslipMonths'
  | 'extraWithholding'
  | 'previousEmployment'
  | 'reformSwitch'
  | 'sources';

/**
 * When a row belongs on the form at all.
 *
 * Casilla 59 is asked two ways - worked out from the yields, or typed as the
 * certificate states it - and the rows of the way not chosen are not "greyed
 * out", they are simply not part of the form that person is filling in. The
 * spreadsheet leaves them out for the same reason.
 */
export type RowWhen =
  | 'inflationary.worked' | 'inflationary.typed' | 'employee' | 'ordinary'
  /** Cesantías arrive this year: an ordinary salary LAST year. */
  | 'severance'
  /** Under the 2027 reform; on the sheet, any year that has its switch. */
  | 'reform'
  /** As 'reform', and only while the reform counts dependents inside the cap. */
  | 'dependentsInside';

/** The words for what reaches the person a month, by the kind of salary. */
export function inHandHint(
  inputs: Pick<TaxInputs, 'employment' | 'previousEmployment'>,
  text: Pick<TaxText, 'inHandOrdinarySeverance' | 'inHandOrdinary' | 'inHandIntegralSeverance'
    | 'inHandIntegral' | 'inHandIndependentSeverance' | 'inHandIndependent'>,
): string {
  const severance = (inputs.previousEmployment ?? inputs.employment) === 'ordinary';
  if (inputs.employment === 'ordinary') return severance ? text.inHandOrdinarySeverance : text.inHandOrdinary;
  if (inputs.employment === 'integral') return severance ? text.inHandIntegralSeverance : text.inHandIntegral;
  return severance ? text.inHandIndependentSeverance : text.inHandIndependent;
}

/**
 * The words under "% aporte a salud": the flat rate of each kind of work, or,
 * under the 2027 reform, the steps of the IBC in minimum wages for this kind
 * of work (`healthStepsOf`). `sheet` is the spreadsheet, which carries the
 * reform's switch, so from 2027 it always explains the steps.
 */
export function healthHint(
  inputs: Pick<TaxInputs, 'employment' | 'year' | 'reform'>,
  text: Pick<TaxText, 'healthFlat' | 'healthEmployeeReform' | 'healthIndependentReform'>,
  sheet = false,
): string {
  const reform = sheet ? inputs.year >= REFORM_FROM_YEAR : underReform(inputs);
  if (!reform) return text.healthFlat;
  return inputs.employment === 'independent' ? text.healthIndependentReform : text.healthEmployeeReform;
}

/**
 * `gloss` is only ever set by a translation: what the Spanish label of a box
 * means, shown beside it in the reader's language. Spanish rows have none.
 */
export type FormRow =
  | {
      kind: 'input'; key: InputKey; label: string; gloss?: string; box?: string; hint?: string;
      format: FieldFormat; when?: RowWhen;
    }
  | {
      kind: 'computed'; key: ResultKey; label: string; gloss?: string; box?: string; hint?: string;
      format: Exclude<FieldFormat, 'count'>; total?: boolean; when?: RowWhen;
    }
  | { kind: 'note'; text: string; when?: RowWhen }
  | { kind: 'special'; which: SpecialRow; when?: RowWhen };

/**
 * Whether a row belongs on the form these inputs describe. `sheet` is the
 * spreadsheet, which carries the reform's switch and so every row that
 * switch can bring.
 */
export function rowApplies(
  when: RowWhen | undefined,
  inputs: Pick<TaxInputs, 'capitalNonTaxableTyped' | 'employment' | 'year' | 'reform' | 'previousEmployment'>,
  sheet = false,
): boolean {
  if (!when) return true;
  // Only an employee's pay is split into salary and non-salary payments.
  if (when === 'employee') return inputs.employment !== 'independent';
  // The prima: an integral salary already holds it.
  if (when === 'ordinary') return inputs.employment === 'ordinary';
  // The cesantías received this year are last year's (art. 27 E.T.).
  if (when === 'severance') return (inputs.previousEmployment ?? inputs.employment) === 'ordinary';
  if (when === 'reform') return sheet ? inputs.year >= REFORM_FROM_YEAR : underReform(inputs);
  if (when === 'dependentsInside') {
    return DEPENDENTS_INSIDE_CAP_REFORM && (sheet ? inputs.year >= REFORM_FROM_YEAR : underReform(inputs));
  }
  const typed = inputs.capitalNonTaxableTyped === true;
  return when === 'inflationary.typed' ? typed : !typed;
}

export interface FormSection {
  id: string;
  title: string;
  /** What a section named after the DIAN's form means, set only by a translation. */
  titleGloss?: string;
  subtitle?: string;
  /** Folded when the screen opens. Only for what is rarely touched. */
  collapsed?: boolean;
  rows: FormRow[];
}

export const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/** What each kind of work means, said the way a person would ask it. */
export type EmploymentWords = Record<EmploymentKind, { title: string; detail: string }>;

export const EMPLOYMENT_TEXT: EmploymentWords = {
  ordinary: {
    title: 'Salario ordinario',
    detail: 'Cotizas sobre todo tu salario. Tú pagas 4% de salud y 4% de pensión; tu empleador paga el resto.',
  },
  integral: {
    title: 'Salario integral',
    detail: 'Desde 13 salarios mínimos. Cotizas sobre el 70% del salario (Ley 344 de 1996, art. 18). Tú pagas 4% y 4%.',
  },
  independent: {
    title: 'Independiente',
    detail: 'Por contrato o prestación de servicios. Cotizas sobre el 40% de lo que facturas (Ley 1955 de 2019, art. 244) y pagas todo: 12,5% de salud y 16% de pensión.',
  },
};

/**
 * What the tax rules on this screen were looked up in.
 *
 * Shown in "Notas y supuestos" so it is plain that no figure or box here is a
 * guess: each came from a place anyone can open and check.
 */
export const TAX_SOURCES: readonly TaxSource[] = [
  { label: 'DIAN - Formulario 210, año gravable 2025', url: 'https://www.dian.gov.co/atencionciudadano/formulariosinstructivos/Formularios/2025/Formulario_210_2025.pdf' },
  { label: 'Siempre al Día - Ingresos en el formulario 210: casillas y cédulas', url: 'https://siemprealdia.co/colombia/impuestos/ingresos-en-el-formulario-210/' },
  { label: 'Actualícese - Quiénes usan las casillas 43 a 57 del formulario 210', url: 'https://actualicese.com/que-personas-naturales-deberan-utilizar-las-casillas-43-a-57-del-formulario-210/' },
  { label: 'CONCP - Rentas no laborales en el formulario 210', url: 'https://concp.co/rentas-no-laborales-en-el-formulario-210/' },
  { label: 'Siempre al Día - Componente inflacionario en la declaración de renta', url: 'https://siemprealdia.co/colombia/impuestos/componente-inflacionario-en-la-declaracion-de-renta/' },
  { label: 'INCP - IPC anual de 6,24% en agosto de 2026 (DANE)', url: 'https://incp.org.co/publicaciones/infoincp-publicaciones/informacion-para-empresas/2026/09/dane-reporto-variacion-anual-del-ipc-de-624-en-agosto-de-2026/' },
  { label: 'La República - DTF', url: 'https://www.larepublica.co/indicadores-economicos/bancos/dtf' },
  { label: 'Holland & Knight - Salario mínimo y auxilio de transporte 2026', url: 'https://www.hklaw.com/en/insights/publications/2025/12/colombia-decreta-aumento-del-salario-minimo-y-auxilio-de-transporte' },
  { label: 'Alegra - Salario mínimo en Colombia 2026', url: 'https://blog.alegra.com/colombia/salario-minimo-en-colombia-2026/' },
  { label: 'Ámbito Jurídico - Auxilio de transporte 2026', url: 'https://www.ambitojuridico.com/noticias/laboral/249095-valor-del-auxilio-de-transporte-para-el-2026-aumenta-245-respecto-al-2025' },
  { label: 'El Tiempo - UVT 2027 de $55.673 (Resolución DIAN 000045 de 2026)', url: 'https://www.eltiempo.com/economia/finanzas-personales/dian-fijo-la-uvt-para-2027-en-55-673-asi-quedan-los-topes-del-4x1-000-las-sanciones-y-la-declaracion-de-renta-3612599' },
  { label: 'Portafolio - Salario mínimo y auxilio de transporte 2027 (Decretos 1985 y 1986 de 2026)', url: 'https://www.portafolio.co/economia/gobierno/gobierno-de-la-espriella-expidio-los-decretos-que-fijan-el-salario-minimo-y-el-auxilio-de-transporte-para-508943' },
  { label: 'Actualícese - Sanción de la Ley 2646 de 2026', url: 'https://actualicese.com/presidente-abelardo-de-la-espriella-sanciono-la-ley-2646-de-2026-la-reforma-tributaria-y-de-ajuste-fiscal/' },
];

export const TAX_TEXT = {
  title: 'Simulador de renta',
  legendTyped: 'Casilla que escribes',
  legendComputed: 'Casilla que se calcula sola',
  box: 'Csl.',

  toPay: 'Saldo a pagar',
  inFavour: 'Saldo a favor',
  settled: 'Ni pagas ni te devuelven',
  savePerMonth: 'Aparta {amount} cada mes para no tener sorpresas',
  taxLine: 'Impuesto {tax} · retenciones {withheld}',
  leftTitle: 'Te queda para gastar cada mes',
  // What "Lo que te llega al mes" holds, by the kind of salary: the prima
  // only with an ordinary salary, the cesantías' interest only when last
  // year's salary was ordinary (`inHandHint`).
  inHandOrdinarySeverance: 'Tu salario, la prima y los intereses de las cesantías, en promedio al mes. No cuenta las cesantías, porque van al fondo y no a tu cuenta.',
  inHandOrdinary: 'Tu salario y la prima, en promedio al mes.',
  inHandIntegralSeverance: 'Tu salario integral, que ya trae la prima, y los intereses de las cesantías del año anterior, en promedio al mes. No cuenta las cesantías, porque van al fondo y no a tu cuenta.',
  inHandIntegral: 'Tu salario integral, que ya trae la prima y las cesantías, en promedio al mes.',
  inHandIndependentSeverance: 'Lo que facturas por tu trabajo y los intereses de las cesantías del año anterior, en promedio al mes. No cuenta las cesantías, porque van al fondo y no a tu cuenta.',
  inHandIndependent: 'Lo que facturas por tu trabajo, en promedio al mes.',
  // The hint of "% aporte a salud" (`healthHint`): the flat rule before the
  // 2027 reform, its steps under it (law.ts HEALTH_EMPLOYEE_REFORM and
  // HEALTH_INDEPENDENT_REFORM).
  healthFlat: '4% como empleado, 12,5% como independiente.',
  healthEmployeeReform: 'Con la reforma de 2027, el porcentaje depende de cuántos salarios mínimos es tu IBC: 4% hasta 3 salarios mínimos, 4,5% hasta 4, 5,5% hasta 10, 6% hasta 20 y 6,5% por encima de 20. El porcentaje de tu tramo se aplica a todo tu IBC. Sin la reforma, es el 4%.',
  healthIndependentReform: 'Con la reforma de 2027, el porcentaje depende de cuántos salarios mínimos es tu IBC: 12,5% hasta 3 salarios mínimos, 13% hasta 4, 13,5% hasta 10 y 14% por encima de 10. El porcentaje de tu tramo se aplica a todo tu IBC. Sin la reforma, es el 12,5%.',
  leftLine: 'Ya sin impuestos, aportes, pólizas ni lo que apartas para la renta',
  leftSee: 'Ver cómo se calcula',
  leftSplit: 'De tu salario {payroll} · de otros ingresos {other}',
  // What reaches the account on a payslip (`payslipOf`), before the yearly
  // average (Jose, 2026-12-24). The prima comes only in June and December,
  // the cesantías' interest only in January.
  payslipTitle: 'Te llega en la colilla de un mes normal',
  payslipCount: 'Así es tu pago en {count} meses del año',
  payslipCountOne: 'Así es tu pago en 1 mes del año',
  payslipJune: 'En junio, con la prima',
  payslipDecember: 'En diciembre, con la prima',
  payslipPrimaBoth: 'En junio y en diciembre, con la prima',
  payslipInterest: 'En enero, con los intereses de las cesantías',
  payslipAverage: 'Para gastar, en promedio al mes',
  // What is left free in each month once the person's own payments come off
  // its payslip (`freeOfMonth`, Jose, 2026-12-24).
  payslipFree: 'Te queda libre ese mes',
  payslipFreeShort: 'Libre',
  payslipFreeHint: 'Lo que te llega en la colilla de ese mes, más lo que te suman tus otros ingresos, menos tus aportes voluntarios propios, tus intereses de vivienda o ICETEX y lo que apartas para pagar la renta. Esos pagos se reparten por igual en los 12 meses.',
  payslipOtherIn: 'Más tus otros ingresos del mes',
  payslipVoluntaryOwn: 'Menos aportes voluntarios propios',
  payslipHousing: 'Menos intereses de vivienda o ICETEX',
  payslipSave: 'Menos lo que apartas para la renta',
  sheetPayslipFree: 'Libre ese mes',
  payslipSee: 'Ver mes a mes y cómo se calcula',
  payslipListTitle: 'Tu colilla, mes a mes',
  payslipListHint: 'Lo que te llega a la cuenta cada mes con tu salario, tal cual, y lo que te queda libre ese mes. Toca un mes para ver qué te pagan, qué te descuentan y qué pagas por tu cuenta.',
  payslipListWhy: 'La app calcula cada colilla con tu salario de ese mes, sus aportes y su retención en la fuente. La prima llega en junio y en diciembre, cada vez la mitad. Los intereses de las cesantías llegan en enero. Las cesantías no aparecen porque van al fondo y no a tu cuenta. Los otros ingresos laborales, los aportes voluntarios por nómina y la medicina prepagada se reparten por igual en los meses trabajados. Si tu empresa no te descuenta la medicina prepagada en la nómina, tu colilla trae más dinero que esta.',
  payslipSalary: 'Salario',
  payslipPrima: 'Prima',
  payslipInterestPart: 'Intereses de cesantías',
  payslipOther: 'Otros ingresos laborales',
  payslipContributions: 'Menos salud, pensión y solidaridad',
  payslipWithheld: 'Menos retención en la fuente',
  payslipVoluntary: 'Menos aportes voluntarios por nómina',
  payslipHealth: 'Menos medicina prepagada y pólizas',
  payslipNet: 'Te llega a la cuenta',
  payslipNotWorked: 'Mes sin trabajar',
  payslipWithPrima: 'Con prima',
  payslipWithInterest: 'Con intereses de cesantías',
  sheetPayslipHead: 'Tu colilla, mes a mes',
  sheetPayslipHint: 'Lo que te llega a la cuenta cada mes: salario, prima (junio y diciembre), intereses de cesantías (enero) y otros ingresos laborales repartidos, menos aportes, retención, aportes voluntarios por nómina y medicina prepagada repartidos. En la última columna, lo que te queda libre ese mes: más tus otros ingresos, menos tus aportes voluntarios propios, tus intereses de vivienda o ICETEX y lo que apartas para la renta, del resumen de abajo.',
  sheetPayslipMonth: 'Colilla de {month}',
  sheetPayslipGross: 'Te pagan',
  sheetPayslipContributions: 'Aportes',
  sheetPayslipWithheld: 'Retención',
  sheetPayslipOthers: 'Otros descuentos',

  saving: 'Guardando…',
  saved: 'Guardado',
  previousYear: 'Año anterior',
  nextYear: 'Año siguiente',
  yearLabel: 'Año gravable {year}',

  reformTitle: 'Reforma de 2027 (Ley 2646 de 2026)',
  reformOn: 'Este año se calcula con los cambios que vienen: nueva tabla de tarifas, topes más bajos, menos deducción por dependientes y salud por escalas. Ya es ley: el presidente la sancionó el 24 de diciembre de 2026.',
  reformOff: 'Este año se calcula con las normas vigentes hoy, sin la reforma.',
  reformSwitch: 'Calcular con la reforma',
  reformDetail: 'Qué cambia con la reforma de 2027:\n• Tabla de tarifas (art. 241 E.T.): un tramo nuevo del 9 % entre 720 y 1.090 UVT. Desde 1.090 UVT siguen las tarifas de hoy, con las sumas fijas de la nueva ley.\n• Renta exenta del 25 %: tope de 630 UVT al año, antes 790.\n• Límite global de rentas exentas y deducciones: 1.180 UVT al año, antes 1.340.\n• Deducción por dependiente: 40 UVT por cada uno, hasta 4, antes 72. Sigue por fuera del límite global, como hoy. La del 10 % (art. 387) no cambia.\n• Salud de un empleado, según el IBC en salarios mínimos: 4 % hasta 3, 4,5 % hasta 4, 5,5 % hasta 10, 6 % hasta 20 y 6,5 % por encima. Independiente: del 12,5 % al 14 %.\n• Retención en la fuente de cada mes: se retiene desde 65 UVT, con el 9 % hasta 95 UVT y una tabla nueva por encima. Los topes de cada mes siguen siendo los de hoy.\n\nDe dónde sale: Ley 2646 de 2026, Ley de Rescate Económico (proyecto de ley 477 de 2026 Cámara, 328 de 2026 Senado). El Congreso aprobó el texto conciliado el 21 de diciembre de 2026 (Gaceta del Congreso 2042) y el presidente lo sancionó el 24 de diciembre de 2026 como Ley 2646 de 2026. Apaga el interruptor para ver el año con las normas de hoy.\n\nCon o sin la reforma: desde el 1 de abril de 2027 el Fondo de Solidaridad Pensional va del 1,5 % al 3 % (Ley 2381 de 2024, que ya es ley; Sentencia C-264 de 2026; la Corte Constitucional mantuvo esa fecha el 15 de diciembre de 2026).',

  uvtMissing: 'Falta la UVT de {year}. Sin ella ningún tope se puede calcular: escríbela en Parámetros del año.',

  referencesIntro: 'De dónde salen los parámetros de este año. Si alguno aún no es oficial, se usa la mejor referencia disponible en vez de dejarlo en cero.',
  standingOfficial: 'Oficial',
  standingReference: 'Referencia {year}',
  standingEstimate: 'Estimado',
  standingPending: 'Falta publicar',
  standingLater: 'De {year}, posterior',
  laterWarning: 'De este año falta {what}, y se está usando la de un año posterior, que no le corresponde. Escríbela a mano abajo si la conoces.',
  refUvt: 'UVT',
  refMinimumWage: 'Salario mínimo, sin auxilio de transporte',
  refInflationary: 'Componente inflacionario',
  inflationaryModeTitle: 'Cómo sale la casilla 59',
  inflationaryModeWorked: 'Calcularlo',
  inflationaryModeTyped: 'Escribirlo',
  inflationaryModeWorkedHint: 'La app lo calcula: la parte de la casilla 58 que son rendimientos financieros, por el porcentaje del año.',
  inflationaryModeTypedHint: 'Escribes la cifra que ya conoces, por ejemplo la del certificado del banco.',
  sheetInflationaryMode: 'Casilla 59',

  salaryButton: 'Traer lo registrado como salario en {year}',
  salaryHint: 'Tú registras lo que te llega a la cuenta, que es el neto. Aquí va el bruto: úsalo solo como punto de partida y corrígelo.',
  salarySheetTitle: '¿En qué categoría registras tu salario?',
  salaryEmpty: 'No hay ingresos registrados en {year}.',
  salaryUsed: 'Se tomaron {total} de "{category}" repartidos en {months} meses. Es el NETO: cámbialo por el salario bruto de tu contrato.',

  yieldsButton: 'Traer rendimientos y cashback de {year}',
  yieldsHint: 'Los rendimientos y el cashback van aquí, en rentas de capital, no en ganancias ocasionales. Lo que trae la app es aproximado: usa el certificado de cada banco. Las cuentas de inversión no se traen: suma a mano lo que el fondo certifique que hiciste efectivo en el año, y vuelve a sumarlo si traes los rendimientos otra vez.',
  yieldsUndo: 'Deshacer',
  yieldsNone: 'No hay rendimientos ni cashback registrados en {year}.',
  yieldsUsed: 'Se tomaron {gross} de rendimientos brutos calculados ({days} días), {estimated} estimados para los días antes de que la app los calculara, {cashback} de cashback y {withheld} de retención. Aproximado: compáralo con los certificados de los bancos.',
  yieldsFromBank: '{amount} de eso son los {months} meses que escribiste de los extractos del banco, con su retención.',
  yieldsFromBankOne: '{amount} de eso es el mes que escribiste del extracto del banco, con su retención.',
  gmfButton: 'Traer el 4x1000 de {year}',
  gmfHint: 'Suma el 4x1000 de tus movimientos del año: los que la app calculó y los que registraste con la categoría del 4x1000. No incluye las cuentas que marcaste como de otra persona. Compáralo con el certificado de cada banco: si un banco te cobró un 4x1000 que no registraste, súmalo a mano.',
  gmfUsed: 'Se tomaron {amount} de 4x1000 de {accounts} cuentas tuyas. Compáralo con los certificados de los bancos.',
  gmfNone: 'No hay 4x1000 registrado en tus cuentas en {year}.',
  yieldsInvestments: 'No incluye tus cuentas de inversión: suma a mano en la casilla 58 lo que el certificado diga que hiciste efectivo en el año.',

  sourcesTitle: 'Fuentes consultadas',

  excelButton: 'Descargar en Excel',
  excelHint: 'Un archivo como tu simulador de Excel: lo amarillo lo escribes tú y lo demás se recalcula solo.',
  excelWriting: 'Armando la hoja de cálculo',
  excelSaved: 'Se descargó {file}. Lo amarillo se puede cambiar y todo lo demás se recalcula.',
  excelFile: 'simulador-renta-{year}.xlsx',

  sheetName: 'Renta {year}',
  sheetTitle: 'SIMULADOR DECLARACIÓN DE RENTA — PERSONA NATURAL (Formulario 210)',
  sheetSubtitle: 'Año gravable {year} · exportado desde Finance el {date}',
  sheetBoxColumn: 'Columna C = casilla equivalente en el Formulario 210 de la DIAN.',
  sheetLegendTyped: 'Dato manual: escríbelo o cámbialo según tu situación. Todo lo que depende de él se recalcula solo.',
  sheetLegendComputed: 'Cálculo automático: no lo edites, está bloqueado. Si de verdad lo necesitas: Revisar › Desproteger hoja.',
  sheetSummary: 'Resumen',
  sheetSavePerMonth: 'Ahorro mensual para el saldo a pagar',
  sheetLeftPerMonth: 'Te queda para gastar al mes',
  sheetEmployment: 'Tipo de contrato',
  sheetBaseShare: '% del salario sobre el que cotizas (IBC)',
  sheetBaseShareHint: '100% con salario ordinario, 70% con salario integral y 40% como independiente. Si cambias de contrato, ajusta este % y los de salud y pensión.',
  sheetRateRange: 'Rango (UVT)',
  sheetRateMarginal: 'Tarifa marginal',
  sheetRateFormula: 'Fórmula',
  sheetRateRow: '(Base − {from}) × {rate}% + {plus} UVT',
  sheetMonth: 'Retención en la fuente — {month}',
  sheetWithholdingHead: 'Retención de cada mes (procedimiento 1, art. 383 E.T.)',
  sheetWithholdingHint: 'Lo gris lo calcula la hoja: el salario de cada mes con la tabla del art. 383, y la prima aparte en junio y diciembre (art. 385 E.T.). Las cesantías y sus intereses no tienen retención (art. 1.2.4.1.11 DUR 1625). Escribe encima la cifra de tu desprendible si es distinta.',
  sheetWithholdingIncome: 'Salario del mes',
  sheetWithholdingNet: 'Menos aportes',
  sheetWithholdingCapped: 'Exentas y deducciones',
  sheetWithholdingBase: 'Base (UVT)',
  sheetWithholdingExempt: '25 % exento del salario',
  sheetWithholdingPrima: 'Prima',
  sheetWithholdingPrimaBase: 'Base de la prima (UVT)',
  sheetWithholdingSeverance: 'Cesantías e intereses (sin retención)',
  sheetReform: 'Calcular con la reforma de 2027 (1 = sí, 0 = no)',
  sheetReformHint: 'Cambia la tabla de tarifas, los topes, la salud por tramos y baja la deducción por dependiente a 40 UVT.',
  sheetPreviousEmployment: 'Tipo de salario del año anterior',
  previousTitle: 'Tu salario del año anterior',
  previousHint: 'Las cesantías y sus intereses que recibes este año son del año anterior: llegan solo si ese año tuviste salario ordinario.',
  previousNone: 'No trabajé',
  withholdingAuto: 'Calculada por la app',
  withholdingTyped: 'Escrita por ti',
  withholdingReset: 'Volver a la calculada en {month}',
  withholdingSalary: 'Salario {amount} · retención {withheld}',
  withholdingPrima: 'Prima {amount}',
  withholdingApart: 'retención aparte {amount}',
  withholdingInterest: 'Intereses de cesantías {amount}',
  withholdingSeverance: 'Cesantías al fondo {amount}',
  withholdingNone: 'sin retención',
  sheetPayHead: 'Salario y aportes de cada mes',
  sheetPayColumn: 'Salario del mes',
  sheetIbcColumn: 'IBC del mes',
  sheetPayHint: 'Lo gris sigue al salario mensual. Escribe encima la cifra de un mes distinto y la hoja vuelve a calcular su IBC y sus aportes, en las columnas de la derecha.',
  sheetPayMonth: 'Salario de {month}',
  sheetHealthColumn: 'Salud',
  sheetPensionColumn: 'Pensión',
  sheetSolidarityColumn: 'Fondo de solidaridad',
  sheetContribColumn: 'Aportes del mes',
  sheetExtra: 'Retención adicional {n}',
  sheetBox: 'Csl. {box}',
  yieldsWithholdingLabel: 'Retención por rendimientos (aprox.)',

  extraConcept: 'Concepto',

  payTitle: 'Salario y aportes de cada mes',
  paySame: 'Todos los meses con el salario mensual',
  payOneChanged: '1 mes con un salario distinto',
  payManyChanged: '{count} meses con un salario distinto',
  payHint: 'Toca el salario o un porcentaje de un mes para cambiarlo. Salud, pensión y fondo de solidaridad vienen con el porcentaje de la ley para tu tipo de trabajo; si escribes otro, la app vuelve a calcular ese mes.',
  payWhy: 'Por ejemplo, un equipo de la oficina entregado a tu nombre que cuenta como salario, un aumento o un mes sin trabajar (escribe 0). La retención en la fuente de ese mes se calcula sola en Retenciones y anticipos.',
  payUsual: 'Igual al salario mensual',
  payNotWorked: 'Sin trabajar',
  payChanged: 'Distinto',
  payIbc: 'IBC {amount}',
  paySalary: 'Salario bruto del mes',
  payNone: 'No aplica',
  payRateOf: 'Porcentaje de {part} de {month}',
  payHealth: 'Salud',
  payPension: 'Pensión',
  paySolidarity: 'Solidaridad',
  payTotal: 'Total',
  payYear: 'Total del año',
  payReset: 'Volver al salario mensual en {month}',
  rateTableTitle: 'Tabla de tarifas (art. 241 E.T.)',
  rateBand: 'Desde {from} UVT',
  rateApplies: 'Tu renta cae aquí',

  close: 'Cerrar',
  toTop: 'Ir arriba del todo',
  toBottom: 'Ir abajo del todo',
  collapseAll: 'Plegar todas las secciones',
  expandAll: 'Desplegar todas las secciones',

  disclaimer: 'Es una herramienta de apoyo personal. No reemplaza a un contador ni la declaración oficial ante la DIAN.',

  /** Joins the last two names of a list: "la UVT y el salario mínimo". */
  and: 'y',
} as const;

/** The module's own words in any language: the same keys as `TAX_TEXT`. */
export type TaxText = Record<keyof typeof TAX_TEXT, string>;

/** An external page a rule was looked up in. */
export interface TaxSource { label: string; url: string }

export const TAX_FORM: readonly FormSection[] = [
  {
    id: 'situation',
    title: 'Tu situación',
    rows: [
      { kind: 'special', which: 'employment' },
      {
        kind: 'input', key: 'dependents', format: 'count',
        label: 'Dependientes económicos',
        hint: 'Como empleado se descuentan el 10% (art. 387) y 72 UVT por cada uno, hasta 4 (art. 336). Como independiente, solo una de las dos: la app toma la que más te baje el impuesto.',
      },
    ],
  },

  {
    id: 'parameters',
    title: 'Parámetros del año',
    subtitle: 'Cambian por ley cada año. Casi nunca se tocan.',
    collapsed: true,
    rows: [
      { kind: 'special', which: 'references' },
      {
        kind: 'input', key: 'uvtMinor', format: 'money',
        label: 'Valor de la UVT',
        hint: 'La DIAN la fija por resolución cada diciembre, para el año siguiente.',
      },
      {
        kind: 'input', key: 'minimumWageMinor', format: 'money',
        label: 'Salario mínimo mensual',
        hint: 'Sin el auxilio de transporte, que no es salario. Pone el IBC entre 1 y 25 salarios mínimos y calcula por escalones el fondo de solidaridad.',
      },
      { kind: 'input', key: 'labourExemptScaled', format: 'percent', label: '% renta exenta de trabajo', hint: 'Art. 206 num. 10 E.T.' },
      { kind: 'special', which: 'reformSwitch' },
      { kind: 'input', key: 'labourExemptCapUvt', format: 'uvt', label: 'Tope renta exenta (UVT al año)', hint: 'Ley 2277 de 2022.' },
      { kind: 'input', key: 'dependentMonthlyCapUvt', format: 'uvt', label: 'Tope del 10 % por dependientes (UVT al mes)', hint: 'Art. 387 E.T.' },
      { kind: 'input', key: 'healthPolicyCapUvt', format: 'uvt', label: 'Tope deducción por salud (UVT al mes)', hint: 'Art. 387 E.T.' },
      { kind: 'input', key: 'globalCapScaled', format: 'percent', label: '% límite global de exentas y deducciones', hint: 'Art. 336 num. 3 E.T.' },
      { kind: 'input', key: 'globalCapUvt', format: 'uvt', label: 'Tope límite global (UVT al año)', hint: 'Art. 336 num. 3 E.T.' },
      { kind: 'input', key: 'dependentUvt', format: 'uvt', label: 'UVT por dependiente al año', hint: 'Art. 336 E.T.' },
      { kind: 'input', key: 'eInvoiceCapUvt', format: 'uvt', label: 'Tope deducción factura electrónica (UVT)', hint: 'Art. 336 num. 5 E.T.' },
      { kind: 'input', key: 'voluntaryCapUvt', format: 'uvt', label: 'Tope aporte voluntario (UVT al año)', hint: 'Art. 126-1 E.T.' },
      { kind: 'input', key: 'voluntaryIncomeShareScaled', format: 'percent', label: 'Tope aporte voluntario (% de ingresos)', hint: 'Art. 126-1 E.T.' },
    ],
  },

  {
    id: 'labour',
    title: '1. Rentas de trabajo',
    subtitle: 'Casillas 32 a 42',
    rows: [
      {
        kind: 'input', key: 'monthlySalaryMinor', format: 'money',
        label: 'Salario mensual bruto',
        hint: 'El de tu contrato, antes de descuentos. Si un mes fue distinto, cámbialo en "Salario de cada mes".',
      },
      { kind: 'special', which: 'salaryPrefill' },
      {
        kind: 'input', key: 'nonSalaryMonthlyMinor', format: 'money', when: 'employee',
        label: 'De ese salario, pagos que no son salario',
        hint: 'Opcional, casi siempre 0: bonos o auxilios pactados como no salariales. Siguen siendo ingreso, pero no cuentan para el IBC salvo lo que pase del 40% de tu pago (Ley 1393 de 2010, art. 30).',
      },
      {
        kind: 'input', key: 'monthsWorked', format: 'count', label: 'Meses trabajados en el año',
        hint: 'Se cuentan desde enero. Si empezaste después, pon 0 en "Salario de cada mes" en los meses que no trabajaste.',
      },
      { kind: 'special', which: 'monthlySalary' },
      {
        kind: 'input', key: 'otherLabourIncomeMinor', format: 'money',
        label: 'Otros ingresos laborales del año',
        hint: 'Bonos, comisiones, primas extralegales, vacaciones pagadas en dinero y el auxilio de transporte. La prima de servicios y las cesantías no van aquí: tienen su propia casilla.',
      },
      {
        kind: 'input', key: 'servicePrimaMinor', format: 'money', when: 'ordinary',
        label: 'Prima de servicios del año',
        hint: 'Medio salario en junio y medio en diciembre (CST art. 306). Es ingreso de trabajo y paga impuesto como el salario, pero no cuenta para el IBC. La app la calcula con tu salario de cada mes; si tu desprendible dice otra cifra, escríbela. Borra la cifra para que la app la calcule de nuevo.',
      },
      { kind: 'special', which: 'previousEmployment' },
      {
        kind: 'input', key: 'previousMonthlySalaryMinor', format: 'money', when: 'severance',
        label: 'Salario mensual del año anterior',
        hint: 'Las cesantías que llegan este año son un mes de ese salario. La app pone tu salario de este año; si el del año anterior era otro, escríbelo. Borra la cifra para que la app la calcule de nuevo.',
      },
      {
        kind: 'input', key: 'severanceMinor', format: 'money', when: 'severance',
        label: 'Cesantías consignadas o pagadas este año',
        hint: 'Se declaran en el año en que el empleador las consigna al fondo, normalmente en febrero, o te las paga (art. 27 E.T.): son las del año anterior. La app pone un mes del salario del año anterior; la cifra exacta está en el certificado de tu fondo. Las de este año se declaran el año siguiente, salvo que te las paguen al terminar el contrato. Si el año anterior tuviste salario integral o no trabajaste, no hay. Borra la cifra para que la app la calcule de nuevo.',
      },
      {
        kind: 'input', key: 'severanceInterestMinor', format: 'money', when: 'severance',
        label: 'Intereses sobre cesantías pagados este año',
        hint: 'El 12% de las cesantías del año anterior, que el empleador paga a más tardar el 31 de enero (Ley 52 de 1975). Se declaran en el año en que te los pagan, y la retención de enero los incluye. Borra la cifra para que la app la calcule de nuevo.',
      },
      { kind: 'computed', key: 'grossLabourMinor', format: 'money', label: 'Total ingresos brutos de trabajo', box: '32', total: true },

      { kind: 'note', text: 'Aportes obligatorios a seguridad social. Se restan como ingresos no constitutivos de renta.' },
      {
        kind: 'computed', key: 'monthlyBaseMinor', format: 'money',
        label: 'Base de cotización mensual (IBC)',
        hint: 'Todo el salario si es ordinario, 70% si es integral, 40% si eres independiente. Sin los pagos que no son salario, salvo lo que pase del 40%.',
      },
      {
        kind: 'computed', key: 'nonSalaryExcessMinor', format: 'money', when: 'employee',
        label: 'De lo no salarial, lo que sí cuenta para el IBC',
        hint: 'Lo que pasa del 40% de tu pago mensual. Ya está sumado en el IBC.',
      },
      { kind: 'input', key: 'healthScaled', format: 'percent', label: '% aporte a salud', hint: '{healthRule}' },
      { kind: 'input', key: 'pensionScaled', format: 'percent', label: '% aporte a pensión', hint: '4% como empleado, 16% como independiente.' },
      {
        kind: 'input', key: 'solidarityScaled', format: 'percent',
        label: '% fondo de solidaridad pensional',
        hint: 'Se usa este mientras no haya salario mínimo en Parámetros. Con él, se calcula solo: 1% desde 4 salarios mínimos y sube hasta 2% (Ley 797 de 2003).',
      },
      { kind: 'computed', key: 'solidarityRateScaled', format: 'percent', label: '% de solidaridad aplicado' },
      { kind: 'computed', key: 'healthMinor', format: 'money', label: 'Aporte a salud en el año' },
      { kind: 'computed', key: 'pensionMinor', format: 'money', label: 'Aporte a pensión en el año' },
      { kind: 'computed', key: 'solidarityMinor', format: 'money', label: 'Aporte a fondo de solidaridad en el año' },
      { kind: 'computed', key: 'contributionsMinor', format: 'money', label: 'Total aportes obligatorios', box: '33', total: true },
      { kind: 'computed', key: 'labourNetMinor', format: 'money', label: 'Renta líquida de trabajo', box: '34', total: true },
    ],
  },

  {
    id: 'fees',
    title: '2. Rentas de trabajo sin relación laboral',
    subtitle: 'Casillas 43 a 46',
    rows: [
      {
        kind: 'note',
        text: 'Trabajo tuyo por el que no te pagan como empleado: honorarios, comisiones, '
            + 'servicios personales, emolumentos. El artículo 103 del E.T. dice que todo eso es '
            + 'renta de trabajo, seas empleado o no. Tiene columna aparte porque aquí SÍ puedes '
            + 'restar lo que te costó ganártelo: un empleado no tiene costos, alguien que factura '
            + 'sus servicios sí. Si eres asalariado y nada más, esta sección va en ceros.',
      },
      {
        kind: 'input', key: 'feeIncomeMinor', format: 'money', box: '43',
        label: 'Ingresos brutos',
        hint: 'Todo lo que facturaste en el año por honorarios, comisiones o servicios, antes de '
            + 'restar nada. Si te practicaron retención, va el valor bruto, no el que te consignaron.',
      },
      {
        kind: 'input', key: 'feeNonTaxableMinor', format: 'money', box: '44',
        label: 'Ingresos no constitutivos de renta',
        hint: 'La parte que la ley dice que no es renta. Lo más común: los aportes obligatorios a '
            + 'salud y pensión que pagaste sobre estos ingresos (arts. 55 y 56 E.T.). Si no tienes '
            + 'nada de esto, déjalo en cero.',
      },
      {
        kind: 'input', key: 'feeCostsMinor', format: 'money', box: '45',
        label: 'Costos y deducciones procedentes',
        hint: 'Lo que gastaste para producir esos ingresos y puedes probar con soporte: insumos, '
            + 'transporte del servicio, arriendo del local. Ojo: quien resta costos aquí NO puede '
            + 'tomar además el 25% de renta exenta del art. 206 num. 10 sobre estos mismos '
            + 'ingresos. Por confirmar con tu contador antes de usarlo en una declaración.',
      },
      {
        kind: 'computed', key: 'feeNetMinor', format: 'money', box: '46', total: true,
        label: 'Renta líquida',
        hint: 'Casilla 43 menos 44 menos 45. Nunca queda negativa.',
      },
    ],
  },

  {
    id: 'capital',
    title: '3. Rentas de capital',
    subtitle: 'Casillas 58 a 62',
    rows: [
      {
        kind: 'input', key: 'capitalIncomeMinor', format: 'money',
        label: 'Rendimientos, cashback y arriendos',
        hint: 'Intereses y rendimientos financieros de tus cuentas, cashback, arriendos y regalías. El botón de abajo trae los de la app; también puedes escribirlos. Lo que la app no tiene va en las casillas de más abajo, que se suman solas.',
      },
      { kind: 'special', which: 'yieldsPrefill' },
      {
        kind: 'input', key: 'typedYieldMinor', format: 'money',
        label: 'Rendimientos que la app no tiene',
        hint: 'Por ejemplo, lo que un fondo de inversión certifica que hiciste efectivo al retirar. Se suma a la casilla 58 y a los rendimientos financieros. Traer los de la app no lo borra.',
      },
      {
        kind: 'input', key: 'typedYieldWithheldMinor', format: 'money',
        label: 'Retención de esos rendimientos',
        hint: 'La retención en la fuente que te descontaron sobre esos rendimientos. Se suma a tus retenciones.',
      },
      {
        kind: 'input', key: 'typedCashbackMinor', format: 'money',
        label: 'Cashback que la app no tiene',
        hint: 'El cashback que no registraste en la app, como el que se abona directo a la tarjeta. Se suma a la casilla 58. Traer los de la app no lo borra.',
      },
      {
        kind: 'computed', key: 'capitalTotalMinor', format: 'money', box: '58',
        label: 'Ingresos brutos por rentas de capital',
        hint: 'Lo de la app o lo que escribiste, más los rendimientos y el cashback que la app no tiene.',
      },
      { kind: 'special', which: 'inflationaryMode' },
      {
        kind: 'input', key: 'financialYieldMinor', format: 'money', when: 'inflationary.worked',
        label: 'De ellos, rendimientos financieros',
        hint: 'Intereses de cuentas, CDT y fondos. Solo a estos se les aplica el componente inflacionario: el cashback y los arriendos no lo tienen. Los rendimientos que la app no tiene se suman solos.',
      },
      {
        kind: 'input', key: 'inflationaryScaled', format: 'percent', when: 'inflationary.worked',
        label: '% componente inflacionario del año',
        hint: 'Inflación del DANE dividida por la tasa de captación de la Superfinanciera (art. 40-1 E.T.). Sale al año siguiente.',
      },
      { kind: 'special', which: 'inflationReference', when: 'inflationary.worked' },
      {
        kind: 'input', key: 'capitalNonTaxableTypedMinor', format: 'money', when: 'inflationary.typed',
        label: 'Componente inflacionario certificado',
        hint: 'La cifra del certificado del banco. Se usa tal cual; solo se recorta si supera la casilla 58.',
      },
      {
        kind: 'computed', key: 'capitalNonTaxableMinor', format: 'money', box: '59',
        label: 'Ingresos no constitutivos de renta',
        hint: 'El componente inflacionario de los rendimientos financieros (arts. 38 a 41 E.T.).',
      },
      { kind: 'input', key: 'capitalCostsMinor', format: 'money', box: '60', label: 'Costos y deducciones procedentes' },
      {
        kind: 'computed', key: 'capitalNetMinor', format: 'money', box: '61', total: true,
        label: 'Renta líquida de capital',
        hint: 'Casilla 58 menos 59 menos 60. Nunca queda negativa.',
      },
      {
        kind: 'input', key: 'passiveCapitalMinor', format: 'money', box: '62',
        label: 'Rentas líquidas pasivas - ECE',
        hint: 'Solo si controlas una sociedad en el exterior (una ECE: entidad controlada del '
            + 'exterior, arts. 882 a 893 E.T.). Sus rentas pasivas - intereses, dividendos, '
            + 'regalías, arriendos - se declaran en el año en que la sociedad las gana, aunque no '
            + 'te las haya girado. Va aquí porque esas rentas son de capital por naturaleza. '
            + 'Tener una cuenta o acciones en el exterior NO es esto: esto es controlar la '
            + 'sociedad. Si no es tu caso, déjalo en cero.',
      },
    ],
  },

  {
    id: 'other',
    title: '4. Rentas no laborales',
    subtitle: 'Casillas 74 a 78',
    rows: [
      {
        kind: 'input', key: 'otherIncomeMinor', format: 'money', box: '74',
        label: 'Ingresos brutos por rentas no laborales',
        hint: 'Ventas, operaciones con criptoactivos, venta de activos fijos que tuviste menos de dos años. Los rendimientos y el cashback no van aquí.',
      },
      { kind: 'input', key: 'otherCostsMinor', format: 'money', box: '77', label: 'Costos y deducciones procedentes' },
      { kind: 'computed', key: 'otherNetMinor', format: 'money', label: 'Renta líquida no laboral', box: '78', total: true },
    ],
  },

  {
    id: 'general',
    title: 'Cédula general',
    rows: [
      {
        kind: 'computed', key: 'generalNetMinor', format: 'money', box: '91', total: true,
        label: 'Renta líquida cédula general',
        hint: 'Trabajo más capital más no laboral.',
      },
    ],
  },

  {
    id: 'capped',
    title: '5. Rentas exentas y deducciones',
    subtitle: 'Con límite del 40% o {globalCap} UVT · Casillas 35 a 41',
    rows: [
      { kind: 'input', key: 'voluntaryPayrollMinor', format: 'money', label: 'Aportes voluntarios AFC, FVP o AVC por nómina', hint: 'Lo que tu empleador traslada directamente al fondo.' },
      { kind: 'input', key: 'voluntaryOwnMinor', format: 'money', label: 'Aportes voluntarios propios', hint: 'Lo que tú aportas por fuera de la nómina.' },
      { kind: 'computed', key: 'voluntaryMinor', format: 'money', label: 'Total aportes voluntarios' },
      {
        kind: 'computed', key: 'voluntaryExemptMinor', format: 'money', box: '35', label: 'Aportes voluntarios exentos',
        hint: 'Solo hasta el 30% de tus ingresos del año y 3.800 UVT (arts. 126-1 y 126-4 E.T.). Lo que pase de ahí no es exento.',
      },
      { kind: 'input', key: 'housingInterestMinor', format: 'money', box: '38', label: 'Intereses de vivienda o ICETEX' },
      {
        kind: 'computed', key: 'housingDeductionMinor', format: 'money', box: '38', label: 'Deducción por intereses de vivienda',
        hint: 'Con tope de 1.200 UVT al año (art. 119 E.T.).',
      },
      {
        kind: 'input', key: 'severanceAverageSalaryMinor', format: 'money', when: 'severance',
        label: 'Salario mensual promedio de los últimos 6 meses',
        hint: 'Decide qué parte de las cesantías y sus intereses queda exenta (art. 206 num. 4 E.T.): todo hasta 350 UVT al mes; 90% hasta 410; 80% hasta 470; 60% hasta 530; 40% hasta 590; 20% hasta 650; nada desde ahí. La app pone tu salario mensual; si cambió en esos meses, escribe el promedio. Borra la cifra para que la app la calcule de nuevo.',
      },
      {
        kind: 'computed', key: 'severanceExemptScaled', format: 'percent', when: 'severance',
        label: '% exento de las cesantías',
      },
      {
        kind: 'computed', key: 'severanceExemptMinor', format: 'money', box: '36', when: 'severance',
        label: 'Cesantías e intereses exentos',
        hint: 'Renta exenta del art. 206 num. 4 E.T. Cuenta dentro del límite del 40% (DIAN, Concepto 17371 de 2025). No paga retención en la fuente.',
      },
      {
        kind: 'computed', key: 'labourExemptBaseMinor', format: 'money', label: 'Base para el 25% exento',
        hint: 'Art. 206 num. 10 E.T.: el 25% se calcula después de restar a tus pagos laborales los aportes obligatorios, las cesantías, las demás rentas exentas y las deducciones de esta sección. Si no restas costos, tus honorarios también entran.',
      },
      { kind: 'computed', key: 'labourExemptMinor', format: 'money', box: '36', label: 'Renta exenta de trabajo', hint: '25% de la base de arriba, con tope de {exemptCap} UVT al año.' },
      { kind: 'computed', key: 'dependentDeductionMinor', format: 'money', box: '39', label: 'Deducción por dependiente', hint: '10% de los ingresos de trabajo, con tope de 32 UVT al mes. Solo con al menos un dependiente. Sin contrato laboral, cada dependiente da el 10% o los 72 UVT, no ambos: la app escoge lo que más te conviene.' },
      { kind: 'input', key: 'healthPolicyMinor', format: 'money', label: 'Pagos de medicina prepagada o pólizas de salud', hint: 'Solo lo que pagaste en el año, tuyo, de tu cónyuge o de tus hijos.' },
      { kind: 'computed', key: 'healthPolicyMinor', format: 'money', box: '39', label: 'Deducción por salud', hint: 'Con tope de 16 UVT al mes.' },
      { kind: 'input', key: 'otherDeductionsMinor', format: 'money', box: '39', label: 'Otras deducciones' },
      { kind: 'special', which: 'gmfPrefill' },
      {
        kind: 'input', key: 'gmfPaidMinor', format: 'money', label: '4x1000 que pagaste en el año',
        hint: 'El gravamen a los movimientos financieros que te cobraron tus bancos en el año. Puedes traerlo de la app o escribirlo a mano.',
      },
      {
        kind: 'input', key: 'gmfTypedMinor', format: 'money', label: '4x1000 que la app no tiene',
        hint: 'El que te cobraron y no está en tus movimientos, por ejemplo el que va dentro del valor de una transferencia. Traer el de la app no lo borra.',
      },
      {
        kind: 'computed', key: 'gmfTotalMinor', format: 'money', label: '4x1000 del año',
        hint: 'Compáralo con el certificado de cada banco.',
      },
      {
        kind: 'computed', key: 'gmfDeductionMinor', format: 'money', box: '39', label: 'Deducción del 4x1000 (50%)',
        hint: 'La mitad del 4x1000 pagado en el año es deducible, tenga o no que ver con tu trabajo (art. 115 E.T.). Cuenta dentro del límite del 40%. Necesitas el certificado de cada banco.',
      },
      {
        kind: 'computed', key: 'dependentsInCapMinor', format: 'money', when: 'dependentsInside',
        label: 'Dependientes, dentro del límite',
        hint: 'Con la reforma de 2027, cada dependiente (hasta 4) da 40 UVT, que cuentan dentro del límite global.',
      },
      { kind: 'computed', key: 'beforeCapMinor', format: 'money', label: 'Suma de rentas exentas y deducciones, antes del límite' },
      { kind: 'computed', key: 'capMinor', format: 'money', label: 'Límite aplicable', hint: 'El menor entre el 40% de la cédula general y {globalCap} UVT.' },
      { kind: 'computed', key: 'cappedMinor', format: 'money', box: '41', label: 'Rentas exentas y deducciones limitadas', total: true },
    ],
  },

  {
    id: 'uncapped',
    title: '6. Deducciones sin límite',
    subtitle: 'Por fuera del límite del 40% o {globalCap} UVT',
    rows: [
      { kind: 'computed', key: 'dependentsMinor', format: 'money', box: '139', label: 'Deducción por dependientes económicos', hint: '72 UVT por cada uno, hasta 4, sin pasar de tu renta líquida de trabajo. Sin contrato laboral, el dependiente que da el 10% no da también los 72 UVT. Con la reforma de 2027 son 40 UVT por cada uno.' },
      { kind: 'input', key: 'eInvoicePurchasesMinor', format: 'money', label: 'Compras con factura electrónica', hint: 'Pagadas por medio electrónico y que no estén ya en otra casilla.' },
      { kind: 'computed', key: 'eInvoiceMinor', format: 'money', box: '28', label: 'Deducción del 1% por factura electrónica', hint: 'Con tope de 240 UVT.' },
      { kind: 'computed', key: 'deductionsMinor', format: 'money', box: '92', label: 'Total rentas exentas y deducciones', total: true },
    ],
  },

  {
    id: 'tax',
    title: 'Impuesto',
    rows: [
      { kind: 'computed', key: 'taxableMinor', format: 'money', box: '93', label: 'Renta líquida ordinaria', total: true },
      { kind: 'computed', key: 'taxableUvt', format: 'uvt', label: 'Renta líquida gravable en UVT' },
      { kind: 'special', which: 'rateTable' },
      {
        kind: 'input', key: 'occasionalTaxMinor', format: 'money', box: '127',
        label: 'Impuesto de ganancias ocasionales',
        hint: 'Venta de activos que tuviste 2 años o más, premios, herencias. Los rendimientos no van aquí: son rentas de capital.',
      },
      { kind: 'computed', key: 'taxMinor', format: 'money', box: '126', label: 'Impuesto neto de renta', total: true },
    ],
  },

  {
    id: 'withholding',
    title: 'Retenciones y anticipos',
    subtitle: 'Casillas 130 a 132',
    rows: [
      { kind: 'note', text: 'Retención en la nómina, mes a mes. La app la calcula con el procedimiento 1 (arts. 383 y 385 E.T.): al salario de cada mes le resta los aportes de ese mes, las deducciones y el 25% exento, con los topes mensuales, y aplica la tabla. La prima de junio y de diciembre tiene su propia retención, calculada aparte. Las cesantías y sus intereses no tienen retención (art. 1.2.4.1.11 DUR 1625). Si tu desprendible dice otra cifra, escríbela encima.' },
      { kind: 'special', which: 'monthlyWithholding' },
      { kind: 'computed', key: 'monthlyWithheldMinor', format: 'money', label: 'Retención en la fuente de tu salario en el año' },
      { kind: 'note', text: 'Retenciones por otros conceptos: rendimientos financieros, honorarios, venta de activos.' },
      { kind: 'special', which: 'extraWithholding' },
      { kind: 'computed', key: 'extraWithheldMinor', format: 'money', label: 'Otras retenciones que te hicieron en el año' },
      { kind: 'computed', key: 'withheldMinor', format: 'money', box: '132', label: 'Total retenciones del año', total: true },
      { kind: 'input', key: 'creditFromLastYearMinor', format: 'money', box: '131', label: 'Saldo a favor del año anterior', hint: 'Sin solicitud de devolución o compensación.' },
      { kind: 'input', key: 'advancePaidMinor', format: 'money', box: '130', label: 'Anticipo de renta del año anterior' },
    ],
  },

  {
    id: 'settle',
    title: 'Liquidación final',
    rows: [
      { kind: 'computed', key: 'taxMinor', format: 'money', box: '129', label: 'Total impuesto a cargo' },
      { kind: 'computed', key: 'creditedMinor', format: 'money', label: 'Retenciones, anticipos y saldo a favor' },
      { kind: 'computed', key: 'toPayMinor', format: 'money', box: '134', label: 'Saldo a pagar', total: true },
      { kind: 'computed', key: 'inFavourMinor', format: 'money', box: '137', label: 'Saldo a favor', total: true },
    ],
  },

  {
    id: 'planning',
    title: 'Lo que te queda cada mes',
    subtitle: 'Para gastar, ya pagado y guardado todo lo de abajo',
    rows: [
      { kind: 'special', which: 'payslipMonths', when: 'employee' },
      { kind: 'note', text: 'De tu salario, en promedio al mes: la prima y los intereses de las cesantías, si los recibes, quedan repartidos en los 12 meses.' },
      { kind: 'computed', key: 'payrollInPerMonthMinor', format: 'money', label: 'Tu salario al mes', hint: '{inHand}' },
      { kind: 'computed', key: 'contributionsPerMonthMinor', format: 'money', label: 'Menos salud, pensión y solidaridad' },
      { kind: 'computed', key: 'payrollWithheldPerMonthMinor', format: 'money', label: 'Menos retención en la fuente de la nómina' },
      { kind: 'computed', key: 'voluntaryPayrollPerMonthMinor', format: 'money', label: 'Menos aportes voluntarios por nómina' },
      { kind: 'computed', key: 'healthPaidPerMonthMinor', format: 'money', label: 'Menos medicina prepagada y pólizas de salud', hint: 'Lo que escribiste que pagas en el año, repartido al mes. Casi siempre te lo descuentan en la nómina.' },
      { kind: 'computed', key: 'payrollLeftPerMonthMinor', format: 'money', label: 'Te queda de tu salario', hint: 'Es el promedio del año. Lo que te llega en la colilla de cada mes cambia en los meses con prima o con intereses de cesantías.', total: true },
      { kind: 'note', text: 'De tus otros ingresos: honorarios, rendimientos y otros ingresos que no llegan por nómina.' },
      { kind: 'computed', key: 'otherInPerMonthMinor', format: 'money', label: 'Tus otros ingresos al mes' },
      { kind: 'computed', key: 'otherWithheldPerMonthMinor', format: 'money', label: 'Menos lo que te retuvieron de esos ingresos', hint: 'Lo que escribiste en "Retenciones adicionales", repartido al mes. La app no calcula esta retención: la escribes tú.' },
      { kind: 'computed', key: 'otherLeftPerMonthMinor', format: 'money', label: 'Te suman tus otros ingresos', total: true },
      { kind: 'note', text: 'Lo que pagas por tu cuenta y lo que apartas para la renta.' },
      { kind: 'computed', key: 'voluntaryOwnPerMonthMinor', format: 'money', label: 'Menos aportes voluntarios propios', hint: 'Lo que tú aportas por fuera de la nómina, repartido al mes.' },
      { kind: 'computed', key: 'housingPaidPerMonthMinor', format: 'money', label: 'Menos intereses de vivienda o ICETEX', hint: 'Lo que escribiste que pagas en el año, repartido al mes.' },
      { kind: 'computed', key: 'savePerMonthMinor', format: 'money', label: 'Menos lo que apartas para pagar la renta', hint: 'Apártalo cada mes y el pago de la renta llega con la plata ya guardada.' },
      { kind: 'computed', key: 'leftPerMonthMinor', format: 'money', label: 'Te queda para gastar al mes', hint: 'Es un promedio del año. Solo resta los pagos que escribiste en este simulador: otras deudas o gastos fijos no están aquí. Tampoco suma un saldo a favor que te devuelvan.', total: true },
    ],
  },

  {
    id: 'voluntary',
    title: 'Aporte voluntario óptimo',
    subtitle: 'AFC, FVP o AVC',
    rows: [
      { kind: 'computed', key: 'roomMinor', format: 'money', label: 'Espacio libre dentro del límite', hint: 'Cuánto aporte voluntario cabe todavía en el límite del 40% o {globalCap} UVT. Ya cuenta que cada aporte baja un poco la renta exenta del 25%.' },
      { kind: 'computed', key: 'voluntaryCeilingMinor', format: 'money', label: 'Tope del aporte voluntario', hint: 'El menor entre 3.800 UVT y el 30% de tus ingresos.' },
      { kind: 'computed', key: 'voluntaryOptimalMinor', format: 'money', label: 'Aporte voluntario recomendado', total: true },
      { kind: 'computed', key: 'voluntaryMissingMinor', format: 'money', label: 'Lo que falta por trasladar' },
      { kind: 'computed', key: 'voluntaryMissingPerMonthMinor', format: 'money', label: 'Lo que falta, repartido al mes' },
    ],
  },

  {
    id: 'notes',
    title: 'Notas y supuestos',
    collapsed: true,
    rows: [
      { kind: 'note', text: 'El IBC depende del tipo de contrato: todo el salario si es ordinario, 70% si es integral y 40% si eres independiente.' },
      { kind: 'note', text: 'La deducción del 1% por factura electrónica no compite por el límite global (art. 336 num. 5 E.T.). La de 72 UVT por dependiente tampoco, ni con la reforma de 2027, que la baja a 40 UVT.' },
      { kind: 'note', text: 'El límite del 40% o {globalCap} UVT se calcula sobre la renta líquida de la cédula general (casilla 91).' },
      { kind: 'note', text: 'Cubre la cédula general. No incluye las cédulas de pensiones ni de dividendos.' },
      { kind: 'note', text: 'Revisa cada año la UVT y los topes: la ley puede cambiarlos.' },
      { kind: 'note', text: 'Los rendimientos financieros van en rentas de capital (casilla 58). Su componente inflacionario es ingreso no constitutivo de renta (casilla 59) y la renta líquida de capital queda en la casilla 61.' },
      { kind: 'note', text: 'El cashback se suma a rentas de capital sin componente inflacionario. No encontramos un concepto de la DIAN sobre el cashback: es un supuesto que hay que confirmar con un contador.' },
      { kind: 'note', text: 'Las casillas 43 a 57 son para honorarios de independientes que restan costos y gastos en lugar de la renta exenta del 25%. Este simulador cubre las casillas 43 a 46 en la sección 2; el resto de esa columna (casillas 47 a 57) aún no. Si no restas costos, tus honorarios van en rentas de trabajo (casilla 32), como independiente.' },
      { kind: 'note', text: 'Nada de esto está confirmado con un contador todavía.' },
      { kind: 'special', which: 'sources' },
    ],
  },
];

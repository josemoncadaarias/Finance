/**
 * Formulario 210 in English, laid over the Spanish of `tax-form.ts`.
 *
 * The rule, decided by Jose on 2026-09-18: the explanations, the hints and
 * everything the app says in its own voice are English; the DIAN's own terms
 * stay Spanish, so they still match the form a person is filling in.
 *
 * - A row that lands in a box keeps its Spanish `label` - exactly the one in
 *   `tax-form.ts`, the tests check it - and adds a short English `gloss`.
 * - A section named after a part of the form keeps its Spanish title too, with
 *   a `titleGloss`.
 * - Everything else is plain English, with a Spanish term in brackets only
 *   where it is the word the person will meet on the form or a certificate.
 *
 * Never translated: casilla, UVT, IBC, E.T., AFC/FVP/AVC, article numbers and
 * the names of norms. Figures keep Colombian formatting (12,5%, 1.340 UVT), as
 * everywhere else in the app: the same figure must not look different after a
 * change of language.
 *
 * Rows are found by `rowWordsId` in `tax-words.ts`: `input.<key>`,
 * `computed.<key>`, and `note.<n>` for the n-th note of the section. A row
 * without an entry would show its Spanish, and the tests fail on it.
 */

import type { EmploymentWords, TaxText } from './tax-form';

export interface RowWords {
  label?: string;
  gloss?: string;
  hint?: string;
  /** A note's text. */
  text?: string;
}

export interface SectionWords {
  title: string;
  titleGloss?: string;
  subtitle?: string;
  rows: Readonly<Record<string, RowWords>>;
}

export const MONTH_NAMES_EN: readonly string[] = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const EMPLOYMENT_TEXT_EN: EmploymentWords = {
  ordinary: {
    title: 'Ordinary salary',
    detail: 'You contribute on your whole salary. You pay 4% for health and 4% for pension; your employer pays the rest.',
  },
  integral: {
    title: 'Integral salary',
    detail: 'Salario integral, from 13 minimum wages. You contribute on 70% of the salary (Ley 344 de 1996, art. 18). You pay 4% and 4%.',
  },
  independent: {
    title: 'Self-employed',
    detail: 'Under a contract for services (prestación de servicios). You contribute on 40% of what you bill (Ley 1955 de 2019, art. 244) and pay all of it: 12,5% for health and 16% for pension.',
  },
};

/** Each source's title in English, by its address. The pages themselves are in Spanish. */
export const TAX_SOURCE_LABELS_EN: Readonly<Record<string, string>> = {
  'https://www.dian.gov.co/atencionciudadano/formulariosinstructivos/Formularios/2025/Formulario_210_2025.pdf':
    'DIAN - Formulario 210, tax year 2025',
  'https://siemprealdia.co/colombia/impuestos/ingresos-en-el-formulario-210/':
    'Siempre al Día - Income on Formulario 210: casillas and cédulas',
  'https://actualicese.com/que-personas-naturales-deberan-utilizar-las-casillas-43-a-57-del-formulario-210/':
    'Actualícese - Who uses casillas 43 to 57 of Formulario 210',
  'https://concp.co/rentas-no-laborales-en-el-formulario-210/':
    'CONCP - Rentas no laborales (non-employment income) on Formulario 210',
  'https://siemprealdia.co/colombia/impuestos/componente-inflacionario-en-la-declaracion-de-renta/':
    'Siempre al Día - The componente inflacionario on the income tax return',
  'https://incp.org.co/publicaciones/infoincp-publicaciones/informacion-para-empresas/2026/09/dane-reporto-variacion-anual-del-ipc-de-624-en-agosto-de-2026/':
    'INCP - Annual CPI of 6,24% in August 2026 (DANE)',
  'https://www.larepublica.co/indicadores-economicos/bancos/dtf':
    'La República - DTF',
  'https://www.hklaw.com/en/insights/publications/2025/12/colombia-decreta-aumento-del-salario-minimo-y-auxilio-de-transporte':
    'Holland & Knight - Minimum wage and transport allowance 2026',
  'https://blog.alegra.com/colombia/salario-minimo-en-colombia-2026/':
    'Alegra - Minimum wage in Colombia 2026',
  'https://www.ambitojuridico.com/noticias/laboral/249095-valor-del-auxilio-de-transporte-para-el-2026-aumenta-245-respecto-al-2025':
    'Ámbito Jurídico - Transport allowance 2026',
  'https://www.eltiempo.com/economia/finanzas-personales/dian-fijo-la-uvt-para-2027-en-55-673-asi-quedan-los-topes-del-4x1-000-las-sanciones-y-la-declaracion-de-renta-3612599':
    'El Tiempo - UVT 2027 of $55.673 (Resolución DIAN 000045 de 2026)',
  'https://www.portafolio.co/economia/gobierno/gobierno-de-la-espriella-expidio-los-decretos-que-fijan-el-salario-minimo-y-el-auxilio-de-transporte-para-508943':
    'Portafolio - Minimum wage and transport allowance 2027 (Decretos 1985 y 1986 de 2026)',
  'https://actualicese.com/presidente-abelardo-de-la-espriella-sanciono-la-ley-2646-de-2026-la-reforma-tributaria-y-de-ajuste-fiscal/':
    'Actualícese - Ley 2646 de 2026 signed into law',
};

export const TAX_TEXT_EN: TaxText = {
  title: 'Income tax simulator',
  legendTyped: 'Box you type in',
  legendComputed: 'Box that works itself out',
  box: 'Csl.',

  toPay: 'Balance to pay',
  inFavour: 'Balance in your favour',
  settled: 'Nothing to pay, nothing back',
  savePerMonth: 'Set aside {amount} every month to avoid surprises',
  taxLine: 'Tax {tax} · withholding {withheld}',
  leftTitle: 'Left to spend each month',
  inHandOrdinarySeverance: 'Your salary, the prima and the interest on your cesantías, on average a month. It leaves out the cesantías, which go to the fund and not to your account.',
  inHandOrdinary: 'Your salary and the prima, on average a month.',
  inHandIntegralSeverance: "Your salario integral, which already holds the prima, and the interest on last year's cesantías, on average a month. It leaves out the cesantías, which go to the fund and not to your account.",
  inHandIntegral: 'Your salario integral, which already holds the prima and the cesantías, on average a month.',
  inHandIndependentSeverance: "What you bill for your work and the interest on last year's cesantías, on average a month. It leaves out the cesantías, which go to the fund and not to your account.",
  inHandIndependent: 'What you bill for your work, on average a month.',
  healthFlat: '4% as an employee, 12,5% as self-employed.',
  healthEmployeeReform: 'With the 2027 reform, the rate depends on how many minimum wages your IBC is: 4% up to 3 minimum wages, 4,5% up to 4, 5,5% up to 10, 6% up to 20 and 6,5% above 20. The rate of your step applies to your whole IBC. Without the reform, it is 4%.',
  healthIndependentReform: 'With the 2027 reform, the rate depends on how many minimum wages your IBC is: 12,5% up to 3 minimum wages, 13% up to 4, 13,5% up to 10 and 14% above 10. The rate of your step applies to your whole IBC. Without the reform, it is 12,5%.',
  leftLine: 'After taxes, contributions, policies and what you set aside for the tax',
  leftSee: 'See how it is worked out',
  leftSplit: 'From your salary {payroll} · from other income {other}',
  payslipTitle: 'Reaches you on a usual month\'s payslip',
  payslipCount: 'This is your pay in {count} months of the year',
  payslipCountOne: 'This is your pay in 1 month of the year',
  payslipJune: 'In June, with the prima',
  payslipDecember: 'In December, with the prima',
  payslipPrimaBoth: 'In June and in December, with the prima',
  payslipInterest: 'In January, with the interest on your cesantías',
  payslipAverage: 'To spend, on average a month',
  payslipFree: 'Left free that month',
  payslipFreeShort: 'Free',
  payslipFreeHint: "What reaches you on that month's payslip, plus what your other income adds, less your own voluntary contributions, your housing or ICETEX interest and what you set aside to pay the income tax. Those payments are spread evenly over the 12 months.",
  payslipOtherIn: "Plus your other income for the month",
  payslipVoluntaryOwn: 'Less your own voluntary contributions',
  payslipHousing: 'Less housing or ICETEX interest',
  payslipSave: 'Less what you set aside for the tax',
  sheetPayslipFree: 'Free that month',
  payslipSee: 'See month by month and how it is worked out',
  payslipListTitle: 'Your payslip, month by month',
  payslipListHint: 'What reaches your account each month with your salary, as it is, and what is left free that month. Tap a month to see what you are paid, what is taken off and what you pay on your own.',
  payslipListWhy: 'The app works out each payslip with that month\'s salary, its contributions and its withholding tax. The prima comes in June and in December, half each time. The interest on your cesantías comes in January. The cesantías are not here because they go to the fund and not to your account. Other labour income, voluntary contributions through the payroll and prepaid health are spread evenly over the months worked. If your company does not take prepaid health from the payroll, your payslip brings more money than this.',
  payslipSalary: 'Salary',
  payslipPrima: 'Prima',
  payslipInterestPart: 'Interest on cesantías',
  payslipOther: 'Other labour income',
  payslipContributions: 'Less health, pension and solidarity',
  payslipWithheld: 'Less withholding tax',
  payslipVoluntary: 'Less voluntary contributions through the payroll',
  payslipHealth: 'Less prepaid health and policies',
  payslipNet: 'Reaches your account',
  payslipNotWorked: 'Month not worked',
  payslipWithPrima: 'With prima',
  payslipWithInterest: 'With interest on cesantías',

  saving: 'Saving…',
  saved: 'Saved',
  previousYear: 'Previous year',
  nextYear: 'Next year',
  yearLabel: 'Tax year {year}',

  reformTitle: '2027 reform (Ley 2646 de 2026)',
  reformOn: 'This year is worked out with the changes coming: a new rate table, lower caps, a smaller deduction per dependant and health by steps. It is now law: the President signed it on 24 December 2026.',
  reformOff: 'This year is worked out with the rules in force today, without the reform.',
  reformSwitch: 'Work it out with the reform',
  reformDetail: 'What changes with the 2027 reform:\n• Rate table (art. 241 E.T.): a new 9% band between 720 and 1,090 UVT. From 1,090 UVT, today\'s rates with the new law\'s fixed sums.\n• 25% renta exenta (exempt employment income): a cap of 630 UVT a year, was 790.\n• Overall limit on exempt income and deductions: 1,180 UVT a year, was 1,340.\n• Deduction per dependant: 40 UVT for each, up to 4, was 72. It stays outside the overall limit, as today. The 10% one (art. 387) does not change.\n• An employee\'s health contribution, by the IBC in minimum wages: 4% up to 3, 4.5% up to 4, 5.5% up to 10, 6% up to 20 and 6.5% above. Self-employed: 12.5% to 14%.\n• Each month\'s withholding (retención en la fuente): it starts at 65 UVT, at 9% up to 95 UVT, with a new table above. Each month\'s caps stay as they are today.\n\nWhere it comes from: Ley 2646 de 2026, the Ley de Rescate Económico (bill 477 of 2026, House; 328 of 2026, Senate). Congress approved the reconciled text on 21 December 2026 (Gaceta del Congreso 2042) and the President signed it into law on 24 December 2026 as Ley 2646 de 2026. Turn the switch off to see the year under today\'s rules.\n\nWith or without the reform: from 1 April 2027 the Fondo de Solidaridad Pensional goes from 1.5% to 3% (Ley 2381 de 2024, already law; Sentencia C-264 de 2026; the Constitutional Court kept that date on 15 December 2026).',

  uvtMissing: 'The {year} UVT is missing. Without it no cap can be worked out: type it in under This year\'s parameters.',

  referencesIntro: 'Where this year\'s parameters come from. If one is not official yet, the best reference available is used instead of leaving it at zero.',
  standingOfficial: 'Official',
  standingReference: 'Reference {year}',
  standingEstimate: 'Estimate',
  standingPending: 'Not yet published',
  standingLater: 'From {year}, later',
  laterWarning: 'This year\'s {what} is missing, and a later year\'s is being used, which does not belong to it. Type it in by hand below if you know it.',
  refUvt: 'UVT',
  refMinimumWage: 'Minimum wage, without the transport allowance',
  refInflationary: 'Inflationary component',
  inflationaryModeTitle: 'How casilla 59 is reached',
  inflationaryModeWorked: 'Work it out',
  inflationaryModeTyped: 'Type it in',
  inflationaryModeWorkedHint: 'The app works it out: the part of casilla 58 that is financial yields, times the year\'s percentage.',
  inflationaryModeTypedHint: 'You type the figure you already know, for example the one on the bank\'s certificate.',
  sheetInflationaryMode: 'Casilla 59',

  salaryButton: 'Bring in the salary recorded in {year}',
  salaryHint: 'You record what reaches your account, which is the net. This box wants the gross: use it only as a starting point and correct it.',
  salarySheetTitle: 'Which category do you record your salary under?',
  salaryEmpty: 'No income recorded in {year}.',
  salaryUsed: 'Took {total} from "{category}", spread over {months} months. That is the NET: replace it with the gross salary in your contract.',

  yieldsButton: 'Bring in the yields and cashback of {year}',
  yieldsHint: 'Yields and cashback go here, in rentas de capital, not in ganancias ocasionales. What the app brings in is approximate: use each bank\'s certificate. Investment accounts are not brought in: add by hand what the fund certifies you realized in the year, and again if you bring the yields in once more.',
  yieldsUndo: 'Undo',
  yieldsNone: 'No yields or cashback recorded in {year}.',
  yieldsUsed: 'Took {gross} of gross yields worked out ({days} days), {estimated} estimated for the days before the app worked them out, {cashback} of cashback and {withheld} of withholding. Approximate: compare it with the banks\' certificates.',
  yieldsFromBank: '{amount} of that is the {months} months you typed from the bank statements, with their withholding.',
  yieldsFromBankOne: '{amount} of that is the month you typed from the bank statement, with its withholding.',
  gmfButton: 'Bring in the 4x1000 of {year}',
  gmfHint: 'Adds up the 4x1000 in your movements of the year: the ones the app worked out and the ones you recorded under the 4x1000 category. Accounts you marked as someone else\'s are left out. Compare it with each bank\'s certificate: if a bank charged you a 4x1000 you did not record, add it by hand.',
  gmfUsed: 'Took {amount} of 4x1000 from {accounts} of your accounts. Compare it with the banks\' certificates.',
  gmfNone: 'No 4x1000 recorded in your accounts in {year}.',
  yieldsInvestments: 'Your investment accounts are not included: add by hand to casilla 58 what the certificate says you realized in the year.',

  sourcesTitle: 'Sources consulted (in Spanish)',

  excelButton: 'Download as Excel',
  excelHint: 'A file like your Excel simulator: you type the yellow boxes and the rest recalculates itself.',
  excelWriting: 'Building the spreadsheet',
  excelSaved: 'Downloaded {file}. The yellow boxes can be changed and everything else recalculates.',
  excelFile: 'income-tax-simulator-{year}.xlsx',

  sheetName: 'Income tax {year}',
  sheetTitle: 'INCOME TAX RETURN SIMULATOR — INDIVIDUAL (Formulario 210)',
  sheetSubtitle: 'Tax year {year} · exported from Finance on {date}',
  sheetBoxColumn: 'Column C = the matching casilla (box) on the DIAN\'s Formulario 210.',
  sheetLegendTyped: 'Manual figure: type it or change it to fit your situation. Everything that depends on it recalculates itself.',
  sheetLegendComputed: 'Automatic calculation: do not edit it, it is locked. If you really need to: Review › Unprotect Sheet.',
  sheetSummary: 'Summary',
  sheetSavePerMonth: 'Monthly saving for the balance to pay',
  sheetLeftPerMonth: 'Left to spend a month',
  sheetEmployment: 'Kind of contract',
  sheetBaseShare: '% of the salary you contribute on (IBC)',
  sheetBaseShareHint: '100% with an ordinary salary, 70% with an integral salary and 40% as self-employed. If your contract changes, adjust this % and the health and pension ones.',
  sheetRateRange: 'Range (UVT)',
  sheetRateMarginal: 'Marginal rate',
  sheetRateFormula: 'Formula',
  sheetRateRow: '(Base − {from}) × {rate}% + {plus} UVT',
  sheetMonth: 'Retención en la fuente (withholding tax) — {month}',
  sheetWithholdingHead: 'Withholding of each month (procedimiento 1, art. 383 E.T.)',
  sheetWithholdingHint: 'The grey figures are worked out by the sheet: each month\'s pay through the table of art. 383, and the prima apart in June and December (art. 385 E.T.). The cesantías and their interest carry no withholding (art. 1.2.4.1.11 DUR 1625). Type your payslip\'s figure over one if it differs.',
  sheetWithholdingIncome: 'Pay of the month',
  sheetWithholdingNet: 'Less contributions',
  sheetWithholdingCapped: 'Exempt and deductions',
  sheetWithholdingBase: 'Base (UVT)',
  sheetWithholdingExempt: '25% exempt of the pay',
  sheetWithholdingPrima: 'Prima',
  sheetWithholdingPrimaBase: 'Prima\'s base (UVT)',
  sheetWithholdingSeverance: 'Cesantías and interest (no withholding)',
  sheetReform: 'Work it out with the 2027 reform (1 = yes, 0 = no)',
  sheetReformHint: 'It changes the rate table, the caps and health by steps, and lowers the deduction per dependant to 40 UVT.',
  sheetPreviousEmployment: 'Kind of salary last year',
  previousTitle: 'Your salary last year',
  previousHint: 'The cesantías (severance pay) and their interest you receive this year are last year\'s: they come only if you had an ordinary salary that year.',
  previousNone: 'I did not work',
  withholdingAuto: 'Worked out by the app',
  withholdingTyped: 'Typed by you',
  withholdingReset: 'Back to the worked-out figure in {month}',
  withholdingSalary: 'Salary {amount} · withheld {withheld}',
  withholdingPrima: 'Prima {amount}',
  withholdingApart: 'withheld apart {amount}',
  withholdingInterest: 'Cesantías\' interest {amount}',
  withholdingSeverance: 'Cesantías to the fund {amount}',
  withholdingNone: 'no withholding',
  sheetPayHead: 'Salary and contributions of each month',
  sheetPayColumn: 'Salary of the month',
  sheetIbcColumn: 'IBC of the month',
  sheetPayHint: 'Grey figures follow the monthly salary. Type over one with the figure of a different month and the sheet works out its IBC and its contributions again, in the columns on the right.',
  sheetPayMonth: 'Salary of {month}',
  sheetPayslipHead: 'Your payslip, month by month',
  sheetPayslipHint: 'What reaches your account each month: salary, prima (June and December), interest on cesantías (January) and other labour income spread out, less contributions, withholding tax, payroll voluntary contributions and prepaid health spread out. In the last column, what is left free that month: plus your other income, less your own voluntary contributions, your housing or ICETEX interest and what you set aside for the tax, from the summary below.',
  sheetPayslipMonth: 'Payslip of {month}',
  sheetPayslipGross: 'You are paid',
  sheetPayslipContributions: 'Contributions',
  sheetPayslipWithheld: 'Withholding',
  sheetPayslipOthers: 'Other deductions',
  sheetHealthColumn: 'Health',
  sheetPensionColumn: 'Pension',
  sheetSolidarityColumn: 'Solidarity fund',
  sheetContribColumn: 'Contributions of the month',
  sheetExtra: 'Additional withholding {n}',
  sheetBox: 'Csl. {box}',
  yieldsWithholdingLabel: 'Withholding on yields (approx.)',

  extraConcept: 'Description',

  payTitle: 'Salary and contributions of each month',
  paySame: 'Every month with the monthly salary',
  payOneChanged: '1 month with a different salary',
  payManyChanged: '{count} months with a different salary',
  payHint: 'Tap a month\'s salary or one of its percentages to change it. Health, pension and the solidarity fund come with the percentage the law sets for your kind of work; if you type another, the app works that month out again.',
  payWhy: 'For example, office equipment handed over in your name that counts as salary, a raise or a month without work (type 0). That month\'s withholding is worked out by itself in Retenciones y anticipos (withholding and advance payments).',
  payUsual: 'Same as the monthly salary',
  payNotWorked: 'Not worked',
  payChanged: 'Different',
  payIbc: 'IBC {amount}',
  paySalary: 'Gross salary of the month',
  payNone: 'Not due',
  payRateOf: '{part} percentage for {month}',
  payHealth: 'Health',
  payPension: 'Pension',
  paySolidarity: 'Solidarity',
  payTotal: 'Total',
  payYear: 'Year total',
  payReset: 'Back to the monthly salary in {month}',
  rateTableTitle: 'Rate table (art. 241 E.T.)',
  rateBand: 'From {from} UVT',
  rateApplies: 'Your income falls here',

  close: 'Close',
  toTop: 'Go to the top',
  toBottom: 'Go to the bottom',
  collapseAll: 'Fold every section',
  expandAll: 'Unfold every section',

  disclaimer: 'A personal support tool. It does not replace an accountant or the official return filed with the DIAN.',

  and: 'and',
};

/** The words of every section and row, by section id. */
export const TAX_FORM_EN: Readonly<Record<string, SectionWords>> = {
  situation: {
    title: 'Your situation',
    rows: {
      'input.dependents': {
        label: 'Financial dependants',
        hint: 'As an employee you deduct both the 10% (art. 387) and 72 UVT for each one, up to 4 (art. 336). Self-employed, only one of the two: the app takes whichever lowers your tax more.',
      },
    },
  },

  parameters: {
    title: 'This year\'s parameters',
    subtitle: 'Set by law every year. Rarely touched.',
    rows: {
      'input.uvtMinor': {
        label: 'UVT value',
        hint: 'The DIAN sets it by resolution every December, for the following year.',
      },
      'input.minimumWageMinor': {
        label: 'Monthly minimum wage',
        hint: 'Without the transport allowance, which is not salary. It keeps the IBC (contribution base) between 1 and 25 minimum wages and sets the steps of the solidarity fund.',
      },
      'input.labourExemptScaled': { label: 'Exempt employment income %', hint: 'Art. 206 num. 10 E.T.' },
      'input.labourExemptCapUvt': { label: 'Exempt employment income cap (UVT a year)', hint: 'Ley 2277 de 2022.' },
      'input.dependentMonthlyCapUvt': { label: 'Cap of the 10 % for dependants (UVT a month)', hint: 'Art. 387 E.T.' },
      'input.healthPolicyCapUvt': { label: 'Health deduction cap (UVT a month)', hint: 'Art. 387 E.T.' },
      'input.globalCapScaled': { label: 'Overall limit on exemptions and deductions %', hint: 'Art. 336 num. 3 E.T.' },
      'input.globalCapUvt': { label: 'Overall limit cap (UVT a year)', hint: 'Art. 336 num. 3 E.T.' },
      'input.dependentUvt': { label: 'UVT per dependant a year', hint: 'Art. 336 E.T.' },
      'input.eInvoiceCapUvt': { label: 'Electronic invoice deduction cap (UVT)', hint: 'Art. 336 num. 5 E.T.' },
      'input.voluntaryCapUvt': { label: 'Voluntary contribution cap (UVT a year)', hint: 'Art. 126-1 E.T.' },
      'input.voluntaryIncomeShareScaled': { label: 'Voluntary contribution cap (% of income)', hint: 'Art. 126-1 E.T.' },
    },
  },

  labour: {
    title: '1. Rentas de trabajo',
    titleGloss: 'employment income',
    subtitle: 'Casillas 32 to 42',
    rows: {
      'input.monthlySalaryMinor': {
        label: 'Gross monthly salary',
        hint: 'The one in your contract, before deductions. If one month was different, change it in "Salary of each month".',
      },
      'input.nonSalaryMonthlyMinor': {
        label: 'Of that salary, payments that are not salary',
        hint: 'Optional, almost always 0: bonuses or allowances agreed as non-salary. They are still income, but they do not count for the IBC except what passes 40% of your pay (Ley 1393 de 2010, art. 30).',
      },
      'input.monthsWorked': {
        label: 'Months worked in the year',
        hint: 'Counted from January. If you started later, put 0 in "Salary of each month" for the months you did not work.',
      },
      'input.otherLabourIncomeMinor': {
        label: 'Other employment income in the year',
        hint: 'Bonuses, commissions, non-statutory bonuses (primas extralegales), holidays paid in cash and the transport allowance. The prima de servicios and the cesantías do not go here: they have boxes of their own.',
      },
      'input.servicePrimaMinor': {
        label: 'Service bonus of the year (prima de servicios)',
        hint: 'Half a month\'s salary in June and half in December (CST art. 306). It is employment income and is taxed like the salary, but it does not count for the IBC (contribution base). The app works it out from your salary of each month; if your payslip says another figure, type it. Clear the figure for the app to work it out again.',
      },
      'input.previousMonthlySalaryMinor': {
        label: 'Monthly salary last year',
        hint: 'The cesantías that arrive this year are one month of that salary. The app puts this year\'s salary; if last year\'s was different, type it. Clear the figure for the app to work it out again.',
      },
      'input.severanceMinor': {
        label: 'Severance pay (cesantías) deposited or paid this year',
        hint: 'Declared in the year the employer deposits them in the fund, usually in February, or pays them to you (art. 27 E.T.): they are last year\'s. The app puts one month of last year\'s salary; the exact figure is on your fund\'s certificate. This year\'s are declared next year, unless they are paid to you when the contract ends. If last year you had an integral salary or did not work, there are none. Clear the figure for the app to work it out again.',
      },
      'input.severanceInterestMinor': {
        label: 'Interest on severance (intereses sobre cesantías) paid this year',
        hint: '12% of last year\'s cesantías, which the employer pays by 31 January at the latest (Ley 52 de 1975). Declared in the year they are paid to you, and January\'s withholding includes them. Clear the figure for the app to work it out again.',
      },
      'computed.grossLabourMinor': { label: 'Total ingresos brutos de trabajo', gloss: 'total gross employment income' },

      'note.0': { text: 'Mandatory social security contributions. They are subtracted as ingresos no constitutivos de renta (income that is not taxable).' },
      'computed.monthlyBaseMinor': {
        label: 'Monthly contribution base (IBC)',
        hint: 'The whole salary if ordinary, 70% if integral, 40% if you are self-employed. Without the non-salary payments, except what passes 40%.',
      },
      'computed.nonSalaryExcessMinor': {
        label: 'Of the non-salary payments, what does count for the IBC',
        hint: 'What passes 40% of your monthly pay. Already added into the IBC.',
      },
      'input.healthScaled': { label: 'Health contribution %', hint: '{healthRule}' },
      'input.pensionScaled': { label: 'Pension contribution %', hint: '4% as an employee, 16% as self-employed.' },
      'input.solidarityScaled': {
        label: 'Pension solidarity fund %',
        hint: 'Used while there is no minimum wage under This year\'s parameters. With one, it works itself out: 1% from 4 minimum wages, rising to 2% (Ley 797 de 2003).',
      },
      'computed.solidarityRateScaled': { label: 'Solidarity % applied' },
      'computed.healthMinor': { label: 'Health contribution for the year' },
      'computed.pensionMinor': { label: 'Pension contribution for the year' },
      'computed.solidarityMinor': { label: 'Solidarity fund contribution for the year' },
      'computed.contributionsMinor': { label: 'Total aportes obligatorios', gloss: 'total mandatory contributions' },
      'computed.labourNetMinor': { label: 'Renta líquida de trabajo', gloss: 'net employment income' },
    },
  },

  fees: {
    title: '2. Rentas de trabajo sin relación laboral',
    titleGloss: 'work income without an employment contract',
    subtitle: 'Casillas 43 to 46',
    rows: {
      'note.0': {
        text: 'Work of yours you are not paid for as an employee: fees (honorarios), commissions, '
            + 'personal services, emoluments. Article 103 of the E.T. says all of it is '
            + 'renta de trabajo (employment income), whether you are an employee or not. It has a '
            + 'column of its own because here you CAN subtract what it cost you to earn it: an '
            + 'employee has no costs, someone who bills for their services does. If you are only '
            + 'salaried, leave this section at zero.',
      },
      'input.feeIncomeMinor': {
        label: 'Ingresos brutos',
        gloss: 'gross income',
        hint: 'Everything you billed in the year for fees, commissions or services, before '
            + 'subtracting anything. If tax was withheld, enter the gross amount, not what reached your account.',
      },
      'input.feeNonTaxableMinor': {
        label: 'Ingresos no constitutivos de renta',
        gloss: 'income that is not taxable',
        hint: 'The part the law says is not income. The most common: the mandatory health and '
            + 'pension contributions you paid on this income (arts. 55 and 56 E.T.). If you have '
            + 'none, leave it at zero.',
      },
      'input.feeCostsMinor': {
        label: 'Costos y deducciones procedentes',
        gloss: 'allowable costs and deductions',
        hint: 'What you spent to produce that income and can back with receipts: supplies, '
            + 'transport for the service, rent of the premises. Careful: whoever subtracts costs '
            + 'here CANNOT also take the 25% exempt income (renta exenta) of art. 206 num. 10 on '
            + 'this same income. To be confirmed with your accountant before using it on a return.',
      },
      'computed.feeNetMinor': {
        label: 'Renta líquida',
        gloss: 'net income',
        hint: 'Casilla 43 minus 44 minus 45. It is never negative.',
      },
    },
  },

  capital: {
    title: '3. Rentas de capital',
    titleGloss: 'capital income: interest, yields…',
    subtitle: 'Casillas 58 to 62',
    rows: {
      'input.capitalIncomeMinor': {
        label: 'Yields, cashback and rent',
        hint: 'Interest and financial yields from your accounts, cashback, rent and royalties. The button below brings in the app\'s; you can also type them. What the app has no record of goes in the boxes further down, which add up on their own.',
      },
      'input.typedYieldMinor': {
        label: 'Yields the app has no record of',
        hint: 'For example, what an investment fund certifies you realized on a withdrawal. It adds to casilla 58 and to the financial yields. Bringing in the app\'s does not erase it.',
      },
      'input.typedYieldWithheldMinor': {
        label: 'Withholding on those yields',
        hint: 'The withholding tax taken from those yields. It adds to your withholding.',
      },
      'input.typedCashbackMinor': {
        label: 'Cashback the app has no record of',
        hint: 'Cashback you did not record in the app, such as the kind credited straight to the card. It adds to casilla 58. Bringing in the app\'s does not erase it.',
      },
      'computed.capitalTotalMinor': {
        label: 'Ingresos brutos por rentas de capital',
        gloss: 'gross capital income',
        hint: 'The app\'s figure or what you typed, plus the yields and cashback the app has no record of.',
      },
      'input.financialYieldMinor': {
        label: 'Of which, financial yields',
        hint: 'Interest from accounts, CDTs and funds. Only these carry the inflationary component: cashback and rent do not. Yields the app has no record of are added on their own.',
      },
      'input.inflationaryScaled': {
        label: 'Inflationary component of the year %',
        hint: 'DANE inflation divided by the Superfinanciera deposit rate (art. 40-1 E.T.). It is published the following year.',
      },
      'input.capitalNonTaxableTypedMinor': {
        label: 'Certified inflationary component',
        hint: 'The figure on the bank\'s certificate. It is used as it is; it is only cut back if it exceeds casilla 58.',
      },
      'computed.capitalNonTaxableMinor': {
        label: 'Ingresos no constitutivos de renta',
        gloss: 'income that is not taxable',
        hint: 'The inflationary part of financial yields - componente inflacionario (arts. 38 to 41 E.T.).',
      },
      'input.capitalCostsMinor': { label: 'Costos y deducciones procedentes', gloss: 'allowable costs and deductions' },
      'computed.capitalNetMinor': {
        label: 'Renta líquida de capital',
        gloss: 'net capital income',
        hint: 'Casilla 58 minus 59 minus 60. It is never negative.',
      },
      'input.passiveCapitalMinor': {
        label: 'Rentas líquidas pasivas - ECE',
        gloss: 'passive income of a controlled foreign company',
        hint: 'Only if you control a company abroad (an ECE: entidad controlada del exterior, '
            + 'arts. 882 to 893 E.T.). Its passive income - interest, dividends, royalties, rent - '
            + 'is declared in the year the company earns it, even if it has not paid it out to '
            + 'you. It goes here because that income is capital income by nature. Holding an '
            + 'account or shares abroad is NOT this: this is controlling the company. If that is '
            + 'not your case, leave it at zero.',
      },
    },
  },

  other: {
    title: '4. Rentas no laborales',
    titleGloss: 'non-employment income',
    subtitle: 'Casillas 74 to 78',
    rows: {
      'input.otherIncomeMinor': {
        label: 'Ingresos brutos por rentas no laborales',
        gloss: 'gross non-employment income',
        hint: 'Sales, crypto-asset operations, sale of fixed assets you held for less than two years. Yields and cashback do not go here.',
      },
      'input.otherCostsMinor': { label: 'Costos y deducciones procedentes', gloss: 'allowable costs and deductions' },
      'computed.otherNetMinor': { label: 'Renta líquida no laboral', gloss: 'net non-employment income' },
    },
  },

  general: {
    title: 'Cédula general',
    titleGloss: 'general schedule',
    rows: {
      'computed.generalNetMinor': {
        label: 'Renta líquida cédula general',
        gloss: 'net income of the general schedule',
        hint: 'Employment plus capital plus non-employment.',
      },
    },
  },

  capped: {
    title: '5. Rentas exentas y deducciones',
    titleGloss: 'exempt income and deductions',
    subtitle: 'Limited to 40% or {globalCap} UVT · Casillas 35 to 41',
    rows: {
      'input.voluntaryPayrollMinor': {
        label: 'Voluntary AFC, FVP or AVC contributions through payroll',
        hint: 'What your employer transfers straight to the fund.',
      },
      'input.voluntaryOwnMinor': { label: 'Your own voluntary contributions', hint: 'What you contribute outside payroll.' },
      'computed.voluntaryMinor': { label: 'Total voluntary contributions' },
      'computed.voluntaryExemptMinor': {
        label: 'Aportes voluntarios exentos', gloss: 'exempt voluntary contributions',
        hint: 'Only up to 30% of your income for the year and 3.800 UVT (arts. 126-1 and 126-4 E.T.). What goes past that is not exempt.',
      },
      'input.housingInterestMinor': { label: 'Intereses de vivienda o ICETEX', gloss: 'mortgage or student loan interest' },
      'computed.housingDeductionMinor': {
        label: 'Deducción por intereses de vivienda', gloss: 'mortgage interest deduction',
        hint: 'Capped at 1.200 UVT a year (art. 119 E.T.).',
      },
      'input.severanceAverageSalaryMinor': {
        label: 'Average monthly salary of the last 6 months',
        hint: 'It decides how much of the cesantías and their interest is exempt (art. 206 num. 4 E.T.): all of it up to 350 UVT a month; 90% up to 410; 80% up to 470; 60% up to 530; 40% up to 590; 20% up to 650; nothing above that. The app puts your monthly salary; if it changed in those months, type the average. Clear the figure for the app to work it out again.',
      },
      'computed.severanceExemptScaled': { label: 'Exempt share of the cesantías' },
      'computed.severanceExemptMinor': {
        label: 'Cesantías e intereses exentos', gloss: 'exempt severance and its interest',
        hint: 'Exempt income of art. 206 num. 4 E.T. It counts inside the 40% limit (DIAN, Concepto 17371 de 2025). No withholding is taken from it.',
      },
      'computed.labourExemptBaseMinor': {
        label: 'Base for the 25% exempt income',
        hint: 'Art. 206 num. 10 E.T.: the 25% is worked out after taking from your employment payments the mandatory contributions, the cesantías, the other exempt income and the deductions of this section. If you claim no costs, your fees count too.',
      },
      'computed.labourExemptMinor': {
        label: 'Renta exenta de trabajo',
        gloss: 'exempt employment income',
        hint: '25% of the base above, capped at {exemptCap} UVT a year.',
      },
      'computed.dependentDeductionMinor': {
        label: 'Deducción por dependiente',
        gloss: 'dependant deduction',
        hint: '10% of employment income, capped at 32 UVT a month. Only with at least one dependant. Without an employment contract, each dependant gives the 10% or the 72 UVT, not both: the app picks whichever suits you better.',
      },
      'input.healthPolicyMinor': {
        label: 'Prepaid medicine or health insurance payments',
        hint: 'Only what you paid in the year, for yourself, your spouse or your children.',
      },
      'computed.healthPolicyMinor': { label: 'Deducción por salud', gloss: 'health deduction', hint: 'Capped at 16 UVT a month.' },
      'input.otherDeductionsMinor': { label: 'Otras deducciones', gloss: 'other deductions' },
      'input.gmfPaidMinor': {
        label: 'The 4x1000 you paid in the year',
        hint: 'The tax on financial transactions your banks charged you in the year. You can bring it in from the app or type it by hand.',
      },
      'input.gmfTypedMinor': {
        label: 'The 4x1000 the app has no record of',
        hint: 'What you were charged that is not in your movements, for example the one inside a transfer\'s amount. Bringing in the app\'s does not erase it.',
      },
      'computed.gmfTotalMinor': {
        label: 'The year\'s 4x1000',
        hint: 'Compare it with each bank\'s certificate.',
      },
      'computed.gmfDeductionMinor': {
        label: 'Deducción del 4x1000 (50%)', gloss: '4x1000 deduction (50%)',
        hint: 'Half of the 4x1000 paid in the year is deductible, whether or not it has to do with your work (art. 115 E.T.). It counts inside the 40% cap. You need each bank\'s certificate.',
      },
      'computed.dependentsInCapMinor': {
        label: 'Dependants, inside the limit',
        hint: 'Under the 2027 reform, each dependant (up to 4) gives 40 UVT, which count inside the overall limit.',
      },
      'computed.beforeCapMinor': { label: 'Exempt income and deductions added up, before the limit' },
      'computed.capMinor': { label: 'Applicable limit', hint: 'The lower of 40% of the cédula general and {globalCap} UVT.' },
      'computed.cappedMinor': {
        label: 'Rentas exentas y deducciones limitadas',
        gloss: 'exempt income and deductions after the limit',
      },
    },
  },

  uncapped: {
    title: '6. Deductions with no limit',
    subtitle: 'Outside the 40% or {globalCap} UVT limit',
    rows: {
      'computed.dependentsMinor': {
        label: 'Deducción por dependientes económicos',
        gloss: 'deduction for dependants',
        hint: '72 UVT for each one, up to 4, never more than your net employment income. Without an employment contract, the dependant who gives the 10% does not also give the 72 UVT. Under the 2027 reform it is 40 UVT for each one.',
      },
      'input.eInvoicePurchasesMinor': {
        label: 'Purchases with an electronic invoice',
        hint: 'Paid electronically and not already in another casilla.',
      },
      'computed.eInvoiceMinor': {
        label: 'Deducción del 1% por factura electrónica',
        gloss: '1% electronic invoice deduction',
        hint: 'Capped at 240 UVT.',
      },
      'computed.deductionsMinor': { label: 'Total rentas exentas y deducciones', gloss: 'total exempt income and deductions' },
    },
  },

  tax: {
    title: 'Tax',
    rows: {
      'computed.taxableMinor': { label: 'Renta líquida ordinaria', gloss: 'ordinary net income' },
      'computed.taxableUvt': { label: 'Taxable net income in UVT' },
      'input.occasionalTaxMinor': {
        label: 'Impuesto de ganancias ocasionales',
        gloss: 'occasional gains tax',
        hint: 'Sale of assets you held for 2 years or more, prizes, inheritances. Yields do not go here: they are rentas de capital.',
      },
      'computed.taxMinor': { label: 'Impuesto neto de renta', gloss: 'net income tax' },
    },
  },

  withholding: {
    title: 'Retenciones y anticipos',
    titleGloss: 'withholding and advance payments',
    subtitle: 'Casillas 130 to 132',
    rows: {
      'note.0': { text: 'Tax withheld from your payroll, month by month. The app works it out with procedimiento 1 (arts. 383 and 385 E.T.): from each month\'s salary it takes that month\'s contributions, the deductions and the 25% exempt income, with the monthly caps, and applies the table. The prima of June and December has its own withholding, worked out apart. The cesantías and their interest carry no withholding (art. 1.2.4.1.11 DUR 1625). If your payslip says another figure, type it over.' },
      'computed.monthlyWithheldMinor': { label: 'Withholding on your salary in the year' },
      'note.1': { text: 'Withholding for other items: financial yields, fees, sale of assets.' },
      'computed.extraWithheldMinor': { label: 'Other withholding taken from you in the year' },
      'computed.withheldMinor': { label: 'Total retenciones del año', gloss: 'total withholding for the year' },
      'input.creditFromLastYearMinor': {
        label: 'Saldo a favor del año anterior',
        gloss: 'last year\'s credit balance',
        hint: 'Without a refund or offset request.',
      },
      'input.advancePaidMinor': { label: 'Anticipo de renta del año anterior', gloss: 'advance paid last year' },
    },
  },

  settle: {
    title: 'Final settlement',
    rows: {
      'computed.taxMinor': { label: 'Total impuesto a cargo', gloss: 'total tax due' },
      'computed.creditedMinor': { label: 'Withholding, advances and credit balance' },
      'computed.toPayMinor': { label: 'Saldo a pagar', gloss: 'balance to pay' },
      'computed.inFavourMinor': { label: 'Saldo a favor', gloss: 'balance in your favour' },
    },
  },

  planning: {
    title: "What's left each month",
    subtitle: 'To spend, once everything below is paid and set aside',
    rows: {
      'note.0': { text: 'From your salary, on average a month: the prima and the interest on your cesantías, if you receive them, are spread over the 12 months.' },
      'computed.payrollInPerMonthMinor': { label: 'Your salary a month', hint: '{inHand}' },
      'computed.contributionsPerMonthMinor': { label: 'Less health, pension and solidarity' },
      'computed.payrollWithheldPerMonthMinor': { label: 'Less payroll withholding tax' },
      'computed.voluntaryPayrollPerMonthMinor': { label: 'Less voluntary contributions through the payroll' },
      'computed.healthPaidPerMonthMinor': {
        label: 'Less prepaid health and health policies',
        hint: 'What you wrote that you pay in the year, spread over the months. It is usually taken from the payroll.',
      },
      'computed.payrollLeftPerMonthMinor': {
        label: 'Left from your salary',
        hint: 'It is the average of the year. What reaches you on each month\'s payslip changes in the months with the prima or with the interest on your cesantías.',
      },
      'note.1': { text: 'From your other income: fees, yields and other income that does not come through the payroll.' },
      'computed.otherInPerMonthMinor': { label: 'Your other income a month' },
      'computed.otherWithheldPerMonthMinor': {
        label: 'Less what was withheld from that income',
        hint: 'What you wrote in "Retenciones adicionales", spread over the months. The app does not work this withholding out: you write it.',
      },
      'computed.otherLeftPerMonthMinor': { label: 'What your other income adds' },
      'note.2': { text: 'What you pay on your own and what you set aside for the tax.' },
      'computed.voluntaryOwnPerMonthMinor': {
        label: 'Less your own voluntary contributions',
        hint: 'What you put in outside the payroll, spread over the months.',
      },
      'computed.housingPaidPerMonthMinor': {
        label: 'Less housing or ICETEX interest',
        hint: 'What you wrote that you pay in the year, spread over the months.',
      },
      'computed.savePerMonthMinor': {
        label: 'Less what you set aside for the tax',
        hint: 'Set it aside every month and the tax payment arrives with the money already saved.',
      },
      'computed.leftPerMonthMinor': {
        label: 'Left to spend a month',
        hint: "It is an average over the year. It only takes away the payments you wrote in this simulator: other debts or fixed bills are not here. Nor does it add a refund you may get.",
      },
    },
  },

  voluntary: {
    title: 'Best voluntary contribution',
    subtitle: 'AFC, FVP or AVC',
    rows: {
      'computed.roomMinor': { label: 'Room left within the limit', hint: 'How much voluntary contribution still fits in the 40% or {globalCap} UVT limit. It already counts that each contribution lowers the 25% exempt income a little.' },
      'computed.voluntaryCeilingMinor': {
        label: 'Voluntary contribution cap',
        hint: 'The lower of 3.800 UVT and 30% of your income.',
      },
      'computed.voluntaryOptimalMinor': { label: 'Recommended voluntary contribution' },
      'computed.voluntaryMissingMinor': { label: 'Still to transfer' },
      'computed.voluntaryMissingPerMonthMinor': { label: 'Still to transfer, spread by month' },
    },
  },

  notes: {
    title: 'Notes and assumptions',
    rows: {
      'note.0': { text: 'The IBC (contribution base) depends on the kind of contract: the whole salary if ordinary, 70% if integral and 40% if you are self-employed.' },
      'note.1': { text: 'The 1% electronic invoice deduction does not compete for the overall limit (art. 336 num. 5 E.T.). Nor does the 72 UVT per dependant, not even under the 2027 reform, which lowers it to 40 UVT.' },
      'note.2': { text: 'The 40% or {globalCap} UVT limit is worked out on the net income of the cédula general (casilla 91).' },
      'note.3': { text: 'It covers the cédula general. It does not include the pensions or dividends cédulas.' },
      'note.4': { text: 'Check the UVT and the caps every year: the law can change them.' },
      'note.5': { text: 'Financial yields go in rentas de capital (casilla 58). Their inflationary component is ingreso no constitutivo de renta, income that is not taxable (casilla 59), and the net capital income lands in casilla 61.' },
      'note.6': { text: 'Cashback is added to rentas de capital with no inflationary component. We found no DIAN ruling on cashback: it is an assumption to confirm with an accountant.' },
      'note.7': { text: 'Casillas 43 to 57 are for fees (honorarios) of self-employed people who subtract costs and expenses instead of the 25% exempt income. This simulator covers casillas 43 to 46 in section 2; the rest of that column (casillas 47 to 57) not yet. If you do not subtract costs, your fees go in rentas de trabajo (casilla 32), as self-employed.' },
      'note.8': { text: 'None of this has been confirmed with an accountant yet.' },
    },
  },
};

import { bus } from './eventBus.js';

export const MONTH_NAMES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
export const FULL_MONTH_NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export const DEFAULT_CONFIG = {
  greenThreshold: 1.2,
  amberThreshold: 2.0,
  firstPurchaseDays: 60,
  paretoA: 80,
  paretoB: 95,
  workDaysPerWeek: 6,
  defaultCurrency: 'PEN',
  defaultExchangeRate: 3.75,
  darkMode: false,
  margins: {
    'Urea Granel': 18,
    'Urea Envasada': 24,
    'Refrigerantes': 32,
    'Lubricantes y Grasas': 26,
    'Equipos y Accesorios': 30
  },
  visibleSections: {
    'sec-kpis': true,
    'sec-yoy': true,
    'sec-asesor': true,
    'sec-origin': true,
    'sec-forecast': true,
    'sec-sku-demand': true,
    'sec-matrix-abc': true,
    'sec-alertas': true,
    'sec-producto': true,
    'sec-pago': true,
    'sec-sku-ranking': true
  }
};

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem('suite_pro_config') || '{}');
    return {
      ...DEFAULT_CONFIG,
      ...saved,
      margins: { ...DEFAULT_CONFIG.margins, ...(saved.margins || {}) },
      visibleSections: { ...DEFAULT_CONFIG.visibleSections, ...(saved.visibleSections || {}) }
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export const store = {
  fileName: '',
  modeLabel: '',
  rawDetalle: [],
  rawCabecera: [],
  rawClientes: [],
  abcMap: {},
  config: loadConfig(),

  filters: {
    year: 'ALL',
    month: 'ALL',
    day: 'ALL',
    advisor: 'ALL',
    category: 'ALL',
    abc: 'ALL',
    paymentType: 'ALL', // ALL | CONTADO | CREDITO_CORTO | CREDITO_LARGO
    crmState: 'ALL',    // ALL | SIN_GESTION | CON_GESTION
    currency: 'PEN',
    exchangeRate: 3.75
  },

  advisorQuotas: JSON.parse(localStorage.getItem('crm_advisor_quotas') || '{}'),
  clientCRM: JSON.parse(localStorage.getItem('crm_client_notes') || '{}'),

  computed: {
    filteredDet: [],
    filteredClients: [],
    totalSales: 0,
    estimatedGrossProfit: 0,
    prevSales: 0,
    yoyPctValue: null,
    uniqueInvoices: 0,
    avgTicket: 0,
    avgLitersPerInvoice: 0,
    totalLiters: 0,
    periodQuota: 0,
    quotaPct: 0,
    expectedPacePct: 100,
    monthsMultiplier: 1,
    repRate: 0,
    avgCycleEMA: 0,
    netRetentionBalance: { gained: 0, atRisk: 0, net: 0 },
    salesOrigin: { recurrent: 0, recovered: 0, newClients: 0 },
    urgentCount: 0,
    urgentABCount: 0
  }
};

store.filters.currency = store.config.defaultCurrency;
store.filters.exchangeRate = store.config.defaultExchangeRate;

export function formatMoney(val, curr = store.filters.currency) {
  const prefix = curr === 'USD' ? 'US$ ' : 'S/ ';
  return prefix + Number(val || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function getRowAmount(row, curr = store.filters.currency, tc = store.filters.exchangeRate) {
  const pen = Number(row.Monto_Linea_Prorrateado_PEN) || 0;
  const usd = Number(row.Monto_Linea_Prorrateado_USD) || 0;
  if (curr === 'PEN') return pen;
  if (curr === 'USD') return usd;
  return pen + (usd * tc);
}

export function getClientAmount(c, curr = store.filters.currency, tc = store.filters.exchangeRate) {
  const pen = Number(c.Total_PEN) || 0;
  const usd = Number(c.Total_USD) || 0;
  if (curr === 'PEN') return pen;
  if (curr === 'USD') return usd;
  return pen + (usd * tc);
}

export function saveConfigAndRebuild(newCfg, rebuildCallback) {
  store.config = {
    ...store.config,
    ...newCfg,
    margins: { ...store.config.margins, ...(newCfg.margins || {}) },
    visibleSections: { ...store.config.visibleSections, ...(newCfg.visibleSections || {}) }
  };
  localStorage.setItem('suite_pro_config', JSON.stringify(store.config));
  applyThemeAndVisibility();
  if (rebuildCallback && store.rawDetalle.length) {
    rebuildCallback();
  }
  recomputeAndNotify();
}

export function applyThemeAndVisibility() {
  if (store.config.darkMode) document.body.classList.add('dark-mode');
  else document.body.classList.remove('dark-mode');

  Object.entries(store.config.visibleSections).forEach(([secId, isVis]) => {
    const el = document.getElementById(secId);
    if (el) {
      if (isVis) el.classList.remove('hidden-widget');
      else el.classList.add('hidden-widget');
    }
  });
}

export function setDataset({ fileName, modeLabel, detalle, cabecera, clientes }) {
  store.fileName = fileName;
  store.modeLabel = modeLabel;
  store.rawDetalle = detalle;
  store.rawCabecera = cabecera;
  store.rawClientes = clientes;

  store.abcMap = {};
  clientes.forEach(c => { store.abcMap[c.RUC_DNI] = c.Segmento_ABC; });

  const advisors = [...new Set(cabecera.map(r => r.Asesor))].sort();
  const uniqueMonths = new Set(cabecera.map(r => r.Año_Mes)).size || 1;
  advisors.forEach(adv => {
    if (store.advisorQuotas[adv] === undefined) {
      const advTotal = cabecera.filter(c => c.Asesor === adv).reduce((s, c) => s + (Number(c.Total_PEN) || 0), 0);
      store.advisorQuotas[adv] = Math.round((advTotal / uniqueMonths) / 500) * 500 || 25000;
    }
  });

  const years = [...new Set(cabecera.map(r => r.Año))].sort((a, b) => b - a);
  store.filters.year = years.length ? String(years[0]) : 'ALL';

  bus.emit('data:loaded', store);
  recomputeAndNotify();
}

export function updateFilter(key, value) {
  store.filters[key] = value;
  recomputeAndNotify();
}

export function setMultipleFilters(partialFilters) {
  store.filters = { ...store.filters, ...partialFilters };
  bus.emit('filters:synced', store.filters);
  recomputeAndNotify();
}

export function resetAllFilters() {
  const years = [...new Set(store.rawCabecera.map(r => r.Año))].sort((a, b) => b - a);
  store.filters = {
    year: years.length ? String(years[0]) : 'ALL',
    month: 'ALL',
    day: 'ALL',
    advisor: 'ALL',
    category: 'ALL',
    abc: 'ALL',
    paymentType: 'ALL',
    crmState: 'ALL',
    currency: store.config.defaultCurrency,
    exchangeRate: store.config.defaultExchangeRate
  };
  bus.emit('filters:synced', store.filters);
  recomputeAndNotify();
}

export function saveQuotasMap(newQuotas) {
  store.advisorQuotas = { ...store.advisorQuotas, ...newQuotas };
  localStorage.setItem('crm_advisor_quotas', JSON.stringify(store.advisorQuotas));
  recomputeAndNotify();
}

export function saveClientCRMNote(ruc, status, note) {
  store.clientCRM[String(ruc)] = {
    status,
    note,
    updatedAt: new Date().toISOString().split('T')[0]
  };
  localStorage.setItem('crm_client_notes', JSON.stringify(store.clientCRM));
  recomputeAndNotify();
}

function matchPaymentType(cond, filterType) {
  if (filterType === 'ALL') return true;
  const c = String(cond || '').toUpperCase();
  if (filterType === 'CONTADO') return c === 'CONTADO';
  if (filterType === 'CREDITO_CORTO') return c === '7 DIAS' || c === '15 DIAS';
  if (filterType === 'CREDITO_LARGO') return ['20 DIAS', '30 DIAS', '45 DIAS', '60 DIAS'].includes(c);
  return true;
}

export function recomputeAndNotify() {
  const f = store.filters;
  const tc = Math.max(0.1, Number(f.exchangeRate) || 3.75);

  // 1. Filtrar transacciones de detalle
  const filteredDet = store.rawDetalle.filter(r => {
    if (f.year !== 'ALL' && String(r.Año) !== f.year) return false;
    if (f.month !== 'ALL' && String(r.Mes_Num) !== f.month) return false;
    if (f.day !== 'ALL' && String(r.Dia_Num) !== f.day) return false;
    if (f.advisor !== 'ALL' && r.Asesor !== f.advisor) return false;
    if (f.category !== 'ALL' && r.Categoria_Producto !== f.category) return false;
    if (f.abc !== 'ALL' && store.abcMap[r.RUC_DNI] !== f.abc) return false;
    if (!matchPaymentType(r.Condicion_Pago, f.paymentType)) return false;
    if (f.crmState !== 'ALL') {
      const hasCrm = !!(store.clientCRM[r.RUC_DNI] && (store.clientCRM[r.RUC_DNI].status || store.clientCRM[r.RUC_DNI].note));
      if (f.crmState === 'CON_GESTION' && !hasCrm) return false;
      if (f.crmState === 'SIN_GESTION' && hasCrm) return false;
    }
    return true;
  });

  // 2. Sincronizar Cartera de Clientes con los filtros activos (Unificación de Verdad)
  const hasTransactionalFilter = (f.year !== 'ALL' || f.month !== 'ALL' || f.day !== 'ALL' || f.category !== 'ALL' || f.paymentType !== 'ALL');
  const activeRucsInPeriod = new Set(filteredDet.map(r => r.RUC_DNI));

  const filteredClients = store.rawClientes.filter(c => {
    if (f.advisor !== 'ALL' && c.Asesor_Principal !== f.advisor) return false;
    if (f.abc !== 'ALL' && c.Segmento_ABC !== f.abc) return false;
    if (f.crmState !== 'ALL') {
      const hasCrm = !!(store.clientCRM[c.RUC_DNI] && (store.clientCRM[c.RUC_DNI].status || store.clientCRM[c.RUC_DNI].note));
      if (f.crmState === 'CON_GESTION' && !hasCrm) return false;
      if (f.crmState === 'SIN_GESTION' && hasCrm) return false;
    }
    if (hasTransactionalFilter && !activeRucsInPeriod.has(c.RUC_DNI)) return false;
    return true;
  });

  const totalSales = filteredDet.reduce((acc, r) => acc + getRowAmount(r, f.currency, tc), 0);
  const estimatedGrossProfit = filteredDet.reduce((acc, r) => {
    const amt = getRowAmount(r, f.currency, tc);
    const marginPct = (Number(store.config.margins[r.Categoria_Producto]) || 20) / 100;
    return acc + amt * marginPct;
  }, 0);

  const totalLiters = filteredDet.reduce((acc, r) => acc + (Number(r.Litros_Equivalentes) || 0), 0);
  const uniqueInvoices = new Set(filteredDet.filter(r => getRowAmount(r, f.currency, tc) > 0).map(r => r.Factura)).size;
  const avgTicket = uniqueInvoices > 0 ? totalSales / uniqueInvoices : 0;
  const avgLitersPerInvoice = uniqueInvoices > 0 ? totalLiters / uniqueInvoices : 0;

  // 3. Meta y Ritmo (Pacing) convertido según moneda
  const advisorsList = f.advisor === 'ALL' ? [...new Set(store.rawCabecera.map(r => r.Asesor))] : [f.advisor];
  const monthlyTargetPEN = advisorsList.reduce((s, adv) => s + (Number(store.advisorQuotas[adv]) || 0), 0);
  const monthlyTarget = f.currency === 'USD' ? (monthlyTargetPEN / tc) : monthlyTargetPEN;

  const monthsMultiplier = f.month !== 'ALL' ? 1 : (f.year !== 'ALL'
    ? new Set(store.rawCabecera.filter(r => String(r.Año) === f.year).map(r => r.Mes_Num)).size || 12
    : new Set(store.rawCabecera.map(r => r.Año_Mes)).size || 1);

  let periodQuota = monthlyTarget * monthsMultiplier;
  let expectedPacePct = 100;

  if (f.month !== 'ALL') {
    const m = parseInt(f.month, 10);
    const y = f.year !== 'ALL' ? parseInt(f.year, 10) : Math.max(...store.rawCabecera.map(r => Number(r.Año)));
    const daysInMonth = new Date(y, m, 0).getDate();
    if (f.day !== 'ALL') {
      periodQuota = monthlyTarget / daysInMonth;
    } else {
      const maxDay = filteredDet.reduce((mx, r) => Math.max(mx, Number(r.Dia_Num) || 0), 0);
      if (maxDay > 0 && maxDay < daysInMonth) {
        expectedPacePct = (maxDay / daysInMonth) * 100;
      }
    }
  }
  const quotaPct = periodQuota > 0 ? (totalSales / periodQuota) * 100 : 0;

  // 4. YoY
  let prevSales = 0;
  let yoyPctValue = null;
  if (f.year !== 'ALL') {
    const prevYear = String(Number(f.year) - 1);
    const prevDet = store.rawDetalle.filter(r => {
      if (String(r.Año) !== prevYear) return false;
      if (f.month !== 'ALL' && String(r.Mes_Num) !== f.month) return false;
      if (f.day !== 'ALL' && String(r.Dia_Num) !== f.day) return false;
      if (f.advisor !== 'ALL' && r.Asesor !== f.advisor) return false;
      if (f.category !== 'ALL' && r.Categoria_Producto !== f.category) return false;
      if (f.abc !== 'ALL' && store.abcMap[r.RUC_DNI] !== f.abc) return false;
      if (!matchPaymentType(r.Condicion_Pago, f.paymentType)) return false;
      return true;
    });
    prevSales = prevDet.reduce((acc, r) => acc + getRowAmount(r, f.currency, tc), 0);
    if (prevSales > 0) yoyPctValue = ((totalSales - prevSales) / prevSales) * 100;
  }

  // 5. Origen de Ventas (Nuevos vs Recurrentes vs Recuperados)
  let salesNew = 0, salesRecurrent = 0, salesRecovered = 0;
  const clientFirstDateMap = {};
  store.rawClientes.forEach(c => { clientFirstDateMap[c.RUC_DNI] = c.Primera_Compra; });

  // Agrupar facturas filtradas para ver su origen
  const invDatesByClient = {};
  store.rawCabecera.forEach(c => {
    if (!invDatesByClient[c.RUC_DNI]) invDatesByClient[c.RUC_DNI] = [];
    invDatesByClient[c.RUC_DNI].push(c.Fecha_Str);
  });
  Object.values(invDatesByClient).forEach(arr => arr.sort());

  filteredDet.forEach(r => {
    const amt = getRowAmount(r, f.currency, tc);
    if (r.Fecha_Str === clientFirstDateMap[r.RUC_DNI]) {
      salesNew += amt;
    } else {
      const dates = invDatesByClient[r.RUC_DNI] || [];
      const idx = dates.indexOf(r.Fecha_Str);
      if (idx > 0) {
        const dPrev = new Date(dates[idx - 1] + 'T00:00:00Z').getTime();
        const dCurr = new Date(r.Fecha_Str + 'T00:00:00Z').getTime();
        const gapDays = (dCurr - dPrev) / (86400 * 1000);
        if (gapDays > 90) salesRecovered += amt;
        else salesRecurrent += amt;
      } else {
        salesRecurrent += amt;
      }
    }
  });

  // 6. Retención y Balance Neto
  const repeatClients = filteredClients.filter(c => Number(c.Total_Facturas) > 1);
  const repRate = filteredClients.length > 0 ? (repeatClients.length / filteredClients.length) * 100 : 0;
  const validCycles = repeatClients.map(c => Number(c.Ciclo_EMA_Dias)).filter(v => !isNaN(v) && v > 0);
  const avgCycleEMA = validCycles.length > 0 ? validCycles.reduce((a, b) => a + b, 0) / validCycles.length : 0;

  const urgentClients = filteredClients.filter(c =>
    c.Estado_Recompra.includes('Ámbar') || c.Estado_Recompra.includes('Rojo') || c.Estado_Recompra.includes('Convertir')
  );
  const urgentABCount = urgentClients.filter(c => c.Segmento_ABC === 'A' || c.Segmento_ABC === 'B').length;

  const gainedOrActive = filteredClients.filter(c => c.Estado_Recompra.includes('Verde') || c.Estado_Recompra.includes('Convertir')).length;
  const lostOrDormant = filteredClients.filter(c => c.Estado_Recompra.includes('Rojo')).length;

  store.computed = {
    filteredDet,
    filteredClients,
    totalSales,
    estimatedGrossProfit,
    prevSales,
    yoyPctValue,
    uniqueInvoices,
    avgTicket,
    avgLitersPerInvoice,
    totalLiters,
    periodQuota,
    quotaPct,
    expectedPacePct,
    monthsMultiplier,
    repRate,
    avgCycleEMA,
    netRetentionBalance: { gained: gainedOrActive, atRisk: lostOrDormant, net: gainedOrActive - lostOrDormant },
    salesOrigin: { recurrent: salesRecurrent, recovered: salesRecovered, newClients: salesNew },
    urgentCount: urgentClients.length,
    urgentABCount
  };

  bus.emit('state:updated', store);
}

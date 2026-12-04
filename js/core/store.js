/**
 * Store Centralizado: Mantiene el estado único de datos, filtros activos,
 * cuotas por asesor y notas CRM, notificando cambios vía EventBus.
 */
import { bus } from './eventBus.js';

export const MONTH_NAMES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
export const FULL_MONTH_NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export const store = {
  fileName: '',
  modeLabel: '',
  rawDetalle: [],
  rawCabecera: [],
  rawClientes: [],
  abcMap: {},

  filters: {
    year: 'ALL',
    month: 'ALL',
    day: 'ALL',
    advisor: 'ALL',
    category: 'ALL',
    abc: 'ALL',
    currency: 'PEN',
    exchangeRate: 3.75
  },

  advisorQuotas: JSON.parse(localStorage.getItem('crm_advisor_quotas') || '{}'),
  clientCRM: JSON.parse(localStorage.getItem('crm_client_notes') || '{}'),

  // Datos ya filtrados listos para ser consumidos por cualquier módulo
  computed: {
    filteredDet: [],
    filteredClients: [],
    totalSales: 0,
    prevSales: 0,
    yoyPctValue: null,
    uniqueInvoices: 0,
    avgTicket: 0,
    periodQuota: 0,
    quotaPct: 0,
    monthsMultiplier: 1,
    repRate: 0,
    avgCycleEMA: 0,
    urgentCount: 0,
    urgentABCount: 0
  }
};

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

export function setDataset({ fileName, modeLabel, detalle, cabecera, clientes }) {
  store.fileName = fileName;
  store.modeLabel = modeLabel;
  store.rawDetalle = detalle;
  store.rawCabecera = cabecera;
  store.rawClientes = clientes;

  store.abcMap = {};
  clientes.forEach(c => { store.abcMap[c.RUC_DNI] = c.Segmento_ABC; });

  // Inicializar cuotas por defecto si no existen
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

export function resetAllFilters() {
  const years = [...new Set(store.rawCabecera.map(r => r.Año))].sort((a, b) => b - a);
  store.filters = {
    year: years.length ? String(years[0]) : 'ALL',
    month: 'ALL',
    day: 'ALL',
    advisor: 'ALL',
    category: 'ALL',
    abc: 'ALL',
    currency: 'PEN',
    exchangeRate: 3.75
  };
  bus.emit('filters:reset', store.filters);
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
  bus.emit('crm:updated', { ruc: String(ruc) });
}

export function recomputeAndNotify() {
  const f = store.filters;
  const tc = Math.max(0.1, Number(f.exchangeRate) || 3.75);

  const filteredDet = store.rawDetalle.filter(r => {
    if (f.year !== 'ALL' && String(r.Año) !== f.year) return false;
    if (f.month !== 'ALL' && String(r.Mes_Num) !== f.month) return false;
    if (f.day !== 'ALL' && String(r.Dia_Num) !== f.day) return false;
    if (f.advisor !== 'ALL' && r.Asesor !== f.advisor) return false;
    if (f.category !== 'ALL' && r.Categoria_Producto !== f.category) return false;
    if (f.abc !== 'ALL' && store.abcMap[r.RUC_DNI] !== f.abc) return false;
    return true;
  });

  const totalSales = filteredDet.reduce((acc, r) => acc + getRowAmount(r, f.currency, tc), 0);
  const uniqueInvoices = new Set(filteredDet.filter(r => getRowAmount(r, f.currency, tc) > 0).map(r => r.Factura)).size;
  const avgTicket = uniqueInvoices > 0 ? totalSales / uniqueInvoices : 0;

  // Meta del periodo
  const advisorsList = f.advisor === 'ALL' ? [...new Set(store.rawCabecera.map(r => r.Asesor))] : [f.advisor];
  const monthlyTarget = advisorsList.reduce((s, adv) => s + (Number(store.advisorQuotas[adv]) || 0), 0);
  const monthsMultiplier = f.month !== 'ALL' ? 1 : (f.year !== 'ALL'
    ? new Set(store.rawCabecera.filter(r => String(r.Año) === f.year).map(r => r.Mes_Num)).size || 12
    : new Set(store.rawCabecera.map(r => r.Año_Mes)).size || 1);
  const periodQuota = monthlyTarget * monthsMultiplier;
  const quotaPct = periodQuota > 0 ? (totalSales / periodQuota) * 100 : 0;

  // YoY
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
      return true;
    });
    prevSales = prevDet.reduce((acc, r) => acc + getRowAmount(r, f.currency, tc), 0);
    if (prevSales > 0) {
      yoyPctValue = ((totalSales - prevSales) / prevSales) * 100;
    }
  }

  // Clientes filtrados
  const filteredClients = store.rawClientes.filter(c => {
    if (f.advisor !== 'ALL' && c.Asesor_Principal !== f.advisor) return false;
    if (f.abc !== 'ALL' && c.Segmento_ABC !== f.abc) return false;
    return true;
  });

  const repeatClients = filteredClients.filter(c => Number(c.Total_Facturas) > 1);
  const repRate = filteredClients.length > 0 ? (repeatClients.length / filteredClients.length) * 100 : 0;
  const validCycles = repeatClients.map(c => Number(c.Ciclo_EMA_Dias)).filter(v => !isNaN(v) && v > 0);
  const avgCycleEMA = validCycles.length > 0 ? validCycles.reduce((a, b) => a + b, 0) / validCycles.length : 0;

  const urgentClients = filteredClients.filter(c =>
    c.Estado_Recompra.includes('Ámbar') || c.Estado_Recompra.includes('Rojo') || c.Estado_Recompra.includes('Convertir')
  );
  const urgentABCount = urgentClients.filter(c => c.Segmento_ABC === 'A' || c.Segmento_ABC === 'B').length;

  store.computed = {
    filteredDet,
    filteredClients,
    totalSales,
    prevSales,
    yoyPctValue,
    uniqueInvoices,
    avgTicket,
    periodQuota,
    quotaPct,
    monthsMultiplier,
    repRate,
    avgCycleEMA,
    urgentCount: urgentClients.length,
    urgentABCount
  };

  bus.emit('state:updated', store);
}

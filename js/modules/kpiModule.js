/**
 * Módulo 2: Tarjetas KPI Ejecutivas (Ventas, YoY, Avance de Cuota, Ticket, Recompra EMA)
 */
import { bus } from '../core/eventBus.js';
import { formatMoney } from '../core/store.js';

export function initKpiModule() {
  bus.on('state:updated', renderKpis);
}

function renderKpis(st) {
  const f = st.filters;
  const c = st.computed;

  document.getElementById('kpiSales').textContent = formatMoney(c.totalSales, f.currency);

  let yoyHtml = 'Seleccione un año específico para comparar';
  if (f.year !== 'ALL') {
    const prevYear = String(Number(f.year) - 1);
    if (c.prevSales > 0 && c.yoyPctValue !== null) {
      const badgeClass = c.yoyPctValue >= 0 ? 'badge-up' : 'badge-down';
      const sign = c.yoyPctValue >= 0 ? '+' : '';
      yoyHtml = `<span class="${badgeClass}">${sign}${c.yoyPctValue.toFixed(1)}%</span> vs ${prevYear} (${formatMoney(c.prevSales, f.currency)})`;
    } else {
      yoyHtml = `Sin ventas registradas en ${prevYear}`;
    }
  }
  document.getElementById('kpiSalesYoY').innerHTML = yoyHtml;

  document.getElementById('kpiQuotaPct').textContent = `${c.quotaPct.toFixed(1)}%`;
  document.getElementById('kpiQuotaBar').style.width = `${Math.min(100, c.quotaPct)}%`;
  document.getElementById('kpiQuotaDetail').textContent = `Meta: ${formatMoney(c.periodQuota, f.currency)} (${c.monthsMultiplier}m)`;

  document.getElementById('kpiInvoices').textContent = c.uniqueInvoices.toLocaleString('es-PE');
  document.getElementById('kpiTicket').textContent = `Ticket promedio: ${formatMoney(c.avgTicket, f.currency)}`;

  document.getElementById('kpiRepurchaseRate').textContent = `${c.repRate.toFixed(1)}%`;
  document.getElementById('kpiRepurchaseDetail').textContent =
    `${c.filteredClients.filter(x => Number(x.Total_Facturas) > 1).length}/${c.filteredClients.length} rec. · Ciclo EMA: ${Math.round(c.avgCycleEMA)}d`;

  document.getElementById('kpiAlertsCount').textContent = c.urgentCount;
  document.getElementById('kpiAlertsSub').textContent = `${c.urgentABCount} de alto impacto (Clase A y B)`;
}

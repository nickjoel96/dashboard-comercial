import { bus } from '../core/eventBus.js';
import { formatMoney, getRowAmount } from '../core/store.js';

const sparkCharts = {};

export function initKpiModule() {
  bus.on('state:updated', renderKpis);
}

function renderKpis(st) {
  const f = st.filters;
  const c = st.computed;
  const tc = Math.max(0.1, Number(f.exchangeRate) || 3.75);

  // KPI 1: Ventas + YoY + Sparkline últimos 6 meses
  document.getElementById('kpiSales').textContent = formatMoney(c.totalSales, f.currency);
  let yoyHtml = 'Vista histórica completa';
  if (f.year !== 'ALL') {
    const prevYear = String(Number(f.year) - 1);
    if (c.prevSales > 0 && c.yoyPctValue !== null) {
      const badgeClass = c.yoyPctValue >= 0 ? 'badge-up' : 'badge-down';
      const sign = c.yoyPctValue >= 0 ? '+' : '';
      yoyHtml = `<span class="${badgeClass}">${sign}${c.yoyPctValue.toFixed(1)}%</span> vs ${prevYear}`;
    } else {
      yoyHtml = `Sin datos en ${prevYear}`;
    }
  }
  document.getElementById('kpiSalesYoY').innerHTML = yoyHtml;
  renderSalesSparkline(st, f, tc);

  // KPI 2: Cumplimiento de Cuota & Pacing (Ritmo)
  document.getElementById('kpiQuotaPct').textContent = `${c.quotaPct.toFixed(1)}%`;
  const bar = document.getElementById('kpiQuotaBar');
  bar.style.width = `${Math.min(100, c.quotaPct)}%`;
  const paceDiff = c.quotaPct - c.expectedPacePct;
  if (f.month !== 'ALL' && f.day === 'ALL' && paceDiff < -5) {
    bar.classList.add('warn');
    document.getElementById('kpiQuotaDetail').innerHTML =
      `<span class="badge-warn">Ritmo ${paceDiff.toFixed(0)}%</span> Meta: ${formatMoney(c.periodQuota, f.currency)}`;
  } else {
    bar.classList.remove('warn');
    document.getElementById('kpiQuotaDetail').textContent = `Meta: ${formatMoney(c.periodQuota, f.currency)} (${c.monthsMultiplier}m)`;
  }

  // KPI 3: Margen / Utilidad Bruta Estimada (según % configurado por categoría)
  document.getElementById('kpiGrossProfit').textContent = formatMoney(c.estimatedGrossProfit, f.currency);
  const avgMarginPct = c.totalSales > 0 ? (c.estimatedGrossProfit / c.totalSales) * 100 : 0;
  document.getElementById('kpiGrossMarginSub').textContent = `Margen pond. est.: ${avgMarginPct.toFixed(1)}%`;

  // KPI 4: Ticket Monetario vs Ticket Volumétrico (Litros/Factura)
  document.getElementById('kpiInvoices').textContent = `${c.uniqueInvoices.toLocaleString('es-PE')} fact.`;
  document.getElementById('kpiTicket').textContent =
    `Prom: ${formatMoney(c.avgTicket, f.currency)} · ${Math.round(c.avgLitersPerInvoice).toLocaleString('es-PE')} L/fact`;

  // KPI 5: Índice Recompra & Balance Neto de Cartera
  document.getElementById('kpiRepurchaseRate').textContent = `${c.repRate.toFixed(1)}%`;
  const nb = c.netRetentionBalance;
  const netBadge = nb.net >= 0 ? 'badge-up' : 'badge-down';
  document.getElementById('kpiRepurchaseDetail').innerHTML =
    `<span class="${netBadge}">${nb.net >= 0 ? '+' : ''}${nb.net} Neto</span> (${nb.gained} act / ${nb.atRisk} rojo) · EMA ${Math.round(c.avgCycleEMA)}d`;
}

function renderSalesSparkline(st, f, tc) {
  const byMonth = {};
  st.rawDetalle.forEach(r => {
    if (f.advisor !== 'ALL' && r.Asesor !== f.advisor) return;
    if (f.category !== 'ALL' && r.Categoria_Producto !== f.category) return;
    byMonth[r.Año_Mes] = (byMonth[r.Año_Mes] || 0) + getRowAmount(r, f.currency, tc);
  });
  const sortedMonths = Object.keys(byMonth).sort().slice(-6);
  const vals = sortedMonths.map(m => byMonth[m]);

  const canvas = document.getElementById('sparkSales');
  if (!canvas) return;
  if (sparkCharts.sales) sparkCharts.sales.destroy();
  sparkCharts.sales = new Chart(canvas, {
    type: 'line',
    data: {
      labels: sortedMonths,
      datasets: [{
        data: vals,
        borderColor: '#2563eb',
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.35,
        fill: false
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: { x: { display: false }, y: { display: false } }
    }
  });
}

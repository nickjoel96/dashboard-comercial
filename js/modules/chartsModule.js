import { bus } from '../core/eventBus.js';
import { MONTH_NAMES, FULL_MONTH_NAMES, formatMoney, getRowAmount, updateFilter } from '../core/store.js';

const chartInstances = {};

export function initChartsModule() {
  bus.on('state:updated', renderAllCharts);
}

function renderAllCharts(st) {
  const f = st.filters;
  const c = st.computed;
  const tc = Math.max(0.1, Number(f.exchangeRate) || 3.75);
  const activeYear = f.year === 'ALL' ? Math.max(...st.rawCabecera.map(r => Number(r.Año))) : Number(f.year);
  const prevYear = activeYear - 1;

  renderYoYChart(st, f, tc, activeYear, prevYear);
  renderAdvisorChart(st, f, c, tc);
  renderSalesOriginChart(c);
  renderParetoMatrixChart(c);
  renderCategoryChart(f, c, tc);
  renderPaymentChart(f, c, tc);
  renderTopSkusTable(f, c, tc);
}

function renderYoYChart(st, f, tc, activeYear, prevYear) {
  let yoyLabels = [];
  let currentSeries = [];
  let prevSeries = [];

  if (f.month !== 'ALL') {
    const m = parseInt(f.month, 10);
    const maxDays = new Date(activeYear, m, 0).getDate();
    yoyLabels = Array.from({ length: maxDays }, (_, i) => `Día ${i + 1}`);
    currentSeries = Array(maxDays).fill(0);
    prevSeries = Array(maxDays).fill(0);

    st.rawDetalle.forEach(r => {
      if (Number(r.Mes_Num) !== m) return;
      if (f.day !== 'ALL' && Number(r.Dia_Num) !== Number(f.day)) return;
      if (f.advisor !== 'ALL' && r.Asesor !== f.advisor) return;
      if (f.category !== 'ALL' && r.Categoria_Producto !== f.category) return;
      if (f.abc !== 'ALL' && st.abcMap[r.RUC_DNI] !== f.abc) return;
      const dIdx = Number(r.Dia_Num) - 1;
      if (dIdx < 0 || dIdx >= maxDays) return;
      const val = getRowAmount(r, f.currency, tc);
      if (Number(r.Año) === activeYear) currentSeries[dIdx] += val;
      if (Number(r.Año) === prevYear) prevSeries[dIdx] += val;
    });

    document.getElementById('titleChartYoY').textContent = `Comparativa Diaria (${FULL_MONTH_NAMES[m - 1]} ${activeYear} vs ${prevYear})`;
    document.getElementById('subtitleChartYoY').textContent = `Detalle día por día${f.advisor !== 'ALL' ? ' · ' + f.advisor : ''}`;
  } else {
    yoyLabels = MONTH_NAMES;
    currentSeries = Array(12).fill(0);
    prevSeries = Array(12).fill(0);

    st.rawDetalle.forEach(r => {
      if (f.day !== 'ALL' && Number(r.Dia_Num) !== Number(f.day)) return;
      if (f.advisor !== 'ALL' && r.Asesor !== f.advisor) return;
      if (f.category !== 'ALL' && r.Categoria_Producto !== f.category) return;
      if (f.abc !== 'ALL' && st.abcMap[r.RUC_DNI] !== f.abc) return;
      const mIdx = Number(r.Mes_Num) - 1;
      const val = getRowAmount(r, f.currency, tc);
      if (Number(r.Año) === activeYear) currentSeries[mIdx] += val;
      if (Number(r.Año) === prevYear) prevSeries[mIdx] += val;
    });

    document.getElementById('titleChartYoY').textContent = `Comparativa Mensual (${activeYear} vs ${prevYear})`;
    document.getElementById('subtitleChartYoY').textContent = `Evolución mes a mes${f.advisor !== 'ALL' ? ' · ' + f.advisor : ''}`;
  }

  if (chartInstances.yoy) chartInstances.yoy.destroy();
  chartInstances.yoy = new Chart(document.getElementById('chartYoY'), {
    type: 'line',
    data: {
      labels: yoyLabels,
      datasets: [
        {
          label: `Año ${activeYear}`,
          data: currentSeries,
          borderColor: '#1e3a8a',
          backgroundColor: 'rgba(30, 58, 138, 0.12)',
          borderWidth: 3,
          tension: 0.3,
          fill: true
        },
        {
          label: `Año ${prevYear}`,
          data: prevSeries,
          borderColor: '#94a3b8',
          borderDash: [5, 5],
          borderWidth: 2,
          tension: 0.3,
          fill: false
        }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

function renderAdvisorChart(st, f, c, tc) {
  const periodDetWithoutAdvisor = st.rawDetalle.filter(r => {
    if (f.year !== 'ALL' && String(r.Año) !== f.year) return false;
    if (f.month !== 'ALL' && String(r.Mes_Num) !== f.month) return false;
    if (f.day !== 'ALL' && String(r.Dia_Num) !== f.day) return false;
    if (f.category !== 'ALL' && r.Categoria_Producto !== f.category) return false;
    if (f.abc !== 'ALL' && st.abcMap[r.RUC_DNI] !== f.abc) return false;
    return true;
  });

  const advMap = {};
  periodDetWithoutAdvisor.forEach(r => {
    advMap[r.Asesor] = (advMap[r.Asesor] || 0) + getRowAmount(r, f.currency, tc);
  });
  const advLabels = Object.keys(advMap).sort((a, b) => advMap[b] - advMap[a]);
  const factor = f.currency === 'USD' ? (1 / tc) : 1;

  if (chartInstances.advisor) chartInstances.advisor.destroy();
  chartInstances.advisor = new Chart(document.getElementById('chartAdvisor'), {
    type: 'bar',
    data: {
      labels: advLabels.map(a => a.split(' ')[0]),
      datasets: [
        {
          label: 'Venta Real',
          data: advLabels.map(k => advMap[k]),
          backgroundColor: advLabels.map(k => (f.advisor === 'ALL' || k === f.advisor) ? '#1e3a8a' : 'rgba(30,58,138,0.28)'),
          borderRadius: 5
        },
        {
          label: 'Meta Periodo',
          data: advLabels.map(k => (Number(st.advisorQuotas[k]) || 0) * factor * c.monthsMultiplier),
          backgroundColor: '#cbd5e1',
          borderRadius: 5
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      onClick: (_, elements) => {
        if (!elements.length) return;
        const clickedAdv = advLabels[elements[0].index];
        updateFilter('advisor', f.advisor === clickedAdv ? 'ALL' : clickedAdv);
      }
    }
  });
}

function renderSalesOriginChart(c) {
  const orig = c.salesOrigin;
  if (chartInstances.origin) chartInstances.origin.destroy();
  chartInstances.origin = new Chart(document.getElementById('chartSalesOrigin'), {
    type: 'doughnut',
    data: {
      labels: ['Venta Recurrente', 'Cartera Recuperada (>90d)', 'Clientes Nuevos (1ra Compra)'],
      datasets: [{
        data: [orig.recurrent, orig.recovered, orig.newClients],
        backgroundColor: ['#16a34a', '#0ea5e9', '#7c3aed']
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  });
}

function renderParetoMatrixChart(c) {
  const classes = ['A', 'B', 'C'];
  const countBy = (cls, substr) => c.filteredClients.filter(cl => cl.Segmento_ABC === cls && cl.Estado_Recompra.includes(substr)).length;

  if (chartInstances.matrix) chartInstances.matrix.destroy();
  chartInstances.matrix = new Chart(document.getElementById('chartParetoMatrix'), {
    type: 'bar',
    data: {
      labels: ['Clase A (Top 80%)', 'Clase B (15%)', 'Clase C (5%)'],
      datasets: [
        { label: 'En Ciclo (Verde)', data: classes.map(cl => countBy(cl, 'Verde')), backgroundColor: '#16a34a' },
        { label: 'Alerta (Ámbar)', data: classes.map(cl => countBy(cl, 'Ámbar')), backgroundColor: '#d97706' },
        { label: 'Riesgo (Rojo)', data: classes.map(cl => countBy(cl, 'Rojo')), backgroundColor: '#dc2626' },
        { label: '1ra Compra', data: classes.map(cl => countBy(cl, 'Compra Única')), backgroundColor: '#7c3aed' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { x: { stacked: true }, y: { stacked: true } },
      plugins: { legend: { position: 'bottom' } }
    }
  });
}

function renderCategoryChart(f, c, tc) {
  const catMap = {};
  c.filteredDet.forEach(r => {
    catMap[r.Categoria_Producto] = (catMap[r.Categoria_Producto] || 0) + getRowAmount(r, f.currency, tc);
  });
  const catLabels = Object.keys(catMap).sort((a, b) => catMap[b] - catMap[a]);

  if (chartInstances.category) chartInstances.category.destroy();
  chartInstances.category = new Chart(document.getElementById('chartCategory'), {
    type: 'bar',
    data: {
      labels: catLabels,
      datasets: [{
        label: 'Ventas',
        data: catLabels.map(k => catMap[k]),
        backgroundColor: '#2563eb',
        borderRadius: 6
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      onClick: (_, elements) => {
        if (!elements.length) return;
        const clickedCat = catLabels[elements[0].index];
        updateFilter('category', f.category === clickedCat ? 'ALL' : clickedCat);
      }
    }
  });
}

function renderPaymentChart(f, c, tc) {
  const payMap = {};
  c.filteredDet.forEach(r => {
    payMap[r.Condicion_Pago] = (payMap[r.Condicion_Pago] || 0) + getRowAmount(r, f.currency, tc);
  });
  const payLabels = Object.keys(payMap).sort((a, b) => payMap[b] - payMap[a]);

  if (chartInstances.payment) chartInstances.payment.destroy();
  chartInstances.payment = new Chart(document.getElementById('chartPayment'), {
    type: 'doughnut',
    data: {
      labels: payLabels,
      datasets: [{
        data: payLabels.map(k => payMap[k]),
        backgroundColor: ['#16a34a', '#0ea5e9', '#f59e0b', '#6366f1', '#ec4899', '#8b5cf6', '#64748b']
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  });
}

function renderTopSkusTable(f, c, tc) {
  const skuMap = {};
  c.filteredDet.forEach(r => {
    if (!skuMap[r.Producto]) {
      skuMap[r.Producto] = { prod: r.Producto, cat: r.Categoria_Producto, invoices: new Set(), qty: 0, liters: 0, amount: 0 };
    }
    const s = skuMap[r.Producto];
    s.invoices.add(r.Factura);
    s.qty += Number(r.Cantidad) || 0;
    s.liters += Number(r.Litros_Equivalentes) || 0;
    s.amount += getRowAmount(r, f.currency, tc);
  });

  const topSkus = Object.values(skuMap).sort((a, b) => b.amount - a.amount).slice(0, 15);
  document.getElementById('topSkusTableBody').innerHTML = topSkus.map((s, idx) => `
    <tr>
      <td><strong>#${idx + 1}</strong></td>
      <td><strong>${s.prod}</strong></td>
      <td>${s.cat}</td>
      <td>${s.invoices.size}</td>
      <td>${s.qty.toLocaleString('es-PE')}</td>
      <td>${Math.round(s.liters).toLocaleString('es-PE')} L</td>
      <td><strong>${formatMoney(s.amount, f.currency)}</strong></td>
    </tr>
  `).join('') || '<tr><td colspan="7">Sin datos en el periodo seleccionado.</td></tr>';
}

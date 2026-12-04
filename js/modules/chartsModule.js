/**
 * Módulo 4: Gráficos Analíticos Interactivos (Chart.js)
 * Incluye click-to-filter desde el gráfico de Asesores hacia el Store global.
 */
import { bus } from '../core/eventBus.js';
import { MONTH_NAMES, FULL_MONTH_NAMES, getRowAmount, updateFilter } from '../core/store.js';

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
  renderCategoryChart(f, c, tc);
  renderPaymentChart(f, c, tc);
  renderRepurchaseChart(c);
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
          data: advLabels.map(k => (Number(st.advisorQuotas[k]) || 0) * c.monthsMultiplier),
          backgroundColor: '#cbd5e1',
          borderRadius: 5
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      // Interactividad cruzada: clic en barra filtra/desfiltra el asesor globalmente
      onClick: (_, elements) => {
        if (!elements.length) return;
        const clickedAdv = advLabels[elements[0].index];
        const nextVal = f.advisor === clickedAdv ? 'ALL' : clickedAdv;
        document.getElementById('filterAdvisor').value = nextVal;
        updateFilter('advisor', nextVal);
      }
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
        const nextVal = f.category === clickedCat ? 'ALL' : clickedCat;
        document.getElementById('filterCategory').value = nextVal;
        updateFilter('category', nextVal);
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

function renderRepurchaseChart(c) {
  const statusOrder = [
    '2. En Ciclo Normal (Verde)',
    '3. Alerta Preventiva (Ámbar)',
    '4. Riesgo / Dormido (Rojo)',
    '1. Compra Única (Convertir)',
    '5. Compra Única Inactiva'
  ];
  const statusColors = ['#16a34a', '#d97706', '#dc2626', '#7c3aed', '#94a3b8'];
  const statusCounts = statusOrder.map(stName => c.filteredClients.filter(cl => cl.Estado_Recompra === stName).length);

  if (chartInstances.repurchase) chartInstances.repurchase.destroy();
  chartInstances.repurchase = new Chart(document.getElementById('chartRepurchase'), {
    type: 'bar',
    data: {
      labels: ['En Ciclo', 'Ámbar', 'Rojo', 'Conv. 2da', 'Inactiva'],
      datasets: [{
        label: 'Clientes',
        data: statusCounts,
        backgroundColor: statusColors,
        borderRadius: 6
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
  });
}

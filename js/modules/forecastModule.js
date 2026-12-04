import { bus } from '../core/eventBus.js';
import { formatMoney, getClientAmount } from '../core/store.js';

let simState = { baseSales: 0, redClients: [], crossClients: [], curr: 'PEN', tc: 3.75 };

export function initForecastModule() {
  document.getElementById('simRedSlider').addEventListener('input', updateSimulator);
  document.getElementById('simCrossSlider').addEventListener('input', updateSimulator);
  bus.on('state:updated', renderForecast);
}

function renderForecast(st) {
  const f = st.filters;
  const c = st.computed;
  const tc = Math.max(0.1, Number(f.exchangeRate) || 3.75);

  let projectedClose = c.totalSales;
  let runRateText = 'Vista histórica acumulada';

  if (f.month !== 'ALL') {
    const m = parseInt(f.month, 10);
    const y = f.year !== 'ALL' ? parseInt(f.year, 10) : Math.max(...st.rawCabecera.map(r => Number(r.Año)));
    const totalDaysInMonth = new Date(y, m, 0).getDate();
    const maxDayRecorded = c.filteredDet.reduce((mx, r) => Math.max(mx, Number(r.Dia_Num) || 0), 0);

    if (maxDayRecorded > 0 && maxDayRecorded < totalDaysInMonth) {
      projectedClose = (c.totalSales / maxDayRecorded) * totalDaysInMonth;
      runRateText = `Proyectado al día ${totalDaysInMonth} (avance día ${maxDayRecorded})`;
    } else if (maxDayRecorded >= totalDaysInMonth) {
      projectedClose = c.totalSales;
      runRateText = `Mes cerrado (${totalDaysInMonth} días)`;
    } else {
      projectedClose = 0;
      runRateText = 'Sin facturación en el mes';
    }
  } else {
    const activeYear = f.year !== 'ALL' ? Number(f.year) : Math.max(...st.rawCabecera.map(r => Number(r.Año)));
    const yearRows = c.filteredDet.filter(r => Number(r.Año) === activeYear);
    const maxMonth = yearRows.reduce((mx, r) => Math.max(mx, Number(r.Mes_Num) || 0), 0);
    if (maxMonth > 0 && maxMonth < 12) {
      projectedClose = (c.totalSales / maxMonth) * 12;
      runRateText = `Proyección cierre anual (${maxMonth}/12 meses)`;
    }
  }

  document.getElementById('fcClosingMonth').textContent = formatMoney(projectedClose, f.currency);
  document.getElementById('fcRunRateNote').textContent = runRateText;

  // Pipeline 15 y 30 días + Demanda proyectada por SKU
  const maxDateStr = st.rawCabecera.reduce((max, row) => (row.Fecha_Str > max ? row.Fecha_Str : max), '1970-01-01');
  const corteMs = new Date(maxDateStr + 'T00:00:00Z').getTime();
  const msPerDay = 86400 * 1000;

  let pip15Amount = 0, pip15Count = 0;
  let pip30Amount = 0, pip30Count = 0, pip30Liters = 0;
  const skuDemandMap = {};

  c.filteredClients.forEach(cl => {
    if (Number(cl.Total_Facturas) > 1 && cl.Proxima_Str) {
      const proxMs = new Date(cl.Proxima_Str + 'T00:00:00Z').getTime();
      const diffDays = Math.round((proxMs - corteMs) / msPerDay);
      const avgClientTicket = getClientAmount(cl, f.currency, tc) / Number(cl.Total_Facturas);
      const avgClientLiters = (Number(cl.Litros_Acumulados) || 0) / Number(cl.Total_Facturas);

      if (diffDays >= -15 && diffDays <= 15) {
        pip15Amount += avgClientTicket;
        pip15Count += 1;
      }
      if (diffDays >= -15 && diffDays <= 30) {
        pip30Amount += avgClientTicket;
        pip30Count += 1;
        pip30Liters += avgClientLiters;

        const sku = cl.Producto_Habitual || 'Otros';
        if (!skuDemandMap[sku]) skuDemandMap[sku] = { sku, clients: 0, estLiters: 0, estAmount: 0 };
        skuDemandMap[sku].clients += 1;
        skuDemandMap[sku].estLiters += avgClientLiters;
        skuDemandMap[sku].estAmount += avgClientTicket;
      }
    }
  });

  document.getElementById('fcPipeline15').textContent = formatMoney(pip15Amount, f.currency);
  document.getElementById('fcPipeline15Sub').textContent = `${pip15Count} cuentas en ventana 15d`;
  document.getElementById('fcPipeline30').textContent = formatMoney(pip30Amount, f.currency);
  document.getElementById('fcPipeline30Sub').textContent = `${pip30Count} cuentas en ventana 30d`;
  document.getElementById('fcProjectedLiters').textContent = `${Math.round(pip30Liters).toLocaleString('es-PE')} L`;

  // Renderizar Tabla Planificador de Abastecimiento por SKU (30 días)
  const skuList = Object.values(skuDemandMap).sort((a, b) => b.estAmount - a.estAmount);
  document.getElementById('skuDemandTableBody').innerHTML = skuList.map(item => `
    <tr>
      <td><strong>${item.sku}</strong></td>
      <td>${item.clients} cuentas</td>
      <td><strong>${Math.round(item.estLiters).toLocaleString('es-PE')} L</strong></td>
      <td><strong>${formatMoney(item.estAmount, f.currency)}</strong></td>
    </tr>
  `).join('') || '<tr><td colspan="4">No hay reposiciones programadas en los próximos 30 días para el filtro actual.</td></tr>';

  simState = {
    baseSales: c.totalSales,
    redClients: c.filteredClients.filter(cl => cl.Estado_Recompra.includes('Rojo')),
    crossClients: c.filteredClients.filter(cl => cl.Oportunidad_CrossSell === 'Ofrecer Refrigerante Storm'),
    curr: f.currency,
    tc
  };
  updateSimulator();
}

function updateSimulator() {
  const redPct = parseInt(document.getElementById('simRedSlider').value, 10);
  const crossPct = parseInt(document.getElementById('simCrossSlider').value, 10);

  const targetRedCount = Math.round((simState.redClients.length * redPct) / 100);
  const targetCrossCount = Math.round((simState.crossClients.length * crossPct) / 100);

  document.getElementById('simRedLabel').textContent = `${redPct}% (${targetRedCount} clientes)`;
  document.getElementById('simCrossLabel').textContent = `${crossPct}% (${targetCrossCount} clientes)`;

  const sortedRed = [...simState.redClients].sort((a, b) =>
    getClientAmount(b, simState.curr, simState.tc) - getClientAmount(a, simState.curr, simState.tc)
  );
  const redGain = sortedRed.slice(0, targetRedCount).reduce((s, cl) => {
    return s + (getClientAmount(cl, simState.curr, simState.tc) / Math.max(1, Number(cl.Total_Facturas)));
  }, 0);

  const crossUnitTicket = simState.curr === 'USD' ? 75 : 280;
  const crossGain = targetCrossCount * crossUnitTicket;

  const totalExtra = redGain + crossGain;
  document.getElementById('simExtraRevenue').textContent = `+ ${formatMoney(totalExtra, simState.curr)}`;
  document.getElementById('simNewTotal').textContent = formatMoney(simState.baseSales + totalExtra, simState.curr);
}

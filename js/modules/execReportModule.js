/**
 * Módulo 6: Generador de Informe Corporativo Ejecutivo (Imprimible / PDF)
 */
import { store, FULL_MONTH_NAMES, formatMoney, getRowAmount } from '../core/store.js';

export function initExecReportModule() {
  document.getElementById('btnExecReport').addEventListener('click', openExecutiveReport);
}

function openExecutiveReport() {
  const f = store.filters;
  const c = store.computed;
  if (!store.rawCabecera.length) return;

  const tc = Math.max(0.1, Number(f.exchangeRate) || 3.75);
  const periodoTxt = `${f.year === 'ALL' ? 'Histórico Completo' : 'Año ' + f.year}${f.month !== 'ALL' ? ' · ' + FULL_MONTH_NAMES[Number(f.month) - 1] : ''}${f.advisor !== 'ALL' ? ' · Asesor: ' + f.advisor : ''}`;
  document.getElementById('execReportSubtitle').textContent = `Corte de análisis: ${periodoTxt} | Moneda: ${f.currency}`;

  const yoyPhrase = c.yoyPctValue !== null
    ? `lo que representa una variación de <strong>${c.yoyPctValue >= 0 ? '+' : ''}${c.yoyPctValue.toFixed(1)}%</strong> respecto al mismo periodo del año anterior.`
    : `en el periodo evaluado.`;

  // Top 5 clientes del periodo
  const clientPeriodMap = {};
  c.filteredDet.forEach(r => {
    if (!clientPeriodMap[r.Cliente]) clientPeriodMap[r.Cliente] = { name: r.Cliente, amount: 0, facturas: new Set() };
    clientPeriodMap[r.Cliente].amount += getRowAmount(r, f.currency, tc);
    clientPeriodMap[r.Cliente].facturas.add(r.Factura);
  });
  const top5Period = Object.values(clientPeriodMap).sort((a, b) => b.amount - a.amount).slice(0, 5);

  // Top 5 cuentas clave A/B en riesgo
  const top5Risk = c.filteredClients
    .filter(cl => (cl.Estado_Recompra.includes('Ámbar') || cl.Estado_Recompra.includes('Rojo')) && (cl.Segmento_ABC === 'A' || cl.Segmento_ABC === 'B'))
    .sort((a, b) => b._valorRefSoles - a._valorRefSoles)
    .slice(0, 5);

  const advisors = [...new Set(store.rawCabecera.map(r => r.Asesor))].sort();
  const advRowsHtml = advisors.map(adv => {
    const sales = c.filteredDet.filter(r => r.Asesor === adv).reduce((s, r) => s + getRowAmount(r, f.currency, tc), 0);
    const quota = (Number(store.advisorQuotas[adv]) || 0) * c.monthsMultiplier;
    const pct = quota > 0 ? (sales / quota) * 100 : 0;
    const cliCount = store.rawClientes.filter(cl => cl.Asesor_Principal === adv).length;
    const riskCount = store.rawClientes.filter(cl => cl.Asesor_Principal === adv && (cl.Estado_Recompra.includes('Ámbar') || cl.Estado_Recompra.includes('Rojo'))).length;
    return `
      <tr>
        <td><strong>${adv}</strong></td>
        <td>${formatMoney(sales, f.currency)}</td>
        <td>${formatMoney(quota, f.currency)}</td>
        <td><strong>${pct.toFixed(1)}%</strong></td>
        <td>${cliCount} cuentas</td>
        <td style="color:#dc2626; font-weight:600;">${riskCount} en alerta/riesgo</td>
      </tr>
    `;
  }).join('');

  document.getElementById('execReportBody').innerHTML = `
    <div class="exec-narrative">
      <strong>Resumen Ejecutivo:</strong> Durante el periodo analizado (<strong>${periodoTxt}</strong>), la operación comercial alcanzó una facturación de <strong>${formatMoney(c.totalSales, f.currency)}</strong> a través de <strong>${c.uniqueInvoices} facturas emitidas</strong> (ticket promedio de <strong>${formatMoney(c.avgTicket, f.currency)}</strong>), ${yoyPhrase} El cumplimiento frente a la meta configurada del periodo se ubica en <strong>${c.quotaPct.toFixed(1)}%</strong>, manteniendo una tasa histórica de recompra del <strong>${c.repRate.toFixed(1)}%</strong> con un ciclo ponderado EMA de <strong>${Math.round(c.avgCycleEMA)} días</strong>.
    </div>

    <div class="exec-report-section">
      <h4>1. Desempeño y Cumplimiento de Cuota por Asesor</h4>
      <table>
        <thead>
          <tr>
            <th>Asesor Comercial</th>
            <th>Venta Real</th>
            <th>Cuota Periodo</th>
            <th>% Cumplimiento</th>
            <th>Cartera Asignada</th>
            <th>Cuentas por Recuperar</th>
          </tr>
        </thead>
        <tbody>${advRowsHtml}</tbody>
      </table>
    </div>

    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap:14px;">
      <div class="exec-report-section">
        <h4>2. Top 5 Clientes por Facturación en el Periodo</h4>
        <table>
          <thead><tr><th>Cliente</th><th>Facturas</th><th>Monto Facturado</th></tr></thead>
          <tbody>
            ${top5Period.map(cl => `<tr><td><strong>${cl.name}</strong></td><td>${cl.facturas.size}</td><td><strong>${formatMoney(cl.amount, f.currency)}</strong></td></tr>`).join('') || '<tr><td colspan="3">Sin datos</td></tr>'}
          </tbody>
        </table>
      </div>

      <div class="exec-report-section">
        <h4>3. Top 5 Cuentas Clave (A/B) en Alerta o Riesgo de Fuga</h4>
        <table>
          <thead><tr><th>Cliente (Clase)</th><th>Asesor</th><th>Días sin Compra / EMA</th></tr></thead>
          <tbody>
            ${top5Risk.map(cl => `<tr><td><strong>${cl.Cliente}</strong> (${cl.Segmento_ABC})</td><td>${cl.Asesor_Principal}</td><td style="color:#dc2626;"><strong>${cl.Dias_Sin_Comprar}d</strong> / ${cl.Ciclo_EMA_Dias}d</td></tr>`).join('') || '<tr><td colspan="3">Sin alertas críticas</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('execReportModal').classList.add('open');
}

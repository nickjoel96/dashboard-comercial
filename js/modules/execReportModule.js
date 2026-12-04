import { store, FULL_MONTH_NAMES, formatMoney, getRowAmount } from '../core/store.js';

export function initExecReportModule() {
  document.getElementById('btnExecReport').addEventListener('click', () => {
    populateReportAdvisorSelector();
    renderExecutiveReport('GLOBAL');
    document.getElementById('execReportModal').classList.add('open');
  });

  document.getElementById('reportScopeSelect').addEventListener('change', (e) => {
    renderExecutiveReport(e.target.value);
  });
}

function populateReportAdvisorSelector() {
  const sel = document.getElementById('reportScopeSelect');
  const advisors = [...new Set(store.rawCabecera.map(r => r.Asesor))].sort();
  sel.innerHTML = `<option value="GLOBAL">🏢 Informe Ejecutivo General (Toda la Operación)</option>` +
    advisors.map(a => `<option value="${a}">👤 Informe Individual 1-a-1: ${a}</option>`).join('');
}

function renderExecutiveReport(scope) {
  const f = store.filters;
  const c = store.computed;
  if (!store.rawCabecera.length) return;

  const tc = Math.max(0.1, Number(f.exchangeRate) || 3.75);
  const scopeDet = scope === 'GLOBAL' ? c.filteredDet : c.filteredDet.filter(r => r.Asesor === scope);
  const scopeClients = scope === 'GLOBAL' ? c.filteredClients : c.filteredClients.filter(cl => cl.Asesor_Principal === scope);

  const sales = scopeDet.reduce((s, r) => s + getRowAmount(r, f.currency, tc), 0);
  const grossProfit = scopeDet.reduce((s, r) => s + getRowAmount(r, f.currency, tc) * ((Number(store.config.margins[r.Categoria_Producto]) || 20) / 100), 0);
  const invoices = new Set(scopeDet.filter(r => getRowAmount(r, f.currency, tc) > 0).map(r => r.Factura)).size;

  const advisorsList = scope === 'GLOBAL' ? [...new Set(store.rawCabecera.map(r => r.Asesor))] : [scope];
  const factor = f.currency === 'USD' ? (1 / tc) : 1;
  const quota = advisorsList.reduce((s, a) => s + (Number(store.advisorQuotas[a]) || 0) * factor, 0) * c.monthsMultiplier;
  const quotaPct = quota > 0 ? (sales / quota) * 100 : 0;

  const periodoTxt = `${f.year === 'ALL' ? 'Histórico Completo' : 'Año ' + f.year}${f.month !== 'ALL' ? ' · ' + FULL_MONTH_NAMES[Number(f.month) - 1] : ''}`;
  document.getElementById('execReportSubtitle').textContent =
    `${scope === 'GLOBAL' ? 'Consolidado Gerencial' : 'Evaluación Individual: ' + scope} | Corte: ${periodoTxt} | Moneda: ${f.currency}`;

  // Hallazgos Automáticos (Insights)
  const insights = [];
  const clientPeriodMap = {};
  scopeDet.forEach(r => {
    if (!clientPeriodMap[r.Cliente]) clientPeriodMap[r.Cliente] = { name: r.Cliente, amount: 0, facturas: new Set() };
    clientPeriodMap[r.Cliente].amount += getRowAmount(r, f.currency, tc);
    clientPeriodMap[r.Cliente].facturas.add(r.Factura);
  });
  const topClients = Object.values(clientPeriodMap).sort((a, b) => b.amount - a.amount);

  if (topClients.length && sales > 0) {
    const top1Share = (topClients[0].amount / sales) * 100;
    if (top1Share > 25) {
      insights.push(`⚠️ <strong>Alta concentración de cartera:</strong> El cliente <em>${topClients[0].name}</em> representa el <strong>${top1Share.toFixed(1)}%</strong> de la facturación del periodo.`);
    }
  }
  const dropClients = scopeClients.filter(cl => cl.Volume_Drop_Pct >= 30);
  if (dropClients.length) {
    insights.push(`📉 <strong>Fuga parcial detectada:</strong> Existen <strong>${dropClients.length} clientes</strong> con caída de volumen superior al 30% en sus últimas compras (ej. <em>${dropClients[0].Cliente}</em>, -${dropClients[0].Volume_Drop_Pct}%).`);
  }
  const crossOpps = scopeClients.filter(cl => cl.Oportunidad_CrossSell === 'Ofrecer Refrigerante Storm' && cl.Segmento_ABC === 'A');
  if (crossOpps.length) {
    insights.push(`💡 <strong>Oportunidad Cross-Sell Clase A:</strong> Hay <strong>${crossOpps.length} cuentas clave</strong> consumidoras de Urea que aún no compran Refrigerantes Storm.`);
  }
  if (!insights.length) {
    insights.push(`✅ <strong>Operación equilibrada:</strong> No se detectan anomalías críticas de concentración o caída abrupta de consumo en el corte seleccionado.`);
  }

  // Tabla por asesor
  const advRowsHtml = advisorsList.sort().map(adv => {
    const aSales = c.filteredDet.filter(r => r.Asesor === adv).reduce((s, r) => s + getRowAmount(r, f.currency, tc), 0);
    const aQuota = (Number(store.advisorQuotas[adv]) || 0) * factor * c.monthsMultiplier;
    const aPct = aQuota > 0 ? (aSales / aQuota) * 100 : 0;
    const cliCount = store.rawClientes.filter(cl => cl.Asesor_Principal === adv).length;
    const riskCount = store.rawClientes.filter(cl => cl.Asesor_Principal === adv && (cl.Estado_Recompra.includes('Ámbar') || cl.Estado_Recompra.includes('Rojo'))).length;
    return `
      <tr>
        <td><strong>${adv}</strong></td>
        <td>${formatMoney(aSales, f.currency)}</td>
        <td>${formatMoney(aQuota, f.currency)}</td>
        <td><strong>${aPct.toFixed(1)}%</strong></td>
        <td>${cliCount} cuentas</td>
        <td style="color:#dc2626; font-weight:600;">${riskCount} urgentes</td>
      </tr>
    `;
  }).join('');

  const top5Risk = scopeClients
    .filter(cl => (cl.Estado_Recompra.includes('Ámbar') || cl.Estado_Recompra.includes('Rojo')) && (cl.Segmento_ABC === 'A' || cl.Segmento_ABC === 'B'))
    .sort((a, b) => b._valorRefSoles - a._valorRefSoles)
    .slice(0, 5);

  document.getElementById('execReportBody').innerHTML = `
    <div class="exec-narrative">
      <strong>Resumen Ejecutivo:</strong> En el periodo <strong>${periodoTxt}</strong>, ${scope === 'GLOBAL' ? 'la fuerza comercial' : 'el asesor <strong>' + scope + '</strong>'} registró ventas por <strong>${formatMoney(sales, f.currency)}</strong> (utilidad bruta estimada: <strong>${formatMoney(grossProfit, f.currency)}</strong>) en <strong>${invoices} facturas</strong>, alcanzando un <strong>${quotaPct.toFixed(1)}%</strong> de cumplimiento frente a la cuota asignada (${formatMoney(quota, f.currency)}).
    </div>

    <div class="exec-report-section">
      <h4>1. Diagnóstico Automático y Hallazgos Gerenciales</h4>
      <ul style="padding-left:18px; font-size:0.85rem; display:flex; flex-direction:column; gap:6px;">
        ${insights.map(i => `<li>${i}</li>`).join('')}
      </ul>
    </div>

    <div class="exec-report-section">
      <h4>2. Cumplimiento de Cuota y Salud de Cartera</h4>
      <table>
        <thead>
          <tr><th>Asesor</th><th>Venta Real</th><th>Cuota Periodo</th><th>% Avance</th><th>Cartera</th><th>En Alerta / Riesgo</th></tr>
        </thead>
        <tbody>${advRowsHtml}</tbody>
      </table>
    </div>

    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap:14px;">
      <div class="exec-report-section">
        <h4>3. Top 5 Clientes del Periodo</h4>
        <table>
          <thead><tr><th>Cliente</th><th>Facturas</th><th>Monto</th></tr></thead>
          <tbody>
            ${topClients.slice(0, 5).map(cl => `<tr><td><strong>${cl.name}</strong></td><td>${cl.facturas.size}</td><td><strong>${formatMoney(cl.amount, f.currency)}</strong></td></tr>`).join('') || '<tr><td colspan="3">Sin datos</td></tr>'}
          </tbody>
        </table>
      </div>

      <div class="exec-report-section">
        <h4>4. Top 5 Cuentas Clave (A/B) Prioritarias</h4>
        <table>
          <thead><tr><th>Cliente (Clase)</th><th>Días sin Compra / EMA</th></tr></thead>
          <tbody>
            ${top5Risk.map(cl => `<tr><td><strong>${cl.Cliente}</strong> (${cl.Segmento_ABC})</td><td style="color:#dc2626;"><strong>${cl.Dias_Sin_Comprar}d</strong> / ${cl.Ciclo_EMA_Dias}d</td></tr>`).join('') || '<tr><td colspan="2">Sin alertas críticas</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="exec-report-section">
      <h4>5. Acuerdos y Observaciones de Gerencia (Editable antes de Imprimir)</h4>
      <textarea class="exec-notes-box" placeholder="Escribe aquí los compromisos comerciales, metas de recuperación o acuerdos de reunión antes de guardar en PDF..."></textarea>
    </div>
  `;
}

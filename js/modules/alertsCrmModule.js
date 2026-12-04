import { bus } from '../core/eventBus.js';
import { store, formatMoney, saveClientCRMNote } from '../core/store.js';
import { parseExcelDate } from '../core/dataEngine.js';

let currentAlertFilter = 'ACTION';
let filteredAlertsList = [];
let currentModalClientRuc = null;

export function initAlertsCrmModule() {
  document.querySelectorAll('.pill-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      currentAlertFilter = btn.getAttribute('data-status');
      document.querySelectorAll('.pill-filter').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      renderAlertTable();
    });
  });

  document.getElementById('searchClient').addEventListener('input', renderAlertTable);
  document.getElementById('btnExportAlerts').addEventListener('click', exportAlertsCSV);
  document.getElementById('btnSaveCRM').addEventListener('click', () => {
    if (!currentModalClientRuc) return;
    const status = document.getElementById('crmStatusSelect').value;
    const note = document.getElementById('crmNoteInput').value.trim();
    saveClientCRMNote(currentModalClientRuc, status, note);
    alert('Gestión comercial guardada correctamente.');
  });

  document.getElementById('alertTableBody').addEventListener('click', (e) => {
    const row = e.target.closest('tr[data-ruc]');
    if (row) openClientModal(row.getAttribute('data-ruc'));
  });

  bus.on('state:updated', renderAlertTable);
}

function getStatusBadge(status) {
  if (status.includes('Verde')) return `<span class="status-tag st-green">🟢 En Ciclo</span>`;
  if (status.includes('Ámbar')) return `<span class="status-tag st-amber">🟡 Llamar Hoy</span>`;
  if (status.includes('Rojo')) return `<span class="status-tag st-red">🔴 Recuperar</span>`;
  if (status.includes('Convertir')) return `<span class="status-tag st-purple">🟣 2da Compra</span>`;
  return `<span class="status-tag st-gray">⚪ Inactiva</span>`;
}

function renderAlertTable() {
  const f = store.filters;
  const query = document.getElementById('searchClient').value.toLowerCase().trim();
  const tc = Math.max(0.1, Number(f.exchangeRate) || 3.75);

  // Parte desde store.computed.filteredClients para mantener 100% coherencia con filtros globales
  filteredAlertsList = store.computed.filteredClients.filter(c => {
    if (query && !c.Cliente.toLowerCase().includes(query) && !String(c.RUC_DNI).includes(query)) return false;

    if (currentAlertFilter === 'ACTION') {
      return c.Estado_Recompra.includes('Ámbar') || c.Estado_Recompra.includes('Rojo') || c.Estado_Recompra.includes('Convertir') || c.Volume_Drop_Pct >= 30;
    } else if (currentAlertFilter === 'DOWNSELL') {
      return c.Volume_Drop_Pct >= 30;
    } else if (currentAlertFilter === 'BULK') {
      return c.Suggest_Bulk_Migration;
    } else if (currentAlertFilter !== 'ALL') {
      return c.Estado_Recompra === currentAlertFilter;
    }
    return true;
  });

  const priorityMap = {
    '3. Alerta Preventiva (Ámbar)': 1,
    '1. Compra Única (Convertir)': 2,
    '4. Riesgo / Dormido (Rojo)': 3,
    '2. En Ciclo Normal (Verde)': 4,
    '5. Compra Única Inactiva': 5
  };
  const abcWeight = { 'A': 1, 'B': 2, 'C': 3 };

  filteredAlertsList.sort((a, b) => {
    const pDiff = (priorityMap[a.Estado_Recompra] || 9) - (priorityMap[b.Estado_Recompra] || 9);
    if (pDiff !== 0) return pDiff;
    const abcDiff = (abcWeight[a.Segmento_ABC] || 9) - (abcWeight[b.Segmento_ABC] || 9);
    if (abcDiff !== 0) return abcDiff;
    return b._valorRefSoles - a._valorRefSoles;
  });

  const tbody = document.getElementById('alertTableBody');
  tbody.innerHTML = filteredAlertsList.slice(0, 150).map(c => {
    const cicloTxt = c.Ciclo_EMA_Dias ? `EMA: ${c.Ciclo_EMA_Dias}d` : '1ra compra';
    const proxTxt = c.Proxima_Str || 'Antes de 30d';
    const pen = Number(c.Total_PEN) || 0;
    const usd = Number(c.Total_USD) || 0;

    let ventasTxt = '';
    if (f.currency === 'UNIFIED_PEN') {
      ventasTxt = formatMoney(pen + usd * tc, 'UNIFIED_PEN');
    } else {
      ventasTxt = (pen > 0 ? formatMoney(pen, 'PEN') : '') + (usd > 0 ? ` ${formatMoney(usd, 'USD')}` : '');
    }

    const crm = store.clientCRM[c.RUC_DNI];
    const crmHtml = (crm && (crm.status || crm.note))
      ? `<div class="crm-tag">${crm.status || '📝 Nota'}${crm.note ? ': ' + crm.note : ''}</div>`
      : '';

    const smartFlags = [
      c.Volume_Drop_Pct >= 30 ? `<span class="smart-flag flag-drop">⚠️ Caída Vol. -${c.Volume_Drop_Pct}%</span>` : '',
      c.Suggest_Bulk_Migration ? `<span class="smart-flag flag-bulk">🚀 Migrar a Granel/IBC</span>` : '',
      c.High_Credit_Risk ? `<span class="smart-flag flag-credit">💳 Crédito + Atraso</span>` : ''
    ].filter(Boolean).join(' ');

    return `
      <tr class="clickable-row" data-ruc="${c.RUC_DNI}">
        <td>${getStatusBadge(c.Estado_Recompra)}</td>
        <td><span class="abc-badge abc-${c.Segmento_ABC}">Clase ${c.Segmento_ABC}</span></td>
        <td>
          <strong style="color:var(--primary-light); text-decoration:underline;">${c.Cliente}</strong>
          <div style="color:var(--text-muted);font-size:0.74rem;">RUC/DNI: ${c.RUC_DNI} · ${c.Total_Facturas} fact. · ${c.Condicion_Habitual}</div>
          <div>${smartFlags}</div>
          ${crmHtml}
        </td>
        <td>${c.Asesor_Principal}</td>
        <td>${c.Ultima_Str}</td>
        <td><strong>${proxTxt}</strong></td>
        <td><strong>${c.Dias_Sin_Comprar}d</strong> sin compra<br><span style="color:var(--text-muted);font-size:0.74rem;">${cicloTxt}</span></td>
        <td><strong>${ventasTxt}</strong></td>
        <td>
          <div style="font-size:0.79rem;">${c.Producto_Habitual}</div>
          <div style="font-size:0.73rem; color:#0369a1; font-weight:600;">💡 ${c.Oportunidad_CrossSell}</div>
        </td>
      </tr>
    `;
  }).join('');
}

function openClientModal(ruc) {
  currentModalClientRuc = String(ruc);
  const client = store.rawClientes.find(c => String(c.RUC_DNI) === currentModalClientRuc);
  if (!client) return;

  const clientLines = store.rawDetalle
    .filter(r => String(r.RUC_DNI) === currentModalClientRuc)
    .sort((a, b) => b.Fecha_Str.localeCompare(a.Fecha_Str) || b.Factura.localeCompare(a.Factura));

  document.getElementById('modalClientName').textContent = `${client.Cliente} [Pareto Clase ${client.Segmento_ABC}]`;
  document.getElementById('modalClientMeta').textContent =
    `RUC/DNI: ${client.RUC_DNI} · Asesor: ${client.Asesor_Principal} · Condición Habitual: ${client.Condicion_Habitual}`;

  const pen = Number(client.Total_PEN) || 0;
  const usd = Number(client.Total_USD) || 0;
  const totalStr = [
    pen > 0 ? formatMoney(pen, 'PEN') : null,
    usd > 0 ? formatMoney(usd, 'USD') : null
  ].filter(Boolean).join(' + ') || 'S/ 0.00';

  document.getElementById('modalSummaryGrid').innerHTML = `
    <div class="modal-stat">
      <span>Estado & Pareto</span>
      <strong>${client.Estado_Recompra} (Clase ${client.Segmento_ABC})</strong>
    </div>
    <div class="modal-stat">
      <span>Facturas / Líneas</span>
      <strong>${client.Total_Facturas} facturas (${clientLines.length} ítems)</strong>
    </div>
    <div class="modal-stat">
      <span>Facturación Acumulada</span>
      <strong>${totalStr}</strong>
    </div>
    <div class="modal-stat">
      <span>Ciclo EMA / Días sin Comprar</span>
      <strong>${client.Ciclo_EMA_Dias ? client.Ciclo_EMA_Dias + ' días' : 'Compra única'} / ${client.Dias_Sin_Comprar}d</strong>
    </div>
    <div class="modal-stat">
      <span>Sugerencia Comercial</span>
      <strong style="color:#0369a1;">${client.Oportunidad_CrossSell}</strong>
    </div>
  `;

  const savedCRM = store.clientCRM[currentModalClientRuc] || { status: '', note: '' };
  document.getElementById('crmStatusSelect').value = savedCRM.status || '';
  document.getElementById('crmNoteInput').value = savedCRM.note || '';

  document.getElementById('modalHistoryBody').innerHTML = clientLines.map(r => {
    const origFact = Number(r.Factura_PEN_UnaVez) > 0
      ? formatMoney(r.Factura_PEN_UnaVez, 'PEN')
      : (Number(r.Factura_USD_UnaVez) > 0 ? formatMoney(r.Factura_USD_UnaVez, 'USD') : '<span style="color:#94a3b8;">(Ítem adjunto)</span>');

    const lineaEst = r.Moneda === 'USD'
      ? formatMoney(r.Monto_Linea_Prorrateado_USD, 'USD')
      : formatMoney(r.Monto_Linea_Prorrateado_PEN, 'PEN');

    return `
      <tr>
        <td>${r.Fecha_Str}</td>
        <td><strong>${r.Factura}</strong></td>
        <td>${r.Asesor}</td>
        <td>${r.Condicion_Pago}</td>
        <td>${r.Categoria_Producto}</td>
        <td>${r.Producto}</td>
        <td>${Number(r.Cantidad).toLocaleString('es-PE')}</td>
        <td>${Number(r.Litros_Equivalentes || 0).toLocaleString('es-PE')} L</td>
        <td>${origFact}</td>
        <td><strong>${lineaEst}</strong></td>
      </tr>
    `;
  }).join('');

  document.getElementById('modalFooterNote').textContent =
    `Primera compra: ${parseExcelDate(client.Primera_Compra)} · Última compra: ${client.Ultima_Str} · Volumen acumulado: ${Number(client.Litros_Acumulados || 0).toLocaleString('es-PE')} L eq.`;

  document.getElementById('btnExportClientHistory').onclick = () => exportSingleClientCSV(client, clientLines);
  document.getElementById('clientModal').classList.add('open');
}

function exportSingleClientCSV(client, lines) {
  const headers = ['Fecha', 'Factura', 'Asesor', 'Condicion_Pago', 'Moneda', 'Categoria', 'Producto', 'Cantidad', 'Litros_Eq', 'Monto_Linea_PEN', 'Monto_Linea_USD'];
  const rows = lines.map(r => [
    r.Fecha_Str, `"${r.Factura}"`, `"${r.Asesor}"`, `"${r.Condicion_Pago}"`, r.Moneda,
    `"${r.Categoria_Producto}"`, `"${r.Producto}"`, r.Cantidad, r.Litros_Equivalentes || 0,
    r.Monto_Linea_Prorrateado_PEN || 0, r.Monto_Linea_Prorrateado_USD || 0
  ].join(','));

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `Historial_${client.RUC_DNI}_${client.Cliente.replace(/[^a-zA-Z0-9]/g, '_')}.csv`;
  link.click();
}

function exportAlertsCSV() {
  if (!filteredAlertsList.length) return;
  const headers = ['Estado', 'Pareto_ABC', 'RUC_DNI', 'Cliente', 'Asesor', 'Ultima_Compra', 'Proximo_Contacto', 'Dias_Sin_Comprar', 'Ciclo_EMA_Dias', 'Facturas', 'Total_PEN', 'Total_USD', 'Producto_Habitual', 'Oportunidad_CrossSell', 'Caida_Vol_Pct', 'CRM_Estado', 'CRM_Nota'];
  const rows = filteredAlertsList.map(c => {
    const crm = store.clientCRM[c.RUC_DNI] || {};
    return [
      `"${c.Estado_Recompra}"`, c.Segmento_ABC, `"${c.RUC_DNI}"`, `"${c.Cliente}"`, `"${c.Asesor_Principal}"`,
      c.Ultima_Str, c.Proxima_Str || '', c.Dias_Sin_Comprar, c.Ciclo_EMA_Dias || '',
      c.Total_Facturas, c.Total_PEN || 0, c.Total_USD || 0, `"${c.Producto_Habitual}"`, `"${c.Oportunidad_CrossSell}"`,
      c.Volume_Drop_Pct || 0, `"${crm.status || ''}"`, `"${crm.note || ''}"`
    ].join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'Plan_Accion_Comercial_Pareto_CRM.csv';
  link.click();
}

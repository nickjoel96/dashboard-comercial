import { bus } from '../core/eventBus.js';
import { store, FULL_MONTH_NAMES, updateFilter, setMultipleFilters, resetAllFilters } from '../core/store.js';

export function initFiltersModule() {
  const yearSel = document.getElementById('filterYear');
  const monthSel = document.getElementById('filterMonth');
  const daySel = document.getElementById('filterDay');
  const advSel = document.getElementById('filterAdvisor');
  const catSel = document.getElementById('filterCategory');
  const abcSel = document.getElementById('filterABC');
  const paySel = document.getElementById('filterPayment');
  const crmSel = document.getElementById('filterCRM');
  const currSel = document.getElementById('filterCurrency');
  const tcInput = document.getElementById('exchangeRateInput');

  yearSel.addEventListener('change', () => {
    clearPresetHighlight();
    store.filters.year = yearSel.value;
    updateDayOptions();
    updateFilter('day', daySel.value);
  });

  monthSel.addEventListener('change', () => {
    clearPresetHighlight();
    store.filters.month = monthSel.value;
    updateDayOptions();
    updateFilter('day', daySel.value);
  });

  daySel.addEventListener('change', () => { clearPresetHighlight(); updateFilter('day', daySel.value); });
  advSel.addEventListener('change', () => updateFilter('advisor', advSel.value));
  catSel.addEventListener('change', () => updateFilter('category', catSel.value));
  abcSel.addEventListener('change', () => updateFilter('abc', abcSel.value));
  paySel.addEventListener('change', () => updateFilter('paymentType', paySel.value));
  crmSel.addEventListener('change', () => updateFilter('crmState', crmSel.value));

  currSel.addEventListener('change', () => {
    const curr = currSel.value;
    document.getElementById('exchangeRateGroup').style.display = curr === 'UNIFIED_PEN' ? 'block' : 'none';
    updateFilter('currency', curr);
  });

  tcInput.addEventListener('input', () => {
    updateFilter('exchangeRate', Math.max(0.1, parseFloat(tcInput.value) || 3.75));
  });

  document.getElementById('btnResetFilters').addEventListener('click', () => {
    clearPresetHighlight();
    resetAllFilters();
  });

  // Quick Presets de Fecha basados en la fecha máxima del archivo cargado
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!store.rawCabecera.length) return;
      document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const maxDateStr = store.rawCabecera.reduce((mx, r) => (r.Fecha_Str > mx ? r.Fecha_Str : mx), '1970-01-01');
      const [yStr, mStr, dStr] = maxDateStr.split('-');
      const maxY = parseInt(yStr, 10);
      const maxM = parseInt(mStr, 10);
      const maxD = parseInt(dStr, 10);

      const type = btn.getAttribute('data-preset');
      if (type === 'LAST_DAY') {
        setMultipleFilters({ year: String(maxY), month: String(maxM), day: String(maxD) });
      } else if (type === 'THIS_MONTH') {
        setMultipleFilters({ year: String(maxY), month: String(maxM), day: 'ALL' });
      } else if (type === 'PREV_MONTH') {
        const prevM = maxM === 1 ? 12 : maxM - 1;
        const prevY = maxM === 1 ? maxY - 1 : maxY;
        setMultipleFilters({ year: String(prevY), month: String(prevM), day: 'ALL' });
      } else if (type === 'YTD') {
        setMultipleFilters({ year: String(maxY), month: 'ALL', day: 'ALL' });
      } else if (type === 'ALL_TIME') {
        setMultipleFilters({ year: 'ALL', month: 'ALL', day: 'ALL' });
      }
    });
  });

  bus.on('data:loaded', (st) => {
    populateSelects(st);
    syncControlsWithState(st.filters);
    renderActiveChips(st.filters);
  });

  bus.on('filters:synced', (f) => {
    syncControlsWithState(f);
    renderActiveChips(f);
  });

  bus.on('state:updated', (st) => {
    syncControlsWithState(st.filters);
    renderActiveChips(st.filters);
  });
}

function clearPresetHighlight() {
  document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
}

function populateSelects(st) {
  const years = [...new Set(st.rawCabecera.map(r => r.Año))].sort((a, b) => b - a);
  document.getElementById('filterYear').innerHTML =
    years.map(y => `<option value="${y}">${y}</option>`).join('') + `<option value="ALL">Todos los años</option>`;

  const advisors = [...new Set(st.rawCabecera.map(r => r.Asesor))].sort();
  document.getElementById('filterAdvisor').innerHTML =
    `<option value="ALL">Todos los asesores</option>` + advisors.map(a => `<option value="${a}">${a}</option>`).join('');

  const cats = [...new Set(st.rawDetalle.map(r => r.Categoria_Producto))].sort();
  document.getElementById('filterCategory').innerHTML =
    `<option value="ALL">Todas las líneas</option>` + cats.map(c => `<option value="${c}">${c}</option>`).join('');
}

function syncControlsWithState(f) {
  document.getElementById('filterYear').value = f.year;
  document.getElementById('filterMonth').value = f.month;
  updateDayOptions();
  document.getElementById('filterDay').value = f.day;
  document.getElementById('filterAdvisor').value = f.advisor;
  document.getElementById('filterCategory').value = f.category;
  document.getElementById('filterABC').value = f.abc;
  document.getElementById('filterPayment').value = f.paymentType;
  document.getElementById('filterCRM').value = f.crmState;
  document.getElementById('filterCurrency').value = f.currency;
  document.getElementById('exchangeRateInput').value = f.exchangeRate;
  document.getElementById('exchangeRateGroup').style.display = f.currency === 'UNIFIED_PEN' ? 'block' : 'none';
}

function updateDayOptions() {
  const selYear = document.getElementById('filterYear').value;
  const selMonth = document.getElementById('filterMonth').value;
  const daySel = document.getElementById('filterDay');

  let maxDays = 31;
  if (selMonth !== 'ALL') {
    const m = parseInt(selMonth, 10);
    const y = selYear !== 'ALL' ? parseInt(selYear, 10) : 2024;
    maxDays = new Date(y, m, 0).getDate();
  }

  let html = `<option value="ALL">Todos los días (${maxDays}d)</option>`;
  for (let d = 1; d <= maxDays; d++) {
    html += `<option value="${d}">Día ${String(d).padStart(2, '0')}</option>`;
  }
  daySel.innerHTML = html;
}

function renderActiveChips(f) {
  const container = document.getElementById('activeFilterChips');
  const chips = [];

  if (f.year !== 'ALL') chips.push({ key: 'year', label: `Año: ${f.year}` });
  if (f.month !== 'ALL') chips.push({ key: 'month', label: `Mes: ${FULL_MONTH_NAMES[Number(f.month) - 1]}` });
  if (f.day !== 'ALL') chips.push({ key: 'day', label: `Día: ${f.day}` });
  if (f.advisor !== 'ALL') chips.push({ key: 'advisor', label: `Asesor: ${f.advisor}` });
  if (f.category !== 'ALL') chips.push({ key: 'category', label: `Línea: ${f.category}` });
  if (f.abc !== 'ALL') chips.push({ key: 'abc', label: `Pareto: Clase ${f.abc}` });
  if (f.paymentType !== 'ALL') chips.push({ key: 'paymentType', label: `Pago: ${f.paymentType}` });
  if (f.crmState !== 'ALL') chips.push({ key: 'crmState', label: `CRM: ${f.crmState}` });

  container.innerHTML = chips.map(ch => `
    <span class="filter-chip">${ch.label} <button data-clear-key="${ch.key}" title="Quitar filtro">✕</button></span>
  `).join('');

  container.querySelectorAll('button[data-clear-key]').forEach(btn => {
    btn.addEventListener('click', () => {
      clearPresetHighlight();
      updateFilter(btn.getAttribute('data-clear-key'), 'ALL');
    });
  });
}

/**
 * Módulo 1: Gestión de Barra de Filtros, Cuotas por Asesor y Drawers
 */
import { bus } from '../core/eventBus.js';
import { store, updateFilter, resetAllFilters, saveQuotasMap } from '../core/store.js';

export function initFiltersModule() {
  const yearSel = document.getElementById('filterYear');
  const monthSel = document.getElementById('filterMonth');
  const daySel = document.getElementById('filterDay');
  const advSel = document.getElementById('filterAdvisor');
  const catSel = document.getElementById('filterCategory');
  const abcSel = document.getElementById('filterABC');
  const currSel = document.getElementById('filterCurrency');
  const tcInput = document.getElementById('exchangeRateInput');

  yearSel.addEventListener('change', () => {
    store.filters.year = yearSel.value;
    updateDayOptions();
    updateFilter('day', daySel.value);
  });

  monthSel.addEventListener('change', () => {
    store.filters.month = monthSel.value;
    updateDayOptions();
    updateFilter('day', daySel.value);
  });

  daySel.addEventListener('change', () => updateFilter('day', daySel.value));
  advSel.addEventListener('change', () => updateFilter('advisor', advSel.value));
  catSel.addEventListener('change', () => updateFilter('category', catSel.value));
  abcSel.addEventListener('change', () => updateFilter('abc', abcSel.value));

  currSel.addEventListener('change', () => {
    const curr = currSel.value;
    document.getElementById('exchangeRateGroup').style.display = curr === 'UNIFIED_PEN' ? 'block' : 'none';
    updateFilter('currency', curr);
  });

  tcInput.addEventListener('input', () => {
    updateFilter('exchangeRate', Math.max(0.1, parseFloat(tcInput.value) || 3.75));
  });

  document.getElementById('btnResetFilters').addEventListener('click', () => resetAllFilters());
  document.getElementById('btnSaveQuotas').addEventListener('click', () => {
    const newQ = {};
    document.querySelectorAll('.quota-input').forEach(inp => {
      newQ[inp.getAttribute('data-advisor')] = Math.max(0, parseFloat(inp.value) || 0);
    });
    saveQuotasMap(newQ);
    document.getElementById('quotasDrawer').classList.remove('open');
  });

  bus.on('data:loaded', (st) => {
    populateSelects(st);
    buildQuotasUI(st);
    updateDayOptions();
  });

  bus.on('filters:reset', (f) => {
    yearSel.value = f.year;
    monthSel.value = f.month;
    updateDayOptions();
    daySel.value = f.day;
    advSel.value = f.advisor;
    catSel.value = f.category;
    abcSel.value = f.abc;
    currSel.value = f.currency;
    tcInput.value = f.exchangeRate;
    document.getElementById('exchangeRateGroup').style.display = 'none';
  });
}

function populateSelects(st) {
  const years = [...new Set(st.rawCabecera.map(r => r.Año))].sort((a, b) => b - a);
  const yearSel = document.getElementById('filterYear');
  yearSel.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('') + `<option value="ALL">Todos los años</option>`;
  yearSel.value = st.filters.year;

  const advisors = [...new Set(st.rawCabecera.map(r => r.Asesor))].sort();
  document.getElementById('filterAdvisor').innerHTML =
    `<option value="ALL">Todos los asesores</option>` + advisors.map(a => `<option value="${a}">${a}</option>`).join('');

  const cats = [...new Set(st.rawDetalle.map(r => r.Categoria_Producto))].sort();
  document.getElementById('filterCategory').innerHTML =
    `<option value="ALL">Todas las líneas</option>` + cats.map(c => `<option value="${c}">${c}</option>`).join('');
}

function updateDayOptions() {
  const selYear = document.getElementById('filterYear').value;
  const selMonth = document.getElementById('filterMonth').value;
  const daySel = document.getElementById('filterDay');
  const previousDay = daySel.value;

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

  if (previousDay !== 'ALL' && parseInt(previousDay, 10) <= maxDays) {
    daySel.value = previousDay;
  } else {
    daySel.value = 'ALL';
  }
}

function buildQuotasUI(st) {
  const advisors = [...new Set(st.rawCabecera.map(r => r.Asesor))].sort();
  document.getElementById('quotasInputsContainer').innerHTML = advisors.map(adv => `
    <div class="quota-item">
      <label>${adv}</label>
      <input type="number" data-advisor="${adv}" class="quota-input" value="${st.advisorQuotas[adv] || 0}" step="500" min="0" />
    </div>
  `).join('');
}

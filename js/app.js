/**
 * Orquestador Principal (Bootstrap de la Suite Modular)
 * Conecta el motor de datos con cada módulo independiente vía EventBus.
 */
import { bus } from './core/eventBus.js';
import { loadExcelFile, exportCleanedExcel } from './core/dataEngine.js';
import { initFiltersModule } from './modules/filtersModule.js';
import { initKpiModule } from './modules/kpiModule.js';
import { initForecastModule } from './modules/forecastModule.js';
import { initChartsModule } from './modules/chartsModule.js';
import { initAlertsCrmModule } from './modules/alertsCrmModule.js';
import { initExecReportModule } from './modules/execReportModule.js';

// Inicializar todos los módulos independientes
initFiltersModule();
initKpiModule();
initForecastModule();
initChartsModule();
initAlertsCrmModule();
initExecReportModule();

// Escuchar carga de archivo para revelar interfaz principal
bus.on('data:loaded', (st) => {
  document.getElementById('fileStatus').textContent =
    `${st.fileName} [${st.modeLabel}] · ${st.rawCabecera.length.toLocaleString()} facturas | ${st.rawClientes.length} clientes`;
  document.getElementById('uploadBanner').style.display = 'none';
  document.getElementById('dashboardContent').style.display = 'block';
  document.getElementById('btnDownloadCleanExcel').style.display = 'inline-flex';
  document.getElementById('btnExecReport').style.display = 'inline-flex';
  document.getElementById('btnQuotasDrawer').style.display = 'inline-flex';
});

// Eventos globales de UI (Carga Excel, Drawers, Visibilidad de Módulos y Modales)
const banner = document.getElementById('uploadBanner');
banner.addEventListener('dragover', e => { e.preventDefault(); banner.classList.add('dragover'); });
banner.addEventListener('dragleave', () => banner.classList.remove('dragover'));
banner.addEventListener('drop', e => {
  e.preventDefault();
  banner.classList.remove('dragover');
  if (e.dataTransfer.files.length) loadExcelFile(e.dataTransfer.files[0]);
});

document.getElementById('excelInput').addEventListener('change', e => {
  if (e.target.files.length) loadExcelFile(e.target.files[0]);
});

document.getElementById('btnDownloadCleanExcel').addEventListener('click', exportCleanedExcel);

document.querySelectorAll('[data-toggle-drawer]').forEach(btn => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-toggle-drawer');
    const target = document.getElementById(id);
    const isOpen = target.classList.contains('open');
    document.querySelectorAll('.drawer-panel').forEach(d => d.classList.remove('open'));
    if (!isOpen) target.classList.add('open');
  });
});

document.querySelectorAll('[data-toggle-section]').forEach(chk => {
  chk.addEventListener('change', () => {
    const el = document.getElementById(chk.getAttribute('data-toggle-section'));
    if (el) {
      if (chk.checked) el.classList.remove('hidden-widget');
      else el.classList.add('hidden-widget');
    }
  });
});

document.querySelectorAll('[data-close-modal]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.getAttribute('data-close-modal')).classList.remove('open');
  });
});

document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.classList.remove('open');
  });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
  }
});

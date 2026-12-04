import { bus } from './core/eventBus.js';
import { loadExcelFile, exportCleanedExcel } from './core/dataEngine.js';
import { initFiltersModule } from './modules/filtersModule.js';
import { initKpiModule } from './modules/kpiModule.js';
import { initForecastModule } from './modules/forecastModule.js';
import { initChartsModule } from './modules/chartsModule.js';
import { initAlertsCrmModule } from './modules/alertsCrmModule.js';
import { initExecReportModule } from './modules/execReportModule.js';
import { initSettingsModule } from './modules/settingsModule.js';

initSettingsModule();
initFiltersModule();
initKpiModule();
initForecastModule();
initChartsModule();
initAlertsCrmModule();
initExecReportModule();

bus.on('data:loaded', (st) => {
  document.getElementById('fileStatus').textContent =
    `${st.fileName} [${st.modeLabel}] · ${st.rawCabecera.length.toLocaleString()} facturas | ${st.rawClientes.length} clientes`;
  document.getElementById('uploadBanner').style.display = 'none';
  document.getElementById('mainNavTabs').style.display = 'flex';
  document.getElementById('dashboardContent').style.display = 'block';
  document.getElementById('btnDownloadCleanExcel').style.display = 'inline-flex';
  document.getElementById('btnExecReport').style.display = 'inline-flex';
});

// Navegación entre las 4 vistas especializadas
document.querySelectorAll('.nav-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.view-panel').forEach(v => v.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(tab.getAttribute('data-view')).classList.add('active');
  });
});

// Carga de archivo Drag & Drop o Input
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

// Cierre de Modales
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

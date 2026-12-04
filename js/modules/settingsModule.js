import { bus } from '../core/eventBus.js';
import { store, DEFAULT_CONFIG, saveConfigAndRebuild, saveQuotasMap, applyThemeAndVisibility } from '../core/store.js';
import { rebuildMasterFromCurrentData } from '../core/dataEngine.js';

export function initSettingsModule() {
  applyThemeAndVisibility();

  document.getElementById('btnOpenSettings').addEventListener('click', () => {
    populateSettingsForm();
    document.getElementById('settingsModal').classList.add('open');
  });

  // Navegación interna de pestañas del modal de configuración
  document.querySelectorAll('.set-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.set-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.set-pane').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.getAttribute('data-set-pane')).classList.add('active');
    });
  });

  document.getElementById('btnSaveAllSettings').addEventListener('click', () => {
    // 1. Guardar cuotas
    const newQuotas = {};
    document.querySelectorAll('.cfg-quota-input').forEach(inp => {
      newQuotas[inp.getAttribute('data-advisor')] = Math.max(0, parseFloat(inp.value) || 0);
    });
    if (Object.keys(newQuotas).length) saveQuotasMap(newQuotas);

    // 2. Guardar márgenes
    const newMargins = {};
    document.querySelectorAll('.cfg-margin-input').forEach(inp => {
      newMargins[inp.getAttribute('data-cat')] = Math.max(0, Math.min(100, parseFloat(inp.value) || 0));
    });

    // 3. Guardar visibilidad de módulos
    const newVis = {};
    document.querySelectorAll('.cfg-vis-chk').forEach(chk => {
      newVis[chk.getAttribute('data-sec')] = chk.checked;
    });

    const newCfg = {
      greenThreshold: Math.max(0.5, parseFloat(document.getElementById('cfgGreenThresh').value) || 1.2),
      amberThreshold: Math.max(1.0, parseFloat(document.getElementById('cfgAmberThresh').value) || 2.0),
      firstPurchaseDays: Math.max(10, parseInt(document.getElementById('cfgFirstDays').value, 10) || 60),
      paretoA: Math.max(50, Math.min(90, parseInt(document.getElementById('cfgParetoA').value, 10) || 80)),
      paretoB: Math.max(85, Math.min(99, parseInt(document.getElementById('cfgParetoB').value, 10) || 95)),
      defaultCurrency: document.getElementById('cfgDefaultCurr').value,
      defaultExchangeRate: Math.max(0.1, parseFloat(document.getElementById('cfgDefaultTC').value) || 3.75),
      darkMode: document.getElementById('cfgDarkMode').checked,
      margins: newMargins,
      visibleSections: newVis
    };

    saveConfigAndRebuild(newCfg, rebuildMasterFromCurrentData);
    document.getElementById('settingsModal').classList.remove('open');
  });

  document.getElementById('btnExportConfigJSON').addEventListener('click', () => {
    const payload = {
      config: store.config,
      advisorQuotas: store.advisorQuotas,
      clientCRM: store.clientCRM
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'config_suite_comercial.json';
    link.click();
  });

  document.getElementById('importConfigInput').addEventListener('change', (e) => {
    if (!e.target.files.length) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (parsed.advisorQuotas) saveQuotasMap(parsed.advisorQuotas);
        if (parsed.clientCRM) {
          store.clientCRM = parsed.clientCRM;
          localStorage.setItem('crm_client_notes', JSON.stringify(store.clientCRM));
        }
        if (parsed.config) {
          saveConfigAndRebuild(parsed.config, rebuildMasterFromCurrentData);
          populateSettingsForm();
        }
        alert('Configuración, metas y bitácora CRM importadas con éxito.');
      } catch {
        alert('El archivo JSON de configuración no es válido.');
      }
    };
    reader.readAsText(e.target.files[0]);
  });

  document.getElementById('btnRestoreFactory').addEventListener('click', () => {
    saveConfigAndRebuild(DEFAULT_CONFIG, rebuildMasterFromCurrentData);
    populateSettingsForm();
  });

  bus.on('data:loaded', populateSettingsForm);
}

function populateSettingsForm() {
  const cfg = store.config;
  document.getElementById('cfgGreenThresh').value = cfg.greenThreshold;
  document.getElementById('cfgAmberThresh').value = cfg.amberThreshold;
  document.getElementById('cfgFirstDays').value = cfg.firstPurchaseDays;
  document.getElementById('cfgParetoA').value = cfg.paretoA;
  document.getElementById('cfgParetoB').value = cfg.paretoB;
  document.getElementById('cfgDefaultCurr').value = cfg.defaultCurrency;
  document.getElementById('cfgDefaultTC').value = cfg.defaultExchangeRate;
  document.getElementById('cfgDarkMode').checked = !!cfg.darkMode;

  // Cuotas por asesor
  const advisors = [...new Set(store.rawCabecera.map(r => r.Asesor))].sort();
  document.getElementById('cfgQuotasGrid').innerHTML = advisors.length
    ? advisors.map(adv => `
        <div class="set-field">
          <label>Meta Mensual: ${adv} (S/)</label>
          <input type="number" class="cfg-quota-input" data-advisor="${adv}" value="${store.advisorQuotas[adv] || 0}" step="500" />
        </div>
      `).join('')
    : '<p style="font-size:0.82rem; color:var(--text-muted);">Carga primero un archivo Excel para configurar las metas de tus asesores.</p>';

  // Márgenes por línea
  document.getElementById('cfgMarginsGrid').innerHTML = Object.entries(cfg.margins).map(([cat, pct]) => `
    <div class="set-field">
      <label>Margen Est. ${cat} (%)</label>
      <input type="number" class="cfg-margin-input" data-cat="${cat}" value="${pct}" step="1" min="0" max="100" />
    </div>
  `).join('');

  // Switches de visibilidad
  document.querySelectorAll('.cfg-vis-chk').forEach(chk => {
    const sec = chk.getAttribute('data-sec');
    chk.checked = cfg.visibleSections[sec] !== false;
  });
}

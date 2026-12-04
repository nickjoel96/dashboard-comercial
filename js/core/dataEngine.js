import { store, setDataset } from './store.js';

export function parseExcelDate(val) {
  if (!val) return '';
  if (typeof val === 'number') {
    const utc_days = Math.floor(val - 25569);
    const d = new Date(utc_days * 86400 * 1000);
    return d.toISOString().split('T')[0];
  }
  if (val instanceof Date && !isNaN(val)) {
    return val.toISOString().split('T')[0];
  }
  const str = String(val).trim().split('T')[0].split(' ')[0];
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    const [dd, mm, yyyy] = str.split('/');
    return `${yyyy}-${mm}-${dd}`;
  }
  return str;
}

function cleanText(val) {
  return String(val ?? '').trim().replace(/\s+/g, ' ');
}

function categorizarProducto(prod) {
  const p = prod.toUpperCase();
  if (p.includes('UREA A GRANEL')) return 'Urea Granel';
  if (p.includes('NORBLUE') && ['CAJA', 'BIDON', 'CILINDRO', 'BALDE', 'IBC'].some(k => p.includes(k))) {
    return 'Urea Envasada';
  }
  if (p.includes('STORM') || p.includes('REFRIGERANTE')) return 'Refrigerantes';
  if (['RUBIA', 'AZOLLA', 'LUKOIL', 'DYNATRANS', 'DACNIS', 'FLUIDMATIC', 'MULTIS', 'PNEUMA', 'POWER', 'TRANS.', 'TRAXIUM'].some(k => p.includes(k))) {
    return 'Lubricantes y Grasas';
  }
  return 'Equipos y Accesorios';
}

function calcularLitros(prod, cantidad) {
  const p = prod.toUpperCase();
  const q = Number(cantidad) || 0;
  if (p.includes('UREA A GRANEL')) return q;
  if (p.includes('20 LT') || p.includes('20L')) return q * 20;
  if (p.includes('18L')) return q * 18;
  if (p.includes('208 LT') || p.includes('208L')) return q * 208;
  if (p.includes('1000 LT') && !p.includes('VACÍO')) return q * 1000;
  if (p.includes('5 GL')) return Math.round(q * 5 * 3.78541 * 100) / 100;
  if (p.includes('4 GL')) return Math.round(q * 4 * 3.78541 * 100) / 100;
  if (p.includes('1 GL')) return Math.round(q * 1 * 3.78541 * 100) / 100;
  if (p.includes('55 GL')) return Math.round(q * 55 * 3.78541 * 100) / 100;
  return 0;
}

function processRawSalesSheet(rawRows) {
  const cleanedRows = rawRows.map(r => {
    const ruc = cleanText(r['RUC / DNI']);
    let cliente = cleanText(r['Cliente']);
    if (ruc === '18191080') cliente = 'MEDINA CASTRO SEGUNDO ALEX';

    const factura = cleanText(r['Factura']);
    const asesor = cleanText(r['Asesor de la venta']);
    const condicion = cleanText(r['Condición de pago']);
    const moneda = cleanText(r['Moneda']);
    const producto = cleanText(r['Producto o presentación']);
    const cantidad = Number(r['Cantidad']) || 0;
    const penUnaVez = Number(r['Total factura S/ (una vez)']) || 0;
    const usdUnaVez = Number(r['Total factura US$ (una vez)']) || 0;

    const fechaStr = parseExcelDate(r['Fecha de factura']);
    const parts = fechaStr.split('-');
    const anio = parts.length === 3 ? parseInt(parts[0], 10) : 0;
    const mesNum = parts.length === 3 ? parseInt(parts[1], 10) : 0;
    const diaNum = parts.length === 3 ? parseInt(parts[2], 10) : 0;
    const anioMes = parts.length === 3 ? `${parts[0]}-${parts[1]}` : '';

    return {
      Factura: factura,
      Fecha_Factura: fechaStr,
      Fecha_Str: fechaStr,
      Año: anio,
      Mes_Num: mesNum,
      Dia_Num: diaNum,
      Año_Mes: anioMes,
      RUC_DNI: ruc,
      Cliente: cliente,
      Asesor: asesor,
      Condicion_Pago: condicion,
      Moneda: moneda,
      Categoria_Producto: categorizarProducto(producto),
      Producto: producto,
      Cantidad: cantidad,
      Litros_Equivalentes: calcularLitros(producto, cantidad),
      Factura_PEN_UnaVez: penUnaVez,
      Factura_USD_UnaVez: usdUnaVez
    };
  }).filter(r => r.Factura && r.Fecha_Str);

  const invStats = {};
  cleanedRows.forEach(r => {
    if (!invStats[r.Factura]) {
      invStats[r.Factura] = { penSum: 0, usdSum: 0, qtySum: 0, lineCount: 0 };
    }
    invStats[r.Factura].penSum += r.Factura_PEN_UnaVez;
    invStats[r.Factura].usdSum += r.Factura_USD_UnaVez;
    invStats[r.Factura].qtySum += r.Cantidad;
    invStats[r.Factura].lineCount += 1;
  });

  const skuUnitPricePEN = {};
  const skuUnitPriceUSD = {};
  cleanedRows.forEach(r => {
    const st = invStats[r.Factura];
    if (st.lineCount === 1 && r.Cantidad > 0) {
      if (st.penSum > 0) {
        if (!skuUnitPricePEN[r.Producto]) skuUnitPricePEN[r.Producto] = [];
        skuUnitPricePEN[r.Producto].push(st.penSum / r.Cantidad);
      }
      if (st.usdSum > 0) {
        if (!skuUnitPriceUSD[r.Producto]) skuUnitPriceUSD[r.Producto] = [];
        skuUnitPriceUSD[r.Producto].push(st.usdSum / r.Cantidad);
      }
    }
  });

  const getMedian = arr => {
    if (!arr || !arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 !== 0 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  };

  const refPricePEN = {};
  const refPriceUSD = {};
  Object.keys(skuUnitPricePEN).forEach(k => refPricePEN[k] = getMedian(skuUnitPricePEN[k]));
  Object.keys(skuUnitPriceUSD).forEach(k => refPriceUSD[k] = getMedian(skuUnitPriceUSD[k]));

  const invEstValPEN = {};
  const invEstValUSD = {};
  cleanedRows.forEach(r => {
    const estP = (refPricePEN[r.Producto] || 1) * r.Cantidad;
    const estU = (refPriceUSD[r.Producto] || 1) * r.Cantidad;
    r._estP = estP;
    r._estU = estU;
    invEstValPEN[r.Factura] = (invEstValPEN[r.Factura] || 0) + estP;
    invEstValUSD[r.Factura] = (invEstValUSD[r.Factura] || 0) + estU;
  });

  cleanedRows.forEach(r => {
    const st = invStats[r.Factura];
    const totEstP = invEstValPEN[r.Factura];
    const totEstU = invEstValUSD[r.Factura];
    r.Monto_Linea_Prorrateado_PEN = totEstP > 0
      ? Math.round(((r._estP / totEstP) * st.penSum) * 100) / 100
      : (st.qtySum > 0 ? Math.round(((r.Cantidad / st.qtySum) * st.penSum) * 100) / 100 : 0);
    r.Monto_Linea_Prorrateado_USD = totEstU > 0
      ? Math.round(((r._estU / totEstU) * st.usdSum) * 100) / 100
      : (st.qtySum > 0 ? Math.round(((r.Cantidad / st.qtySum) * st.usdSum) * 100) / 100 : 0);
    delete r._estP;
    delete r._estU;
  });

  const cabMap = {};
  cleanedRows.forEach(r => {
    if (!cabMap[r.Factura]) {
      cabMap[r.Factura] = {
        Factura: r.Factura,
        Fecha_Factura: r.Fecha_Factura,
        Fecha_Str: r.Fecha_Str,
        Año: r.Año,
        Mes_Num: r.Mes_Num,
        Dia_Num: r.Dia_Num,
        Año_Mes: r.Año_Mes,
        RUC_DNI: r.RUC_DNI,
        Cliente: r.Cliente,
        Asesor: r.Asesor,
        Condicion_Pago: r.Condicion_Pago,
        Moneda: r.Moneda,
        Lineas_Producto: 0,
        Cantidad_Total: 0,
        Litros_Totales: 0,
        Total_PEN: 0,
        Total_USD: 0
      };
    }
    const c = cabMap[r.Factura];
    c.Lineas_Producto += 1;
    c.Cantidad_Total += r.Cantidad;
    c.Litros_Totales = Math.round((c.Litros_Totales + r.Litros_Equivalentes) * 100) / 100;
    c.Total_PEN = Math.round((c.Total_PEN + r.Factura_PEN_UnaVez) * 100) / 100;
    c.Total_USD = Math.round((c.Total_USD + r.Factura_USD_UnaVez) * 100) / 100;
  });

  const cabeceraList = Object.values(cabMap).sort((a, b) =>
    a.Fecha_Str.localeCompare(b.Fecha_Str) || a.Factura.localeCompare(b.Factura)
  );

  return buildClientMaster(cleanedRows, cabeceraList);
}

export function buildClientMaster(cleanedRows, cabeceraList) {
  const cfg = store.config;
  const maxDateStr = cabeceraList.reduce((max, c) => (c.Fecha_Str > max ? c.Fecha_Str : max), '1970-01-01');
  const fechaCorteMs = new Date(maxDateStr + 'T00:00:00Z').getTime();
  const msPerDay = 86400 * 1000;

  const clientDetailStats = {};
  cleanedRows.forEach(r => {
    if (!clientDetailStats[r.RUC_DNI]) {
      clientDetailStats[r.RUC_DNI] = { prodCount: {}, cats: new Set() };
    }
    const ds = clientDetailStats[r.RUC_DNI];
    ds.prodCount[r.Producto] = (ds.prodCount[r.Producto] || 0) + 1;
    ds.cats.add(r.Categoria_Producto);
  });

  const clientCabMap = {};
  cabeceraList.forEach(c => {
    if (!clientCabMap[c.RUC_DNI]) {
      clientCabMap[c.RUC_DNI] = {
        RUC_DNI: c.RUC_DNI,
        Cliente: c.Cliente,
        asesorCount: {},
        condCount: {},
        invoices: [],
        Primera_Compra: c.Fecha_Str,
        Ultima_Compra: c.Fecha_Str,
        Total_Facturas: 0,
        Litros_Acumulados: 0,
        Total_PEN: 0,
        Total_USD: 0
      };
    }
    const cl = clientCabMap[c.RUC_DNI];
    cl.asesorCount[c.Asesor] = (cl.asesorCount[c.Asesor] || 0) + 1;
    cl.condCount[c.Condicion_Pago] = (cl.condCount[c.Condicion_Pago] || 0) + 1;
    cl.invoices.push({ fecha: c.Fecha_Str, litros: Number(c.Litros_Totales) || 0 });
    if (c.Fecha_Str < cl.Primera_Compra) cl.Primera_Compra = c.Fecha_Str;
    if (c.Fecha_Str > cl.Ultima_Compra) cl.Ultima_Compra = c.Fecha_Str;
    cl.Total_Facturas += 1;
    cl.Litros_Acumulados = Math.round((cl.Litros_Acumulados + c.Litros_Totales) * 100) / 100;
    cl.Total_PEN = Math.round((cl.Total_PEN + c.Total_PEN) * 100) / 100;
    cl.Total_USD = Math.round((cl.Total_USD + c.Total_USD) * 100) / 100;
  });

  const getMode = (countObj) => {
    let bestKey = '';
    let bestVal = -1;
    for (const [k, v] of Object.entries(countObj)) {
      if (v > bestVal) { bestVal = v; bestKey = k; }
    }
    return bestKey;
  };

  let clientesList = Object.values(clientCabMap).map(cl => {
    const sortedInvs = [...cl.invoices].sort((a, b) => a.fecha.localeCompare(b.fecha));
    const sortedDates = [...new Set(sortedInvs.map(x => x.fecha))];
    const primeraMs = new Date(cl.Primera_Compra + 'T00:00:00Z').getTime();
    const ultimaMs = new Date(cl.Ultima_Compra + 'T00:00:00Z').getTime();

    const diasSinComprar = Math.round((fechaCorteMs - ultimaMs) / msPerDay);
    const antiguedadDias = Math.round((ultimaMs - primeraMs) / msPerDay);
    const cicloSimple = cl.Total_Facturas > 1
      ? Math.round((antiguedadDias / (cl.Total_Facturas - 1)) * 10) / 10
      : null;

    let cicloEMA = cicloSimple;
    if (sortedDates.length >= 2) {
      const intervals = [];
      for (let i = 1; i < sortedDates.length; i++) {
        const d1 = new Date(sortedDates[i - 1] + 'T00:00:00Z').getTime();
        const d2 = new Date(sortedDates[i] + 'T00:00:00Z').getTime();
        intervals.push(Math.max(1, Math.round((d2 - d1) / msPerDay)));
      }
      if (intervals.length <= 3) {
        cicloEMA = Math.round((intervals.reduce((a, b) => a + b, 0) / intervals.length) * 10) / 10;
      } else {
        const recent3 = intervals.slice(-3);
        const older = intervals.slice(0, -3);
        const avgRecent = recent3.reduce((a, b) => a + b, 0) / recent3.length;
        const avgOlder = older.reduce((a, b) => a + b, 0) / older.length;
        cicloEMA = Math.round((avgRecent * 0.6 + avgOlder * 0.4) * 10) / 10;
      }
    }

    const cicloActivo = cicloEMA || cicloSimple;
    const ratioAtraso = (cicloActivo && cicloActivo > 0)
      ? Math.round((diasSinComprar / cicloActivo) * 100) / 100
      : null;

    let proximaCompraStr = '';
    if (cicloActivo !== null) {
      const proxMs = ultimaMs + Math.round(cicloActivo) * msPerDay;
      proximaCompraStr = new Date(proxMs).toISOString().split('T')[0];
    }

    let estadoRecompra = '';
    if (cl.Total_Facturas === 1) {
      estadoRecompra = diasSinComprar <= cfg.firstPurchaseDays ? '1. Compra Única (Convertir)' : '5. Compra Única Inactiva';
    } else if (ratioAtraso === null || ratioAtraso <= cfg.greenThreshold) {
      estadoRecompra = '2. En Ciclo Normal (Verde)';
    } else if (ratioAtraso <= cfg.amberThreshold) {
      estadoRecompra = '3. Alerta Preventiva (Ámbar)';
    } else {
      estadoRecompra = '4. Riesgo / Dormido (Rojo)';
    }

    const ds = clientDetailStats[cl.RUC_DNI] || { prodCount: {}, cats: new Set() };
    const prodHabitual = getMode(ds.prodCount);
    const condHabitual = getMode(cl.condCount);
    const tieneUrea = ds.cats.has('Urea Granel') || ds.cats.has('Urea Envasada');
    const tieneRef = ds.cats.has('Refrigerantes');
    let oppCrossSell = 'Solo Lubricantes/Equipos';
    if (tieneUrea && !tieneRef) oppCrossSell = 'Ofrecer Refrigerante Storm';
    else if (tieneRef && !tieneUrea) oppCrossSell = 'Ofrecer Urea Norblue';
    else if (tieneUrea && tieneRef) oppCrossSell = 'Cliente Multi-Línea';

    // Regla 1: Alerta de Caída de Consumo (Down-Selling >= 30%)
    let volumeDropPct = 0;
    if (sortedInvs.length >= 4) {
      const last2Avg = (sortedInvs[sortedInvs.length - 1].litros + sortedInvs[sortedInvs.length - 2].litros) / 2;
      const prevInvs = sortedInvs.slice(0, -2);
      const prevAvg = prevInvs.reduce((s, x) => s + x.litros, 0) / prevInvs.length;
      if (prevAvg > 50 && last2Avg < prevAvg * 0.7) {
        volumeDropPct = Math.round(((prevAvg - last2Avg) / prevAvg) * 100);
      }
    }

    // Regla 2: Oportunidad de Migración de Formato (Envasado -> Granel / IBC si >= 800 L/mes)
    const monthsActive = Math.max(1, antiguedadDias / 30);
    const monthlyLitersEst = cl.Litros_Acumulados / monthsActive;
    const suggestBulkMigration = (!ds.cats.has('Urea Granel') && ds.cats.has('Urea Envasada') && monthlyLitersEst >= 800);

    // Regla 3: Alerta Riesgo Crediticio (Crédito 30/60d + Atraso de ciclo)
    const highCreditRisk = (['30 DIAS', '45 DIAS', '60 DIAS'].includes(condHabitual) && (ratioAtraso || 0) > cfg.greenThreshold);

    const valorRefSoles = cl.Total_PEN + cl.Total_USD * cfg.defaultExchangeRate;

    return {
      RUC_DNI: cl.RUC_DNI,
      Cliente: cl.Cliente,
      Asesor_Principal: getMode(cl.asesorCount),
      Condicion_Habitual: condHabitual,
      Primera_Compra: cl.Primera_Compra,
      Ultima_Compra: cl.Ultima_Compra,
      Ultima_Str: cl.Ultima_Compra,
      Total_Facturas: cl.Total_Facturas,
      Litros_Acumulados: cl.Litros_Acumulados,
      Total_PEN: cl.Total_PEN,
      Total_USD: cl.Total_USD,
      _valorRefSoles: valorRefSoles,
      Dias_Sin_Comprar: diasSinComprar,
      Antiguedad_Dias: antiguedadDias,
      Ciclo_Promedio_Dias: cicloSimple,
      Ciclo_EMA_Dias: cicloActivo,
      Ratio_Atraso: ratioAtraso,
      Proxima_Compra_Estimada: proximaCompraStr,
      Proxima_Str: proximaCompraStr,
      Estado_Recompra: estadoRecompra,
      Producto_Habitual: prodHabitual,
      Oportunidad_CrossSell: oppCrossSell,
      Volume_Drop_Pct: volumeDropPct,
      Suggest_Bulk_Migration: suggestBulkMigration,
      High_Credit_Risk: highCreditRisk
    };
  }).sort((a, b) => b._valorRefSoles - a._valorRefSoles);

  const grandTotalVal = clientesList.reduce((acc, c) => acc + c._valorRefSoles, 0);
  let cumVal = 0;
  clientesList.forEach(c => {
    cumVal += c._valorRefSoles;
    const pct = grandTotalVal > 0 ? (cumVal / grandTotalVal) * 100 : 100;
    if (pct <= (cfg.paretoA + 0.5)) c.Segmento_ABC = 'A';
    else if (pct <= (cfg.paretoB + 0.5)) c.Segmento_ABC = 'B';
    else c.Segmento_ABC = 'C';
  });

  return { detalle: cleanedRows, cabecera: cabeceraList, clientes: clientesList };
}

export function rebuildMasterFromCurrentData() {
  if (!store.rawDetalle.length) return;
  const rebuilt = buildClientMaster(store.rawDetalle, store.rawCabecera);
  store.rawClientes = rebuilt.clientes;
  store.abcMap = {};
  rebuilt.clientes.forEach(c => { store.abcMap[c.RUC_DNI] = c.Segmento_ABC; });
}

export function loadExcelFile(file) {
  const reader = new FileReader();
  reader.onload = function(e) {
    const data = new Uint8Array(e.target.result);
    const workbook = XLSX.read(data, { type: 'array' });

    if (workbook.Sheets['Detalle_Limpio'] && workbook.Sheets['Cabecera_Facturas'] && workbook.Sheets['Maestro_Clientes_Recompra']) {
      const det = XLSX.utils.sheet_to_json(workbook.Sheets['Detalle_Limpio']);
      const cab = XLSX.utils.sheet_to_json(workbook.Sheets['Cabecera_Facturas']);

      det.forEach(r => {
        r.Fecha_Str = parseExcelDate(r.Fecha_Factura);
        const parts = r.Fecha_Str.split('-');
        r.Dia_Num = parts.length === 3 ? parseInt(parts[2], 10) : null;
      });
      cab.forEach(r => {
        r.Fecha_Str = parseExcelDate(r.Fecha_Factura);
        const parts = r.Fecha_Str.split('-');
        r.Dia_Num = parts.length === 3 ? parseInt(parts[2], 10) : null;
      });

      const rebuilt = buildClientMaster(det, cab);
      setDataset({
        fileName: file.name,
        modeLabel: 'Excel Limpio + Motor Inteligente',
        detalle: rebuilt.detalle,
        cabecera: rebuilt.cabecera,
        clientes: rebuilt.clientes
      });
    } else {
      const targetSheetName = workbook.Sheets['Ventas históricas'] ? 'Ventas históricas' : workbook.SheetNames[0];
      const rawRows = XLSX.utils.sheet_to_json(workbook.Sheets[targetSheetName]);

      if (!rawRows.length || !('Factura' in rawRows[0]) || !('Producto o presentación' in rawRows[0])) {
        alert('El archivo seleccionado no tiene las columnas esperadas ("Factura", "Producto o presentación", "Cliente", etc.).');
        return;
      }

      const processed = processRawSalesSheet(rawRows);
      setDataset({
        fileName: file.name,
        modeLabel: 'Limpieza Automática + Motor Inteligente',
        detalle: processed.detalle,
        cabecera: processed.cabecera,
        clientes: processed.clientes
      });
    }
  };
  reader.readAsArrayBuffer(file);
}

export function exportCleanedExcel() {
  if (!store.rawDetalle.length) return;
  const wb = XLSX.utils.book_new();

  const detExport = store.rawDetalle.map(r => ({
    Factura: r.Factura,
    Fecha_Factura: r.Fecha_Str,
    Año: r.Año,
    Mes_Num: r.Mes_Num,
    Año_Mes: r.Año_Mes,
    RUC_DNI: r.RUC_DNI,
    Cliente: r.Cliente,
    Asesor: r.Asesor,
    Condicion_Pago: r.Condicion_Pago,
    Moneda: r.Moneda,
    Categoria_Producto: r.Categoria_Producto,
    Producto: r.Producto,
    Cantidad: r.Cantidad,
    Litros_Equivalentes: r.Litros_Equivalentes,
    Factura_PEN_UnaVez: r.Factura_PEN_UnaVez,
    Factura_USD_UnaVez: r.Factura_USD_UnaVez,
    Monto_Linea_Prorrateado_PEN: r.Monto_Linea_Prorrateado_PEN,
    Monto_Linea_Prorrateado_USD: r.Monto_Linea_Prorrateado_USD
  }));

  const cabExport = store.rawCabecera.map(c => ({
    Factura: c.Factura,
    Fecha_Factura: c.Fecha_Str,
    Año: c.Año,
    Mes_Num: c.Mes_Num,
    Año_Mes: c.Año_Mes,
    RUC_DNI: c.RUC_DNI,
    Cliente: c.Cliente,
    Asesor: c.Asesor,
    Condicion_Pago: c.Condicion_Pago,
    Moneda: c.Moneda,
    Lineas_Producto: c.Lineas_Producto,
    Cantidad_Total: c.Cantidad_Total,
    Litros_Totales: c.Litros_Totales,
    Total_PEN: c.Total_PEN,
    Total_USD: c.Total_USD
  }));

  const cliExport = store.rawClientes.map(cl => {
    const crm = store.clientCRM[cl.RUC_DNI] || {};
    return {
      Segmento_ABC: cl.Segmento_ABC,
      RUC_DNI: cl.RUC_DNI,
      Cliente: cl.Cliente,
      Asesor_Principal: cl.Asesor_Principal,
      Condicion_Habitual: cl.Condicion_Habitual,
      Primera_Compra: parseExcelDate(cl.Primera_Compra),
      Ultima_Compra: cl.Ultima_Str,
      Total_Facturas: cl.Total_Facturas,
      Litros_Acumulados: cl.Litros_Acumulados,
      Total_PEN: cl.Total_PEN,
      Total_USD: cl.Total_USD,
      Dias_Sin_Comprar: cl.Dias_Sin_Comprar,
      Ciclo_Simple_Dias: cl.Ciclo_Promedio_Dias,
      Ciclo_EMA_Dias: cl.Ciclo_EMA_Dias,
      Ratio_Atraso: cl.Ratio_Atraso,
      Proxima_Compra_Estimada: cl.Proxima_Str,
      Estado_Recompra: cl.Estado_Recompra,
      Producto_Habitual: cl.Producto_Habitual,
      Oportunidad_CrossSell: cl.Oportunidad_CrossSell,
      Caida_Consumo_Pct: cl.Volume_Drop_Pct,
      Sugerir_Granel: cl.Suggest_Bulk_Migration ? 'SI' : 'NO',
      Alerta_Credito: cl.High_Credit_Risk ? 'SI' : 'NO',
      CRM_Estado: crm.status || '',
      CRM_Nota: crm.note || ''
    };
  });

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detExport), 'Detalle_Limpio');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cabExport), 'Cabecera_Facturas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cliExport), 'Maestro_Clientes_Recompra');

  XLSX.writeFile(wb, 'Ventas_Historicas_Suite_Pro.xlsx');
}

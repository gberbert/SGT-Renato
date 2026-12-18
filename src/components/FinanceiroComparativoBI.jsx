import React, { useState, useMemo, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Upload, FileSpreadsheet, X } from 'lucide-react';

function r1(n) { return Math.round((Number(n) || 0) * 10) / 10; }
function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function fmtCurrency(v) {
  if (!v && v !== 0) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}
function getUserLabel(u) { return u?.displayName || u?.shortName || u?.name || u?.email || u?.id || 'Sem nome'; }

function parseNum(raw) {
  if (typeof raw === 'number') return raw;
  if (raw === '' || raw === null || raw === undefined) return 0;
  const s = String(raw).trim();
  if (s.includes(',')) return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0;
  return parseFloat(s) || 0;
}

const PT_MONTHS = {
  'janeiro':'01','fevereiro':'02','marco':'03','abril':'04','maio':'05','junho':'06',
  'julho':'07','agosto':'08','setembro':'09','outubro':'10','novembro':'11','dezembro':'12',
};
function parsePtDateToYM(str) {
  if (!str) return null;
  const s = String(str).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const m = s.match(/\d{1,2}\s+de\s+([a-z]+)\s+de\s+(\d{4})/);
  if (!m) return null;
  const month = PT_MONTHS[m[1]];
  if (!month) return null;
  return `${m[2]}-${month}`;
}

function UploadZone({ label, sublabel, fileName, onUpload, onClear, color, children }) {
  const ref = useRef(null);
  return (
    <div style={{ flex: 1, minWidth: 260 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
        <span>{label}</span>
        {children}
      </div>
      {fileName ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, border: `1px solid ${color}66`, background: `${color}11` }}>
          <FileSpreadsheet size={16} color={color} />
          <span style={{ fontSize: 12, fontWeight: 600, color, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fileName}</span>
          <button type="button" onClick={onClear} style={{ background: 'none', border: 'none', cursor: 'pointer', color, padding: 0, lineHeight: 1 }}><X size={14} /></button>
        </div>
      ) : (
        <button type="button" onClick={() => ref.current?.click()}
          style={{ width: '100%', padding: '14px 16px', borderRadius: 10, border: `1.5px dashed ${color}55`, background: `${color}08`, color, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, transition: 'all 0.15s' }}
          onMouseEnter={e => { e.currentTarget.style.background = `${color}18`; }}
          onMouseLeave={e => { e.currentTarget.style.background = `${color}08`; }}
        >
          <Upload size={20} />
          <span style={{ fontSize: 12, fontWeight: 700 }}>Selecionar {label}</span>
          {sublabel && <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', textAlign: 'center' }}>{sublabel}</span>}
        </button>
      )}
      <input ref={ref} type="file" accept=".xlsx,.xls,.csv" onChange={onUpload} style={{ display: 'none' }} onClick={e => { e.target.value = ''; }} />
    </div>
  );
}

export default function FinanceiroComparativoBI({ rows, months, horaEstabOverrides, csrEstabOverrides, horaAdicionaisEstima, viewMode }) {
  const [gdneData, setGdneData] = useState(null);
  const [consultData, setConsultData] = useState(null);
  const [gdneFileName, setGdneFileName] = useState('');
  const [consultFileName, setConsultFileName] = useState('');
  const [gdneError, setGdneError] = useState('');
  const [consultError, setConsultError] = useState('');
  const [diffFilter, setDiffFilter] = useState('all');
  const [showOnlyBI, setShowOnlyBI] = useState(false);
  const [showBIEmpty, setShowBIEmpty] = useState(false);
  const [showEstim, setShowEstim] = useState(true);
  const [showExtDiff, setShowExtDiff] = useState(false);
  // GDN-e import type: 'actual' | 'forecast'
  const [gdneImportType, setGdneImportType] = useState('actual');

  const currentMonthYM = months[0]?.ps?.slice(0, 7) || '';
  const currentMonthLabel = months[0]?.label || '';
  const currentMonthGDNE = currentMonthYM.replace('-', '');
  const isRS = viewMode === 'valor';

  // Clear GDN-e data when switching import type
  const handleImportTypeChange = useCallback((type) => {
    setGdneImportType(type);
    setGdneData(null);
    setGdneFileName('');
    setGdneError('');
  }, []);

  const handleGdneUpload = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;
    setGdneError(''); setGdneFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json(ws, { defval: '' });
        if (!data.length) { setGdneError('Planilha vazia.'); return; }
        const firstRow = data[0];
        const sapKey = Object.keys(firstRow).find(k => k.trim().toUpperCase() === 'SAP');
        if (!sapKey) { setGdneError('Coluna "SAP" não encontrada.'); return; }
        const mesKey = Object.keys(firstRow).find(k => k.trim().toLowerCase() === 'mês' || k.trim().toLowerCase() === 'mes') || 'Mês';
        const horasKey = Object.keys(firstRow).find(k => k.trim().toLowerCase() === 'horas') || 'Horas';
        const tarifaKey = Object.keys(firstRow).find(k => k.trim().toLowerCase() === 'tarifa') || 'Tarifa';
        const centerKey = Object.keys(firstRow).find(k => k.trim().toLowerCase().includes('center cost')) || 'Center Cost (R$)';
        const tipoKey = Object.keys(firstRow).find(k => k.trim().toLowerCase().includes('tipo')) || 'Tipo de Hora';
        const codigoKey = Object.keys(firstRow).find(k => k.trim().toLowerCase() === 'código' || k.trim().toLowerCase() === 'codigo') || 'Código';
        const map = {};
        let rowsInMonth = 0;
        for (const row of data) {
          const mes = String(row[mesKey] || '').trim().replace(/\D/g, '');
          if (currentMonthGDNE && mes && mes !== currentMonthGDNE) continue;
          rowsInMonth++;
          const sap = String(row[sapKey] || '').trim();
          if (!sap || sap === '0') continue;
          if (!map[sap]) map[sap] = { horasServico: 0, horasHE: 0, horasHN: 0, tarifa: 0, centerCost: 0, ext: '' };
          const horas = parseNum(row[horasKey]);
          const tarifa = parseNum(row[tarifaKey]);
          const centerCost = parseNum(row[centerKey]);
          const tipo = String(row[tipoKey] || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          if (tipo.includes('hora extra') || tipo === 'he') {
            map[sap].horasHE = r1(map[sap].horasHE + horas);
          } else if (tipo.includes('guardia') || tipo.includes('noturno') || tipo.includes('ad noturno') || tipo === 'hn') {
            map[sap].horasHN = r1(map[sap].horasHN + horas);
          } else {
            map[sap].horasServico = r1(map[sap].horasServico + horas);
          }
          if (tarifa > 0 && map[sap].tarifa === 0) map[sap].tarifa = tarifa;
          map[sap].centerCost = r1(map[sap].centerCost + centerCost);
          if (!map[sap].ext) map[sap].ext = String(row[codigoKey] || '').trim();
        }
        if (rowsInMonth === 0 && currentMonthGDNE) { setGdneError(`Nenhuma linha para o mês ${currentMonthGDNE}.`); setGdneData(null); }
        else setGdneData(map);
      } catch (err) { setGdneError('Erro: ' + (err.message || String(err))); }
    };
    reader.readAsArrayBuffer(file);
  }, [currentMonthGDNE]);

  // Parser for Forecast file (GDN-e Cost_*.xlsx — aba "Base")
  // Expected columns in header row (which may be row 2 due to summary row 1):
  //   R  (idx 17) = SAP
  //   P  (idx 15) = Cód. Projeto
  //   AI (idx 34) = Horas FATURADAS
  //   AJ (idx 35) = TARIFA
  //   AL (idx 37) = Tipo de hora  →  "Hora Serviço" = HNO,  "Hora Extra" = HE
  const handleForecastUpload = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;
    setGdneError(''); setGdneFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'array' });
        // Prefer sheet named "Base", otherwise use first sheet
        const sheetName = wb.SheetNames.includes('Base') ? 'Base' : wb.SheetNames[0];
        const ws = wb.Sheets[sheetName];

        // Read as raw 2D arrays to handle the summary row at the top of the file
        const rawRows = XLSX.utils.sheet_to_json(ws, { defval: '', header: 1 });
        if (!rawRows.length) { setGdneError('Planilha vazia.'); return; }

        // Find the actual header row by locating "SAP" in any of the first 10 rows
        let headerRowIdx = -1;
        for (let i = 0; i < Math.min(rawRows.length, 10); i++) {
          const row = rawRows[i];
          const found = row.some(cell => String(cell || '').trim().toUpperCase() === 'SAP');
          if (found) { headerRowIdx = i; break; }
        }

        if (headerRowIdx === -1) {
          setGdneError('Cabeçalho "SAP" não encontrado nas primeiras 10 linhas. Verifique se é o arquivo GDN-e Forecast.');
          return;
        }

        const headerRow = rawRows[headerRowIdx];

        // Helper: find column index by one of multiple possible header names (case-insensitive, accent-insensitive)
        const findCol = (...names) => {
          for (const name of names) {
            const normalizedName = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const idx = headerRow.findIndex(cell => {
              const c = String(cell || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
              return c === normalizedName;
            });
            if (idx !== -1) return idx;
          }
          return -1;
        };

        const colSAP     = findCol('SAP');
        const colProjeto = findCol('Cód. Projeto', 'Cod. Projeto', 'Código Projeto', 'Codigo Projeto', 'Cód Projeto', 'Cod Projeto');
        const colHoras   = findCol('Horas FATURADAS', 'Horas Faturadas', 'HORAS FATURADAS', 'Horas');
        const colTarifa  = findCol('TARIFA', 'Tarifa');
        const colTipo    = findCol('Tipo de hora', 'Tipo de Hora', 'TIPO DE HORA', 'Tipo Hora');
        const colMes     = findCol('Mês', 'Mes', 'MÊS', 'MES', 'Período', 'Periodo', 'PERÍODO');

        if (colSAP === -1) {
          setGdneError('Coluna "SAP" não encontrada no cabeçalho. Verifique o arquivo.');
          return;
        }
        if (colHoras === -1) {
          setGdneError('Coluna "Horas FATURADAS" não encontrada. Verifique se o arquivo é o Forecast GDN-e.');
          return;
        }

        const map = {};
        let rowsInMonth = 0;

        for (let i = headerRowIdx + 1; i < rawRows.length; i++) {
          const row = rawRows[i];
          if (!row || row.length === 0) continue;
          // Skip rows that are entirely empty
          if (row.every(c => c === '' || c === null || c === undefined)) continue;

          // Month filter using Mês or Período column
          if (colMes !== -1 && currentMonthGDNE) {
            const mesRaw = String(row[colMes] || '').trim().replace(/\D/g, '');
            if (mesRaw && mesRaw !== currentMonthGDNE) continue;
          }
          rowsInMonth++;

          const sap = String(row[colSAP] || '').trim();
          if (!sap || sap === '0') continue;
          if (!map[sap]) map[sap] = { horasServico: 0, horasHE: 0, horasHN: 0, tarifa: 0, centerCost: 0, ext: '' };

          const horas = parseNum(row[colHoras]);
          const tarifa = colTarifa !== -1 ? parseNum(row[colTarifa]) : 0;
          const tipoRaw = colTipo !== -1 ? String(row[colTipo] || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') : '';

          // "Hora Servico" => HNO (horasServico); "Hora Extra" => HE (horasHE)
          if (tipoRaw.includes('hora extra') || tipoRaw === 'he') {
            map[sap].horasHE = r1(map[sap].horasHE + horas);
          } else {
            map[sap].horasServico = r1(map[sap].horasServico + horas);
          }

          if (tarifa > 0 && map[sap].tarifa === 0) map[sap].tarifa = tarifa;
          if (!map[sap].ext && colProjeto !== -1) map[sap].ext = String(row[colProjeto] || '').trim();
        }

        if (rowsInMonth === 0 && currentMonthGDNE) {
          setGdneError('Nenhuma linha para o mes ' + currentMonthGDNE + '. Verifique o arquivo Forecast.');
          setGdneData(null);
        } else {
          setGdneData(map);
        }
      } catch (err) { setGdneError('Erro: ' + (err.message || String(err))); }
    };
    reader.readAsArrayBuffer(file);
  }, [currentMonthGDNE]);

  const handleConsultUpload = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;
    setConsultError(''); setConsultFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json(ws, { defval: '' });
        if (!data.length) { setConsultError('Planilha vazia.'); return; }
        const firstRow = data[0];
        const empKey = Object.keys(firstRow).find(k => k.trim().toLowerCase().replace(/\s+/g, ' ').includes('employee n'));
        if (!empKey) { setConsultError('Coluna "Employee No" nao encontrada.'); return; }
        const horasKey = Object.keys(firstRow).find(k => k.trim().toLowerCase().includes('qtde horas')) || 'Qtde Horas';
        const csrKey = Object.keys(firstRow).find(k => k.trim().toLowerCase().includes('csr total')) || 'CSR Total';
        const tarifaKey = Object.keys(firstRow).find(k => k.trim().toLowerCase() === 'tarifa') || 'Tarifa';
        const dataInputKey = Object.keys(firstRow).find(k => k.trim().toLowerCase().includes('data input')) || 'Data Input';
        const projectKey = Object.keys(firstRow).find(k => k.trim().toLowerCase() === 'project') || 'Project';
        const map = {};
        let rowsInMonth = 0;
        for (const row of data) {
          const dataInputRaw = String(row[dataInputKey] || '');
          if (dataInputRaw && currentMonthYM) {
            const ym = parsePtDateToYM(dataInputRaw);
            if (ym && ym !== currentMonthYM) continue;
          }
          rowsInMonth++;
          const sap = String(row[empKey] || '').trim();
          if (!sap || sap === '0') continue;
          if (!map[sap]) map[sap] = { horas: 0, csrTotal: 0, tarifa: 0, ext: '' };
          map[sap].horas = r1(map[sap].horas + parseNum(row[horasKey]));
          map[sap].csrTotal = r1(map[sap].csrTotal + parseNum(row[csrKey]));
          const tarifa = parseNum(row[tarifaKey]);
          if (tarifa > 0 && map[sap].tarifa === 0) map[sap].tarifa = tarifa;
          if (!map[sap].ext) map[sap].ext = String(row[projectKey] || '').trim();
        }
        if (rowsInMonth === 0 && currentMonthYM) { setConsultError('Nenhuma linha para ' + currentMonthLabel + '.'); setConsultData(null); }
        else setConsultData(map);
      } catch (err) { setConsultError('Erro: ' + (err.message || String(err))); }
    };
    reader.readAsArrayBuffer(file);
  }, [currentMonthYM, currentMonthLabel]);

  const tableRows = useMemo(() => {
    if (!rows.length || !months.length) return [];
    const mk = months[0].ps.slice(0, 7);
    return rows.map((r) => {
      const sap = String(r.user?.sapId || '').trim();
      const csrEstim = r.csrRate;
      const csrEstab = csrEstabOverrides?.[r.id] ?? r.csrRate;
      const sgtHours = r1(r.monthHours[0] + (horaAdicionaisEstima?.[r.id]?.[mk]?.he || 0) + (horaAdicionaisEstima?.[r.id]?.[mk]?.hn || 0));
      const sgtEstabHours = r1((horaEstabOverrides?.[r.id]?.[mk] ?? r.monthHours[0]) + (horaAdicionaisEstima?.[r.id]?.[mk]?.he || 0) + (horaAdicionaisEstima?.[r.id]?.[mk]?.hn || 0));
      let biHorasNormal = null, biHorasHE = null, biHorasHN = null, biTarifa = null, biExt = '', biFound = false;
      if (sap && gdneData?.[sap]) {
        const d = gdneData[sap];
        biHorasNormal = d.horasServico; biHorasHE = d.horasHE; biHorasHN = d.horasHN; biTarifa = d.tarifa; biExt = d.ext || ''; biFound = true;
      }
      if (sap && consultData?.[sap]) {
        const d = consultData[sap];
        biHorasNormal = d.horas; biTarifa = d.tarifa; if (d.ext) biExt = d.ext; biFound = true;
      }
      const biTotalHoras = biFound ? r1((biHorasNormal || 0) + (biHorasHE || 0) + (biHorasHN || 0)) : null;
      const diff = biFound ? r1(biTotalHoras - sgtEstabHours) : null;
      return { r, sap, csrEstim, csrEstab, sgtHours, sgtEstabHours, biHorasNormal, biHorasHE, biHorasHN, biTarifa, biExt, biTotalHoras, diff, biFound };
    });
  }, [rows, months, horaAdicionaisEstima, horaEstabOverrides, csrEstabOverrides, gdneData, consultData]);

  const filteredRows = useMemo(() => {
    let base = tableRows;
    if (showOnlyBI) base = base.filter(r => r.biFound);
    if (showBIEmpty) base = base.filter(r => !r.biFound);
    if (diffFilter === 'changed') base = base.filter(r => r.diff !== null && Math.abs(r.diff) >= 0.1);
    if (diffFilter === 'positive') base = base.filter(r => r.diff !== null && r.diff > 0.1);
    if (diffFilter === 'negative') base = base.filter(r => r.diff !== null && r.diff < -0.1);
    if (showExtDiff) base = base.filter(row => {
      if (!row.biFound || !row.biExt) return false;
      const sgtCode = (row.r.user?.projectCode || '').trim().toUpperCase();
      const biCode = row.biExt.trim().toUpperCase();
      return sgtCode !== biCode;
    });
    return base;
  }, [tableRows, diffFilter, showOnlyBI, showBIEmpty, showExtDiff]);

  const hasGdne = !!gdneData;
  const hasConsult = !!consultData;
  const hasAny = hasGdne || hasConsult;
  const matchedCount = tableRows.filter(r => r.biFound).length;
  const isForecast = gdneImportType === 'forecast';

  const B = { padding: '6px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', borderBottom: '2px solid var(--gray-4)', whiteSpace: 'nowrap', position: 'sticky', top: 0, zIndex: 2 };
  const D = { padding: '6px 8px', fontSize: 12, borderBottom: '1px solid var(--gray-3)', whiteSpace: 'nowrap', verticalAlign: 'middle' };
  const BBI = { ...B, background: 'rgba(56,189,248,0.10)', color: '#38bdf8' };
  const DBI = { ...D, background: 'rgba(56,189,248,0.05)' };
  const BSEP = { ...BBI, borderLeft: '2px solid rgba(56,189,248,0.4)' };
  const DSEP = { ...DBI, borderLeft: '2px solid rgba(56,189,248,0.2)' };

  const fmtCur = fmtCurrency;
  const fmtVal = (h, tarifa) => isRS ? (h > 0 && tarifa > 0 ? fmtCur(r2(h * tarifa)) : '\u2014') : (h > 0 ? r1(h) + 'h' : '\u2014');
  const fmtSgt = (h, csr) => isRS ? (h > 0 && csr > 0 ? fmtCur(r2(h * csr)) : '\u2014') : (h > 0 ? h + 'h' : '\u2014');

  // Label for the GDN-e upload zone based on import type
  const gdneLabel = isForecast ? 'GDN-e Forecast' : 'GDN-e.xlsx';
  const gdneSublabel = isForecast
    ? 'Aba "Base" \u00b7 Col R=SAP \u00b7 Col AI=Horas FAT \u00b7 Col AJ=TARIFA \u00b7 Col AL=Tipo Hora'
    : ('Mes ' + currentMonthGDNE + ' \u00b7 SAP \u00b7 Tipo de Hora \u00b7 Horas \u00b7 Tarifa');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ background: 'rgba(99,102,241,0.05)', border: '1px solid rgba(99,102,241,0.2)', borderRadius: 12, padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#818cf8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>\uD83D\uDCC2 Importar Planilhas do BI</span>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#fb923c', background: 'rgba(251,146,60,0.12)', border: '1px solid rgba(251,146,60,0.4)', borderRadius: 6, padding: '2px 8px' }}>Mes: {currentMonthLabel || currentMonthGDNE}</span>
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)' }}>Dados em memoria \u2014 nao sao salvos no Firestore</span>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <UploadZone label={gdneLabel} sublabel={gdneSublabel}
            fileName={gdneFileName}
            onUpload={isForecast ? handleForecastUpload : handleGdneUpload}
            onClear={() => { setGdneData(null); setGdneFileName(''); setGdneError(''); }}
            color="#38bdf8">
            <div style={{ display: 'inline-flex', gap: 3, background: 'rgba(0,0,0,0.3)', borderRadius: 999, padding: 2, border: '1px solid rgba(56,189,248,0.2)' }}>
              {[{ id: 'actual', label: 'Atual' }, { id: 'forecast', label: 'Forecast' }].map(opt => (
                <button key={opt.id} type="button" onClick={() => handleImportTypeChange(opt.id)}
                  style={{ padding: '2px 10px', borderRadius: 999, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                    border: gdneImportType === opt.id ? '1px solid #38bdf8' : '1px solid rgba(56,189,248,0.3)',
                    background: gdneImportType === opt.id ? 'rgba(56,189,248,0.2)' : 'transparent',
                    color: gdneImportType === opt.id ? '#38bdf8' : 'rgba(56,189,248,0.4)', transition: 'all 0.15s' }}>
                  {opt.label}
                </button>
              ))}
            </div>
          </UploadZone>
          <UploadZone label="Acompanhamento Horas Lancadas.xlsx" sublabel={'Data Input: ' + currentMonthLabel + ' · Employee No · Qtde Horas · CSR Total · Tarifa'}
            fileName={consultFileName} onUpload={handleConsultUpload} onClear={() => { setConsultData(null); setConsultFileName(''); setConsultError(''); }} color="#4ade80" />
        </div>
        {gdneError && <div style={{ marginTop: 8, fontSize: 11, color: '#f87171', background: 'rgba(248,113,113,0.1)', borderRadius: 6, padding: '6px 10px' }}>⚠ GDN-e: {gdneError}</div>}
        {consultError && <div style={{ marginTop: 8, fontSize: 11, color: '#f87171', background: 'rgba(248,113,113,0.1)', borderRadius: 6, padding: '6px 10px' }}>⚠ Consultoria: {consultError}</div>}
        {hasAny && (
          <div style={{ marginTop: 10, fontSize: 11, color: '#818cf8' }}>
            {hasGdne && <span style={{ marginRight: 12 }}>✓ GDN-e{isForecast ? ' (Forecast)' : ''}: {Object.keys(gdneData).length} SAPs</span>}
            {hasConsult && <span style={{ marginRight: 12 }}>✓ Consultoria: {Object.keys(consultData).length} SAPs</span>}
            <span style={{ color: 'rgba(255,255,255,0.4)' }}>· {matchedCount} de {rows.length} identificados · {rows.length - matchedCount} não encontrados</span>
          </div>
        )}
      </div>

      {hasAny && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#818cf8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>⚖️ COMPARATIVO BI{isForecast ? ' — FORECAST' : ''} — {currentMonthLabel.toUpperCase()}</span>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>{filteredRows.length} membros · {isRS ? 'R$' : 'Horas'}</span>
          <button type="button" onClick={() => setShowEstim(v => !v)}
            style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: showEstim ? '1px solid #818cf8' : '1px solid var(--gray-6)', background: showEstim ? 'rgba(99,102,241,0.15)' : 'transparent', color: showEstim ? '#818cf8' : 'var(--gray-10)', transition: 'all 0.15s' }}>
            {showEstim ? '👁 Ocultar Estimativa' : '👁 Mostrar Estimativa'}
          </button>
          <div style={{ display: 'flex', gap: 4, marginLeft: 8 }}>
            {[{ id: 'all', label: 'Todos' }, { id: 'changed', label: '⚡ Com diferença' }, { id: 'positive', label: '▲ BI > SGT' }, { id: 'negative', label: '▼ BI < SGT' }].map(f => (
              <button key={f.id} type="button" onClick={() => { setDiffFilter(f.id); setShowOnlyBI(false); setShowBIEmpty(false); }}
                style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: diffFilter === f.id && !showOnlyBI && !showBIEmpty ? '1px solid #818cf8' : '1px solid var(--gray-6)', background: diffFilter === f.id && !showOnlyBI && !showBIEmpty ? 'rgba(99,102,241,0.15)' : 'transparent', color: diffFilter === f.id && !showOnlyBI && !showBIEmpty ? '#818cf8' : 'var(--gray-10)', transition: 'all 0.15s' }}>
                {f.label}
              </button>
            ))}
            <button type="button" onClick={() => { setShowOnlyBI(v => !v); setShowBIEmpty(false); setDiffFilter('all'); }}
              style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: showOnlyBI ? '1px solid #38bdf8' : '1px solid var(--gray-6)', background: showOnlyBI ? 'rgba(56,189,248,0.15)' : 'transparent', color: showOnlyBI ? '#38bdf8' : 'var(--gray-10)', transition: 'all 0.15s' }}>
              🎯 Apenas no BI
            </button>
            <button type="button" onClick={() => { setShowBIEmpty(v => !v); setShowOnlyBI(false); setDiffFilter('all'); }}
              style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: showBIEmpty ? '1px solid #f87171' : '1px solid var(--gray-6)', background: showBIEmpty ? 'rgba(248,113,113,0.15)' : 'transparent', color: showBIEmpty ? '#f87171' : 'var(--gray-10)', transition: 'all 0.15s' }}>
              ❌ BI Vazio
            </button>
            <button type="button" onClick={() => setShowExtDiff(v => !v)}
              style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: showExtDiff ? '1px solid #fbbf24' : '1px solid var(--gray-6)', background: showExtDiff ? 'rgba(251,191,36,0.15)' : 'transparent', color: showExtDiff ? '#fbbf24' : 'var(--gray-10)', transition: 'all 0.15s' }}>
              ≠ EXT diferente
            </button>
          </div>
        </div>
      )}

      {hasAny && (() => {
        const totSgtH = r1(filteredRows.filter(r => r.biFound).reduce((s, r) => s + r.sgtHours, 0));
        const totSgtEstabH = r1(filteredRows.filter(r => r.biFound).reduce((s, r) => s + r.sgtEstabHours, 0));
        const totBiNormal = r1(filteredRows.filter(r => r.biFound).reduce((s, r) => s + (r.biHorasNormal || 0), 0));
        const totBiHE = r1(filteredRows.filter(r => r.biFound).reduce((s, r) => s + (r.biHorasHE || 0), 0));
        const totBiHN = r1(filteredRows.filter(r => r.biFound).reduce((s, r) => s + (r.biHorasHN || 0), 0));
        const totBiTotal = r1(filteredRows.filter(r => r.biFound).reduce((s, r) => s + (r.biTotalHoras || 0), 0));
        const totDiff = r1(filteredRows.filter(r => r.diff !== null).reduce((s, r) => s + r.diff, 0));
        const totSgtHRS = r2(filteredRows.filter(r => r.biFound).reduce((s, r) => s + r2(r.sgtHours * r.csrEstim), 0));
        const totSgtEstabHRS = r2(filteredRows.filter(r => r.biFound).reduce((s, r) => s + r2(r.sgtEstabHours * r.csrEstab), 0));
        const totBiNormalRS = r2(filteredRows.filter(r => r.biFound && r.biTarifa > 0).reduce((s, r) => s + r2((r.biHorasNormal || 0) * r.biTarifa), 0));
        const totBiHERS = r2(filteredRows.filter(r => r.biFound && r.biTarifa > 0).reduce((s, r) => s + r2((r.biHorasHE || 0) * r.biTarifa), 0));
        const totBiHNRS = r2(filteredRows.filter(r => r.biFound && r.biTarifa > 0).reduce((s, r) => s + r2((r.biHorasHN || 0) * r.biTarifa), 0));
        const totBiTotalRS = r2(filteredRows.filter(r => r.biFound && r.biTarifa > 0).reduce((s, r) => s + r2((r.biTotalHoras || 0) * r.biTarifa), 0));
        const totDiffRS = r2(filteredRows.filter(fr => fr.biFound && fr.biTarifa > 0).reduce((s, row) => {
          const dRS = r2(row.biTotalHoras * row.biTarifa) - r2(row.sgtEstabHours * row.csrEstab);
          return s + dRS;
        }, 0));
        const fmtTH = (h, rs) => isRS ? (rs > 0 ? fmtCurrency(rs) : '') : (h > 0 ? h + 'h' : '');
        const totDiffColor = isRS
          ? (Math.abs(totDiffRS) < 0.01 ? 'var(--gray-7)' : totDiffRS > 0 ? '#4ade80' : '#f87171')
          : (totDiff > 0 ? '#4ade80' : totDiff < 0 ? '#f87171' : 'var(--gray-7)');
        return (
        <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid rgba(99,102,241,0.3)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1200 }}>
            <thead>
              <tr style={{ background: 'rgba(30,30,50,0.6)' }}>
                <th style={{ ...B, textAlign: 'left', background: 'var(--gray-2)', color: 'var(--gray-9)' }}>MEMBRO</th>
                <th style={{ ...B, textAlign: 'left', background: 'var(--gray-2)', color: 'var(--gray-9)' }}>SAP</th>
                <th style={{ ...B, textAlign: 'center', background: 'var(--gray-2)', color: 'var(--gray-9)' }}>STATUS</th>
                <th style={{ ...B, textAlign: 'left', background: 'var(--gray-2)', color: 'var(--gray-9)' }}>CÓD. PROJETO</th>
                <th style={{ ...B, textAlign: 'left', background: 'var(--gray-2)', color: 'var(--gray-9)' }}>SQUAD</th>
                <th style={{ ...B, textAlign: 'left', background: 'var(--gray-2)', color: 'var(--gray-9)' }}>CONTRATO</th>
                {showEstim && <th style={{ ...B, textAlign: 'right', background: 'var(--gray-2)', color: 'var(--gray-9)' }}>CSR SGT</th>}
                {showEstim && <th style={{ ...B, textAlign: 'right', background: 'rgba(99,102,241,0.15)', color: '#818cf8', lineHeight: 1.3 }}>
                  <div>HORAS SGT ESTIM</div>
                  {fmtTH(totSgtH, totSgtHRS) && <div style={{ fontSize: 11, fontWeight: 600, color: '#818cf8', marginTop: 2 }}>{fmtTH(totSgtH, totSgtHRS)}</div>}
                </th>}
                {showEstim && <th style={{ ...B, textAlign: 'right', background: 'rgba(16,185,129,0.12)', color: '#34d399' }}>CSR SGT ESTAB</th>}
                <th style={{ ...B, textAlign: 'right', background: 'rgba(16,185,129,0.12)', color: '#34d399', lineHeight: 1.3 }}>
                  <div>HORAS SGT ESTAB</div>
                  {fmtTH(totSgtEstabH, totSgtEstabHRS) && <div style={{ fontSize: 11, fontWeight: 600, color: '#34d399', marginTop: 2 }}>{fmtTH(totSgtEstabH, totSgtEstabHRS)}</div>}
                </th>
                <th style={{ ...BSEP, textAlign: 'right', color: '#38bdf8', lineHeight: 1.3 }}>
                  <div>HNO</div>
                  {fmtTH(totBiNormal, totBiNormalRS) && <div style={{ fontSize: 11, fontWeight: 600, color: '#38bdf8', marginTop: 2 }}>{fmtTH(totBiNormal, totBiNormalRS)}</div>}
                </th>
                {hasGdne && <th style={{ ...BBI, textAlign: 'right', color: '#60a5fa', lineHeight: 1.3 }}>
                  <div>HE</div>
                  {fmtTH(totBiHE, totBiHERS) && <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{fmtTH(totBiHE, totBiHERS)}</div>}
                </th>}
                {hasGdne && !isForecast && <th style={{ ...BBI, textAlign: 'right', color: '#818cf8', lineHeight: 1.3 }}>
                  <div>HN</div>
                  {fmtTH(totBiHN, totBiHNRS) && <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{fmtTH(totBiHN, totBiHNRS)}</div>}
                </th>}
                <th style={{ ...BBI, textAlign: 'right', color: '#06b6d4', fontWeight: 800, lineHeight: 1.3 }}>
                  <div>BI TOTAL</div>
                  {fmtTH(totBiTotal, totBiTotalRS) && <div style={{ fontSize: 11, fontWeight: 700, marginTop: 2 }}>{fmtTH(totBiTotal, totBiTotalRS)}</div>}
                </th>
                <th style={{ ...BBI, textAlign: 'left', color: '#a5b4fc' }}>CÓD. PROJETO BI</th>
                <th style={{ ...BBI, textAlign: 'right', color: '#7dd3fc' }}>TARIFA BI</th>
                <th style={{ ...BBI, textAlign: 'center', color: '#fbbf24' }}>DIF. EXT</th>
                <th style={{ ...B, textAlign: 'right', background: 'rgba(99,102,241,0.08)', color: '#818cf8', borderLeft: '1px solid rgba(99,102,241,0.2)', lineHeight: 1.3 }}>
                  <div>DIFERENÇA</div>
                  {isRS ? (Math.abs(totDiffRS) >= 0.01 && <div style={{ fontSize: 11, fontWeight: 600, color: totDiffColor, marginTop: 2 }}>{totDiffRS > 0 ? '+' + fmtCurrency(totDiffRS) : fmtCurrency(totDiffRS)}</div>) : (totDiff !== 0 && <div style={{ fontSize: 11, fontWeight: 600, color: totDiffColor, marginTop: 2 }}>{totDiff > 0 ? '+' + totDiff + 'h' : totDiff + 'h'}</div>)}
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 && (
                <tr><td colSpan={16} style={{ ...D, padding: 32, textAlign: 'center', color: 'var(--gray-7)' }}>Nenhum membro encontrado.</td></tr>
              )}
              {filteredRows.map(({ r, sap, csrEstim, csrEstab, sgtHours, sgtEstabHours, biHorasNormal, biHorasHE, biHorasHN, biTarifa, biExt, biTotalHoras, diff, biFound }, idx) => { // eslint-disable-line
                const diffColor = diff === null ? 'var(--gray-7)' : Math.abs(diff) < 0.1 ? 'var(--gray-7)' : diff > 0 ? '#4ade80' : '#f87171';
                const diffRS = biFound && biTarifa > 0 ? r2(biTotalHoras * biTarifa) - r2(sgtEstabHours * csrEstab) : null;
                const diffRSColor = diffRS === null ? 'var(--gray-7)' : Math.abs(diffRS) < 0.01 ? 'var(--gray-7)' : diffRS > 0 ? '#4ade80' : '#f87171';
                return (
                  <tr key={r.id} style={{ background: idx % 2 === 0 ? undefined : 'var(--gray-1)', opacity: biFound ? 1 : 0.45 }}>
                    <td style={{ ...D, textAlign: 'left', maxWidth: 160 }}>
                      <span style={{ fontWeight: 600, color: 'var(--gray-12)', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 160 }} title={getUserLabel(r.user)}>{getUserLabel(r.user)}</span>
                    </td>
                    <td style={{ ...D, textAlign: 'left' }}>
                      {sap ? <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--violet-11)', background: 'var(--violet-3)', border: '1px solid var(--violet-7)', borderRadius: 6, padding: '2px 7px', fontFamily: 'monospace' }}>{sap}</span> : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                    </td>
                    <td style={{ ...D, textAlign: 'center' }}>
                      {r.user?.status ? <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: r.user.status.toLowerCase() === 'inativo' ? 'var(--gray-3)' : 'var(--green-3)', border: '1px solid ' + (r.user.status.toLowerCase() === 'inativo' ? 'var(--gray-6)' : 'var(--green-7)'), color: r.user.status.toLowerCase() === 'inativo' ? 'var(--gray-9)' : 'var(--green-11)', whiteSpace: 'nowrap' }}>{r.user.status}</span> : <span style={{ color: 'var(--gray-7)', fontSize: 10 }}>—</span>}
                    </td>
                    <td style={{ ...D, textAlign: 'left' }}>
                      {r.user?.projectCode ? <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--amber-11)', background: 'var(--amber-3)', border: '1px solid var(--amber-7)', borderRadius: 6, padding: '1px 6px' }}>{r.user.projectCode}</span> : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                    </td>
                    <td style={{ ...D, textAlign: 'left' }}>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {r.userSquads?.length > 0 ? r.userSquads.map(sq => <span key={sq.id} style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: 'var(--cyan-3)', border: '1px solid var(--cyan-7)', color: 'var(--cyan-11)', whiteSpace: 'nowrap' }}>{sq.label.toUpperCase()}</span>) : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                      </div>
                    </td>
                    <td style={{ ...D, textAlign: 'left' }}>
                      {r.user?.contract ? <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--gray-10)' }}>{r.user.contract}</span> : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                    </td>
                    {showEstim && <td style={{ ...D, textAlign: 'right' }}>
                      {csrEstim > 0 ? <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--violet-11)', fontVariantNumeric: 'tabular-nums' }}>{fmtCurrency(csrEstim)}</span> : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                    </td>}
                    {showEstim && <td style={{ ...D, textAlign: 'right', background: 'rgba(99,102,241,0.06)', color: '#818cf8', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      {fmtSgt(sgtHours, csrEstim)}
                    </td>}
                    {showEstim && <td style={{ ...D, textAlign: 'right', background: 'rgba(16,185,129,0.06)', color: '#34d399', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      {csrEstab > 0 ? fmtCurrency(csrEstab) : '—'}
                    </td>}
                    <td style={{ ...D, textAlign: 'right', background: 'rgba(16,185,129,0.06)', color: '#34d399', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      {fmtSgt(sgtEstabHours, csrEstab)}
                    </td>
                    <td style={{ ...DSEP, textAlign: 'right' }}>
                      {biFound ? <span style={{ color: '#38bdf8', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtVal(biHorasNormal, biTarifa)}</span> : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>Não encontrado</span>}
                    </td>
                    {hasGdne && <td style={{ ...DBI, textAlign: 'right', color: '#60a5fa', fontVariantNumeric: 'tabular-nums' }}>{biFound ? fmtVal(biHorasHE, biTarifa) : '—'}</td>}
                    {hasGdne && !isForecast && <td style={{ ...DBI, textAlign: 'right', color: '#818cf8', fontVariantNumeric: 'tabular-nums' }}>{biFound ? fmtVal(biHorasHN, biTarifa) : '—'}</td>}
                    <td style={{ ...DBI, textAlign: 'right', color: '#06b6d4', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                      {biFound ? fmtVal(biTotalHoras, biTarifa) : '—'}
                    </td>
                    <td style={{ ...DBI, textAlign: 'left', fontSize: 11, color: '#a5b4fc', fontVariantNumeric: 'tabular-nums' }}>
                      {biFound && biExt ? <span style={{ fontWeight: 700, padding: '1px 6px', borderRadius: 5, background: 'rgba(165,180,252,0.1)', border: '1px solid rgba(165,180,252,0.3)' }}>{biExt}</span> : '—'}
                    </td>
                    <td style={{ ...DBI, textAlign: 'right', color: '#7dd3fc', fontVariantNumeric: 'tabular-nums' }}>
                      {biFound && biTarifa > 0 ? fmtCurrency(biTarifa) : '—'}
                    </td>
                    <td style={{ ...DBI, textAlign: 'center', fontSize: 11, fontWeight: 800 }}>
                      {(() => {
                        const sgtCode = (r.user?.projectCode || '').trim().toUpperCase();
                        const biCode = (biExt || '').trim().toUpperCase();
                        if (!biFound || !biCode) return <span style={{ color: 'var(--gray-7)' }}>—</span>;
                        if (!sgtCode) return <span style={{ color: '#fbbf24' }} title="SGT sem cod. projeto">?</span>;
                        if (sgtCode === biCode) return <span style={{ color: '#4ade80' }}>✓</span>;
                        return <span style={{ color: '#f87171', fontSize: 10 }} title={'SGT: ' + r.user.projectCode + ' != BI: ' + biExt}>≠</span>;
                      })()}
                    </td>
                    <td style={{ ...D, textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: isRS ? diffRSColor : diffColor, background: 'rgba(99,102,241,0.04)', borderLeft: '1px solid rgba(99,102,241,0.1)' }}>
                      {isRS
                        ? (diffRS === null ? '—' : Math.abs(diffRS) < 0.01 ? '=' : diffRS > 0 ? '+' + fmtCurrency(diffRS) : fmtCurrency(diffRS))
                        : (diff === null ? '—' : Math.abs(diff) < 0.1 ? '=' : diff > 0 ? '+' + diff + 'h' : diff + 'h')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        );
      })()}

      {!hasAny && (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--gray-7)', fontSize: 13 }}>
          Faça o upload de uma ou mais planilhas acima para visualizar o comparativo com os dados do BI.
        </div>
      )}
    </div>
  );
}

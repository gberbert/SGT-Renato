import React from 'react';
import ReactDOM from 'react-dom/client';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

// ── Workflow order arrays ─────────────────────────────────────────────────
const WF_DEMANDA = ['Aguardando Aprovação Gestor Imediato','Escrita de Requerimento','Validação Comitê','Aguardando Solicitante','Detalhamento de Requisitos','Aguardando Profissional de TI','Aguardando Demanda/Projeto','Revisão de Requisitos de Projeto','Análise e T-Shirt','Aguardando Análise Técnica','Aguardando Aprovação T-Shirt','Planejamento','Aprovação de Planejamento','Aguardando Planejamento','Em Execução','Em Teste','Em homologação','Revisão de homologação','Etapa de KT','Aguardando Mudança','Concluída'];
const WF_FAST = ['Aguardando Atendimento','Em Atendimento','Resolvido','Reaberto','Fechada','Canceled','Aprovação Demanda Fast','Aguardando Aprovação Gestor','Aguardando Aprovação Tecnica','Aguardando Aprovação Adicional','Aprovado','Reprovado','Agendado','Aguardando Compra','Aguardando Validação','Aguardando Problema','Aguardando Mudança','Aguardando Fornecedor','Aguardando Solicitante'];
const WF_PROBLEMAS = ['Aguardando RCA','Aguardando Aprovação Líder de Torre','Aguardando Aprovação Ger. Problema','Solução Rejeitada','Aguardando Planejamento','Aguardando Execução','Em Execução','Aguardando Demanda/Projeto','Em Monitoramento','Fechado','Cancelado','RCA em Desenvolvimento','Aguardando Aprovação Técnica RCA','Aguardando Aprovação Governança RCA','Resolvido','Em Planejamento','Aguardando Aprovação Técnica','Aguardando Aprovação Governança','Aguardando Demanda'];

function buildWFOrder(escopoFilter) {
  const seen = new Set(); const order = [];
  const add = list => list.forEach(s => { if (!seen.has(s)) { seen.add(s); order.push(s); } });
  const has = escopoFilter && escopoFilter.size > 0;
  if (!has || escopoFilter.has('DEMANDA')) add(WF_DEMANDA);
  if (!has || escopoFilter.has('DEMANDA FAST')) add(WF_FAST);
  if (!has || escopoFilter.has('PROBLEMAS')) add(WF_PROBLEMAS);
  return order;
}

// ── CAB sistemas helper ──────────────────────────────────────────────────
function hasSystemMatch(ticket, sisNome) {
  const afetados = ticket.sistemasAfetados;
  if (Array.isArray(afetados) && afetados.length > 0) {
    return afetados.some(s => {
      const name = (typeof s === 'object' && s !== null) ? (s.nome || '') : String(s || '');
      return name.trim().toLowerCase() === sisNome.trim().toLowerCase();
    });
  }
  const impactados = ticket.sistemasImpactados || '';
  if (impactados) {
    return String(impactados).split(',').map(s => s.trim()).some(s => s.toLowerCase() === sisNome.trim().toLowerCase());
  }
  return false;
}

// ── Layout constants (same PAGE_W as RoadmapGeralPdfExport) ──────────────
const PAGE_W = 1280;
const TIX_W  = 200;  // escopo badge + key + title  (reduzido de 250)
const SQ_W   = 55;
const ST_W   = 85;
const IMP_W  = 18;
const PR_W   = 52;
const PC_W   = 32;
const PT_W   = 32;
const FT_W   = 70;
const DC_W   = 70;
const TP_W   = 28; // each Plano de Teste column
const NI_W   = 80; // Natureza da Iniciativa (reduzido de 90)
const SA_W   = 60; // Situação Atual (reduzido de 68)
const DIH_W  = 58; // Data Início Homologação (reduzido de 65)
const DH_W   = 58; // Data Fim Homologação (reduzido de 65)
const PCH_W  = 28; // % Conclusão Homologação
const PAC_W  = 88; // Pacote (Release) — reduzido de 130
const AA_W   = 88; // Ambientes Afetados — reduzido de 130
const LEFT_W = TIX_W + SQ_W + ST_W + IMP_W + PR_W + PC_W + PT_W + FT_W + DC_W; // 664 (DIH_W and DH_W are right-side extras)
const MOT_W  = PAGE_W - LEFT_W; // 616 (motivo + flex)
const ROW_H  = 22;
const CB     = '1px solid #e2e8f0';
const cellBase = { flexShrink: 0, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRight: CB, overflow: 'hidden' };

// ── Helpers ───────────────────────────────────────────────────────────────
const ESCOPO_COLORS = { 'PROBLEMAS':{ bg:'#dc2626',text:'#fff',short:'PROB' }, 'DEMANDA FAST':{ bg:'#ea580c',text:'#fff',short:'FAST' }, 'DEMANDA':{ bg:'#2563eb',text:'#fff',short:'DEM' }, 'INCIDENTE':{ bg:'#16a34a',text:'#fff',short:'INC' }, 'SOLICITACAO':{ bg:'#0891b2',text:'#fff',short:'SOL' }, 'CATALOGO':{ bg:'#7c3aed',text:'#fff',short:'CAT' } };
function escopoBadge(raw) {
  const v = String(raw||'').trim().toUpperCase().replace(/\s+/g,' ');
  const k = v.startsWith('SOLICIT')?'SOLICITACAO':v.startsWith('CATAL')?'CATALOGO':v;
  return ESCOPO_COLORS[k] || { bg:'#374151', text:'#d1d5db', short:k.slice(0,4) };
}
function statusColor(s) {
  const l = String(s||'').toLowerCase();
  if (l.includes('conclu')||l.includes('done')||l.includes('resolv')||l.includes('fechad')) return '#16a34a';
  if (l.includes('execu')||l.includes('andament')||l.includes('atendiment')) return '#2563eb';
  if (l.includes('homolog')) return '#7c3aed';
  if (l.includes('teste')) return '#0891b2';
  if (l.includes('aguard')||l.includes('pendent')) return '#d97706';
  if (l.includes('planej')||l.includes('anali')||l.includes('aprova')) return '#b45309';
  return '#6b7280';
}
function prioBadge(v) {
  const p = String(v||'').toLowerCase().trim();
  if (p==='crise'||p==='crítica'||p==='critica') return { bg:'#fca5a5', color:'#7f1d1d', label:'Crise' };
  if (p==='alto'||p==='alta') return { bg:'#fdba74', color:'#7c2d12', label:'Alto' };
  if (p==='medio'||p==='médio'||p==='media'||p==='média') return { bg:'#fde68a', color:'#713f12', label:'Médio' };
  if (p==='baixo'||p==='baixa') return { bg:'#bfdbfe', color:'#1e3a8a', label:'Baixo' };
  if (p==='muito baixo') return { bg:'#e0e7ff', color:'#312e81', label:'M.Baixo' };
  return null;
}
function fmtDate(val) {
  if (!val) return '';
  const s = String(val).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}
function resolveSquad(t) {
  if (t.squadPrincipal) return t.squadPrincipal;
  if (t._resolvedSquad) return t._resolvedSquad;
  const g = t.grupoSuporte||'';
  return g ? g.replace(/^\d+\s*-\s*/,'').trim() : '';
}
function trunc(str, max) { const s=String(str||''); return s.length>max?s.slice(0,max-1)+'…':s; }
function getAmbientesAfetados(ticket) {
  const afetados = ticket.sistemasAfetados;
  if (Array.isArray(afetados) && afetados.length > 0) {
    return afetados
      .map(s => (typeof s === 'object' && s !== null) ? (s.nome || '') : String(s || ''))
      .filter(Boolean)
      .join(', ');
  }
  return '';
}

// ── Situação Atual (lógica condicional por status/percentuais) ────────────
function situacaoAtual(ticket) {
  const status = String(ticket.status || '').toLowerCase();
  if (!status.includes('execu')) return '';
  const pct  = ticket.percentualConclusao != null && ticket.percentualConclusao !== ''
    ? Number(ticket.percentualConclusao) : 0;
  const pctT = ticket.percentualConclusaoTesteInterno != null && ticket.percentualConclusaoTesteInterno !== ''
    ? Number(ticket.percentualConclusaoTesteInterno) : 0;
  if (pct >= 100 && pctT < 100) return 'Teste Interno';
  if (pct > 0 && pct < 100)    return 'Desenvolvimento';
  if (pct === 0)                return 'A Desenvolver';
  return '';
}

// ── Column header helper ──────────────────────────────────────────────────
function hCell(w, label, sub) {
  return (
    <div style={{ ...cellBase, width:w, flexDirection:'column', justifyContent:'flex-end', padding:'3px 2px', background:'#f1f5f9', gap:0 }}>
      <span style={{ fontSize:7.5, fontWeight:800, color:'#475569', letterSpacing:'0.04em', textTransform:'uppercase', textAlign:'center', lineHeight:1.2 }}>{label}</span>
      {sub && <span style={{ fontSize:6.5, color:'#94a3b8', textAlign:'center', lineHeight:1 }}>{sub}</span>}
    </div>
  );
}

// ── PlanoTesteColumns ─────────────────────────────────────────────────────
function PlanoTesteColumns({ ticket, cellBase }) {
  const ap = Number(ticket.ptAprovados) || 0;
  const rp = Number(ticket.ptReprovados) || 0;
  const bl = Number(ticket.ptBloqueados) || 0;
  const at = Number(ticket.ptAtencao) || 0;
  const na = Number(ticket.ptNaoAplicavel) || 0;
  const ne = Number(ticket.ptNaoExecutado) || 0;
  const total = ap + rp + bl + at + na + ne;
  const prog = total > 0 ? Math.round((ap + at + na) / total * 100) : 0;
  const progColor = prog >= 100 ? '#16a34a' : prog >= 75 ? '#0891b2' : prog >= 40 ? '#ca8a04' : '#dc2626';
  const cell = (val, color) => (
    <div style={{ ...cellBase, width: TP_W }}>
      <span style={{ fontSize: 7, fontWeight: 700, color: val > 0 ? color : '#9ca3af' }}>
        {val > 0 ? val : ''}
      </span>
    </div>
  );
  return (
    <>
      {cell(total, '#1e40af')}
      {cell(ap, '#16a34a')}
      {cell(rp, '#dc2626')}
      {cell(bl, '#ea580c')}
      {cell(at, '#ca8a04')}
      {cell(na, '#6b7280')}
      {cell(ne, '#6b7280')}
    </>
  );
}

// ── TicketRow ─────────────────────────────────────────────────────────────
function TicketRow({ ticket, rowBg, includeObservacao, includePlanoTeste, includeRelease, includeCAB, sistemasList }) {
  const eb = escopoBadge(ticket.escopo);
  const squad = trunc(resolveSquad(ticket), 9);
  const status = trunc(ticket.status||'', 14);
  const sc = statusColor(ticket.status);
  const pb = prioBadge(ticket.prioridadeInterna);
  const pct  = ticket.percentualConclusao != null ? `${ticket.percentualConclusao}%` : '';
  const pctT = ticket.percentualConclusaoTesteInterno != null ? `${ticket.percentualConclusaoTesteInterno}%` : '';
  const isImp = ticket.impedimento === true;
  const motivo = trunc(ticket.observacaoAdicional || ticket.motivoImpedimento || '', 90);
  const bg = rowBg || (isImp ? '#fff1f2' : '#ffffff');

  return (
    <div style={{ display:'flex', alignItems:'flex-start', minHeight:ROW_H, borderBottom:'1px solid #e2e8f0', background:bg }}>
      {/* Ticket cell */}
      <div style={{ ...cellBase, width:TIX_W, gap:3, padding:'0 5px', justifyContent:'flex-start' }}>
        <div style={{ background:eb.bg, color:eb.text, fontSize:7, fontWeight:800, padding:'1px 3px', borderRadius:3, flexShrink:0, minWidth:24, textAlign:'center' }}>{eb.short}</div>
        {isImp && <span style={{ fontSize:8, flexShrink:0 }}>⚠</span>}
        <span style={{ fontSize:7.5, fontWeight:700, color:isImp?'#dc2626':'#1d4ed8', fontFamily:'monospace', flexShrink:0 }}>{ticket.issueKey||ticket.id||''}</span>
        <span style={{ fontSize:7.5, color:isImp?'#b91c1c':'#374151', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', flex:1 }}>{ticket.summary||''}</span>
      </div>
      {/* Squad */}
      <div style={{ ...cellBase, width:SQ_W, padding:'0 2px' }}>
        {squad && <span style={{ fontSize:7, fontWeight:600, color:'#065f46', background:'#d1fae5', padding:'1px 3px', borderRadius:3, maxWidth:SQ_W-6, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{squad}</span>}
      </div>
      {/* Prioridade — plain label, no colored badge (simplify for JPEG compression) */}
      <div style={{ ...cellBase, width:PR_W, padding:'0 2px' }}>
        {pb && <span style={{ fontSize:7, fontWeight:600, color:'#374151', whiteSpace:'nowrap' }}>{pb.label}</span>}
      </div>
      {/* Natureza da Iniciativa */}
      <div style={{ ...cellBase, width:NI_W, padding:'0 3px' }}>
        <span style={{ fontSize:6.5, color:'#374151', textAlign:'center', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:NI_W-6 }}>{trunc(ticket.naturezaIniciativa||ticket.naturezaOperacao||'',20)}</span>
      </div>
      {/* Status */}
      <div style={{ ...cellBase, width:ST_W, padding:'0 2px' }}>
        <span style={{ fontSize:7, fontWeight:600, color:sc, maxWidth:ST_W-4, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', textAlign:'center' }}>{status}</span>
      </div>
      {/* Situação Atual — omitido no modo CAB */}
      {!includeCAB && (() => {
        const sa = situacaoAtual(ticket);
        const saColor = sa==='Teste Interno'?'#0891b2':sa==='Desenvolvimento'?'#d97706':sa==='A Desenvolver'?'#6b7280':'#374151';
        return (
          <div style={{ ...cellBase, width:SA_W, padding:'0 2px' }}>
            {sa && <span style={{ fontSize:6.5, fontWeight:700, color:saColor, textAlign:'center', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', maxWidth:SA_W-4 }}>{sa}</span>}
          </div>
        );
      })()}
      {/* % Conc — omitido no modo CAB */}
      {!includeCAB && (
      <div style={{ ...cellBase, width:PC_W }}>
        <span style={{ fontSize:7.5, fontWeight:700, color:pct==='100%'?'#16a34a':pct===''?'#94a3b8':'#374151' }}>{pct||'0%'}</span>
      </div>
      )}
      {/* % Conclusão Teste Interno — omitido no modo CAB */}
      {!includeCAB && (
      <div style={{ ...cellBase, width:PT_W }}>
        {(() => {
          const v = ticket.percentualConclusaoTesteInterno;
          const s = v != null ? `${v}%` : '0%';
          return <span style={{ fontSize:7.5, fontWeight:700, color:s==='100%'?'#16a34a':v==null?'#94a3b8':'#374151' }}>{s}</span>;
        })()}
      </div>
      )}
      {/* % Conclusão Homologação — omitido no modo CAB */}
      {!includeCAB && (
      <div style={{ ...cellBase, width:PCH_W }}>
        {(() => {
          const v = ticket.percentualConclusaoHomologacao;
          const s = v != null && v !== '' ? `${v}%` : '0%';
          return <span style={{ fontSize:7.5, fontWeight:700, color:s==='100%'?'#7c3aed':v==null||v===''?'#94a3b8':'#7c3aed' }}>{s}</span>;
        })()}
      </div>
      )}
      {/* Fim Teste — omitido no modo CAB */}
      {!includeCAB && (
      <div style={{ ...cellBase, width:FT_W, padding:'0 2px' }}>
        <span style={{ fontSize:7.5, color:'#374151', textAlign:'center' }}>{fmtDate(ticket.dataFimTesteInterno)||'—'}</span>
      </div>
      )}
      {/* Data Início Homologação — omitido no modo CAB */}
      {!includeCAB && (
      <div style={{ ...cellBase, width:DIH_W, padding:'0 2px' }}>
        {(() => {
          const dih = ticket.dataInicioHomologacao || ticket.dataInicioHomologacaoEfetiva || ticket.dataInicioHomologacaoPlanejada;
          return <span style={{ fontSize:7.5, color:'#374151', textAlign:'center' }}>{fmtDate(dih)||'—'}</span>;
        })()}
      </div>
      )}
      {/* Data Fim Homologação — omitido no modo CAB */}
      {!includeCAB && (
      <div style={{ ...cellBase, width:DH_W, padding:'0 2px' }}>
        <span style={{ fontSize:7.5, color:'#374151', textAlign:'center' }}>{fmtDate(ticket.dataFimHomologacao)||'—'}</span>
      </div>
      )}
      {/* Data Conclusão — omitido no modo CAB */}
      {!includeCAB && (
      <div style={{ ...cellBase, width:DC_W, padding:'0 2px' }}>
        <span style={{ fontSize:7.5, color:ticket.dataConclusao?'#16a34a':'#374151', textAlign:'center', fontWeight:ticket.dataConclusao?700:400 }}>{fmtDate(ticket.dataConclusao)||'—'}</span>
      </div>
      )}
      {/* Colunas de Ambientes Afetados (Controle CAB) */}
      {includeCAB && sistemasList && sistemasList.map(sis => {
        const hit = hasSystemMatch(ticket, sis.nome);
        const isMod = sis.categoria === 'Modernizado';
        const hitColor = isMod ? '#22d3ee' : '#fb923c';
        const hitBg = isMod ? 'rgba(34,211,238,0.12)' : 'rgba(251,146,60,0.12)';
        return (
          <div key={sis.id} style={{ ...cellBase, width:52, background: hit ? hitBg : undefined }}>
            {hit && <span style={{ fontSize:11, fontWeight:900, color: hitColor }}>✕</span>}
          </div>
        );
      })}
      {/* Pacote (Release) */}
      {includeRelease && !includeCAB && (
        <div style={{ ...cellBase, width:PAC_W, padding:'0 3px' }}>
          {ticket.pacote
            ? <span style={{ fontSize:6.5, fontWeight:600, color:'#374151', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:PAC_W-8 }}>{trunc(ticket.pacote, 22)}</span>
            : <span style={{ fontSize:7, color:'#94a3b8' }}>—</span>
          }
        </div>
      )}
      {/* Ambientes Afetados */}
      {includeRelease && !includeCAB && (() => {
        const aa = getAmbientesAfetados(ticket);
        return (
          <div style={{ ...cellBase, width:AA_W, padding:'0 3px' }}>
            {aa
              ? <span style={{ fontSize:6.5, fontWeight:600, color:'#0369a1', background:'rgba(14,165,233,0.08)', border:'1px solid rgba(14,165,233,0.25)', borderRadius:4, padding:'1px 4px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:AA_W-8, display:'block' }}>{trunc(aa, 24)}</span>
              : <span style={{ fontSize:7, color:'#94a3b8' }}>—</span>
            }
          </div>
        );
      })()}

      {/* Imp icon — após Natureza da Iniciativa */}
      <div style={{ ...cellBase, width:IMP_W }}>{isImp && <span style={{ fontSize:11 }}>⚠</span>}</div>
      {/* Plano de Teste columns */}
      {includePlanoTeste && <PlanoTesteColumns ticket={ticket} cellBase={cellBase} />}
      {/* Motivo Impedimento / Observação Geral */}
      <div style={{ flex:1, minHeight:'100%', display:'flex', alignItems:'flex-start', padding:'2px 6px', overflow:'hidden', borderRight:includeObservacao?CB:'none' }}>
        <span style={{ fontSize:7.5, color:isImp?'#7f1d1d':'#6b7280', lineHeight:1.25, whiteSpace:'normal', wordBreak:'break-word' }}>{motivo}</span>
      </div>
      {includeObservacao && (
        <div style={{ flex:1, height:'100%', display:'flex', alignItems:'center', padding:'0 6px', overflow:'hidden' }}>
          <span style={{ fontSize:7.5, color:'#374151', lineHeight:1.3 }}>{trunc(ticket.observacao||'',90)}</span>
        </div>
      )}
    </div>
  );
}

// ── Stats section ─────────────────────────────────────────────────────────
function StatsSection({ filteredTickets, escopoFilter }) {
  const total = filteredTickets.length;
  const impedidos = filteredTickets.filter(t => t.impedimento === true).length;
  const stMap = {};
  filteredTickets.forEach(t => { if (t.status) stMap[t.status]=(stMap[t.status]||0)+1; });
  const wfOrder = buildWFOrder(escopoFilter);
  const wfIdx = {}; wfOrder.forEach((s,i)=>{ wfIdx[s]=i; });
  const topSt = Object.entries(stMap)
    .sort((a,b)=>{ const ia=wfIdx[a[0]]??wfOrder.length; const ib=wfIdx[b[0]]??wfOrder.length; return ia!==ib?ia-ib:b[1]-a[1]; })
    .slice(0,10);
  const sqMap = {};
  filteredTickets.forEach(t=>{ const sq=trunc(resolveSquad(t)||'Sem squad',10); sqMap[sq]=(sqMap[sq]||0)+1; });
  const topSq = Object.entries(sqMap).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const BOX_H=54;
  const box=(bg,fw)=>({ background:bg,borderRadius:5,padding:'4px 7px',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',minWidth:fw,height:BOX_H });
  const num=(c,fs)=>({ fontSize:fs,fontWeight:900,color:c,lineHeight:1 });
  const lbl=(c)=>({ fontSize:6.5,fontWeight:700,color:c,marginTop:2,textTransform:'uppercase',letterSpacing:'0.04em',textAlign:'center',maxWidth:70,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap' });
  const div={ width:1,background:'#cbd5e1',alignSelf:'stretch',margin:'0 8px' };
  const grp=(t)=><div style={{ fontSize:7,fontWeight:800,color:'#64748b',textTransform:'uppercase',letterSpacing:'0.06em',marginBottom:3 }}>{t}</div>;
  return (
    <div style={{ background:'#f8fafc',borderBottom:'2px solid #cbd5e1',padding:'8px 12px',display:'flex',alignItems:'stretch' }}>
      <div style={{ display:'flex',flexDirection:'column' }}>
        {grp('Totais')}
        <div style={{ display:'flex',gap:5 }}>
          <div style={box('#1e40af',60)}><span style={num('#fff',26)}>{total}</span><span style={lbl('#bfdbfe')}>Tickets</span></div>
          <div style={box(impedidos>0?'#991b1b':'#374151',60)}><span style={num('#fff',26)}>{impedidos}</span><span style={lbl(impedidos>0?'#fca5a5':'#9ca3af')}>Impedidos</span></div>
        </div>
      </div>
      <div style={div}/>
      <div style={{ display:'flex',flexDirection:'column' }}>
        {grp('Por Status')}
        <div style={{ display:'flex',gap:5,flexWrap:'wrap',alignItems:'flex-start' }}>
          {topSt.map(([st,cnt])=>{
            const sc = statusColor(st);
            return (
              <div key={st} style={{ ...box(`${sc}1a`,60), border:`1px solid ${sc}55` }}>
                <span style={num(sc,22)}>{cnt}</span>
                <span style={{ fontSize:6.5,fontWeight:700,color:sc,marginTop:2,textAlign:'center',lineHeight:1.2,maxWidth:70,whiteSpace:'normal',wordBreak:'break-word' }}>{trunc(st,16)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div style={div}/>
      <div style={{ display:'flex',flexDirection:'column' }}>
        {grp('Por Squad')}
        <div style={{ display:'flex',gap:5,flexWrap:'wrap',alignItems:'flex-start' }}>
          {topSq.map(([sq,cnt])=>(
            <div key={sq} style={{ ...box('#d1fae5',60), border:'1px solid #059669' }}>
              <span style={num('#065f46',22)}>{cnt}</span>
              <span style={{ fontSize:6.5,fontWeight:700,color:'#065f46',marginTop:2,textAlign:'center',lineHeight:1.2,maxWidth:70,whiteSpace:'normal',wordBreak:'break-word' }}>{trunc(sq,12)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── parsePacoteDate (module-level, shared by ReleaseCalendar and ReleasePageContent) ──
const _MO_PT = { jan:0,fev:1,mar:2,abr:3,mai:4,jun:5,jul:6,ago:7,set:8,out:9,nov:10,dez:11 };
function parsePacoteDate(name) {
  const m = String(name||'').toLowerCase().match(/(\d{1,2})[-\/](jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)/);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const mo  = _MO_PT[m[2]];
  const now = new Date();
  let yr = now.getFullYear();
  const candidate = new Date(yr, mo, day);
  if (candidate < new Date(now.getFullYear(), now.getMonth() - 3, 1)) yr++;
  return new Date(yr, mo, day);
}

// ── ReleaseCalendar ───────────────────────────────────────────────────────
function ReleaseCalendar({ tickets }) {
  const PALETTE = ['#6366f1','#8b5cf6','#06b6d4','#10b981','#f59e0b','#ef4444','#ec4899','#14b8a6','#3b82f6','#f97316'];
  const MO_PT = _MO_PT;

  // Build per-pacote info: color, release date (parsed from name), ticket count
  const pacoteInfo = new Map(); // pacote -> { color, date, count }
  tickets.forEach(t => {
    if (!t.pacote) return;
    if (!pacoteInfo.has(t.pacote)) {
      pacoteInfo.set(t.pacote, {
        color: PALETTE[pacoteInfo.size % PALETTE.length],
        date: parsePacoteDate(t.pacote),
        count: 0,
      });
    }
    pacoteInfo.get(t.pacote).count++;
  });

  if (pacoteInfo.size === 0) return null;

  // parsePacoteDate is now module-level — MO_PT alias kept for local uses above

  // dateMap: 'YYYY-MM-DD' -> pacote  (one dot per pacote on its release date)
  const dateMap = new Map();
  pacoteInfo.forEach((info, pac) => {
    if (!info.date) return;
    const d = info.date;
    const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    dateMap.set(ds, pac);
  });

  // Determine months range from release dates (or today if none parseable)
  const today = new Date();
  const allDates = [...dateMap.keys()].sort();
  const firstD = allDates[0] ? new Date(allDates[0]+'T12:00:00') : today;
  const lastD  = allDates[allDates.length-1] ? new Date(allDates[allDates.length-1]+'T12:00:00') : today;

  const months = [];
  const cur = new Date(firstD.getFullYear(), firstD.getMonth(), 1);
  const endM = new Date(lastD.getFullYear(), lastD.getMonth(), 1);
  while (cur <= endM) { months.push(new Date(cur)); cur.setMonth(cur.getMonth()+1); }

  const MNAMES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const DLABELS = ['D','S','T','Q','Q','S','S'];
  const CW = 22; const CH = 18;

  // Sorted pacotes by date for legend + stats
  const sortedPacotes = [...pacoteInfo.entries()].sort((a, b) => {
    const ta = a[1].date ? a[1].date.getTime() : Infinity;
    const tb = b[1].date ? b[1].date.getTime() : Infinity;
    return ta - tb;
  });

  // Stats box style (same as StatsSection)
  const BOX_H = 54;
  const box = (col) => ({
    background: `${col}1a`, border: `1px solid ${col}55`,
    borderRadius: 5, padding: '4px 7px',
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    minWidth: 72, height: BOX_H,
  });

  return (
    <div style={{ display:'flex', gap:16, padding:'10px 12px 8px', background:'#f8fafc', borderBottom:'1px solid #e2e8f0', alignItems:'flex-start' }}>
      {/* LEFT: calendars */}
      <div style={{ flexShrink:0 }}>
        <div style={{ display:'flex', flexWrap:'wrap', gap:10, marginBottom:8 }}>
          {months.map((md, mi) => {
            const yr = md.getFullYear(); const mo = md.getMonth();
            const dim = new Date(yr, mo+1, 0).getDate();
            const fdow = new Date(yr, mo, 1).getDay();
            const cells = [];
            for (let i=0;i<fdow;i++) cells.push(null);
            for (let d=1;d<=dim;d++) cells.push(d);
            while (cells.length%7!==0) cells.push(null);
            return (
              <div key={mi} style={{ background:'#fff', border:'1px solid #e2e8f0', borderRadius:6, padding:'6px 8px' }}>
                <div style={{ textAlign:'center', fontSize:8, fontWeight:800, color:'#475569', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:4 }}>
                  {MNAMES[mo]} {yr}
                </div>
                <div style={{ display:'grid', gridTemplateColumns:`repeat(7,${CW}px)`, marginBottom:2 }}>
                  {DLABELS.map((l,i)=>(
                    <div key={i} style={{ textAlign:'center', fontSize:6.5, fontWeight:700, color:'#94a3b8' }}>{l}</div>
                  ))}
                </div>
                <div style={{ display:'grid', gridTemplateColumns:`repeat(7,${CW}px)` }}>
                  {cells.map((d, ci) => {
                    if (!d) return <div key={ci} style={{ width:CW, height:CH }} />;
                    const ds = `${yr}-${String(mo+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
                    const pac = dateMap.get(ds);
                    const col = pac ? pacoteInfo.get(pac)?.color : null;
                    const isTod = today.getFullYear()===yr && today.getMonth()===mo && today.getDate()===d;
                    const isRelease = !!col;
                    return (
                      <div key={ci} style={{ width:CW, height:CH, display:'flex', alignItems:'center', justifyContent:'center' }}>
                        <div style={{
                          width: isRelease ? CH : CH-2,
                          height: isRelease ? CH : CH-2,
                          borderRadius: '50%',
                          background: col || (isTod ? '#e2e8f0' : 'transparent'),
                          border: isTod && !col ? '1.5px solid #93c5fd' : isRelease ? `2px solid ${col}` : 'none',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          boxShadow: isRelease ? `0 0 0 2px ${col}33` : 'none',
                        }}>
                          <span style={{ fontSize:7, fontWeight: col||isTod ? 800 : 400, color: col ? '#fff' : isTod ? '#1e40af' : '#475569', lineHeight:1 }}>{d}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* RIGHT: horizontal stacked bar chart — por pacote / squad, colunas adicionais se necessário */}
      <div style={{ flex:1, display:'flex', flexWrap:'wrap', alignContent:'flex-start', gap:12, borderLeft:'1px solid #e2e8f0', paddingLeft:14 }}>
        {/* Column of bars — wraps into new columns if many pacotes */}
        {(() => {
          const COL_W = 320;
          // Group pacotes into columns of up to N bars
          const N_PER_COL = 6;
          const cols = [];
          for (let i = 0; i < sortedPacotes.length; i += N_PER_COL) {
            cols.push(sortedPacotes.slice(i, i + N_PER_COL));
          }
          return cols.map((colPacotes, ci) => (
            <div key={ci} style={{ display:'flex', flexDirection:'column', gap:3, minWidth:COL_W, maxWidth:COL_W }}>
              {ci === 0 && <div style={{ fontSize:7, fontWeight:800, color:'#64748b', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:1 }}>Tickets por Pacote · Squad</div>}
              {ci > 0 && <div style={{ height:13 }} />}
              {(() => {
                const maxTotal = Math.max(...colPacotes.map(([,i]) => i.count));
                return colPacotes.map(([pac, info]) => {
          // Count per squad for this pacote
          const sqMap = new Map();
          tickets.filter(t => t.pacote === pac).forEach(t => {
            const sq = trunc(resolveSquad(t)||'—', 7);
            sqMap.set(sq, (sqMap.get(sq)||0)+1);
          });
          const squads = [...sqMap.entries()].sort((a,b)=>b[1]-a[1]);
          const total = info.count;
          const dateLabel = info.date
            ? `${String(info.date.getDate()).padStart(2,'0')}/${String(info.date.getMonth()+1).padStart(2,'0')}`
            : '';
          const BRIGHT = [1, 0.78, 0.60, 0.44, 0.30];
          return (
            <div key={pac} style={{ display:'flex', alignItems:'center', gap:7 }}>
              {/* Label */}
              <div style={{ width:108, flexShrink:0, textAlign:'right' }}>
                <div style={{ fontSize:6.5, fontWeight:800, color:info.color, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{trunc(pac, 15)}</div>
                {dateLabel && <div style={{ fontSize:6, color:'#94a3b8', marginTop:1 }}>{dateLabel} · {total} tickets</div>}
              </div>
              {/* Stacked bar — proportional width based on maxTotal */}
              <div style={{ display:'flex', height:16, borderRadius:4, overflow:'hidden', flex:1, background:'#f1f5f9', alignItems:'stretch' }}>
                <div style={{ display:'flex', width:`${(total / maxTotal) * 100}%`, height:'100%', borderRadius:4, overflow:'hidden', flexShrink:0 }}>
                {squads.map(([sq, cnt], si) => {
                  const pct = (cnt / total) * 100;
                  const brightness = BRIGHT[si % BRIGHT.length];
                  return (
                    <div key={sq} style={{
                      width:`${pct}%`, minWidth: pct > 0 ? 4 : 0,
                      background: info.color,
                      filter: brightness < 1 ? `brightness(${brightness + 0.5})` : 'none',
                      display:'flex', alignItems:'center', justifyContent:'center',
                      overflow:'hidden', borderRight: si < squads.length-1 ? '1px solid rgba(255,255,255,0.4)' : 'none',
                    }}>
                      {pct > 4 && (
                        <span style={{ fontSize:6, fontWeight:700, color:'#fff', whiteSpace:'nowrap', paddingInline:2, textShadow:'0 1px 2px rgba(0,0,0,0.3)', display:'flex', alignItems:'center', gap:2 }}>
                          {pct >= 14 ? `${sq} · ${cnt}` : `${cnt}`}
                        </span>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>
            </div>
          );
        });
              })()}
            </div>
          ));
        })()}
      </div>
    </div>
  );
}

// ── ReleasePageContent ────────────────────────────────────────────────────
function ReleasePageContent({ filteredTickets, includeObservacao, includePlanoTeste, includeCAB, sistemasList }) {
  const withPacote = filteredTickets.filter(t => t.pacote);
  const byPacote = new Map();
  withPacote.forEach(t => {
    if (!byPacote.has(t.pacote)) byPacote.set(t.pacote, []);
    byPacote.get(t.pacote).push(t);
  });
  if (byPacote.size === 0) return null;
  return (
    <div style={{ width:PAGE_W, background:'#fff', color:'#111827', fontFamily:'Inter,Segoe UI,Arial,sans-serif', fontSize:10 }}>
      {/* Section header */}
      <div style={{ padding:'10px 12px 8px', background:'rgba(99,102,241,0.10)', borderBottom:'3px solid rgba(99,102,241,0.5)' }}>
        <div style={{ fontSize:14, fontWeight:800, color:'#6366f1', textTransform:'uppercase', letterSpacing:'0.06em' }}>
          Gestão de Release — Agrupamento por Pacote
        </div>
        <div style={{ fontSize:8, color:'#818cf8', marginTop:2 }}>
          {withPacote.length} ticket{withPacote.length!==1?'s':''} · {byPacote.size} pacote{byPacote.size!==1?'s':''}
        </div>
      </div>
      {/* Calendar */}
      <ReleaseCalendar tickets={withPacote} />
      {/* Table */}
      <ColHeaders includeObservacao={includeObservacao} includePlanoTeste={includePlanoTeste} includeRelease={true} includeCAB={includeCAB} sistemasList={sistemasList} />
      {[...byPacote.entries()]
        .sort(([a],[b])=>{
          const da = parsePacoteDate(a); const db = parsePacoteDate(b);
          if (da && db) return da.getTime() - db.getTime();
          if (da) return -1; if (db) return 1;
          return a.localeCompare(b,'pt-BR');
        })
        .map(([pacote,tks]) => {
          const pd = parsePacoteDate(pacote);
          const dateLabel = pd
            ? `${String(pd.getDate()).padStart(2,'0')}/${String(pd.getMonth()+1).padStart(2,'0')}/${pd.getFullYear()}`
            : null;
          return (
        <div key={pacote}>
          <div style={{ display:'flex', alignItems:'center', background:'rgba(99,102,241,0.12)', borderBottom:'1px solid rgba(99,102,241,0.35)', borderTop:'2px solid rgba(99,102,241,0.3)', minHeight:22, padding:'0 6px', gap:8 }}>
            <span style={{ fontSize:9, fontWeight:900, color:'#312e81', textTransform:'uppercase', letterSpacing:'0.05em' }}>PACOTE: {pacote}</span>
            {dateLabel && (
              <span style={{ fontSize:8, fontWeight:700, color:'#4338ca', background:'rgba(99,102,241,0.15)', border:'1px solid rgba(99,102,241,0.4)', borderRadius:4, padding:'1px 6px', whiteSpace:'nowrap' }}>
                📅 {dateLabel}
              </span>
            )}
            <span style={{ fontSize:7.5, color:'#4338ca', marginLeft:4 }}>({tks.length} ticket{tks.length!==1?'s':''})</span>
          </div>
          {tks.map((ticket,ti) => (
            <TicketRow key={ticket.issueKey||ticket.id||ti} ticket={ticket} rowBg={ti%2===0?'#ffffff':'#f0f4ff'} includeObservacao={includeObservacao} includePlanoTeste={includePlanoTeste} includeRelease={true} includeCAB={includeCAB} sistemasList={sistemasList} />
          ))}
        </div>
          );
        })}
    </div>
  );
}

// ── Column headers row ────────────────────────────────────────────────────
function ColHeaders({ includeObservacao, includePlanoTeste, includeRelease, includeCAB, sistemasList }) {
  // Soma de todas as colunas fixas antes das colunas do Plano de Teste
  const fixedW = TIX_W + SQ_W + PR_W + ST_W + SA_W + PC_W + PT_W + PCH_W + FT_W + DH_W + DC_W + NI_W + IMP_W;
  return (
    <div>
      {/* Group header row — shown only when includePlanoTeste */}
      {includePlanoTeste && (
        <div style={{ display:'flex', background:'#e0f2fe', borderBottom:'1px solid #7dd3fc', minHeight:16 }}>
          <div style={{ width: fixedW, flexShrink:0 }} />
          <div style={{ width: TP_W * 7, flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', background:'#0891b2', borderLeft:'1px solid #0369a1', borderRight:'1px solid #0369a1' }}>
            <span style={{ fontSize:7, fontWeight:800, color:'#fff', letterSpacing:'0.1em', textTransform:'uppercase' }}>▶ PLANO DE TESTE</span>
          </div>
          <div style={{ flex:1 }} />
        </div>
      )}
      {/* Main column headers */}
      <div style={{ display:'flex', borderBottom:'2px solid #cbd5e1', minHeight:36, background:'#f1f5f9' }}>
        {hCell(TIX_W,'Ticket',null)}
        {hCell(SQ_W,'Squad',null)}
        {hCell(PR_W,'Prio',null)}
        {hCell(NI_W,'Nat.','Iniciativa')}
        {hCell(ST_W,'Status',null)}
        {!includeCAB && hCell(SA_W,'Situação','Atual')}
        {!includeCAB && hCell(PC_W,'%C','Concl')}
        {!includeCAB && hCell(PT_W,'%T','Teste')}
        {!includeCAB && hCell(PCH_W,'%CH','Homol')}
        {!includeCAB && hCell(FT_W,'Fim Teste','Interno')}
        {!includeCAB && hCell(DIH_W,'Ini','Homolog')}
        {!includeCAB && hCell(DH_W,'Fim','Homolog')}
        {!includeCAB && hCell(DC_W,'Data','Conclusão')}
        {includeCAB && sistemasList && sistemasList.map(sis => {
          const isMod = sis.categoria === 'Modernizado';
          const col = isMod ? '#22d3ee' : '#fb923c';
          return (
            <div key={sis.id} style={{ ...cellBase, width:52, flexDirection:'column', justifyContent:'flex-end', padding:'3px 2px', background: isMod ? 'rgba(34,211,238,0.08)' : 'rgba(251,146,60,0.08)' }}>
              <div style={{ writingMode:'vertical-lr', fontSize:6.5, fontWeight:800, color: col, letterSpacing:'0.04em', maxHeight:70, overflow:'hidden', textAlign:'center' }}>
                {trunc(sis.nome, 12)}
              </div>
            </div>
          );
        })}
        {includeRelease && !includeCAB && hCell(PAC_W,'Pacote','Release')}
        {includeRelease && !includeCAB && hCell(AA_W,'Ambientes','Afetados')}

        {hCell(IMP_W,'⚠','Imp')}
        {includePlanoTeste && (
          <>
            {hCell(TP_W,'Tot','Casos')}
            {hCell(TP_W,'Ap',null)}
            {hCell(TP_W,'Rp',null)}
            {hCell(TP_W,'Bl',null)}
            {hCell(TP_W,'At',null)}
            {hCell(TP_W,'NA',null)}
            {hCell(TP_W,'NE',null)}
          </>
        )}
        <div style={{ flex:1, display:'flex', alignItems:'flex-end', padding:'3px 6px', borderRight: includeObservacao ? CB : 'none' }}>
          <span style={{ fontSize:7.5, fontWeight:800, color:'#475569', letterSpacing:'0.04em', textTransform:'uppercase', lineHeight:1.2 }}>Motivo Imp. / Obs. Geral</span>
        </div>
        {includeObservacao && (
          <div style={{ flex:1, display:'flex', alignItems:'flex-end', padding:'3px 6px' }}>
            <span style={{ fontSize:7.5, fontWeight:800, color:'#1e40af', letterSpacing:'0.04em', textTransform:'uppercase' }}>Observação</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ── PdfContent (full document) ────────────────────────────────────────────
function PdfContent({ groups, filteredTickets, exportedAt, activeTab, escopoFilter, includeObservacao, includePlanoTeste, includeRelease }) {
  return (
    <div style={{ width:PAGE_W,background:'#fff',color:'#111827',fontFamily:'Inter,Segoe UI,Arial,sans-serif',fontSize:10 }}>
      {/* PAGE HEADER */}
      <div style={{ display:'flex',alignItems:'center',justifyContent:'space-between',padding:'8px 12px 6px',borderBottom:'2px solid #1e40af',background:'#f8fafc' }}>
        <div>
          <div style={{ fontSize:14,fontWeight:800,color:'#1e3a5f',letterSpacing:'-0.01em' }}>Planejamento de Ciclos</div>
          <div style={{ fontSize:8,color:'#6b7280',marginTop:1 }}>
            Exportado em {exportedAt} · {filteredTickets.length} ticket{filteredTickets.length!==1?'s':''} · {activeTab==='workflow'?'Agrupado por Workflow':'Agrupado por Ciclo'}
          </div>
        </div>
      </div>
      {/* STATS */}
      <StatsSection filteredTickets={filteredTickets} escopoFilter={escopoFilter}/>
      {/* COL HEADERS */}
      <ColHeaders includeObservacao={includeObservacao} includePlanoTeste={includePlanoTeste} includeRelease={includeRelease}/>
      {/* GROUPS */}
      {groups.map((group, gi) => (
        <div key={group.key}>
          <div style={{ display:'flex',alignItems:'center',background:'#dbeafe',borderBottom:'1px solid #bfdbfe',borderTop:gi>0?'2px solid #93c5fd':'none',minHeight:24,padding:'0 6px' }}>
            <span style={{ fontSize:9.5,fontWeight:800,color:'#1e40af',textTransform:'uppercase',letterSpacing:'0.04em' }}>{group.label}</span>
            <span style={{ fontSize:8.5,color:'#3b82f6',marginLeft:8 }}>({group.tickets.length})</span>
          </div>
          {group.tickets.map((ticket, ti) => (
            <TicketRow key={ticket.issueKey||ticket.id||ti} ticket={ticket} rowBg={ti%2===0?'#ffffff':'#f8fafc'} includeObservacao={includeObservacao} includePlanoTeste={includePlanoTeste} includeRelease={includeRelease}/>
          ))}
        </div>
      ))}
      {/* FOOTER */}
      <div style={{ padding:'8px 12px 10px',borderTop:'3px solid #1e40af',background:'#f8fafc',display:'flex',flexDirection:'column',gap:4,marginTop:4 }}>
        <div style={{ display:'flex',gap:16,alignItems:'center' }}>
          <span style={{ fontSize:7.5,color:'#374151' }}>⚠ Impedido</span>
          <span style={{ fontSize:7.5,color:'#374151' }}>DEM = Demanda · FAST = Demanda Fast · PROB = Problema · Nat. = Natureza da Iniciativa</span>
          <span style={{ fontSize:7,color:'#9ca3af',marginLeft:'auto' }}>SGT — Planejamento de Ciclos</span>
        </div>
        {includePlanoTeste && (
          <div style={{ display:'flex',alignItems:'center',gap:6,padding:'3px 8px',background:'#e0f2fe',borderRadius:4,border:'1px solid #7dd3fc' }}>
            <span style={{ fontSize:7,fontWeight:700,color:'#0891b2' }}>PLANO DE TESTE:</span>
            <span style={{ fontSize:7,color:'#374151' }}>Tot=Total de Casos · Ap=Aprovados · Rp=Reprovados · Bl=Bloqueados · At=Atenção · NA=Não Aplicável · NE=Não Executado</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Asset URLs ───────────────────────────────────────────────────────────
const NTT_LOGO_URL  = 'data:image/png;base64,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';
const CPFL_LOGO_URL = 'data:image/png;base64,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';
const COVER_BG_URL  = 'https://sgt-renato.web.app/cover-bg.jpg';

// ── Cover Page ────────────────────────────────────────────────────────────
const PAGE_H = Math.round((210 / 297) * PAGE_W); // A4 landscape height ≈ 905px

function CoverPage({ exportedAt, nttUrl, cpflUrl }) {
  const dateStr = new Date().toLocaleDateString('pt-BR', { day:'numeric', month:'long', year:'numeric' });
  return (
    <div style={{ width:PAGE_W, height:PAGE_H, position:'relative', fontFamily:'Inter,Segoe UI,Arial,sans-serif', overflow:'hidden', background:'linear-gradient(135deg, #0f2152 0%, #1a3a7a 45%, #0d2d6b 100%)' }}>
      <div style={{ position:'absolute', top:40, left:48, zIndex:10 }}>
        {nttUrl && <img src={nttUrl} style={{ height:44, objectFit:'contain' }} />}
      </div>
      <div style={{ position:'absolute', top:32, right:52, zIndex:10 }}>
        {cpflUrl && <img src={cpflUrl} style={{ height:60, objectFit:'contain' }} />}
      </div>
      <div style={{ position:'absolute', top:118, left:48, right:48, height:2, background:'rgba(255,255,255,0.22)' }} />
      {/* Main title */}
      <div style={{ position:'absolute', bottom:180, left:52 }}>
        <div style={{ fontSize:72, fontWeight:300, color:'#ffffff', lineHeight:1.1, letterSpacing:'-0.01em' }}>Gestão de Demandas</div>
        <div style={{ fontSize:28, fontWeight:400, color:'#94b3d4', marginTop:18, letterSpacing:'0.01em' }}>Status Report Operacional — Semanal</div>
        <div style={{ fontSize:20, fontWeight:300, color:'#7a9fc0', marginTop:14 }}>{dateStr}</div>
      </div>
      {/* Bottom footer */}
      <div style={{ position:'absolute', bottom:30, left:52, fontSize:13, color:'#556e94' }}>© 2026 NTT DATA, Inc.</div>
      <div style={{ position:'absolute', bottom:30, right:52, fontSize:12, color:'#4a6282' }}>Planejamento de Ciclos · {exportedAt}</div>
    </div>
  );
}

// ── Back Page ─────────────────────────────────────────────────────────────
function BackPage({ nttUrl }) {
  return (
    <div style={{ width:PAGE_W, height:PAGE_H, background:'#2d3561', display:'flex', alignItems:'center', justifyContent:'center', fontFamily:'Inter,Segoe UI,Arial,sans-serif' }}>
      {nttUrl && <img src={nttUrl} style={{ height:160, objectFit:'contain' }} />}
    </div>
  );
}

// ── Group builders ────────────────────────────────────────────────────────
function buildGroupsByCiclo(ciclos, getCicloTickets, backlogTickets) {
  const groups = [];
  ciclos.forEach(c => {
    const tks = getCicloTickets(c);
    if (tks.length>0) groups.push({ key:c.id, label:c.nome, tickets:tks });
  });
  if (backlogTickets.length>0) groups.push({ key:'backlog', label:'Backlog', tickets:backlogTickets });
  return groups;
}
function buildGroupsByWorkflow(filteredTickets, escopoFilter) {
  const order = buildWFOrder(escopoFilter);
  const idx={}; order.forEach((s,i)=>{idx[s]=i;});
  const map=new Map();
  filteredTickets.forEach(t=>{ const s=t.status||'(sem status)'; if(!map.has(s))map.set(s,[]); map.get(s).push(t); });
  return [...map.entries()]
    .sort(([a],[b])=>{ const ia=idx[a]??order.length; const ib=idx[b]??order.length; return ia!==ib?ia-ib:a.localeCompare(b,'pt-BR'); })
    .map(([label,tickets])=>({ key:label, label, tickets }));
}

// ── Main export function ──────────────────────────────────────────────────
export async function exportCicloPdf({ ciclos = [], getCicloTickets, filteredTickets = [], backlogTickets = [], activeTab = 'ciclos', escopoFilter, includeObservacao = false, includePlanoTeste = false, includeRelease = false, includeCAB = false, sistemasList = [] }) {
  const exportedAt = new Date().toLocaleString('pt-BR', { day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit' });
  const groups = activeTab==='workflow'
    ? buildGroupsByWorkflow(filteredTickets, escopoFilter)
    : buildGroupsByCiclo(ciclos, getCicloTickets, backlogTickets);

  const A4_W = 297;
  const A4_H = 210;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const SCALE = 1.5;

  async function svgToDataUrl(url) {
    try {
      const res = await fetch(url);
      const text = await res.text();
      return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(text)));
    } catch { return url; }
  }

  const nttDataUrl = NTT_LOGO_URL;
  const cpflDataUrl = CPFL_LOGO_URL;

  async function renderPage(component) {
    const el = document.createElement('div');
    el.style.cssText = `position:fixed;left:-9999px;top:0;width:${PAGE_W}px;background:transparent;z-index:-9999;pointer-events:none;`;
    document.body.appendChild(el);
    const r = ReactDOM.createRoot(el);
    r.render(component);
    await new Promise(res => setTimeout(res, 800));
    // Wait for all images to load
    const imgs = Array.from(el.querySelectorAll('img'));
    await Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(res => { img.onload = res; img.onerror = res; })));
    try {
      return await html2canvas(el, { scale: SCALE, useCORS: true, allowTaint: true, backgroundColor: null, logging: false, width: PAGE_W });
    } finally {
      r.unmount();
      document.body.removeChild(el);
    }
  }

  function addCanvasPage(canvas, first = false) {
    if (!first) pdf.addPage();
    const imgData = canvas.toDataURL('image/png');
    const sliceMmH = (canvas.height / canvas.width) * A4_W;
    pdf.addImage(imgData, 'PNG', 0, 0, A4_W, Math.min(sliceMmH, A4_H));
  }

  try {
    // ── Cover page ──────────────────────────────────────────────────────
    const coverCanvas = await renderPage(<CoverPage exportedAt={exportedAt} nttUrl={nttDataUrl} cpflUrl={cpflDataUrl} />);
    addCanvasPage(coverCanvas, true);

    // ── Content pages ───────────────────────────────────────────────────
    const contentEl = document.createElement('div');
    contentEl.style.cssText = `position:fixed;left:-9999px;top:0;width:${PAGE_W}px;background:#fff;z-index:-9999;pointer-events:none;`;
    document.body.appendChild(contentEl);
    const contentRoot = ReactDOM.createRoot(contentEl);
    contentRoot.render(
      <PdfContent
        groups={groups}
        filteredTickets={filteredTickets}
        exportedAt={exportedAt}
        activeTab={activeTab}
        escopoFilter={escopoFilter}
        includeObservacao={includeObservacao}
        includePlanoTeste={includePlanoTeste}
        includeRelease={includeRelease}
      />
    );
    await new Promise(r => setTimeout(r, 700));
    try {
      const canvas = await html2canvas(contentEl, { scale: SCALE, useCORS: true, backgroundColor: '#fff', logging: false, width: PAGE_W });
      const pageHeightPx = (A4_H / A4_W) * canvas.width;
      let yOffset = 0;
      while (yOffset < canvas.height) {
        pdf.addPage();
        const sliceH = Math.min(pageHeightPx, canvas.height - yOffset);
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = sliceH;
        const ctx = pageCanvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(canvas, 0, -yOffset);
        const imgData = pageCanvas.toDataURL('image/jpeg', 0.82);
        const sliceMmH = (sliceH / canvas.width) * A4_W;
        pdf.addImage(imgData, 'JPEG', 0, 0, A4_W, sliceMmH);
        yOffset += sliceH;
      }
    } finally {
      contentRoot.unmount();
      document.body.removeChild(contentEl);
    }

    // ── Release pages (separate section, starts on new page) ─────────────
    if (includeRelease) {
      const withPacote = filteredTickets.filter(t => t.pacote);
      if (withPacote.length > 0) {
        const releaseEl = document.createElement('div');
        releaseEl.style.cssText = `position:fixed;left:-9999px;top:0;width:${PAGE_W}px;background:#fff;z-index:-9999;pointer-events:none;`;
        document.body.appendChild(releaseEl);
        const releaseRoot = ReactDOM.createRoot(releaseEl);
        releaseRoot.render(
          <ReleasePageContent
            filteredTickets={filteredTickets}
            includeObservacao={includeObservacao}
            includePlanoTeste={includePlanoTeste}
            includeCAB={includeCAB}
            sistemasList={sistemasList}
          />
        );
        await new Promise(r => setTimeout(r, 700));
        try {
          const rCanvas = await html2canvas(releaseEl, { scale: SCALE, useCORS: true, backgroundColor: '#fff', logging: false, width: PAGE_W });
          const pageHeightPx2 = (A4_H / A4_W) * rCanvas.width;
          let yOffset2 = 0;
          while (yOffset2 < rCanvas.height) {
            pdf.addPage();
            const sliceH2 = Math.min(pageHeightPx2, rCanvas.height - yOffset2);
            const pageCanvas2 = document.createElement('canvas');
            pageCanvas2.width = rCanvas.width;
            pageCanvas2.height = sliceH2;
            const ctx2 = pageCanvas2.getContext('2d');
            ctx2.fillStyle = '#fff';
            ctx2.fillRect(0, 0, pageCanvas2.width, pageCanvas2.height);
            ctx2.drawImage(rCanvas, 0, -yOffset2);
            const imgData2 = pageCanvas2.toDataURL('image/jpeg', 0.82);
            const sliceMmH2 = (sliceH2 / rCanvas.width) * A4_W;
            pdf.addImage(imgData2, 'JPEG', 0, 0, A4_W, sliceMmH2);
            yOffset2 += sliceH2;
          }
        } finally {
          releaseRoot.unmount();
          document.body.removeChild(releaseEl);
        }
      }
    }

    const dateStr = new Date().toISOString().slice(0, 10);
    pdf.save('planejamento-ciclos-' + dateStr + '.pdf');
  } catch (e) {
    console.error('[exportCicloPdf]', e);
    throw e;
  }
}

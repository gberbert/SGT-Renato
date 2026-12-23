import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  collection, getDocs, getDoc, query, orderBy, onSnapshot,
  doc, updateDoc, arrayUnion, addDoc, serverTimestamp,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { fetchTicketsForRoadmap, fetchTicketById, PRIORIDADE_INTERNA_OPTIONS } from '../services/operacaoRadarService';
import { subscribeToCiclos, createCiclo, addTicketToCiclo, removeTicketFromCiclo } from '../services/cicloService';
import { Plus, ChevronDown, ChevronRight, Filter, HelpCircle, Download, Clock, Save, Trash2, FileText } from 'lucide-react';
import { WorkflowModal } from './WorkflowReferenceModal';
import { CicloSection, TicketRow, ESCOPOS_ALVO, DATE_FIELD_OPTIONS, MultiSelectFilter, GroupedMultiSelectFilter, exportTicketsToXlsx, WorkflowTab } from './PlanejamentoCicloHelpers';
import { subscribeToWorkflowStatuses } from '../services/settingsService';
import GestaoReleaseTab from './GestaoReleaseTab';
import { exportCicloPdf } from './CicloPdfExport';
import { exportProblemsPdf } from './ProblemsPdfExport';
import DemandaDetailsModal from './operacao/DemandaDetailsModal';
import { stripNumericPrefix } from '../utils/stripNumericPrefix';
import {
  subscribeToCicloViews,
  saveCicloView,
  updateCicloView,
  deleteCicloView,
  deserializeFilters,
} from '../services/cicloViewsService';
const TICKETS_GLOBAL = 'tickets_global';

// Module-level cache: persists across navigation (component unmount/remount)
// Always start with null — cache is populated on first successful load
const _cache = { tickets: null, lastSyncAt: null, totalTickets: null };

const DATE_FIELDS_TO_LOG = new Set([
  'dataFimDesenvolvimento',
  'dataFimTesteInterno',
  'dataFimTesteQa',
  'dataFimHomologacao',
  'dataConclusao',
  'dataEntregaRca',
]);

const DATE_FIELD_LABELS = {
  dataFimDesenvolvimento: 'Fim Desenvolvimento',
  dataFimTesteInterno: 'Fim Teste Interno',
  dataFimTesteQa: 'Fim Teste (QA)',
  dataFimHomologacao: 'Fim Homologação',
  dataConclusao: 'Conclusão',
  dataEntregaRca: 'Data Entrega RCA',
};

// Status/operational fields that generate a statusChangeLog entry on change
const STATUS_FIELDS_TO_LOG = new Set([
  'percentualConclusao',
  'percentualConclusaoTesteInterno',
  'prioridadeInterna',
  'impedimento',
  'demandaVulnerabilidade',
  'squadPrincipal',
  'ticketsVinculados',
  'observacaoAdicional',
  'responsavelDesenvolvimento',
  'responsavelTesteInterno',
  'observacao',
  'estimativaInterna',
  'ptAprovados',
  'ptReprovados',
  'ptBloqueados',
  'ptAtencao',
  'ptNaoAplicavel',
  'ptNaoExecutado',
  'pacote',
  'adocaoIa',
  'sistemasAfetados',
  'iaStatusAdocao',
  'iaAnaliseIA',
  'iaAnaliseIAObs',
  'iaAnaliseHumana',
  'iaAnaliseHumanaObs',
  'iaDeployQa',
  'iaDeployQaObs',
  'iaDeployPrd',
  'iaDeployPrdObs',
  'iaEsforcoComIA',
]);

const STATUS_FIELD_LABELS = {
  percentualConclusao: '% Conclusão',
  percentualConclusaoTesteInterno: '% Conclusão Teste Interno',
  prioridadeInterna: 'Prioridade Interna',
  impedimento: 'Impedimento',
  demandaVulnerabilidade: 'Demanda Vulnerabilidade',
  squadPrincipal: 'Squad Principal',
  ticketsVinculados: 'Tickets Vinculados',
  observacaoAdicional: 'Motivo Impedimento',
  responsavelDesenvolvimento: 'Resp. Desenvolvimento',
  responsavelTesteInterno: 'Resp. Teste Interno',
  observacao: 'Observação',
  estimativaInterna: 'Estimativa Interna (h)',
  ptAprovados:    'PT — Aprovados',
  ptReprovados:   'PT — Reprovados',
  ptBloqueados:   'PT — Bloqueados',
  ptAtencao:      'PT — Atenção',
  ptNaoAplicavel: 'PT — Não Aplicável',
  ptNaoExecutado: 'PT — Não Executado',
  pacote: 'Pacote (Release)',
  adocaoIa: 'Adoção de IA',
  sistemasAfetados: 'Sistemas Afetados',
  iaStatusAdocao: 'IA — Status Adoção',
  iaAnaliseIA: 'IA — Análise IA',
  iaAnaliseIAObs: 'IA — Obs. Análise IA',
  iaAnaliseHumana: 'IA — Análise Humana',
  iaAnaliseHumanaObs: 'IA — Obs. Análise Humana',
  iaDeployQa: 'IA — Deploy QA',
  iaDeployQaObs: 'IA — Obs. Deploy QA',
  iaDeployPrd: 'IA — Deploy PRD',
  iaDeployPrdObs: 'IA — Obs. Deploy PRD',
  iaEsforcoComIA: 'IA — Esforço (h) com IA',
};

const sel = {
  fontSize: 12,
  background: 'var(--gray-2)',
  border: '1px solid var(--gray-5)',
  borderRadius: 6,
  padding: '3px 8px',
  color: 'var(--gray-12)',
  maxWidth: 170,
};

const WORKFLOW_STEPS = [
  { id: 1,  status: 'Aguardando Aprovação Gestor Imediato', fila: 'CPFL Prevista', escopo: 'Demanda em andamento' },
  { id: 2,  status: 'Escrita de Requerimento',              fila: 'CPFL Prevista', escopo: 'Demanda em andamento' },
  { id: 3,  status: 'Validação Comitê',                     fila: 'CPFL Prevista', escopo: 'Demanda em andamento' },
  { id: 4,  status: 'Aguardando Solicitante',               fila: 'CPFL Prevista', escopo: 'Demanda em andamento' },
  { id: 5,  status: 'Detalhamento de Requisitos',           fila: 'CPFL Prevista', escopo: 'Demanda em andamento' },
  { id: 6,  status: 'Aguardando Profissional de TI',        fila: 'CPFL Prevista', escopo: 'Demanda em andamento' },
  { id: 7,  status: 'Aguardando Demanda/Projeto',           fila: 'CPFL Prevista', escopo: 'Demanda em andamento' },
  { id: 8,  status: 'Revisão de Requisitos de Projeto',     fila: 'CPFL Prevista', escopo: 'Demanda em andamento' },
  { id: 9,  status: 'Análise e T-Shirt',                    fila: 'NTT Data',      escopo: 'Precificação ativa' },
  { id: 10, status: 'Aguardando Análise Técnica',           fila: 'CPFL',          escopo: 'Precificação ativa' },
  { id: 11, status: 'Aguardando Aprovação T-Shirt',         fila: 'CPFL',          escopo: 'Precificação ativa' },
  { id: 12, status: 'Planejamento',                         fila: 'NTT Data',      escopo: 'SLA em dias úteis' },
  { id: 13, status: 'Aprovação de Planejamento',            fila: 'CPFL',          escopo: 'Planejamento' },
  { id: 14, status: 'Aguardando Planejamento',              fila: 'CPFL Prevista', escopo: 'Planejamento' },
  { id: 15, status: 'Em Execução',                          fila: 'NTT Data',      escopo: 'Demanda em execução' },
  { id: 16, status: 'Em Teste',                             fila: 'CPFL',          escopo: 'Demanda a ser testada' },
  { id: 17, status: 'Em homologação',                       fila: 'CPFL',          escopo: 'Homologação' },
  { id: 18, status: 'Revisão de homologação',               fila: 'NTT Data',      escopo: 'Homologação' },
  { id: 19, status: 'Etapa de KT',                          fila: 'NTT Data',      escopo: 'Homologação' },
  { id: 20, status: 'Aguardando Mudança',                   fila: 'NTT Data',      escopo: 'Homologação' },
  { id: 21, status: 'Concluída',                            fila: 'CPFL',          escopo: 'Concluída' },
];

const WORKFLOW_STEPS_FAST = [
  // Grupo 1: Atendimento
  { id: 1,  status: 'Aguardando Atendimento',          fila: 'NTT Data' },
  { id: 2,  status: 'Em Atendimento',                  fila: 'NTT Data' },
  { id: 3,  status: 'Resolvido',                       fila: 'NTT Data' },
  { id: 4,  status: 'Reaberto',                        fila: 'NTT Data' },
  { id: 5,  status: 'Fechada',                         fila: 'NTT Data' },
  { id: 6,  status: 'Canceled',                        fila: 'CPFL' },
  { separator: true },
  // Grupo 2: Aprovação
  { id: 7,  status: 'Aprovação Demanda Fast',          fila: 'CPFL' },
  { id: 8,  status: 'Aguardando Aprovação Gestor',     fila: 'CPFL' },
  { id: 9,  status: 'Aguardando Aprovação Tecnica',    fila: 'CPFL' },
  { id: 10, status: 'Aguardando Aprovação Adicional',  fila: 'CPFL' },
  { id: 11, status: 'Aprovado',                        fila: 'CPFL' },
  { id: 12, status: 'Reprovado',                       fila: 'CPFL' },
  { separator: true },
  // Grupo 3: Aguardando
  { id: 13, status: 'Agendado',                        fila: 'NTT Data' },
  { id: 14, status: 'Aguardando Compra',               fila: 'CPFL' },
  { id: 15, status: 'Aguardando Validação',            fila: 'CPFL' },
  { id: 16, status: 'Aguardando Problema',             fila: 'NTT Data' },
  { id: 17, status: 'Aguardando Mudança',              fila: 'NTT Data' },
  { id: 18, status: 'Aguardando Fornecedor',           fila: 'NTT Data' },
  { id: 19, status: 'Aguardando Solicitante',          fila: 'CPFL' },
];

// Workflow de Services (Incidentes + Solicitações)
const WORKFLOW_STEPS_SERVICES = [
  { id: 1,  status: 'Aguardando Atendimento',          fila: 'NTT Data' },
  { id: 2,  status: 'Em Atendimento',                  fila: 'NTT Data' },
  { id: 3,  status: 'Resolvido',                       fila: 'NTT Data' },
  { id: 4,  status: 'Agendado',                        fila: 'NTT Data' },
  { id: 5,  status: 'Aguardando Compra',               fila: 'CPFL' },
  { id: 6,  status: 'Aguardando Validação',            fila: 'CPFL' },
  { id: 7,  status: 'Aguardando Problema',             fila: 'NTT Data' },
  { id: 8,  status: 'Aguardando Mudança',              fila: 'NTT Data' },
  { id: 9,  status: 'Aguardando Fornecedor',           fila: 'CPFL' },
  { id: 10, status: 'Aguardando Solicitante',          fila: 'CPFL' },
  { id: 11, status: 'Aprovação Demanda Fast',          fila: 'CPFL' },
  { id: 12, status: 'Aguardando Aprovação Gestor',     fila: 'CPFL' },
  { id: 13, status: 'Aguardando Aprovação Tecnica',    fila: 'CPFL' },
  { id: 14, status: 'Aguardando Aprovação Adicional',  fila: 'CPFL' },
  { id: 15, status: 'Aprovado',                        fila: 'NTT Data' },
];

// Grupos do workflow de Problemas
const WORKFLOW_STEPS_PROBLEMAS = [
  { tipo: 'Problema', id: 1,  status: 'Aguardando RCA',                        fila: 'NTT Data' },
  { tipo: 'Problema', id: 2,  status: 'Aguardando Aprovação Líder de Torre',   fila: 'CPFL' },
  { tipo: 'Problema', id: 3,  status: 'Aguardando Aprovação Ger. Problema',    fila: 'CPFL' },
  { tipo: 'Problema', id: 4,  status: 'Solução Rejeitada',                     fila: 'CPFL' },
  { tipo: 'Problema', id: 5,  status: 'Aguardando Planejamento',               fila: 'NTT Data' },
  { tipo: 'Problema', id: 6,  status: 'Aguardando Execução',                   fila: 'NTT Data' },
  { tipo: 'Problema', id: 7,  status: 'Em Execução',                           fila: 'NTT Data' },
  { tipo: 'Problema', id: 8,  status: 'Aguardando Demanda/Projeto',            fila: 'NTT Data' },
  { tipo: 'Problema', id: 9,  status: 'Em Monitoramento',                      fila: 'CPFL' },
  { tipo: 'Problema', id: 10, status: 'Fechado',                               fila: 'CPFL' },
  { tipo: 'Problema', id: 11, status: 'Cancelado',                             fila: 'CPFL' },
  { tipo: 'RCA',      id: 1,  status: 'RCA em Desenvolvimento',                fila: 'NTT Data' },
  { tipo: 'RCA',      id: 2,  status: 'Aguardando Aprovação Técnica RCA',      fila: 'CPFL' },
  { tipo: 'RCA',      id: 3,  status: 'Aguardando Aprovação Governança RCA',   fila: 'CPFL' },
  { tipo: 'RCA',      id: 4,  status: 'Resolvido',                             fila: 'NTT Data' },
  { tipo: 'RCA',      id: 5,  status: 'Fechado',                               fila: 'CPFL' },
  { tipo: 'RCA',      id: 6,  status: 'Cancelado',                             fila: 'CPFL' },
  { tipo: 'Planejamento', id: 1, status: 'Em Planejamento',                    fila: 'NTT Data' },
  { tipo: 'Planejamento', id: 2, status: 'Aguardando Aprovação Técnica',       fila: 'CPFL' },
  { tipo: 'Planejamento', id: 3, status: 'Fechado',                            fila: 'CPFL' },
  { tipo: 'Planejamento', id: 4, status: 'Cancelado',                          fila: 'CPFL' },
  { tipo: 'Execução', id: 1,  status: 'Em Execução',                           fila: 'NTT Data' },
  { tipo: 'Execução', id: 2,  status: 'Aguardando Aprovação Técnica',          fila: 'CPFL' },
  { tipo: 'Execução', id: 3,  status: 'Aguardando Aprovação Governança',       fila: 'CPFL' },
  { tipo: 'Execução', id: 4,  status: 'Aguardando Demanda',                    fila: 'NTT Data' },
  { tipo: 'Execução', id: 5,  status: 'Aguardando Mudança',                    fila: 'NTT Data' },
  { tipo: 'Execução', id: 6,  status: 'Fechado',                               fila: 'CPFL' },
  { tipo: 'Execução', id: 7,  status: 'Cancelado',                             fila: 'CPFL' },
];

// Mapa de status por fila
const FILA_STATUS_MAP = {
  'CPFL Prevista': [
    'Aguardando Aprovação Gestor Imediato',
    'Escrita de Requerimento',
    'Validação Comitê',
    'Aguardando Solicitante',
    'Detalhamento de Requisitos',
    'Aguardando Profissional de TI',
    'Aguardando Demanda/Projeto',
    'Revisão de Requisitos de Projeto',
    'Aguardando Planejamento',
  ],
  'NTT Data': [
    'Análise e T-Shirt',
    'Planejamento',
    'Em Execução',
    'Revisão de homologação',
    'Aguardando Mudança',
    'Etapa de KT',
  ],
  'CPFL': [
    'Aguardando Análise Técnica',
    'Aguardando Aprovação T-Shirt',
    'Aprovação de Planejamento',
    'Em Teste',
    'Em homologação',
    'Concluída',
  ],
};

// WorkflowModal imported from ./WorkflowReferenceModal (dead local copy removed)
function _PLACEHOLDER_NEVER_CALLED_DO_NOT_USE({ onClose }) {
  return null; // stripped
  const [activeTab, setActiveTab] = useState('demandas');
  const [filaFilter, setFilaFilter] = useState(new Set()); // empty = show all

  const tabs = [
    { key: 'demandas', label: 'DEMANDAS' },
    { key: 'fast', label: 'DEMANDAS FAST' },
    { key: 'problemas', label: 'PROBLEMAS' },
    { key: 'services', label: 'SERVICES' },
  ];

  // All filas available per tab
  const filasByTab = {
    demandas: ['CPFL Prevista', 'CPFL', 'NTT Data'],
    fast: ['CPFL', 'NTT Data'],
    problemas: ['CPFL', 'NTT Data'],
    services: ['CPFL', 'NTT Data'],
  };

  const availableFilas = filasByTab[activeTab] || ['CPFL', 'NTT Data'];

  const toggleFila = (fila) => {
    setFilaFilter(prev => {
      const next = new Set(prev);
      if (next.has(fila)) next.delete(fila);
      else next.add(fila);
      return next;
    });
  };

  const isFilaActive = (fila) => filaFilter.size === 0 || filaFilter.has(fila);

  const filterByFila = (steps) =>
    filaFilter.size === 0 ? steps : steps.filter(s => !s.separator && filaFilter.has(s.fila));

  // Group problemas by tipo
  const problemasByTipo = useMemo(() => {
    const groups = {};
    WORKFLOW_STEPS_PROBLEMAS.forEach(step => {
      if (!groups[step.tipo]) groups[step.tipo] = [];
      groups[step.tipo].push(step);
    });
    return groups;
  }, []);

  return (
    <div
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(3px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}
    >
      <div style={{
        background: 'var(--color-panel-solid)',
        border: '1px solid var(--gray-5)',
        borderRadius: 14, width: '100%', maxWidth: 820,
        maxHeight: '90vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--gray-4)' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--gray-12)' }}>Workflows</h3>
            <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--gray-9)' }}>Status, fila responsável e escopo em cada etapa</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: '1px solid var(--gray-5)', borderRadius: 6, padding: '4px 8px', cursor: 'pointer', color: 'var(--gray-9)', display: 'flex', alignItems: 'center' }}>
            <X size={14} />
          </button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--gray-4)', padding: '0 20px' }}>
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                padding: '10px 16px', fontSize: 12, fontWeight: 700,
                color: activeTab === tab.key ? 'var(--indigo-11)' : 'var(--gray-9)',
                borderBottom: activeTab === tab.key ? '2px solid var(--indigo-9)' : '2px solid transparent',
                marginBottom: -1,
                transition: 'all 0.12s',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Fila filter — interactive pills */}
        <div style={{ padding: '8px 20px', borderBottom: '1px solid var(--gray-4)', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: 'var(--gray-9)', fontWeight: 600 }}>FILA:</span>
          {availableFilas.map(fila => {
            const active = isFilaActive(fila);
            return (
              <button
                key={fila}
                type="button"
                onClick={() => toggleFila(fila)}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                  opacity: active ? 1 : 0.35,
                  transition: 'opacity 0.15s',
                }}
                title={active ? `Ocultar fila ${fila}` : `Mostrar fila ${fila}`}
              >
                <FilaTag fila={fila} />
              </button>
            );
          })}
          {filaFilter.size > 0 && (
            <button
              type="button"
              onClick={() => setFilaFilter(new Set())}
              style={{ fontSize: 10, padding: '2px 8px', background: 'none', border: '1px solid var(--gray-5)', borderRadius: 6, cursor: 'pointer', color: 'var(--gray-9)' }}
            >
              Todas
            </button>
          )}
        </div>

        {/* Table content */}
        <div style={{ overflowY: 'auto', flex: 1 }}>

          {/* DEMANDAS tab */}
          {activeTab === 'demandas' && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--gray-3)', position: 'sticky', top: 0, zIndex: 1 }}>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'center', width: 40, borderBottom: '1px solid var(--gray-5)' }}>#</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', borderBottom: '1px solid var(--gray-5)' }}>STATUS</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', borderBottom: '1px solid var(--gray-5)' }}>FILA (RESPONSÁVEL)</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', borderBottom: '1px solid var(--gray-5)' }}>ESCOPO</th>
                </tr>
              </thead>
              <tbody>
                {filterByFila(WORKFLOW_STEPS).map((step, idx) => (
                  <tr key={step.id} style={{ background: idx % 2 === 0 ? 'transparent' : 'var(--gray-2)', borderBottom: '1px solid var(--gray-3)' }}>
                    <td style={{ padding: '4px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)' }}>{step.id}</td>
                    <td style={{ padding: '4px 14px', fontSize: 12, color: 'var(--gray-12)', fontWeight: 500 }}>{step.status}</td>
                    <td style={{ padding: '4px 14px' }}><FilaTag fila={step.fila} /></td>
                    <td style={{ padding: '4px 14px' }}><EscopoTag escopo={step.escopo} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* DEMANDAS FAST tab */}
          {activeTab === 'fast' && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--gray-3)', position: 'sticky', top: 0, zIndex: 1 }}>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'center', width: 40, borderBottom: '1px solid var(--gray-5)' }}>#</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', borderBottom: '1px solid var(--gray-5)' }}>STATUS</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', borderBottom: '1px solid var(--gray-5)' }}>FILA (RESPONSÁVEL)</th>
                </tr>
              </thead>
              <tbody>
                {WORKFLOW_STEPS_FAST.map((step, idx) => {
                  if (step.separator) {
                    if (filaFilter.size > 0) return null;
                    return <tr key={`sep-${idx}`}><td colSpan={3} style={{ padding: '3px 0', borderBottom: '2px solid var(--gray-5)', background: 'transparent' }} /></tr>;
                  }
                  if (filaFilter.size > 0 && !filaFilter.has(step.fila)) return null;
                  return (
                    <tr key={step.id} style={{ background: idx % 2 === 0 ? 'transparent' : 'var(--gray-2)', borderBottom: '1px solid var(--gray-3)' }}>
                      <td style={{ padding: '4px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)' }}>{step.id}</td>
                      <td style={{ padding: '4px 14px', fontSize: 12, color: 'var(--gray-12)', fontWeight: 500 }}>{step.status}</td>
                      <td style={{ padding: '4px 14px' }}><FilaTag fila={step.fila} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {/* PROBLEMAS tab */}
          {activeTab === 'problemas' && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--gray-3)', position: 'sticky', top: 0, zIndex: 1 }}>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', width: 120, borderBottom: '1px solid var(--gray-5)' }}>TIPO DE ITEM</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'center', width: 40, borderBottom: '1px solid var(--gray-5)' }}>#</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', borderBottom: '1px solid var(--gray-5)' }}>STATUS</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', borderBottom: '1px solid var(--gray-5)' }}>FILA (RESPONSÁVEL)</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(problemasByTipo).map(([tipo, steps]) => {
                  const filteredSteps = filterByFila(steps);
                  if (filteredSteps.length === 0) return null;
                  return filteredSteps.map((step, idx) => (
                    <tr key={`${tipo}-${step.id}`} style={{ background: idx % 2 === 0 ? 'transparent' : 'var(--gray-2)', borderBottom: '1px solid var(--gray-3)' }}>
                      {idx === 0 && (
                        <td rowSpan={filteredSteps.length} style={{
                          padding: '6px 14px', fontSize: 11, fontWeight: 800,
                          color: 'var(--gray-9)', verticalAlign: 'top',
                          borderRight: '1px solid var(--gray-4)',
                          background: 'var(--gray-2)',
                          letterSpacing: '0.04em',
                        }}>
                          {tipo.toUpperCase()}
                        </td>
                      )}
                      <td style={{ padding: '4px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)' }}>{step.id}</td>
                      <td style={{ padding: '4px 14px', fontSize: 12, color: 'var(--gray-12)', fontWeight: 500 }}>{step.status}</td>
                      <td style={{ padding: '4px 14px' }}><FilaTag fila={step.fila} /></td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          )}

          {/* SERVICES tab — Incidentes + Solicitações */}
          {activeTab === 'services' && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--gray-3)', position: 'sticky', top: 0, zIndex: 1 }}>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'center', width: 40, borderBottom: '1px solid var(--gray-5)' }}>#</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', borderBottom: '1px solid var(--gray-5)' }}>STATUS</th>
                  <th style={{ padding: '8px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)', textAlign: 'left', borderBottom: '1px solid var(--gray-5)' }}>FILA (RESPONSÁVEL)</th>
                </tr>
              </thead>
              <tbody>
                {filterByFila(WORKFLOW_STEPS_SERVICES).map((step, idx) => (
                  <tr key={step.id} style={{ background: idx % 2 === 0 ? 'transparent' : 'var(--gray-2)', borderBottom: '1px solid var(--gray-3)' }}>
                    <td style={{ padding: '4px 14px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--gray-9)' }}>{step.id}</td>
                    <td style={{ padding: '4px 14px', fontSize: 12, color: 'var(--gray-12)', fontWeight: 500 }}>{step.status}</td>
                    <td style={{ padding: '4px 14px' }}><FilaTag fila={step.fila} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

// WorkflowModal is imported from ./WorkflowReferenceModal

export default function PlanejamentoCiclo() {
  const [tickets, setTickets] = useState(() => _cache.tickets || []);
  const [ciclos, setCiclos] = useState([]);
  const [squads, setSquads] = useState([]);
  const [systems, setSystems] = useState([]);
  const [loading, setLoading] = useState(() => !_cache.tickets || _cache.tickets.length === 0);
  const [loadError, setLoadError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState(() => _cache.lastSyncAt);
  const [totalTickets, setTotalTickets] = useState(() => _cache.totalTickets);

  const [search, setSearch] = useState('');
  const [escopoFilter, setEscopoFilter] = useState(new Set());
  const [squadFilter, setSquadFilter] = useState(new Set());
  const [grupoSolucionadorFilter, setGrupoSolucionadorFilter] = useState(new Set());
  const [filaFilter, setFilaFilter] = useState(new Set());
  const statusFilterInitialized = useRef(false);
  const [statusFilter, setStatusFilter] = useState(new Set());
  const [prioridadeFilter, setPrioridadeFilter] = useState(new Set());
  const [respDevFilter, setRespDevFilter] = useState(new Set());
  const [respTesteFilter, setRespTesteFilter] = useState(new Set());
  const [sistemasFilter, setSistemasFilter] = useState(new Set());
  const [naturezaIniciativaFilter, setNaturezaIniciativaFilter] = useState(new Set());
  const [issuetypeFilter, setIssuetypeFilter] = useState(new Set());
  const [dateField, setDateField] = useState('none');
  const [impedimentoFilter, setImpedimentoFilter] = useState(false);
  const [demandaVulnerabFilter, setDemandaVulnerabFilter] = useState(false);
  const [cicloFilter, setCicloFilter] = useState(new Set());
  const [classificacaoFilter, setClassificacaoFilter] = useState(new Set());
  const [pacoteFilter, setPacoteFilter] = useState(new Set());
  const [hideConcluidos, setHideConcluidos] = useState(true);
  const [pctConclusaoFilter, setPctConclusaoFilter] = useState(new Set());
  const [pctTesteInternoFilter, setPctTesteInternoFilter] = useState(new Set());
  const [createdAtFrom, setCreatedAtFrom] = useState('');
  const [createdAtTo, setCreatedAtTo] = useState('');
  const [showEstimativa, setShowEstimativa] = useState(
    () => localStorage.getItem('ciclo_showEstimativa') === 'true'
  );
  const [includeObservacaoExport, setIncludeObservacaoExport] = useState(false);
  const [includePlanoTesteExport, setIncludePlanoTesteExport] = useState(false);
  const [includeReleaseExport, setIncludeReleaseExport] = useState(false);
  const [includeCABExport, setIncludeCABExport] = useState(false);
  const [sistemasAlterados, setSistemasAlterados] = useState([]);
  const [ticketClassificacoesCatalog, setTicketClassificacoesCatalog] = useState([]);
  const [workflowStatuses, setWorkflowStatuses] = useState([]);

  const [filtersCollapsed, setFiltersCollapsed] = useState(
    () => localStorage.getItem('ciclo_filtersCollapsed') === 'true'
  );
  const [activeTab, setActiveTab] = useState('ciclos'); // 'ciclos' | 'workflow' | 'release'
  const [backlogCollapsed, setBacklogCollapsed] = useState(false);
  const [showNewCiclo, setShowNewCiclo] = useState(false);
  const [showWorkflowModal, setShowWorkflowModal] = useState(false);
  const [newNome, setNewNome] = useState('');
  const [newInicio, setNewInicio] = useState('');
  const [newFim, setNewFim] = useState('');
  const [creating, setCreating] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);

  // ── Visões Salvas ──────────────────────────────────────────────
  const [savedViews, setSavedViews] = useState([]);
  const [showViewsPanel, setShowViewsPanel] = useState(false);
  const [newViewName, setNewViewName] = useState('');
  const [newViewIsPrincipal, setNewViewIsPrincipal] = useState(false);
  const [savingView, setSavingView] = useState(false);
  const [activeViewId, setActiveViewId] = useState(null);
  const [activeViewName, setActiveViewName] = useState('');
  const principalApplied = useRef(false);
  const viewsPanelRef = useRef(null);

  useEffect(() => { return subscribeToCiclos(setCiclos); }, []);
  useEffect(() => { return subscribeToCicloViews(setSavedViews); }, []);
  useEffect(() => { return subscribeToWorkflowStatuses(setWorkflowStatuses); }, []);

  // Fecha painel de visões ao clicar fora
  useEffect(() => {
    if (!showViewsPanel) return;
    function handleClickOutside(e) {
      if (viewsPanelRef.current && !viewsPanelRef.current.contains(e.target)) {
        setShowViewsPanel(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showViewsPanel]);

  // Aplica visão principal automaticamente na primeira carga
  useEffect(() => {
    if (principalApplied.current) return;
    const principal = savedViews.find(v => v.isPrincipal);
    if (!principal) return;
    principalApplied.current = true;
    const f = deserializeFilters(principal.filters);
    if (!f) return;
    setSearch(f.search ?? '');
    setEscopoFilter(f.escopoFilter ?? new Set());
    setSquadFilter(f.squadFilter ?? new Set());
    setGrupoSolucionadorFilter(f.grupoSolucionadorFilter ?? new Set());
    setFilaFilter(f.filaFilter ?? new Set());
    setStatusFilter(f.statusFilter ?? new Set());
    setPrioridadeFilter(f.prioridadeFilter ?? new Set());
    setRespDevFilter(f.respDevFilter ?? new Set());
    setRespTesteFilter(f.respTesteFilter ?? new Set());
    setSistemasFilter(f.sistemasFilter ?? new Set());
    setNaturezaIniciativaFilter(f.naturezaIniciativaFilter ?? new Set());
    setIssuetypeFilter(f.issuetypeFilter ?? new Set());
    setDateField(f.dateField ?? 'none');
    setImpedimentoFilter(f.impedimentoFilter ?? false);
    setDemandaVulnerabFilter(f.demandaVulnerabFilter ?? false);
    setPctConclusaoFilter(f.pctConclusaoFilter ?? new Set());
    setPctTesteInternoFilter(f.pctTesteInternoFilter ?? new Set());
    setCreatedAtFrom(f.createdAtFrom ?? '');
    setCreatedAtTo(f.createdAtTo ?? '');
    setShowEstimativa(f.showEstimativa ?? false);
  }, [savedViews]);

  // Track how many escopos have finished loading for the progress indicator
  const [loadedEscopos, setLoadedEscopos] = useState(0);
  const totalEscopos = ESCOPOS_ALVO.length;

  useEffect(() => {
    let cancelled = false;
    // Accumulator for progressive rendering — shared across parallel fetches
    const accumulated = [];
    setLoadedEscopos(0);

    async function load() {
      setLoading(true);
      setLoadError(null);

      try {
        // Load stats in parallel with tickets
        const statsPromise = getDoc(doc(db, 'operacao_stats', 'summary'));

        // Progressive ticket loading: onBatch fires as each escopo completes
        await fetchTicketsForRoadmap({
          escopos: ESCOPOS_ALVO,
          onBatch: (batch, escopo) => {
            if (cancelled) return;
            accumulated.push(...batch);
            // Flush to state after each escopo — user sees results progressively
            const snapshot = [...accumulated];
            setTickets(snapshot);
            _cache.tickets = snapshot;
            setLoadedEscopos(prev => prev + 1);
            // Show content as soon as first escopo arrives
            setLoading(false);
          },
        });

        if (!cancelled) {
          if (accumulated.length === 0) {
            console.warn('[PlanejamentoCiclo] fetchTicketsForRoadmap retornou lista vazia');
          }
          // Ensure final state is consistent
          const final = [...accumulated];
          setTickets(final);
          _cache.tickets = final;
          setLoading(false);

          // Handle stats
          const statsSnap = await statsPromise;
          const statsData = statsSnap.exists() ? statsSnap.data() : null;
          if (statsData) {
            const rawTs = statsData?.lastSyncAt;
            if (rawTs) {
              let d = null;
              if (typeof rawTs.toDate === 'function') d = rawTs.toDate();
              else if (rawTs._seconds) d = new Date(Number(rawTs._seconds) * 1000);
              else if (rawTs.seconds) d = new Date(Number(rawTs.seconds) * 1000);
              else d = new Date(rawTs);
              if (d && !Number.isNaN(d.getTime())) {
                setLastSyncAt(d);
                _cache.lastSyncAt = d;
              }
            }
            const total = statsData?.totalTicketsExact ?? statsData?.totalTickets ?? null;
            if (total != null) {
              setTotalTickets(Number(total));
              _cache.totalTickets = Number(total);
            }
          }
        }
      } catch (e) {
        console.error('[PlanejamentoCiclo] erro ao carregar tickets:', e);
        if (!cancelled) {
          setLoadError(String(e?.message || e));
          setLoading(false);
        }
        _cache.tickets = null;
      }
    }
    load();
    return () => { cancelled = true; };
  }, [retryCount]);

  useEffect(() => {
    getDocs(query(collection(db, 'squads'), orderBy('createdAt', 'desc')))
      .then(snap => {
        const list = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(s => s.name)
          .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
        setSquads(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    getDocs(query(collection(db, 'systems'), orderBy('createdAt', 'asc')))
      .then(snap => setSystems(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    getDocs(query(collection(db, 'sistemas_alterados'), orderBy('createdAt', 'asc')))
      .then(snap => setSistemasAlterados(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'ticket_classificacoes'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(q, snap => {
      setTicketClassificacoesCatalog(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => {});
    return unsub;
  }, []);

  const resolveSquad = useCallback((t) => {
    if (t.squadPrincipal) return t.squadPrincipal;
    const fromGrupo = stripNumericPrefix(t.grupoSuporte);
    if (fromGrupo) return fromGrupo;
    if (t.squad) return t.squad;
    if (t.sistemasImpactados && systems.length && squads.length) {
      const sysNames = String(t.sistemasImpactados).split(',').map(s => s.trim()).filter(Boolean);
      const squadIds = [...new Set(
        sysNames
          .map(name => systems.find(s => s.name?.trim().toLowerCase() === name.toLowerCase())?.squadId)
          .filter(Boolean)
      )];
      const squadNames = squadIds
        .map(id => squads.find(sq => sq.id === id)?.name)
        .filter(Boolean);
      if (squadNames.length) return squadNames[0];
    }
    return null;
  }, [systems, squads]);

  const enrichedTickets = useMemo(() =>
    tickets.map(t => {
      const resolved = resolveSquad(t);
      return resolved ? { ...t, _resolvedSquad: resolved } : t;
    }),
    [tickets, resolveSquad]
  );

  // Fast lookup map: issueKey → ticket (full unfiltered set)
  const enrichedTicketsMap = useMemo(
    () => new Map(enrichedTickets.map(t => [t.issueKey || t.id, t])),
    [enrichedTickets]
  );

  // Status grouped by nivel from workflow_statuses registry
  const statusGroups = useMemo(() => {
    if (workflowStatuses.length === 0) return [];
    const nivelMap = new Map();
    workflowStatuses.forEach(ws => {
      const nivel = ws.nivel || '(Sem nível)';
      if (!nivelMap.has(nivel)) nivelMap.set(nivel, []);
      nivelMap.get(nivel).push(ws.nome);
    });
    return [...nivelMap.entries()].map(([label, options]) => ({ label, options: options.sort((a, b) => a.localeCompare(b, 'pt-BR')) }));
  }, [workflowStatuses]);

  // Flat list of all status names from registry (fallback: derive from tickets)
  const statusOptions = useMemo(() => {
    if (workflowStatuses.length > 0) {
      return workflowStatuses.map(ws => ws.nome).filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    }
    const s = new Set();
    enrichedTickets.forEach(t => { if (t.status) s.add(t.status); });
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [workflowStatuses, enrichedTickets]);

  // Apply default status filter on first load: all statuses except nivel CONCLUIDO
  useEffect(() => {
    if (statusFilterInitialized.current) return;
    if (workflowStatuses.length === 0) return;
    if (statusFilter.size > 0) { statusFilterInitialized.current = true; return; }
    const concluidoNomes = new Set(
      workflowStatuses
        .filter(ws => (ws.nivel || '').toUpperCase() === 'CONCLUIDO')
        .map(ws => ws.nome)
    );
    const defaultActive = new Set(
      workflowStatuses.map(ws => ws.nome).filter(nome => !concluidoNomes.has(nome))
    );
    if (defaultActive.size > 0) {
      setStatusFilter(defaultActive);
      statusFilterInitialized.current = true;
    }
  }, [workflowStatuses]);

  const squadOptions = useMemo(() => {
    return squads.map(s => s.name).filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [squads]);

  const prioridadeOptions = useMemo(
    () => PRIORIDADE_INTERNA_OPTIONS.map(p => p.value),
    []
  );

  const respDevOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.forEach(t => { if (t.responsavelDesenvolvimento) s.add(t.responsavelDesenvolvimento); });
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [enrichedTickets]);

  const grupoSolucionadorOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.forEach(t => {
      const v = stripNumericPrefix(t.grupoSuporte);
      if (v) s.add(v);
    });
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [enrichedTickets]);

  const respTesteOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.forEach(t => { if (t.responsavelTesteInterno) s.add(t.responsavelTesteInterno); });
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [enrichedTickets]);

  const sistemasOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.forEach(t => {
      const val = t.sistemasImpactados;
      if (!val) return;
      if (Array.isArray(val)) val.forEach(v => { if (v) s.add(v); });
      else if (typeof val === 'string') val.split(',').map(v => v.trim()).filter(Boolean).forEach(v => s.add(v));
    });
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [enrichedTickets]);

  const naturezaIniciativaOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.forEach(t => {
      const v = t.naturezaIniciativa || t.naturezaOperacao;
      if (v) s.add(v);
    });
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [enrichedTickets]);

  const issuetypeOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.forEach(t => {
      const v = t.issueType || t.issuetype;
      if (v) s.add(v);
    });
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [enrichedTickets]);

  const pctConclusaoOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.forEach(t => {
      if (t.percentualConclusao != null && t.percentualConclusao !== '') s.add(String(t.percentualConclusao));
    });
    return [...s].sort((a, b) => Number(a) - Number(b)).map(v => `${v}%`);
  }, [enrichedTickets]);

  const pctTesteInternoOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.forEach(t => {
      if (t.percentualConclusaoTesteInterno != null && t.percentualConclusaoTesteInterno !== '') s.add(String(t.percentualConclusaoTesteInterno));
    });
    return [...s].sort((a, b) => Number(a) - Number(b)).map(v => `${v}%`);
  }, [enrichedTickets]);

  // Classificação grouped by nivel from ticket_classificacoes
  const classificacaoGroups = useMemo(() => {
    const nivelMap = new Map();
    // Group "(Sem classificação)" separately
    ticketClassificacoesCatalog.forEach(c => {
      const nivel = c.nivel || '(Sem nível)';
      const nome = c.classificacao;
      if (!nome) return;
      if (!nivelMap.has(nivel)) nivelMap.set(nivel, new Set());
      nivelMap.get(nivel).add(nome);
    });
    const groups = [...nivelMap.entries()].map(([label, optSet]) => ({
      label,
      options: [...optSet].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    }));
    // Prepend "(Sem classificação)" as its own group
    return [{ label: '(Sem nível)', options: ['(Sem classificação)'] }, ...groups];
  }, [ticketClassificacoesCatalog]);

  const classificacaoOptions = useMemo(() => {
    const vals = [...new Set(ticketClassificacoesCatalog.map(c => c.classificacao).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return ['(Sem classificação)', ...vals];
  }, [ticketClassificacoesCatalog]);

  const pacoteOptions = useMemo(() => {
    const s = new Set();
    enrichedTickets.forEach(t => { if (t.pacote) s.add(t.pacote); });
    return ['(Sem pacote)', ...[...s].sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  }, [enrichedTickets]);

  const cicloOptions = useMemo(
    () => ciclos.map(c => c.nome).filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [ciclos]
  );

  const cicloKeysMap = useMemo(() => {
    const m = new Map();
    ciclos.forEach(c => { if (c.nome) m.set(c.nome, new Set(c.ticketKeys || [])); });
    return m;
  }, [ciclos]);

  // Dynamic fila→statuses map built from workflow_statuses registry
  const filaStatusMap = useMemo(() => {
    const map = {};
    workflowStatuses.forEach(ws => {
      const fila = ws.responsavel;
      if (!fila) return;
      if (!map[fila]) map[fila] = [];
      map[fila].push(ws.nome);
    });
    return map;
  }, [workflowStatuses]);

  // Fila options = unique responsavel values from workflow_statuses
  const filaOptions = useMemo(() => {
    const s = new Set(workflowStatuses.map(ws => ws.responsavel).filter(Boolean));
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [workflowStatuses]);

  const handleFilaFilterChange = useCallback((newFilaSelection) => {
    setFilaFilter(newFilaSelection);
    const newStatusSelection = new Set();
    newFilaSelection.forEach(fila => {
      const statusesForFila = filaStatusMap[fila] || [];
      statusesForFila.forEach(status => newStatusSelection.add(status));
    });
    setStatusFilter(newStatusSelection);
  }, [filaStatusMap]);

  const handleStatusFilterChange = useCallback((newStatusSelection) => {
    setStatusFilter(newStatusSelection);
    const filaSet = new Set();
    Object.entries(filaStatusMap).forEach(([fila, statuses]) => {
      const hasAllStatus = statuses.length > 0 && statuses.every(s => newStatusSelection.has(s));
      if (hasAllStatus) filaSet.add(fila);
    });
    setFilaFilter(filaSet);
  }, [filaStatusMap]);

  // Expands a filtered list upward: for every ticket in the list, also include
  // its ancestor chain so the hierarchy is always rendered correctly.
  const expandWithAncestors = useCallback((list) => {
    const result = new Map(list.map(t => [t.issueKey || t.id, t]));
    for (const ticket of list) {
      let parentKey = ticket.parentKey || ticket.parent?.key;
      while (parentKey && !result.has(parentKey)) {
        const parent = enrichedTicketsMap.get(parentKey);
        if (!parent) break;
        result.set(parentKey, parent);
        parentKey = parent.parentKey || parent.parent?.key;
      }
    }
    return [...result.values()];
  }, [enrichedTicketsMap]);

  const filteredTickets = useMemo(() => enrichedTickets.filter(t => {
    if (escopoFilter.size > 0 && !escopoFilter.has(t.escopo)) return false;
    if (squadFilter.size > 0 && !squadFilter.has(t._resolvedSquad || '')) return false;
    if (grupoSolucionadorFilter.size > 0 && !grupoSolucionadorFilter.has(stripNumericPrefix(t.grupoSuporte) || '')) return false;
    if (statusFilter.size > 0 && !statusFilter.has(t.status)) return false;
    if (prioridadeFilter.size > 0 && !prioridadeFilter.has(String(t.prioridadeInterna ?? ''))) return false;
    if (respDevFilter.size > 0 && !respDevFilter.has(t.responsavelDesenvolvimento || '')) return false;
    if (respTesteFilter.size > 0 && !respTesteFilter.has(t.responsavelTesteInterno || '')) return false;
    if (sistemasFilter.size > 0) {
      const val = t.sistemasImpactados;
      const vals = Array.isArray(val) ? val : (typeof val === 'string' ? val.split(',').map(v => v.trim()).filter(Boolean) : []);
      if (!vals.some(v => sistemasFilter.has(v))) return false;
    }
    if (naturezaIniciativaFilter.size > 0 && !naturezaIniciativaFilter.has(t.naturezaIniciativa || t.naturezaOperacao || '')) return false;
    if (issuetypeFilter.size > 0 && !issuetypeFilter.has(t.issueType || t.issuetype || '')) return false;
    if (pctConclusaoFilter.size > 0) {
      const v = t.percentualConclusao != null ? `${t.percentualConclusao}%` : '%';
      if (!pctConclusaoFilter.has(v)) return false;
    }
    if (pctTesteInternoFilter.size > 0) {
      const v = t.percentualConclusaoTesteInterno != null ? `${t.percentualConclusaoTesteInterno}%` : '%';
      if (!pctTesteInternoFilter.has(v)) return false;
    }
    if (createdAtFrom || createdAtTo) {
      const ts = t.createdAt ? new Date(t.createdAt).getTime() : null;
      if (!ts || isNaN(ts)) return false;
      if (createdAtFrom) {
        const from = new Date(createdAtFrom + 'T00:00:00').getTime();
        if (!isNaN(from) && ts < from) return false;
      }
      if (createdAtTo) {
        const to = new Date(createdAtTo + 'T23:59:59.999').getTime();
        if (!isNaN(to) && ts > to) return false;
      }
    }
    if (cicloFilter.size > 0) {
      const inAnyCiclo = [...cicloFilter].some(nome => {
        const keys = cicloKeysMap.get(nome);
        return keys && keys.has(t.issueKey || t.id);
      });
      if (!inAnyCiclo) return false;
    }
    if (classificacaoFilter.size > 0) {
      const semClass = classificacaoFilter.has('(Sem classificação)');
      const hasClass = t.classificacao && String(t.classificacao).trim();
      if (hasClass) {
        if (!classificacaoFilter.has(t.classificacao)) return false;
      } else {
        if (!semClass) return false;
      }
    }
    if (pacoteFilter.size > 0) {
      const hasPacote = t.pacote && String(t.pacote).trim();
      const semPacoteSel = pacoteFilter.has('(Sem pacote)');
      if (hasPacote) {
        if (!pacoteFilter.has(t.pacote)) return false;
      } else {
        if (!semPacoteSel) return false;
      }
    }
    if (impedimentoFilter && t.impedimento !== true) return false;
    if (demandaVulnerabFilter && t.demandaVulnerabilidade !== 'Sim') return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        (t.issueKey || '').toLowerCase().includes(q) ||
        (t.summary || '').toLowerCase().includes(q)
      );
    }
    return true;
  }), [enrichedTickets, escopoFilter, squadFilter, grupoSolucionadorFilter, statusFilter, prioridadeFilter, respDevFilter, respTesteFilter, sistemasFilter, naturezaIniciativaFilter, issuetypeFilter, pctConclusaoFilter, pctTesteInternoFilter, createdAtFrom, createdAtTo, impedimentoFilter, demandaVulnerabFilter, cicloFilter, cicloKeysMap, classificacaoFilter, pacoteFilter, search]);

  // Hierarchy-aware filtered set: includes ancestors of matching tickets
  const filteredTicketsHierarchy = useMemo(
    () => expandWithAncestors(filteredTickets),
    [filteredTickets, expandWithAncestors]
  );

  const allCicloKeys = useMemo(() => {
    const s = new Set();
    ciclos.forEach(c => (c.ticketKeys || []).forEach(k => s.add(k)));
    return s;
  }, [ciclos]);

  const backlogTickets = useMemo(
    () => filteredTicketsHierarchy.filter(t => !allCicloKeys.has(t.issueKey || t.id)),
    [filteredTicketsHierarchy, allCicloKeys]
  );

  const getCicloTickets = useCallback((ciclo) => {
    const keys = new Set(ciclo.ticketKeys || []);
    return filteredTicketsHierarchy.filter(t => keys.has(t.issueKey || t.id));
  }, [filteredTicketsHierarchy]);

  const trackCicloOnTicket = useCallback(async (ticketKey, cicloId) => {
    const ciclo = ciclos.find(c => c.id === cicloId);
    if (!ciclo) return;
    const t = tickets.find(x => (x.issueKey || x.id) === ticketKey);
    if (!t) return;
    const entry = { nome: ciclo.nome, data: new Date().toISOString().slice(0, 10) };
    try {
      await updateDoc(doc(db, TICKETS_GLOBAL, t.id), { ciclos: arrayUnion(entry) });
      setTickets(prev => prev.map(x =>
        x.id === t.id ? { ...x, ciclos: [...(Array.isArray(x.ciclos) ? x.ciclos : []), entry] } : x
      ));
    } catch (e) { console.error('trackCicloOnTicket:', e); }
  }, [ciclos, tickets]);

  const logCicloChange = useCallback(async (ticketKey, oldCicloName, newCicloName) => {
    const t = tickets.find(x => (x.issueKey || x.id) === ticketKey);
    if (!t) return;
    try {
      await addDoc(collection(db, TICKETS_GLOBAL, t.id, 'statusChangeLog'), {
        issueKey: t.issueKey || t.id,
        field: 'ciclo',
        fieldLabel: 'Ciclo',
        oldValue: oldCicloName ?? null,
        newValue: newCicloName ?? null,
        changedAt: serverTimestamp(),
        changedBy: auth.currentUser?.displayName || auth.currentUser?.email || auth.currentUser?.uid || 'unknown',
        source: 'user',
      });
    } catch (e) { console.error('logCicloChange:', e); }
  }, [tickets]);

  const handleMoveToCiclo = async (ticket, fromCicloId, destCicloId) => {
    const key = ticket.issueKey || ticket.id;
    const fromNome = fromCicloId ? (ciclos.find(c => c.id === fromCicloId)?.nome || 'Ciclo') : 'Backlog';
    const destNome = ciclos.find(c => c.id === destCicloId)?.nome || 'Ciclo';
    if (fromCicloId) await removeTicketFromCiclo(fromCicloId, key);
    await addTicketToCiclo(destCicloId, key, ciclos);
    await trackCicloOnTicket(key, destCicloId);
    await logCicloChange(key, fromNome, destNome);
  };

  const handleMoveToBacklog = async (ticket, cicloId) => {
    const key = ticket.issueKey || ticket.id;
    const fromNome = ciclos.find(c => c.id === cicloId)?.nome || 'Ciclo';
    await removeTicketFromCiclo(cicloId, key);
    await logCicloChange(key, fromNome, 'Backlog');
  };

  const handleMoveFromBacklog = async (ticketKey, cicloId) => {
    const destNome = ciclos.find(c => c.id === cicloId)?.nome || 'Ciclo';
    await addTicketToCiclo(cicloId, ticketKey, ciclos);
    await trackCicloOnTicket(ticketKey, cicloId);
    await logCicloChange(ticketKey, 'Backlog', destNome);
  };

  const handleCreateCiclo = async () => {
    if (!newNome.trim()) return;
    setCreating(true);
    try {
      await createCiclo({
        nome: newNome.trim(),
        dataInicio: newInicio || null,
        dataFim: newFim || null,
        status: 'planejamento',
        ticketKeys: [],
      });
      setNewNome(''); setNewInicio(''); setNewFim(''); setShowNewCiclo(false);
    } finally { setCreating(false); }
  };

  // ── Detail-on-demand: when opening modal, enrich slim ticket with full data ──
  const handleTicketClick = useCallback(async (ticket) => {
    // Show modal immediately with slim data for instant feedback
    setSelectedTicket(ticket);
    // If slim, fetch full data in background and update modal
    if (ticket._slim) {
      try {
        const full = await fetchTicketById(ticket.issueKey || ticket.id);
        if (full) {
          setSelectedTicket(prev =>
            prev && (prev.issueKey === ticket.issueKey || prev.id === ticket.id)
              ? { ...full, _slim: false }
              : prev
          );
          // Also update in-memory cache so subsequent opens are instant
          setTickets(prev => {
            const updated = prev.map(t =>
              (t.issueKey || t.id) === (ticket.issueKey || ticket.id)
                ? { ...full, _slim: false }
                : t
            );
            _cache.tickets = updated;
            return updated;
          });
        }
      } catch (e) {
        console.warn('[PlanejamentoCiclo] enrich slim ticket failed:', e);
      }
    }
  }, []);

const handleSaveField = useCallback(async (issueKey, field, value) => {
    // Atualiza selectedTicket imediatamente para exibição correta ao reabrir
    setSelectedTicket(prev =>
      prev && (prev.issueKey === issueKey || prev.id === issueKey)
        ? { ...prev, [field]: value }
        : prev
    );
    const t = tickets.find(x => (x.issueKey || x.id) === issueKey);
    if (!t) return;
    try {
      const oldValue = t[field] ?? null;
      const newValue = value ?? null;
      await updateDoc(doc(db, TICKETS_GLOBAL, t.id), { [field]: value });
      if (DATE_FIELDS_TO_LOG.has(field) && oldValue !== newValue) {
        await addDoc(collection(db, TICKETS_GLOBAL, t.id, 'replanningLog'), {
          issueKey: t.issueKey || t.id,
          field,
          fieldLabel: DATE_FIELD_LABELS[field] || field,
          oldValue,
          newValue,
          changedAt: serverTimestamp(),
          changedBy: auth.currentUser?.displayName || auth.currentUser?.email || auth.currentUser?.uid || 'unknown',
        });
      }
      if (STATUS_FIELDS_TO_LOG.has(field)) {
        const serializeForLog = (v) => {
          if (v == null) return null;
          if (Array.isArray(v)) return v.map(x => (x?.nome || x?.name || String(x))).join(', ') || null;
          return v;
        };
        const logOld = serializeForLog(oldValue);
        const logNew = serializeForLog(newValue);
        if (logOld !== logNew) {
          await addDoc(collection(db, TICKETS_GLOBAL, t.id, 'statusChangeLog'), {
            issueKey: t.issueKey || t.id,
            field,
            fieldLabel: STATUS_FIELD_LABELS[field] || field,
            oldValue: logOld,
            newValue: logNew,
            changedAt: serverTimestamp(),
            changedBy: auth.currentUser?.displayName || auth.currentUser?.email || auth.currentUser?.uid || 'unknown',
            source: 'user',
          });
        }
      }
      setTickets(prev => {
        const updated = prev.map(x => x.id === t.id ? { ...x, [field]: value } : x);
        _cache.tickets = updated; // Keep cache in sync so classificacao filter works
        return updated;
      });
      setSelectedTicket(prev => prev ? { ...prev, [field]: value } : prev);
    } catch (e) { console.error(e); }
  }, [tickets]);

  const applyView = useCallback((view) => {
    const f = deserializeFilters(view.filters);
    if (!f) return;
    setSearch(f.search ?? '');
    setEscopoFilter(f.escopoFilter ?? new Set());
    setSquadFilter(f.squadFilter ?? new Set());
    setGrupoSolucionadorFilter(f.grupoSolucionadorFilter ?? new Set());
    setFilaFilter(f.filaFilter ?? new Set());
    setStatusFilter(f.statusFilter ?? new Set());
    setPrioridadeFilter(f.prioridadeFilter ?? new Set());
    setRespDevFilter(f.respDevFilter ?? new Set());
    setRespTesteFilter(f.respTesteFilter ?? new Set());
    setSistemasFilter(f.sistemasFilter ?? new Set());
    setNaturezaIniciativaFilter(f.naturezaIniciativaFilter ?? new Set());
    setIssuetypeFilter(f.issuetypeFilter ?? new Set());
    setPctConclusaoFilter(f.pctConclusaoFilter ?? new Set());
    setPctTesteInternoFilter(f.pctTesteInternoFilter ?? new Set());
    setCicloFilter(f.cicloFilter ?? new Set());
    setDateField(f.dateField ?? 'none');
    setImpedimentoFilter(f.impedimentoFilter ?? false);
    setDemandaVulnerabFilter(f.demandaVulnerabFilter ?? false);
    setShowEstimativa(f.showEstimativa ?? false);
    setCreatedAtFrom(f.createdAtFrom ?? '');
    setCreatedAtTo(f.createdAtTo ?? '');
    setActiveViewId(view.id);
    setActiveViewName(view.name);
    setShowViewsPanel(false);
  }, []);

  const handleUpdateView = useCallback(async () => {
    if (!activeViewId) return;
    setSavingView(true);
    try {
      await updateCicloView(activeViewId, {
        search, escopoFilter, squadFilter, grupoSolucionadorFilter,
        filaFilter, statusFilter, prioridadeFilter, respDevFilter,
        respTesteFilter, sistemasFilter, naturezaIniciativaFilter, issuetypeFilter,
        pctConclusaoFilter, pctTesteInternoFilter, cicloFilter,
        dateField, impedimentoFilter, demandaVulnerabFilter, showEstimativa,
        createdAtFrom, createdAtTo,
      });
      setShowViewsPanel(false);
    } catch (e) {
      console.error(e);
    } finally {
      setSavingView(false);
    }
  }, [activeViewId, search, escopoFilter, squadFilter, grupoSolucionadorFilter,
      filaFilter, statusFilter, prioridadeFilter, respDevFilter,
      respTesteFilter, sistemasFilter, naturezaIniciativaFilter, issuetypeFilter,
      pctConclusaoFilter, pctTesteInternoFilter, cicloFilter,
      dateField, impedimentoFilter, demandaVulnerabFilter, showEstimativa,
      createdAtFrom, createdAtTo]);

  const handleSaveView = useCallback(async () => {
    if (!newViewName.trim()) return;
    setSavingView(true);
    try {
      await saveCicloView(
        newViewName.trim(),
        {
          search, escopoFilter, squadFilter, grupoSolucionadorFilter,
          filaFilter, statusFilter, prioridadeFilter, respDevFilter,
          respTesteFilter, sistemasFilter, naturezaIniciativaFilter, issuetypeFilter,
          pctConclusaoFilter, pctTesteInternoFilter, cicloFilter,
          dateField, impedimentoFilter, demandaVulnerabFilter, showEstimativa,
          createdAtFrom, createdAtTo,
        },
        newViewIsPrincipal,
      );
      setNewViewName('');
      setNewViewIsPrincipal(false);
    } finally {
      setSavingView(false);
    }
  }, [
    newViewName, newViewIsPrincipal,
    search, escopoFilter, squadFilter, grupoSolucionadorFilter,
    filaFilter, statusFilter, prioridadeFilter, respDevFilter,
    respTesteFilter, sistemasFilter, naturezaIniciativaFilter, issuetypeFilter,
    pctConclusaoFilter, pctTesteInternoFilter, cicloFilter,
    dateField, impedimentoFilter, demandaVulnerabFilter, showEstimativa,
    createdAtFrom, createdAtTo,
  ]);

  const activeFilters = [escopoFilter, squadFilter, grupoSolucionadorFilter, filaFilter, statusFilter, prioridadeFilter, respDevFilter, respTesteFilter, sistemasFilter, naturezaIniciativaFilter, issuetypeFilter, pctConclusaoFilter, pctTesteInternoFilter, cicloFilter, classificacaoFilter, pacoteFilter]
    .filter(s => s.size > 0).length + (search ? 1 : 0) + (impedimentoFilter ? 1 : 0) + (demandaVulnerabFilter ? 1 : 0) + (createdAtFrom || createdAtTo ? 1 : 0);

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto' }}>

      {/* ── Page header ─────────────────────────────────────────────── */}
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: '0 0 14px 0', fontSize: 22, fontWeight: 700 }}>Planejamento de Ciclos</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {lastSyncAt && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 8, background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.2)' }}>
              <Clock size={13} color="#38bdf8" />
              <span style={{ fontSize: 12, color: 'var(--gray-10)' }}>
                Última carga:{' '}
                <strong style={{ color: 'var(--gray-12)' }}>
                  {lastSyncAt instanceof Date && !Number.isNaN(lastSyncAt.getTime())
                    ? lastSyncAt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
                    : '—'}
                </strong>
                {totalTickets != null && (
                  <span style={{ color: 'var(--gray-9)', fontWeight: 400 }}>
                    {' · '}{totalTickets.toLocaleString('pt-BR')} tickets
                  </span>
                )}
              </span>
            </div>
          )}
          {/* ── Visões Salvas ── */}
          <div ref={viewsPanelRef} style={{ position: 'relative' }}>
            <button
              onClick={() => setShowViewsPanel(v => !v)}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                background: showViewsPanel ? 'rgba(99,102,241,0.15)' : 'var(--gray-3)',
                color: showViewsPanel ? '#a5b4fc' : 'var(--gray-10)',
                border: `1px solid ${showViewsPanel ? 'rgba(99,102,241,0.5)' : 'var(--gray-5)'}`,
                borderRadius: 8, padding: '8px 14px',
                fontSize: 13, fontWeight: 600, cursor: 'pointer',
              }}
            >
              <Save size={15} />
              Visões Salvas{savedViews.length > 0 ? ` (${savedViews.length})` : ''}
            </button>

            {showViewsPanel && (
              <div style={{
                position: 'absolute', top: 'calc(100% + 8px)', right: 0,
                width: 340, zIndex: 300,
                background: 'var(--color-panel-solid)',
                border: '1px solid var(--gray-5)',
                borderRadius: 12,
                boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
                padding: '16px',
              }}>
                {/* Salvar visão */}
                <p style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>
                  Salvar visão atual
                </p>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    value={newViewName}
                    onChange={e => setNewViewName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleSaveView(); }}
                    placeholder="Nome da visão..."
                    style={{
                      flex: 1, fontSize: 13, background: 'var(--gray-2)',
                      border: '1px solid var(--indigo-7)', borderRadius: 8,
                      padding: '7px 12px', color: 'var(--gray-12)', outline: 'none',
                    }}
                  />
                  <button
                    onClick={handleSaveView}
                    disabled={savingView || !newViewName.trim()}
                    style={{
                      padding: '7px 14px', background: 'var(--gray-4)',
                      color: 'var(--gray-11)', border: '1px solid var(--gray-5)',
                      borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                      opacity: (!newViewName.trim() || savingView) ? 0.5 : 1,
                    }}
                  >
                    {savingView ? '…' : 'Salvar'}
                  </button>
                </div>
                <label style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  fontSize: 12, color: 'var(--gray-10)', cursor: 'pointer',
                  marginBottom: savedViews.length > 0 ? 14 : 0,
                }}>
                  <input
                    type="checkbox"
                    checked={newViewIsPrincipal}
                    onChange={e => setNewViewIsPrincipal(e.target.checked)}
                    style={{ accentColor: 'var(--indigo-9)', width: 13, height: 13 }}
                  />
                  Definir como visão principal (carrega ao abrir)
                </label>

                {savedViews.length > 0 && (
                  <>
                    <div style={{ borderTop: '1px solid var(--gray-5)', margin: '14px 0 10px' }} />
                    {activeViewId && (
                      <div style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 8, background: 'rgba(99,102,241,0.07)', border: '1px solid rgba(99,102,241,0.25)' }}>
                        <div style={{ fontSize: 11, color: 'var(--gray-10)', marginBottom: 7 }}>
                          Visão ativa: <strong style={{ color: 'var(--indigo-11)' }}>{activeViewName}</strong>
                        </div>
                        <button
                          onClick={handleUpdateView}
                          disabled={savingView}
                          style={{
                            width: '100%', padding: '6px 12px', borderRadius: 7,
                            border: '1px solid rgba(99,102,241,0.5)', background: 'rgba(99,102,241,0.15)',
                            color: 'var(--indigo-11)', fontSize: 12, fontWeight: 600,
                            cursor: savingView ? 'wait' : 'pointer', opacity: savingView ? 0.6 : 1,
                          }}
                        >
                          {savingView ? 'Salvando…' : '💾 Salvar alterações na visão atual'}
                        </button>
                      </div>
                    )}
                    <p style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>
                      Carregar visão
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                      {savedViews.map(view => (
                        <div
                          key={view.id}
                          onClick={() => applyView(view)}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 8,
                            padding: '8px 10px', borderRadius: 8, cursor: 'pointer',
                            background: 'var(--gray-3)', border: '1px solid var(--gray-5)',
                          }}
                        >
                          <input
                            type="checkbox"
                            readOnly
                            checked={activeViewId === view.id}
                            onClick={e => { e.stopPropagation(); applyView(view); }}
                            style={{ accentColor: 'var(--indigo-9)', width: 13, height: 13, flexShrink: 0 }}
                          />
                          <span style={{ flex: 1, fontSize: 13, color: 'var(--gray-12)', fontWeight: 500 }}>
                            {view.name}
                          </span>
                          {view.isPrincipal && (
                            <span style={{
                              fontSize: 10, fontWeight: 700, padding: '2px 7px',
                              borderRadius: 8, background: 'var(--indigo-9)', color: '#fff',
                            }}>
                              principal
                            </span>
                          )}
                          <button
                            onClick={e => { e.stopPropagation(); deleteCicloView(view.id); }}
                            title="Excluir visão"
                            style={{
                              background: 'none', border: 'none', cursor: 'pointer',
                              padding: 4, color: 'var(--red-9)',
                              display: 'flex', alignItems: 'center', flexShrink: 0,
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            onClick={() => {
              const filename = `tickets_planejamento_${new Date().toISOString().slice(0, 10)}.xlsx`;
              exportTicketsToXlsx(filteredTicketsHierarchy, filename);
            }}
            title="Exportar tickets filtrados em XLSX"
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              background: 'var(--gray-3)', color: 'var(--gray-10)',
              border: '1px solid var(--gray-5)', borderRadius: 8, padding: '8px 14px',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
            }}
          >
            <Download size={15} /> Exportar XLSX
          </button>
          <label style={{ display:'flex', alignItems:'center', gap:5, fontSize:12, color:'var(--gray-10)', cursor:'pointer', userSelect:'none', padding:'6px 10px', border:'1px solid var(--gray-5)', borderRadius:8, background:'var(--gray-3)' }}>
            <input type="checkbox" checked={includeObservacaoExport} onChange={e=>setIncludeObservacaoExport(e.target.checked)} style={{ accentColor:'var(--indigo-9)', width:12, height:12 }} />
            Obs. no PDF
          </label>
          <label style={{ display:'flex', alignItems:'center', gap:5, fontSize:12, color:'var(--gray-10)', cursor:'pointer', userSelect:'none', padding:'6px 10px', border:'1px solid var(--gray-5)', borderRadius:8, background:'var(--gray-3)' }}>
            <input type="checkbox" checked={includePlanoTesteExport} onChange={e=>setIncludePlanoTesteExport(e.target.checked)} style={{ accentColor:'var(--indigo-9)', width:12, height:12 }} />
            Plano de Teste no PDF
          </label>
          <label style={{ display:'flex', alignItems:'center', gap:5, fontSize:12, color:'var(--gray-10)', cursor:'pointer', userSelect:'none', padding:'6px 10px', border:'1px solid var(--gray-5)', borderRadius:8, background:'var(--gray-3)' }}>
            <input type="checkbox" checked={includeReleaseExport} onChange={e=>setIncludeReleaseExport(e.target.checked)} style={{ accentColor:'var(--indigo-9)', width:12, height:12 }} />
            Gestão de Release no PDF
          </label>
          <label style={{ display:'flex', alignItems:'center', gap:5, fontSize:12, color: includeCABExport ? 'var(--indigo-11)' : 'var(--gray-10)', cursor:'pointer', userSelect:'none', padding:'6px 10px', border: includeCABExport ? '1px solid var(--indigo-6)' : '1px solid var(--gray-5)', borderRadius:8, background: includeCABExport ? 'rgba(99,102,241,0.08)' : 'var(--gray-3)' }}>
            <input type="checkbox" checked={includeCABExport} onChange={e=>setIncludeCABExport(e.target.checked)} style={{ accentColor:'var(--indigo-9)', width:12, height:12 }} />
            Controle CAB no PDF
          </label>
          <button
            title="Exportar PDF A4 paisagem da lista de tickets"
            onClick={async () => {
              await exportCicloPdf({
                ciclos,
                getCicloTickets,
                filteredTickets,
                backlogTickets,
                activeTab,
                escopoFilter,
              includeObservacao: includeObservacaoExport,
              includePlanoTeste: includePlanoTesteExport,
              includeRelease: includeReleaseExport || includeCABExport,
              includeCAB: includeCABExport,
              sistemasList: sistemasAlterados,
              });
            }}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
              fontSize: 13, fontWeight: 600,
              background: 'rgba(239,68,68,0.12)',
              color: '#f87171',
              border: '1px solid rgba(239,68,68,0.35)',
              transition: 'background 0.15s, border-color 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.22)'; e.currentTarget.style.borderColor = 'rgba(239,68,68,0.6)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.12)'; e.currentTarget.style.borderColor = 'rgba(239,68,68,0.35)'; }}
          >
            <FileText size={15} /> Exportar PDF
          </button>
          <button
            title="Exportar PDF de Gestão de Problemas (filtra PROBLEMAS automaticamente)"
            onClick={async () => {
              await exportProblemsPdf({ filteredTickets, allTickets: enrichedTickets, activeTab, escopoFilter });
            }}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
              fontSize: 13, fontWeight: 600,
              background: 'rgba(220,38,38,0.12)',
              color: '#dc2626',
              border: '1px solid rgba(220,38,38,0.35)',
              transition: 'background 0.15s, border-color 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(220,38,38,0.22)'; e.currentTarget.style.borderColor = 'rgba(220,38,38,0.6)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(220,38,38,0.12)'; e.currentTarget.style.borderColor = 'rgba(220,38,38,0.35)'; }}
          >
            <FileText size={15} /> Problemas PDF
          </button>
          <button
            onClick={() => setShowWorkflowModal(true)}
            title="Ver workflow de demandas"
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              background: 'var(--gray-3)', color: 'var(--gray-10)',
              border: '1px solid var(--gray-5)', borderRadius: 8, padding: '8px 14px',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
            }}
          >
            <HelpCircle size={15} /> Workflow
          </button>
          <button
            onClick={() => setShowNewCiclo(v => !v)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              background: 'var(--indigo-9)', color: '#fff',
              border: 'none', borderRadius: 8, padding: '8px 16px',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
            }}
          >
            <Plus size={15} /> Novo Ciclo
          </button>
        </div>
      </div>

      {/* ── Search bar ──────────────────────────────────────────────── */}
      <div style={{ marginBottom: 12 }}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="🔍  Buscar por chave ou título…"
          style={{
            width: '100%', boxSizing: 'border-box',
            fontSize: 13, background: 'var(--gray-2)',
            border: '1px solid var(--gray-5)', borderRadius: 8,
            padding: '8px 14px', color: 'var(--gray-12)',
            outline: 'none',
          }}
        />
      </div>

      {/* ── New ciclo form ───────────────────────────────────────────── */}
      {showNewCiclo && (
        <div style={{
          background: 'var(--gray-2)', border: '1px solid var(--gray-5)',
          borderRadius: 10, padding: 16, marginBottom: 16,
          display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label style={{ fontSize: 11, color: 'var(--gray-10)' }}>NOME</label>
            <input
              style={{ ...sel, maxWidth: 260, padding: '5px 10px' }}
              placeholder="Nome do ciclo"
              value={newNome}
              onChange={e => setNewNome(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label style={{ fontSize: 11, color: 'var(--gray-10)' }}>INÍCIO</label>
            <input type="date" style={{ ...sel, padding: '5px 10px' }} value={newInicio} onChange={e => setNewInicio(e.target.value)} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label style={{ fontSize: 11, color: 'var(--gray-10)' }}>FIM</label>
            <input type="date" style={{ ...sel, padding: '5px 10px' }} value={newFim} onChange={e => setNewFim(e.target.value)} />
          </div>
          <button
            onClick={handleCreateCiclo}
            disabled={creating || !newNome.trim()}
            style={{ padding: '6px 16px', background: 'var(--indigo-9)', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
          >
            {creating ? 'Criando…' : 'Criar'}
          </button>
          <button onClick={() => setShowNewCiclo(false)} style={{ padding: '6px 12px', background: 'var(--gray-4)', color: 'var(--gray-11)', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}>
            Cancelar
          </button>
        </div>
      )}

      {/* ── Global filter bar ────────────────────────────────────────── */}
      <div style={{
        background: 'var(--gray-2)', border: '1px solid var(--gray-5)',
        borderRadius: 10, marginBottom: 18,
      }}>

        {/* Filter header toggle */}
        <div
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '8px 14px',
            borderBottom: filtersCollapsed ? 'none' : '1px solid var(--gray-5)',
            cursor: 'pointer', userSelect: 'none',
            borderRadius: filtersCollapsed ? 10 : '10px 10px 0 0',
          }}
          onClick={() => {
            const next = !filtersCollapsed;
            setFiltersCollapsed(next);
            localStorage.setItem('ciclo_filtersCollapsed', String(next));
          }}
        >
          <Filter size={13} color="var(--gray-9)" />
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-10)', letterSpacing: '0.05em' }}>FILTROS</span>
          {activeFilters > 0 && (
            <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 10, background: 'var(--indigo-9)', color: '#fff' }}>
              {activeFilters} ativo{activeFilters !== 1 ? 's' : ''}
            </span>
          )}
          <span style={{ marginLeft: 'auto', color: 'var(--gray-9)', display: 'flex' }}>
            {filtersCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </span>
        </div>

        {/* Row 1: squad tags + escopo tags */}
        {!filtersCollapsed && (
        <>
        <div style={{
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8,
          padding: '10px 14px',
          borderBottom: '1px solid var(--gray-5)',
        }}>
          {/* Squad tags — left */}
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--gray-10)', flexShrink: 0, marginRight: 4 }}>
            <Filter size={13} />
            SQUAD
          </span>
          {squadOptions.map(sq => {
            const active = squadFilter.has(sq);
            return (
              <button key={sq} type="button"
                onClick={() => { const next = new Set(squadFilter); active ? next.delete(sq) : next.add(sq); setSquadFilter(next); }}
                style={{
                  fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 10,
                  cursor: 'pointer', userSelect: 'none',
                  border: active ? '1px solid rgba(99,102,241,0.7)' : '1px solid var(--gray-5)',
                  background: active ? 'rgba(99,102,241,0.2)' : 'var(--gray-3)',
                  color: active ? '#a5b4fc' : 'var(--gray-10)',
                  transition: 'all 0.12s',
                }}
              >{sq}</button>
            );
          })}

          {/* Divider */}
          <span style={{ width: 1, height: 20, background: 'var(--gray-5)', flexShrink: 0, margin: '0 4px' }} />

          {/* Escopo tags — right */}
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-10)', flexShrink: 0 }}>ESCOPO</span>
          {ESCOPOS_ALVO.map(esc => {
            const active = escopoFilter.has(esc);
            return (
              <button key={esc} type="button"
                onClick={() => { const next = new Set(escopoFilter); active ? next.delete(esc) : next.add(esc); setEscopoFilter(next); }}
                style={{
                  fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 10,
                  cursor: 'pointer', userSelect: 'none',
                  border: active ? '1px solid rgba(52,211,153,0.7)' : '1px solid var(--gray-5)',
                  background: active ? 'rgba(52,211,153,0.15)' : 'var(--gray-3)',
                  color: active ? '#6ee7b7' : 'var(--gray-10)',
                  transition: 'all 0.12s',
                }}
              >{esc}</button>
            );
          })}

          {/* Active badge + clear */}
          {activeFilters > 0 && (
            <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 10, background: 'var(--indigo-9)', color: '#fff', marginLeft: 4 }}>
              {activeFilters}
            </span>
          )}
          {activeFilters > 0 && (
            <button
              onClick={() => { setEscopoFilter(new Set()); setSquadFilter(new Set()); setGrupoSolucionadorFilter(new Set()); setFilaFilter(new Set()); setStatusFilter(new Set()); setPrioridadeFilter(new Set()); setRespDevFilter(new Set()); setRespTesteFilter(new Set()); setSistemasFilter(new Set()); setNaturezaIniciativaFilter(new Set()); setIssuetypeFilter(new Set()); setPctConclusaoFilter(new Set()); setPctTesteInternoFilter(new Set()); setCicloFilter(new Set()); setClassificacaoFilter(new Set()); setPacoteFilter(new Set()); setCreatedAtFrom(''); setCreatedAtTo(''); setImpedimentoFilter(false); setDemandaVulnerabFilter(false); setSearch(''); }}
              style={{ fontSize: 11, padding: '3px 10px', background: 'none', border: '1px solid var(--gray-5)', borderRadius: 6, cursor: 'pointer', color: 'var(--gray-10)', marginLeft: 'auto' }}
            >
              Limpar filtros
            </button>
          )}
        </div>

        {/* Row 2: main dropdowns */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid var(--gray-5)' }}>
          <MultiSelectFilter options={grupoSolucionadorOptions} selected={grupoSolucionadorFilter} onChange={setGrupoSolucionadorFilter} placeholder="Grupo solucionador" maxWidth={190} />
          <MultiSelectFilter options={filaOptions} selected={filaFilter} onChange={handleFilaFilterChange} placeholder="Todas as filas" maxWidth={150} />
          <GroupedMultiSelectFilter groups={statusGroups} selected={statusFilter} onChange={handleStatusFilterChange} placeholder="Todos os status" maxWidth={210} />
          <MultiSelectFilter options={prioridadeOptions} selected={prioridadeFilter} onChange={setPrioridadeFilter} placeholder="Todas as prioridades" maxWidth={180} />
          <MultiSelectFilter options={sistemasOptions} selected={sistemasFilter} onChange={setSistemasFilter} placeholder="Sistemas impactados" maxWidth={190} />
          <MultiSelectFilter options={naturezaIniciativaOptions} selected={naturezaIniciativaFilter} onChange={setNaturezaIniciativaFilter} placeholder="Natureza Iniciativa" maxWidth={180} />
          <MultiSelectFilter options={issuetypeOptions} selected={issuetypeFilter} onChange={setIssuetypeFilter} placeholder="Issue Type" maxWidth={160} />
          <MultiSelectFilter options={pctConclusaoOptions} selected={pctConclusaoFilter} onChange={setPctConclusaoFilter} placeholder="% Conclusão" maxWidth={140} />
          <MultiSelectFilter options={pctTesteInternoOptions} selected={pctTesteInternoFilter} onChange={setPctTesteInternoFilter} placeholder="% Conclusão Teste" maxWidth={160} />
          <MultiSelectFilter options={cicloOptions} selected={cicloFilter} onChange={setCicloFilter} placeholder="Ciclo" maxWidth={160} />
          <GroupedMultiSelectFilter groups={classificacaoGroups} selected={classificacaoFilter} onChange={setClassificacaoFilter} placeholder="Classificação" maxWidth={180} />
          <MultiSelectFilter options={pacoteOptions} selected={pacoteFilter} onChange={setPacoteFilter} placeholder="Pacote (Release)" maxWidth={180} />
          {/* Data de Criação — range */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
            <span style={{ fontSize: 11, color: 'var(--gray-10)', whiteSpace: 'nowrap' }}>Criado:</span>
            <input type="date" value={createdAtFrom} onChange={e => setCreatedAtFrom(e.target.value)}
              style={{ fontSize: 11, background: 'var(--gray-2)', border: `1px solid ${createdAtFrom ? 'var(--indigo-7)' : 'var(--gray-5)'}`, borderRadius: 6, padding: '3px 8px', color: 'var(--gray-12)', maxWidth: 130 }} />
            <span style={{ fontSize: 11, color: 'var(--gray-9)' }}>→</span>
            <input type="date" value={createdAtTo} onChange={e => setCreatedAtTo(e.target.value)}
              style={{ fontSize: 11, background: 'var(--gray-2)', border: `1px solid ${createdAtTo ? 'var(--indigo-7)' : 'var(--gray-5)'}`, borderRadius: 6, padding: '3px 8px', color: 'var(--gray-12)', maxWidth: 130 }} />
            {(createdAtFrom || createdAtTo) && (
              <button onClick={() => { setCreatedAtFrom(''); setCreatedAtTo(''); }} style={{ fontSize: 10, padding: '2px 6px', background: 'none', border: '1px solid var(--gray-5)', borderRadius: 4, cursor: 'pointer', color: 'var(--gray-9)' }}>✕</button>
            )}
          </div>
        </div>

        </>
        )}

        {/* Row 3: grouped boxes */}
        {!filtersCollapsed && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'stretch', padding: '10px 14px' }}>

          {/* Box: Responsáveis */}
          <div style={{
            display: 'flex', flexWrap: 'nowrap', gap: 8, alignItems: 'center',
            border: '1px solid var(--gray-5)', borderRadius: 8,
            padding: '6px 12px', background: 'var(--gray-3)',
            flex: '1 1 auto',
          }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', letterSpacing: '0.06em', flexShrink: 0, marginRight: 4 }}>RESPONSÁVEIS</span>
            <MultiSelectFilter options={respDevOptions} selected={respDevFilter} onChange={setRespDevFilter} placeholder="Resp. Desenvolvimento" maxWidth={210} />
            <MultiSelectFilter options={respTesteOptions} selected={respTesteFilter} onChange={setRespTesteFilter} placeholder="Resp. Teste Interno" maxWidth={200} />

            {/* Divider */}
            <span style={{ width: 1, height: 20, background: 'var(--gray-5)', flexShrink: 0, margin: '0 4px' }} />

            <label style={{
              display: 'flex', alignItems: 'center', gap: 5,
              fontSize: 12, color: impedimentoFilter ? '#fbbf24' : 'var(--gray-10)',
              cursor: 'pointer', userSelect: 'none', flexShrink: 0,
              padding: '3px 8px',
              border: `1px solid ${impedimentoFilter ? '#ca8a04' : 'var(--gray-5)'}`,
              borderRadius: 6,
              background: impedimentoFilter ? 'rgba(251,191,36,0.1)' : 'transparent',
            }}>
              <input type="checkbox" checked={impedimentoFilter} onChange={e => setImpedimentoFilter(e.target.checked)} style={{ accentColor: '#eab308', width: 12, height: 12 }} />
              🚧 Impedidos
            </label>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 5,
              fontSize: 12, color: demandaVulnerabFilter ? '#f87171' : 'var(--gray-10)',
              cursor: 'pointer', userSelect: 'none', flexShrink: 0,
              padding: '3px 8px',
              border: `1px solid ${demandaVulnerabFilter ? 'rgba(239,68,68,0.6)' : 'var(--gray-5)'}`,
              borderRadius: 6,
              background: demandaVulnerabFilter ? 'rgba(239,68,68,0.1)' : 'transparent',
            }}>
              <input type="checkbox" checked={demandaVulnerabFilter} onChange={e => setDemandaVulnerabFilter(e.target.checked)} style={{ accentColor: '#ef4444', width: 12, height: 12 }} />
              🔒 Vulnerabilidade
            </label>
          </div>

          {/* Box: Exibição */}
          <div style={{
            display: 'flex', flexWrap: 'nowrap', gap: 8, alignItems: 'center',
            border: '1px solid var(--gray-5)', borderRadius: 8,
            padding: '6px 12px', background: 'var(--gray-3)',
            flexShrink: 0,
          }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-9)', letterSpacing: '0.06em', flexShrink: 0, marginRight: 4 }}>EXIBIÇÃO</span>
            <select value={dateField} onChange={e => setDateField(e.target.value)} style={{ ...sel, maxWidth: 180 }}>
              {DATE_FIELD_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 5,
              fontSize: 12, color: showEstimativa ? 'var(--indigo-11)' : 'var(--gray-10)',
              cursor: 'pointer', userSelect: 'none',
              padding: '3px 8px',
              border: `1px solid ${showEstimativa ? 'var(--indigo-8)' : 'var(--gray-5)'}`,
              borderRadius: 6,
              background: showEstimativa ? 'rgba(99,102,241,0.08)' : 'transparent',
            }}>
              <input
                type="checkbox"
                checked={showEstimativa}
                onChange={e => {
                  setShowEstimativa(e.target.checked);
                  localStorage.setItem('ciclo_showEstimativa', String(e.target.checked));
                }}
                style={{ accentColor: 'var(--indigo-9)', width: 12, height: 12 }}
              />
              ⏱ Est. Interna
            </label>
          </div>
        </div>
        )}
      </div>

      {/* ── Tab switcher ────────────────────────────────────────────── */}
      {!loading && (
        <div style={{ display: 'flex', gap: 0, borderBottom: '2px solid var(--gray-4)', marginBottom: 18, alignItems: 'center' }}>
          {[{ key: 'ciclos', label: 'CICLOS' }, { key: 'workflow', label: 'WORKFLOW' }, { key: 'release', label: 'GESTÃO DE RELEASE' }].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                padding: '9px 20px', fontSize: 13, fontWeight: 700,
                color: activeTab === tab.key ? 'var(--indigo-11)' : 'var(--gray-9)',
                borderBottom: activeTab === tab.key ? '2px solid var(--indigo-9)' : '2px solid transparent',
                marginBottom: -2,
                transition: 'all 0.12s',
                letterSpacing: '0.04em',
              }}
            >
              {tab.label}
            </button>
          ))}
          {activeTab === 'ciclos' && (
            <label style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: hideConcluidos ? 'var(--indigo-11)' : 'var(--gray-9)', cursor: 'pointer', userSelect: 'none', padding: '4px 10px', border: `1px solid ${hideConcluidos ? 'var(--indigo-8)' : 'var(--gray-5)'}`, borderRadius: 6, background: hideConcluidos ? 'rgba(99,102,241,0.08)' : 'transparent', whiteSpace: 'nowrap' }}>
              <input type="checkbox" checked={hideConcluidos} onChange={e => setHideConcluidos(e.target.checked)} style={{ accentColor: 'var(--indigo-9)', width: 12, height: 12 }} />
              Ocultar concluídos
            </label>
          )}
        </div>
      )}

      {/* ── Loading / Error ──────────────────────────────────────────── */}
      {loading && tickets.length === 0 && (
        <div style={{ textAlign: 'center', padding: 40, color: 'var(--gray-10)' }}>
          <div style={{ marginBottom: 12 }}>Carregando tickets…</div>
          <div style={{ fontSize: 12, color: 'var(--gray-8)' }}>Buscando {ESCOPOS_ALVO.length} escopos em tickets_global...</div>
        </div>
      )}
      {!loading && loadedEscopos < totalEscopos && tickets.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', marginBottom: 8, borderRadius: 8, background: 'rgba(99,102,241,0.07)', border: '1px solid rgba(99,102,241,0.2)', fontSize: 12, color: 'var(--indigo-11)' }}>
          <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', border: '2px solid var(--indigo-9)', borderTopColor: 'transparent', animation: 'spin 0.8s linear infinite' }} />
          Carregando escopos adicionais… {loadedEscopos}/{totalEscopos} concluídos · {tickets.length.toLocaleString('pt-BR')} tickets disponíveis
        </div>
      )}
      {!loading && loadError && (
        <div style={{ padding: '16px 20px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#f87171', marginBottom: 6 }}>Erro ao carregar tickets</div>
          <div style={{ fontSize: 12, color: '#fca5a5', fontFamily: 'monospace' }}>{loadError}</div>
          <button
            onClick={() => { _cache.tickets = null; setLoadError(null); setRetryCount(c => c + 1); }}
            style={{ marginTop: 10, padding: '6px 14px', borderRadius: 7, border: '1px solid rgba(239,68,68,0.5)', background: 'rgba(239,68,68,0.15)', color: '#f87171', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
          >
            🔄 Tentar novamente
          </button>
        </div>
      )}
      {!loading && !loadError && tickets.length === 0 && (
        <div style={{ padding: '16px 20px', borderRadius: 10, background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.25)', marginBottom: 16 }}>
          <div style={{ fontSize: 13, color: '#fbbf24', fontWeight: 600 }}>⚠ Nenhum ticket carregado</div>
          <div style={{ fontSize: 12, color: 'var(--gray-10)', marginTop: 4 }}>
            A coleção tickets_global pode estar vazia ou os escopos [{ESCOPOS_ALVO.join(', ')}] não possuem documentos.
          </div>
          <button
            onClick={() => { _cache.tickets = null; setTickets([]); setRetryCount(c => c + 1); }}
            style={{ marginTop: 10, padding: '6px 14px', borderRadius: 7, border: '1px solid rgba(251,191,36,0.4)', background: 'rgba(251,191,36,0.1)', color: '#fbbf24', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
          >
            🔄 Recarregar
          </button>
        </div>
      )}

      {/* ── Tab content — all tabs stay mounted, CSS hides inactive ones ── */}
      {!loading && (
        <>
          {/* Release management */}
          <div style={{ display: activeTab === 'release' ? 'block' : 'none' }}>
            <GestaoReleaseTab tickets={filteredTickets} onTicketClick={handleTicketClick} />
          </div>

          {/* Workflow */}
          <div style={{ display: activeTab === 'workflow' ? 'block' : 'none' }}>
            <WorkflowTab
              filteredTickets={filteredTickets}
              escopoFilter={escopoFilter}
              onTicketClick={handleTicketClick}
              dateField={dateField}
              showEstimativa={showEstimativa}
            />
          </div>

          {/* Ciclos */}
          <div style={{ display: activeTab === 'ciclos' ? 'block' : 'none' }}>
            {ciclos.filter(ciclo => (cicloFilter.size === 0 || cicloFilter.has(ciclo.nome)) && (!hideConcluidos || ciclo.status !== 'concluido')).map(ciclo => (
        <CicloSection
          key={ciclo.id}
          ciclo={ciclo}
          tickets={getCicloTickets(ciclo)}
          allCiclos={ciclos}
          allTickets={enrichedTickets}
          onMoveToCiclo={(ticket, fromId, destId) => handleMoveToCiclo(ticket, fromId, destId)}
          onMoveToBacklog={(ticket, cicloId) => handleMoveToBacklog(ticket, cicloId)}
          onTicketClick={handleTicketClick}
          dateField={dateField}
          showEstimativa={showEstimativa}
        />
            ))}
            {/* Backlog */}
        <div style={{ marginBottom: 14 }}>
          <div
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '9px 13px', background: 'var(--gray-3)',
              borderRadius: backlogCollapsed ? 8 : '8px 8px 0 0',
              border: '1px solid var(--gray-5)',
              borderBottom: backlogCollapsed ? '1px solid var(--gray-5)' : 'none',
              cursor: 'pointer', userSelect: 'none',
            }}
            onClick={() => setBacklogCollapsed(v => !v)}
          >
            <span style={{ color: 'var(--gray-9)', display: 'flex' }}>
              {backlogCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
            </span>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-12)' }}>Backlog</span>
            <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 10, background: 'var(--gray-5)', color: 'var(--gray-11)' }}>
              {backlogTickets.length} tickets
            </span>
            {showEstimativa && (() => {
              const total = backlogTickets.reduce((acc, t) => acc + (Number(t.estimativaInterna) || 0), 0);
              if (!total) return null;
              return (
                <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 9px', borderRadius: 10, background: 'rgba(99,102,241,0.15)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.3)', marginLeft: 2 }}>
                  ⏱ {total}h
                </span>
              );
            })()}
          </div>

          {!backlogCollapsed && (
            <div style={{ border: '1px solid var(--gray-5)', borderTop: 'none', borderRadius: '0 0 8px 8px', padding: '8px 10px', background: 'var(--color-background)' }}>
              {backlogTickets.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--gray-9)', fontSize: 13, padding: '20px 0' }}>
                  {activeFilters > 0 ? 'Nenhum ticket encontrado com os filtros aplicados' : 'Nenhum ticket no backlog'}
                </div>
              ) : (
                (() => {
                  const backlogKeySet = new Set(backlogTickets.map(t => t.issueKey || t.id));
                  const rootBacklog = backlogTickets.filter(t => {
                    const pk = t.parentKey || t.parent?.key;
                    return !pk || !backlogKeySet.has(pk);
                  });
                  return rootBacklog.map(t => (
                    <TicketRow
                      key={t.issueKey || t.id}
                      ticket={t}
                      cicloId={null}
                      ciclos={ciclos}
                      onMoveToCiclo={destId => handleMoveFromBacklog(t.issueKey || t.id, destId)}
                      onMoveToBacklog={() => {}}
                      onTicketClick={handleTicketClick}
                      dateField={dateField}
                      showEstimativa={showEstimativa}
                      allTickets={enrichedTickets}
                      level={0}
                      alwaysExpanded={true}
                    />
                  ));
                })()
              )}
            </div>
          )}
          </div>
          </div>
        </>
      )}

      {/* ── Workflow modal ───────────────────────────────────────────── */}
      {showWorkflowModal && <WorkflowModal onClose={() => setShowWorkflowModal(false)} />}

      {/* ── Ticket detail modal ──────────────────────────────────────── */}
      {selectedTicket && (
        <DemandaDetailsModal
          ticket={selectedTicket}
          mode="edit"
          onClose={() => setSelectedTicket(null)}
          onSave={handleSaveField}
        />
      )}
    </div>
  );
}

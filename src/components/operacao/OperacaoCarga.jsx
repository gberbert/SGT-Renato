import React, { useCallback, useEffect, useState, useRef } from 'react';
import { Box, Flex, Text, Card, Button, Progress, Callout, Badge, Table, Grid } from '@radix-ui/themes';
import { Database, Play, Search, Square, AlertTriangle, CheckCircle2, Loader2, Clock } from 'lucide-react';
import { previewJiraGlobalCarga, runJiraGlobalCarga, runRefreshExistingTickets } from '../../services/operacaoSyncService';
import { logSyncAction } from '../../services/auditService';
import { auth } from '../../firebase';
import { formatCallableError } from '../../utils/callableError';
import { useOperacaoRadar } from '../../contexts/OperacaoRadarContext';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import {
  getSyncState,
  subscribeSyncState,
  startSyncLoading,
  setSyncRun,
  finishSyncLoading,
} from '../../services/operacaoSyncStore';

// AbortController persistido fora do componente para sobreviver a navegações
let _activeAbortController = null;
let _activeRefreshAbortController = null;

const formatNumber = (value) => {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return Number(value).toLocaleString('pt-BR');
};

const statusLabel = {
  running: 'Em andamento',
  success: 'Concluída',
  error: 'Erro',
  pending: 'Aguardando',
};

const CargaProgressPanel = ({ syncRun, syncLoading }) => {
  if (!syncRun && !syncLoading) return null;

  const percent = Math.max(0, Math.min(100, syncRun?.percent ?? 0));
  const isSuccess = syncRun?.status === 'success';
  const isRunning = syncLoading || syncRun?.status === 'running';
  const batchProgress = syncRun?.batchProgress || [];

  return (
    <Card
      className="glass-panel"
      style={{
        border: `1px solid ${isSuccess ? 'rgba(34, 197, 94, 0.35)' : 'var(--glass-border)'}`,
        marginBottom: '1rem',
      }}
    >
      <Flex direction="column" gap="4" p="4">
        <Flex align="center" justify="between" wrap="wrap" gap="3">
          <Flex align="center" gap="2">
            {isSuccess ? (
              <CheckCircle2 size={22} color="var(--success, #22c55e)" />
            ) : isRunning ? (
              <Loader2 size={22} color="var(--info)" className="spin-icon" />
            ) : null}
            <Text size="5" weight="bold">Progresso da carga</Text>
          </Flex>
          <Badge color={isSuccess ? 'green' : isRunning ? 'amber' : 'red'}>
            {statusLabel[syncRun?.status] || 'Preparando'}
          </Badge>
        </Flex>

        <Flex align="center" gap="4" wrap="wrap">
          <Text
            size="8"
            weight="bold"
            style={{
              color: isSuccess ? 'var(--success, #22c55e)' : 'var(--info)',
              minWidth: '4.5rem',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {percent}%
          </Text>
          <Box style={{ flex: 1, minWidth: '220px' }}>
            <Progress
              value={percent}
              size="3"
              color={isSuccess ? 'green' : 'blue'}
              style={{ height: '14px' }}
            />
            <Flex justify="between" mt="2">
              <Text size="1" color="gray">0%</Text>
              <Text size="1" color="gray">100%</Text>
            </Flex>
          </Box>
        </Flex>

        <Text size="2" color="gray">{syncRun?.message || 'Iniciando sincronização…'}</Text>

        <Grid columns={{ initial: '2', md: '4' }} gap="3">
          <Box>
            <Text size="1" color="gray">Escopo atual</Text>
            <Text size="3" weight="medium">{syncRun?.currentBatch || '—'}</Text>
          </Box>
          <Box>
            <Text size="1" color="gray">Lotes</Text>
            <Text size="3" weight="medium">
              {syncRun?.batchIndex != null && syncRun?.totalBatches
                ? `${Math.min(syncRun.batchIndex + 1, syncRun.totalBatches)} / ${syncRun.totalBatches}`
                : '—'}
            </Text>
          </Box>
          <Box>
            <Text size="1" color="gray">Gravados</Text>
            <Text size="3" weight="medium">{formatNumber(syncRun?.ticketsUpserted)}</Text>
          </Box>
          <Box>
            <Text size="1" color="gray">Change Status coletados</Text>
            <Text size="3" weight="medium" style={{ color: 'var(--cyan-11)' }}>
              {formatNumber(syncRun?.totalStatusChanges ?? 0)}
            </Text>
          </Box>
        </Grid>

        {batchProgress.length > 0 && (
          <Box>
            <Text size="2" weight="bold" mb="2">Escopos</Text>
            <Flex direction="column" gap="2">
              {batchProgress.map((batch) => {
                const batchPct =
                  batch.total > 0
                    ? Math.min(100, Math.round((batch.upserted / batch.total) * 100))
                    : batch.status === 'done'
                      ? 100
                      : batch.status === 'running'
                        ? 50
                        : 0;

                return (
                  <Box key={batch.escopo || batch.label}>
                    <Flex justify="between" align="center" mb="1" gap="2">
                      <Flex align="center" gap="2">
                        <Badge
                          size="1"
                          color={
                            batch.status === 'done'
                              ? 'green'
                              : batch.status === 'running'
                                ? 'amber'
                                : 'gray'
                          }
                        >
                          {batch.label}
                        </Badge>
                        {batch.total > 0 && (
                          <Text size="1" color="gray">
                            {formatNumber(batch.upserted)} / {formatNumber(batch.total)}
                          </Text>
                        )}
                      </Flex>
                      <Text size="1" color="gray">{batchPct}%</Text>
                    </Flex>
                    <Progress
                      value={batchPct}
                      size="1"
                      color={batch.status === 'done' ? 'green' : 'blue'}
                    />
                  </Box>
                );
              })}
            </Flex>
          </Box>
        )}
      </Flex>
    </Card>
  );
};

// Hook para se inscrever no store global de sync
function useSyncStoreState() {
  const [state, setLocalState] = useState(getSyncState);
  useEffect(() => subscribeSyncState(setLocalState), []);
  return state;
}

const OperacaoCarga = ({ userRole, embedded = false }) => {
  const { refreshRadar } = useOperacaoRadar();
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [lastSyncTickets, setLastSyncTickets] = useState(null);
  const isAdmin = userRole === 'admin';
  // Atualização de tickets existentes
  const [refreshMode, setRefreshMode] = useState('open'); // 'open' | 'all' | 'escopo'
  const [selectedEscopos, setSelectedEscopos] = useState([]);
  const [escopoStats, setEscopoStats] = useState({}); // escopo → count from operacao_stats
  const [refreshRun, setRefreshRun] = useState(null);
  const [refreshLoading, setRefreshLoading] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const [showChanges, setShowChanges] = useState(false);
  const [jiraDomain] = useState('jiracpfl.atlassian.net');

  const ESCOPO_LIST = [
    { key: 'PROBLEMAS', color: '#f87171' },
    { key: 'DEMANDA FAST', color: '#fb923c' },
    { key: 'DEMANDA', color: '#facc15' },
    { key: 'INCIDENTE', color: '#4ade80' },
    { key: 'SOLICITACAO', color: '#22d3ee' },
    { key: 'CATALOGO', color: '#a78bfa' },
    { key: 'PRECIFICACAO DEMANDAS', color: '#f472b6' },
  ];

  // Estado da carga vem do store global (persiste entre navegações)
  const { syncRun, syncLoading, syncError } = useSyncStoreState();

  // Busca a data/hora e totais da última carga a partir do operacao_stats/summary
  const fetchLastSyncInfo = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'operacao_stats', 'summary'));
      if (snap.exists()) {
        const data = snap.data();
        const ts = data.lastSyncAt?.toDate?.() || (data.lastSyncAt ? new Date(data.lastSyncAt) : null);
        setLastSyncAt(ts);
        setLastSyncTickets(data.totalTicketsExact ?? data.lastSyncTicketsUpserted ?? null);
      }
    } catch { /* ignora erros silenciosamente */ }
  }, []);

  const handlePreview = useCallback(async () => {
    setPreviewLoading(true);
    setPreviewError('');
    try {
      const data = await previewJiraGlobalCarga();
      setPreview(data);
    } catch (err) {
      setPreviewError(formatCallableError(err));
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  // Load escopo counts from operacao_stats/summary
  useEffect(() => {
    if (!isAdmin) return;
    getDoc(doc(db, 'operacao_stats', 'summary')).then(snap => {
      if (snap.exists()) {
        const byEscopo = snap.data()?.byEscopo || {};
        setEscopoStats(byEscopo);
      }
    }).catch(() => {});
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      handlePreview();
      fetchLastSyncInfo();
    }
  }, [isAdmin, handlePreview, fetchLastSyncInfo]);

  const handleStartSync = async () => {
    if (!preview) {
      finishSyncLoading(null, 'Execute a prévia antes de iniciar a carga.');
      return;
    }

    const syncStartTime = Date.now();

    const initialRun = {
      status: 'running',
      percent: 0,
      message: 'Iniciando carga…',
      ticketsFetched: 0,
      ticketsUpserted: 0,
      totalEstimated: preview.total || 0,
      batchIndex: 0,
      totalBatches: preview.batches?.length || 6,
    };
    startSyncLoading(initialRun);

    const controller = new AbortController();
    _activeAbortController = controller;

    try {
      const finalRun = await runJiraGlobalCarga({
        totalEstimated: preview.total || 0,
        batchEstimates: (preview.batches || []).map((b) => ({
          escopo: b.escopo,
          label: b.label,
          total: b.total || 0,
        })),
        signal: controller.signal,
        onProgress: (run) => setSyncRun(run),
      });
      finishSyncLoading(finalRun, '');
      await refreshRadar();
      // Auditoria: registra carga bem-sucedida
      logSyncAction(auth.currentUser, finalRun, syncStartTime);
    } catch (err) {
      const errMsg = formatCallableError(err);
      const errorRun = syncRun ? { ...syncRun, status: 'error', message: errMsg } : null;
      finishSyncLoading(errorRun, errMsg);
      // Auditoria: registra carga com erro
      if (errorRun) logSyncAction(auth.currentUser, errorRun, syncStartTime);
    } finally {
      _activeAbortController = null;
      fetchLastSyncInfo();
    }
  };

  const handleCancel = () => {
    _activeAbortController?.abort();
    finishSyncLoading(
      syncRun ? { ...syncRun, status: 'error', message: 'Carga cancelada pelo usuário.' } : null,
      ''
    );
    _activeAbortController = null;
  };

  const handleStartRefresh = async () => {
    if (refreshMode === 'escopo' && selectedEscopos.length === 0) {
      setRefreshError('Selecione pelo menos um escopo.');
      return;
    }
    setRefreshError('');
    setRefreshLoading(true);
    setRefreshRun({ status: 'running', percent: 0, message: 'Iniciando…', ticketsRefreshed: 0, ticketsChanged: 0 });
    const controller = new AbortController();
    _activeRefreshAbortController = controller;
    try {
      const opts = refreshMode === 'escopo'
        ? { escopos: selectedEscopos }
        : { onlyOpen: refreshMode === 'open' };
      const finalRun = await runRefreshExistingTickets({
        ...opts,
        onProgress: (run) => setRefreshRun({ ...run }),
        signal: controller.signal,
      });
      setRefreshRun(finalRun);
      if ((finalRun.allChanges || []).length > 0) setShowChanges(true);
      await refreshRadar();
    } catch (err) {
      const msg = err.message || String(err);
      setRefreshRun((prev) => ({ ...(prev || {}), status: 'error', message: msg }));
      setRefreshError(msg);
    } finally {
      setRefreshLoading(false);
      _activeRefreshAbortController = null;
    }
  };

  const handleCancelRefresh = () => {
    _activeRefreshAbortController?.abort();
    setRefreshRun((prev) => prev ? { ...prev, status: 'error', message: 'Atualização cancelada.' } : null);
    setRefreshLoading(false);
    _activeRefreshAbortController = null;
  };

  const boxPadding = embedded ? '0' : '5';

  if (!isAdmin) {
    return (
      <Box p={boxPadding}>
        <Callout.Root color="amber">
          <Callout.Text>
            Apenas administradores podem executar a carga Jira global.
          </Callout.Text>
        </Callout.Root>
      </Box>
    );
  }

  return (
    <Box p={boxPadding}>
      <style>{`
        @keyframes operacao-spin { to { transform: rotate(360deg); } }
        .spin-icon { animation: operacao-spin 1s linear infinite; }
      `}</style>

      {!embedded && (
        <Flex direction="column" gap="2" mb="5">
          <Flex align="center" gap="3">
            <Database size={26} color="var(--info)" />
            <Text size="7" weight="bold">Carga Jira Global</Text>
          </Flex>
          <Text size="3" color="gray">
            Prévia via Jira e gravação direta no Firestore (<code>tickets_global</code>).
          </Text>
        </Flex>
      )}
      {embedded && (
        <Text size="2" color="gray" mb="4" as="p">
          Prévia via Jira e gravação direta no Firestore (<code>tickets_global</code>).
        </Text>
      )}

      {/* Data/hora da última carga */}
      {lastSyncAt && (
        <Flex align="center" gap="2" mb="4" style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.2)', width: 'fit-content' }}>
          <Clock size={15} color="var(--rg-accent, #38bdf8)" />
          <Text size="2" color="gray">
            Última carga:{' '}
            <Text as="span" size="2" weight="bold" style={{ color: 'var(--gray-12)' }}>
              {lastSyncAt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
            </Text>
            {lastSyncTickets != null && (
              <Text as="span" size="2" color="gray">
                {' '}· {Number(lastSyncTickets).toLocaleString('pt-BR')} tickets
              </Text>
            )}
          </Text>
        </Flex>
      )}

      <Flex gap="3" mb="4" wrap="wrap">
        <Button onClick={handlePreview} disabled={previewLoading || syncLoading}>
          <Search size={16} />
          {previewLoading ? 'Consultando Jira...' : 'Atualizar prévia'}
        </Button>
        <Button
          color="green"
          onClick={handleStartSync}
          disabled={syncLoading || previewLoading || !preview}
        >
          <Play size={16} />
          {syncLoading ? 'Carga em andamento...' : 'Iniciar carga'}
        </Button>
        {syncLoading && (
          <Button variant="soft" color="red" onClick={handleCancel}>
            <Square size={16} /> Parar
          </Button>
        )}
      </Flex>

      <CargaProgressPanel syncRun={syncRun} syncLoading={syncLoading} />

      {previewError && (
        <Callout.Root color="red" mb="4">
          <Callout.Text>{previewError}</Callout.Text>
        </Callout.Root>
      )}
      {syncError && (
        <Callout.Root color="red" mb="4">
          <Callout.Text>{syncError}</Callout.Text>
        </Callout.Root>
      )}

      {/* ── SEÇÃO 2: ATUALIZAÇÃO DE TICKETS EXISTENTES ── */}
      <Card className="glass-panel" style={{ border: '1px solid rgba(99,102,241,0.3)', marginBottom: '1rem' }}>
        <Flex direction="column" gap="3" p="4">
          <Flex align="center" gap="2">
            <span style={{ fontSize: 20 }}>🔄</span>
            <Text size="5" weight="bold">Atualização de Tickets Existentes</Text>
          </Flex>
          <Text size="2" color="gray">
            Busca tickets no Jira por <strong>data de atualização</strong> (sem restrição de fila/grupo)
            e atualiza os dados no SGT — preservando o escopo já gravado. Corrige tickets que tiveram
            seu grupo solucionador alterado fora da fila monitorada pelo JQL de carga.
          </Text>

          <Flex direction="column" gap="3">
            <Flex gap="2" wrap="wrap">
              {[
                { id: 'open', label: '🔓 Apenas em aberto', desc: 'statusCategory = new ou indeterminate' },
                { id: 'all', label: '📦 Todos os tickets', desc: 'Todos os tickets importados (lento)' },
                { id: 'escopo', label: '🗂️ Por Escopo', desc: 'Selecionar escopos específicos' },
              ].map(m => (
                <button key={m.id} type="button" onClick={() => setRefreshMode(m.id)}
                  style={{ padding: '4px 14px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                    border: refreshMode === m.id ? '1px solid var(--indigo-9)' : '1px solid var(--gray-6)',
                    background: refreshMode === m.id ? 'var(--indigo-3)' : 'transparent',
                    color: refreshMode === m.id ? 'var(--indigo-11)' : 'var(--gray-11)' }}>
                  {m.label}
                </button>
              ))}
            </Flex>

            {refreshMode === 'escopo' && (
              <Flex direction="column" gap="2">
                <Flex align="center" justify="between">
                  <Text size="2" weight="bold" color="gray">Escopos</Text>
                  <Flex gap="2">
                    <button type="button" onClick={() => setSelectedEscopos(ESCOPO_LIST.map(e => e.key))}
                      style={{ fontSize: 11, fontWeight: 600, color: 'var(--indigo-11)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px' }}>
                      Todos
                    </button>
                    <button type="button" onClick={() => setSelectedEscopos([])}
                      style={{ fontSize: 11, fontWeight: 600, color: 'var(--gray-10)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px' }}>
                      Nenhum
                    </button>
                  </Flex>
                </Flex>
                <Flex direction="column" gap="1">
                  {ESCOPO_LIST.map(e => {
                    const total = Number(escopoStats[e.key]) || 0;
                    const prog = refreshRun?.escopoProgress?.find(p => p.escopo === e.key);
                    const processed = prog?.processed || 0;
                    const pct = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : (prog?.done ? 100 : 0);
                    const isSelected = selectedEscopos.includes(e.key);
                    const isDone = prog?.done || false;
                    return (
                      <button key={e.key} type="button"
                        onClick={() => !refreshLoading && setSelectedEscopos(prev =>
                          prev.includes(e.key) ? prev.filter(x => x !== e.key) : [...prev, e.key]
                        )}
                        style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '8px 12px', borderRadius: 8, cursor: refreshLoading ? 'default' : 'pointer',
                          border: isSelected ? `1.5px solid ${e.color}88` : '1px solid var(--gray-4)',
                          background: isSelected ? `${e.color}12` : 'var(--gray-1)',
                          transition: 'all 0.12s', textAlign: 'left', width: '100%' }}>
                        <Flex align="center" justify="between">
                          <Flex align="center" gap="2">
                            <span style={{ width: 10, height: 10, borderRadius: '50%', background: e.color, flexShrink: 0, display: 'inline-block' }} />
                            <Text size="2" weight="bold" style={{ color: isSelected ? e.color : 'var(--gray-11)' }}>{e.key}</Text>
                          </Flex>
                          <Text size="1" color="gray" style={{ fontVariantNumeric: 'tabular-nums' }}>
                            {processed > 0 ? `${processed.toLocaleString('pt-BR')} / ` : ''}{total > 0 ? total.toLocaleString('pt-BR') : '—'}
                            {isDone && <span style={{ marginLeft: 6, color: '#4ade80' }}>✓</span>}
                          </Text>
                        </Flex>
                        {total > 0 && (
                          <div style={{ height: 4, borderRadius: 2, background: 'var(--gray-4)', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${pct}%`, background: isDone ? '#4ade80' : e.color, transition: 'width 0.3s' }} />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </Flex>
                {selectedEscopos.length > 0 && (
                  <Text size="1" color="gray">{selectedEscopos.length} escopo(s) selecionado(s)</Text>
                )}
              </Flex>
            )}

            {refreshMode !== 'escopo' && (
              <Text size="1" color="gray">
                {refreshMode === 'open' ? 'Atualiza apenas tickets com statusCategoryKey = new ou indeterminate (em andamento).' : 'Atualiza TODOS os tickets importados no SGT (pode levar vários minutos).'}
              </Text>
            )}
          </Flex>

          <Flex gap="3" wrap="wrap">
            <Button
              color="indigo"
              onClick={handleStartRefresh}
              disabled={refreshLoading}
            >
              <Play size={16} />
              {refreshLoading ? 'Atualizando…' : 'Iniciar Atualização'}
            </Button>
            {refreshLoading && (
              <Button variant="soft" color="red" onClick={handleCancelRefresh}>
                <Square size={16} /> Parar
              </Button>
            )}
          </Flex>

          {refreshRun && (
            <Card style={{ border: `1px solid ${refreshRun.status === 'success' ? 'rgba(34,197,94,0.3)' : refreshRun.status === 'error' ? 'rgba(248,113,113,0.3)' : 'var(--glass-border)'}`, padding: '1rem' }}>
              <Flex direction="column" gap="3">
                <Flex align="center" justify="between">
                  <Flex align="center" gap="2">
                    {refreshRun.status === 'success' ? <CheckCircle2 size={18} color="var(--success, #22c55e)" /> :
                     refreshRun.status === 'error' ? <AlertTriangle size={18} color="var(--red-9)" /> :
                     <Loader2 size={18} color="var(--info)" className="spin-icon" />}
                    <Text size="3" weight="bold">
                      {refreshRun.status === 'success' ? 'Concluído' : refreshRun.status === 'error' ? 'Erro' : 'Em andamento'}
                    </Text>
                  </Flex>
                  <Badge color={refreshRun.status === 'success' ? 'green' : refreshRun.status === 'error' ? 'red' : 'amber'}>
                    {refreshRun.ticketsRefreshed?.toLocaleString('pt-BR') || '0'} atualizados
                  </Badge>
                </Flex>
                <Progress value={refreshRun.percent || 0} size="2" color={refreshRun.status === 'error' ? 'red' : refreshRun.status === 'success' ? 'green' : 'blue'} />
                <Flex gap="4" wrap="wrap" align="center">
                  {refreshRun.ticketsRefreshed > 0 && <Text size="2" color="gray">Verificados: <strong>{refreshRun.ticketsRefreshed?.toLocaleString('pt-BR')}</strong></Text>}
                  {(refreshRun.ticketsChanged > 0 || (refreshRun.allChanges || []).length > 0) && (
                    <button type="button" onClick={() => setShowChanges(v => !v)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Text size="2" style={{ color: 'var(--cyan-11)', textDecoration: 'underline', textDecorationStyle: 'dotted', fontWeight: 700 }}>
                        Alterados: {(refreshRun.allChanges || []).length || refreshRun.ticketsChanged || 0}
                      </Text>
                      <span style={{ fontSize: 11, color: 'var(--cyan-11)' }}>{showChanges ? '▲' : '▼'}</span>
                    </button>
                  )}
                </Flex>
                <Text size="2" color="gray">{refreshRun.message}</Text>
                {showChanges && (refreshRun.allChanges || []).length > 0 && (
                  <Box style={{ maxHeight: 320, overflowY: 'auto', borderRadius: 8, border: '1px solid var(--gray-4)', background: 'var(--gray-1)' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: 'var(--gray-3)', position: 'sticky', top: 0 }}>
                          <th style={{ padding: '6px 10px', textAlign: 'left', fontWeight: 700, color: 'var(--gray-11)', whiteSpace: 'nowrap' }}>Ticket</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left', fontWeight: 700, color: 'var(--gray-11)' }}>Status</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left', fontWeight: 700, color: 'var(--gray-11)' }}>Grupo Solucionador</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left', fontWeight: 700, color: 'var(--gray-11)' }}>Grupo Suporte</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(refreshRun.allChanges || []).map((c, idx) => (
                          <tr key={c.issueKey} style={{ borderTop: '1px solid var(--gray-3)', background: idx % 2 === 0 ? undefined : 'var(--gray-2)' }}>
                            <td style={{ padding: '5px 10px', whiteSpace: 'nowrap' }}>
                              <a href={`https://${jiraDomain}/browse/${c.issueKey}`} target="_blank" rel="noopener noreferrer"
                                style={{ color: 'var(--blue-11)', fontWeight: 700, textDecoration: 'none', fontFamily: 'monospace' }}>
                                {c.issueKey}
                              </a>
                            </td>
                            <td style={{ padding: '5px 10px' }}>
                              {c.oldStatus !== c.newStatus ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <span style={{ color: 'var(--gray-10)', fontSize: 11 }}>{c.oldStatus || '—'}</span>
                                  <span style={{ color: 'var(--gray-7)' }}>→</span>
                                  <span style={{ color: '#4ade80', fontWeight: 600 }}>{c.newStatus || '—'}</span>
                                </span>
                              ) : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                            </td>
                            <td style={{ padding: '5px 10px' }}>
                              {c.oldGrupoSolucionador !== c.newGrupoSolucionador ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                                  <span style={{ color: 'var(--gray-10)', fontSize: 11 }}>{c.oldGrupoSolucionador || '—'}</span>
                                  <span style={{ color: 'var(--gray-7)' }}>→</span>
                                  <span style={{ color: '#fbbf24', fontWeight: 600 }}>{c.newGrupoSolucionador || '—'}</span>
                                </span>
                              ) : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                            </td>
                            <td style={{ padding: '5px 10px' }}>
                              {c.oldGrupoSuporte !== c.newGrupoSuporte ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                                  <span style={{ color: 'var(--gray-10)', fontSize: 11 }}>{c.oldGrupoSuporte || '—'}</span>
                                  <span style={{ color: 'var(--gray-7)' }}>→</span>
                                  <span style={{ color: '#fbbf24', fontWeight: 600 }}>{c.newGrupoSuporte || '—'}</span>
                                </span>
                              ) : <span style={{ color: 'var(--gray-7)', fontSize: 11 }}>—</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Box>
                )}
              </Flex>
            </Card>
          )}

          {refreshError && !refreshLoading && (
            <Callout.Root color="red">
              <Callout.Text>{refreshError}</Callout.Text>
            </Callout.Root>
          )}
        </Flex>
      </Card>

      {/* ── SEÇÃO 1: NOVA CARGA ── */}
      {preview && (
        <Card className="glass-panel" style={{ border: '1px solid var(--glass-border)' }}>
          <Flex direction="column" gap="3" p="4">
            <Text size="5" weight="bold">Prévia de tickets</Text>
            <Flex gap="6" wrap="wrap">
              <Flex direction="column" gap="1">
                <Text size="6" weight="bold" style={{ color: 'var(--info)' }}>
                  {formatNumber(preview.total)}
                </Text>
                <Text size="2" color="gray">Total único estimado (sem duplicatas)</Text>
              </Flex>
              <Flex direction="column" gap="1">
                <Text size="4" weight="bold">{formatNumber(preview.totalRaw)}</Text>
                <Text size="2" color="gray">Soma bruta das 6 cargas</Text>
              </Flex>
            </Flex>

            {preview.mitigation && (
              <Callout.Root color="blue">
                <Callout.Icon><AlertTriangle size={16} /></Callout.Icon>
                <Callout.Text>
                  Estimativa ~{formatNumber(preview.mitigation.estimatedDocs)} tickets. A barra de progresso
                  usa a contagem da prévia como referência de 100%.
                </Callout.Text>
              </Callout.Root>
            )}

            {preview.changelogSample && !preview.changelogSample.error && (
              <Callout.Root color="cyan" mb="3">
                <Callout.Icon><CheckCircle2 size={16} /></Callout.Icon>
                <Callout.Text>
                  <strong>Changelog validado:</strong> amostra de {preview.changelogSample.sampleSize} tickets →{' '}
                  {formatNumber(preview.changelogSample.statusChangesFound)} change status encontrados
                  (média {preview.changelogSample.avgPerTicket} por ticket). O histórico de status
                  será coletado na carga completa via <code>GET /rest/api/3/search?expand=changelog</code>.
                </Callout.Text>
              </Callout.Root>
            )}
            {preview.changelogSample?.error && (
              <Callout.Root color="amber" mb="3">
                <Callout.Text>Aviso changelog: {preview.changelogSample.error}</Callout.Text>
              </Callout.Root>
            )}

            <Table.Root variant="surface">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeaderCell>Escopo</Table.ColumnHeaderCell>
                  <Table.ColumnHeaderCell>Tickets (aprox.)</Table.ColumnHeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {(preview.batches || []).map((batch) => (
                  <Table.Row key={batch.escopoId || batch.label}>
                    <Table.Cell>
                      <Badge color="blue">{batch.label}</Badge>
                    </Table.Cell>
                    <Table.Cell>{formatNumber(batch.total)}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Root>
          </Flex>
        </Card>
      )}
    </Box>
  );
};

export default OperacaoCarga;

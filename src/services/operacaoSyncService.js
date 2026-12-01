import { httpsCallable } from 'firebase/functions';
import { doc, getDoc } from 'firebase/firestore';
import { functions, db } from '../firebase';
import { getOperacaoJqlConfig } from '../utils/jqlCargaClient';
import { buildRadarByEscopoFromStorageMap } from './operacaoRadarService';
import {
  seedEscoposFirestore,
  resetOperacaoStats,
  writeTicketsGlobalBatch,
  upsertGruposFromTickets,
  createOperacaoStatsAccumulator,
  accumulateOperacaoStats,
  writeOperacaoStatsAggregate,
  finalizeOperacaoStats,
  fetchOperacaoStatsLocal,
} from './operacaoFirestoreService';

export { fetchOperacaoStatsLocal };

const searchJira = httpsCallable(functions, 'searchJiraTickets');
const refreshTicketsStatusFn = httpsCallable(functions, 'refreshTicketsStatus', { timeout: 540000 });
const listTicketKeysForRefreshFn = httpsCallable(functions, 'listTicketKeysForRefresh', { timeout: 60000 });

async function loadJqlOverrides() {
  try {
    const snap = await getDoc(doc(db, 'operacao_config', 'jql_overrides'));
    return snap.exists() ? (snap.data() || {}) : {};
  } catch {
    return {};
  }
}

async function jiraApproxCount(jql) {
  const result = await searchJira({ approximateCount: true, jql });
  return Number(result.data?.count) || 0;
}

async function jiraOperacaoPage({ jql, nextPageToken, escopo, syncBatch, maxResults = 50 }) {
  const result = await searchJira({
    operacao: true,
    jql,
    nextPageToken: nextPageToken || null,
    escopo,
    syncBatch,
    maxResults,
  });
  return result.data;
}

export async function previewJiraGlobalCarga() {
  const config = getOperacaoJqlConfig();
  const staticBatches = config.batches;
  
  // Carrega overrides de Firestore
  const overrides = await loadJqlOverrides();
  
  // Mescla overrides com batches estáticos
  const mergedBatches = staticBatches.map((b) => {
    const override = overrides[b.escopoId];
    return (override != null && override !== '')
      ? { ...b, jql: override, isOverridden: true }
      : b;
  });

  // Entradas extras inseridas diretamente no Firestore (sem batch estática correspondente)
  // Comparação case-insensitive para evitar duplicatas (ex: "DEMANDA" vs "demanda")
  const existingIds = new Set(staticBatches.map((b) => b.escopoId.toLowerCase()));
  const extraBatches = Object.entries(overrides)
    .filter(([id, jql]) => !existingIds.has(id.toLowerCase()) && jql != null && jql !== '')
    .map(([id, jql]) => ({
      label: id.toUpperCase().replace(/-/g, ' '),
      escopo: id.toUpperCase().replace(/-/g, ' '),
      escopoId: id,
      jql,
      isOverridden: true,
      isExtraOnly: true,
    }));

  const batches = [...mergedBatches, ...extraBatches];

  const batchResults = [];
  for (const batch of batches) {
    const total = await jiraApproxCount(batch.jql);
    batchResults.push({
      label: batch.label,
      escopo: batch.escopo,
      escopoId: batch.escopoId,
      jql: batch.jql,
      total,
      approximate: true,
    });
  }

  const totalRaw = batchResults.reduce((sum, b) => sum + b.total, 0);

  return {
    total: totalRaw,
    totalRaw,
    approximate: true,
    jqlFile: config.jqlFile,
    batches: batchResults,
    mitigation: {
      estimatedDocs: totalRaw,
      firestoreLimitDocs: 1000000,
      recommendedDocSizeKb: '1-3',
      syncStrategy: 'frontend_orchestrated_with_searchJiraTickets',
      dashboardReads: 'operacao_stats/summary (1 doc)',
    },
  };
}

function computePercent({
  ticketsUpserted,
  totalEstimated,
  batchIndex,
  totalBatches,
  batchEstimates,
  batchUpsertedInBatch,
}) {
  if (totalEstimated > 0) {
    return Math.min(99, Math.round((ticketsUpserted / totalEstimated) * 100));
  }

  if (batchEstimates?.length) {
    const grandTotal = batchEstimates.reduce((sum, b) => sum + (b.total || 0), 0) || 1;
    const completedBefore = batchEstimates
      .slice(0, batchIndex)
      .reduce((sum, b) => sum + (b.total || 0), 0);
    const done = completedBefore + batchUpsertedInBatch;
    return Math.min(99, Math.round((done / grandTotal) * 100));
  }

  if (totalBatches > 0) {
    return Math.min(99, Math.round(((batchIndex + 0.25) / totalBatches) * 100));
  }

  return 0;
}

function emitProgress(state, onProgress) {
  const payload = {
    status: 'running',
    ...state,
  };
  onProgress?.(payload);
  return payload;
}

export async function runJiraGlobalCarga({
  totalEstimated = 0,
  batchEstimates = [],
  onProgress,
  signal,
} = {}) {
  const config = getOperacaoJqlConfig();
  const staticBatches = config.batches;
  
  // Carrega overrides de Firestore
  const overrides = await loadJqlOverrides();
  
  // Mescla overrides com batches estáticos
  const mergedBatchesRun = staticBatches.map((b) => {
    const override = overrides[b.escopoId];
    return (override != null && override !== '')
      ? { ...b, jql: override, isOverridden: true }
      : b;
  });

  // Entradas extras inseridas diretamente no Firestore (sem batch estática correspondente)
  // Comparação case-insensitive para evitar duplicatas (ex: "DEMANDA" vs "demanda")
  const existingIdsRun = new Set(staticBatches.map((b) => b.escopoId.toLowerCase()));
  const extraBatchesRun = Object.entries(overrides)
    .filter(([id, jql]) => !existingIdsRun.has(id.toLowerCase()) && jql != null && jql !== '')
    .map(([id, jql]) => ({
      label: id.toUpperCase().replace(/-/g, ' '),
      escopo: id.toUpperCase().replace(/-/g, ' '),
      escopoId: id,
      jql,
      isOverridden: true,
      isExtraOnly: true,
    }));

  const batches = [...mergedBatchesRun, ...extraBatchesRun];

  const estimates =
    batchEstimates.length > 0
      ? batchEstimates
      : batches.map((b) => ({ escopo: b.escopo, label: b.label, total: 0 }));

  emitProgress(
    {
      percent: 0,
      message: 'Preparando coleções no Firestore…',
      currentBatch: null,
      batchIndex: 0,
      totalBatches: batches.length,
      ticketsFetched: 0,
      ticketsUpserted: 0,
      totalEstimated,
      batchProgress: estimates.map((b) => ({
        label: b.label || b.escopo,
        escopo: b.escopo,
        total: b.total || 0,
        upserted: 0,
        status: 'pending',
      })),
    },
    onProgress
  );

  await seedEscoposFirestore();
  await resetOperacaoStats();

  let ticketsFetched = 0;
  let ticketsUpserted = 0;
  const statsAccumulator = createOperacaoStatsAccumulator();
  const batchProgress = estimates.map((b) => ({
    label: b.label || b.escopo,
    escopo: b.escopo,
    total: b.total || 0,
    upserted: 0,
    status: 'pending',
  }));

  for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
    const batch = batches[batchIndex];
    let pageToken = null;
    let batchUpsertedInBatch = 0;

    batchProgress[batchIndex].status = 'running';

    do {
      if (signal?.aborted) {
        throw new Error('Carga cancelada pelo usuário.');
      }

      emitProgress(
        {
          percent: computePercent({
            ticketsUpserted,
            totalEstimated,
            batchIndex,
            totalBatches: batches.length,
            batchEstimates: estimates,
            batchUpsertedInBatch,
          }),
          message: `Sincronizando ${batch.label}…`,
          currentBatch: batch.label,
          currentEscopo: batch.escopo,
          batchIndex,
          totalBatches: batches.length,
          ticketsFetched,
          ticketsUpserted,
          totalEstimated,
          batchProgress: batchProgress.map((b) => ({ ...b })),
        },
        onProgress
      );

      const page = await jiraOperacaoPage({
        jql: batch.jql,
        nextPageToken: pageToken,
        escopo: batch.escopo,
        syncBatch: batch.label,
      });

      const issues = page.issues || [];
      if (issues.length) {
        await writeTicketsGlobalBatch(issues);
        await upsertGruposFromTickets(issues);
        accumulateOperacaoStats(statsAccumulator, issues);
        ticketsFetched += issues.length;
        ticketsUpserted += issues.length;
        batchUpsertedInBatch += issues.length;
        batchProgress[batchIndex].upserted = batchUpsertedInBatch;
      }

      pageToken = page.nextPageToken || null;

      emitProgress(
        {
          percent: computePercent({
            ticketsUpserted,
            totalEstimated,
            batchIndex,
            totalBatches: batches.length,
            batchEstimates: estimates,
            batchUpsertedInBatch,
          }),
          message: pageToken
            ? `${batch.label}: ${formatProgressCount(ticketsUpserted, totalEstimated)} gravados…`
            : `${batch.label} concluído.`,
          currentBatch: batch.label,
          currentEscopo: batch.escopo,
          batchIndex,
          totalBatches: batches.length,
          ticketsFetched,
          ticketsUpserted,
          totalEstimated,
          batchProgress: batchProgress.map((b, i) => ({
            ...b,
            status: i < batchIndex ? 'done' : i === batchIndex ? 'running' : 'pending',
          })),
        },
        onProgress
      );
    } while (pageToken);

    batchProgress[batchIndex].status = 'done';
  }

  await writeOperacaoStatsAggregate(statsAccumulator);
  await finalizeOperacaoStats(
    ticketsUpserted,
    buildRadarByEscopoFromStorageMap(statsAccumulator.byEscopo, statsAccumulator.byIssueTypeByEscopo)
  );

  const finalRun = {
    status: 'success',
    percent: 100,
    message: `Carga concluída: ${ticketsUpserted.toLocaleString('pt-BR')} tickets em tickets_global.`,
    ticketsFetched,
    ticketsUpserted,
    totalEstimated,
    batchIndex: batches.length,
    totalBatches: batches.length,
    currentBatch: null,
    batchProgress: batchProgress.map((b) => ({ ...b, status: 'done' })),
  };

  onProgress?.(finalRun);
  return finalRun;
}

function formatProgressCount(done, total) {
  if (total > 0) {
    return `${done.toLocaleString('pt-BR')} / ${total.toLocaleString('pt-BR')}`;
  }
  return done.toLocaleString('pt-BR');
}

/**
 * Atualiza APENAS status e grupoSolucionador/grupoSuporte dos tickets existentes no SGT.
 * Lê os issueKeys do Firestore (tickets_global) e os envia em batches de 50 para o Jira.
 * Sem JQL manual — usa todos os issueKeys já importados.
 *
 * @param {{ onlyOpen?: boolean, onProgress?: function, signal?: AbortSignal }} options
 */
/**
 * Lê e processa um único escopo (ou modo sem escopo) em páginas de 50.
 * Retorna { processed, changed }.
 */
async function _processRefreshBatch({ escopo, onlyOpen, onProgress, signal, totalProcessed, totalChanged, totalChanges, pageOffset, escopoProgress }) {
  let lastDocId = null;
  let hasMore = true;
  let localProcessed = 0;
  let localChanged = 0;
  const localChanges = [];

  while (hasMore) {
    if (signal?.aborted) throw new Error('Atualização cancelada pelo usuário.');

    const listResult = await listTicketKeysForRefreshFn({ lastDocId, limit: 50, onlyOpen, escopo: escopo || null });
    const listData = listResult.data || {};
    const issueKeys = listData.issueKeys || [];
    lastDocId = listData.lastDocId || null;
    hasMore = !!listData.hasMore && issueKeys.length > 0;

    if (issueKeys.length === 0) break;

    if (signal?.aborted) throw new Error('Atualização cancelada pelo usuário.');

    const refreshResult = await refreshTicketsStatusFn({ issueKeys });
    const refreshData = refreshResult.data || {};
    const batchChanges = refreshData.changes || [];
    localProcessed += refreshData.refreshed || 0;
    localChanged += batchChanges.length;
    localChanges.push(...batchChanges);

    const cumProcessed = totalProcessed + localProcessed;
    const cumChanged = totalChanged + localChanged;
    const allChanges = [...totalChanges, ...localChanges];
    const page = pageOffset + Math.ceil(localProcessed / 50);
    const percent = Math.min(95, page * 2);

    const updatedEscopoProgress = escopoProgress
      ? escopoProgress.map(ep => ep.escopo === escopo ? { ...ep, processed: localProcessed, changed: localChanged } : ep)
      : null;

    onProgress?.({
      status: 'running',
      percent,
      message: escopo
        ? `${escopo}: ${localProcessed.toLocaleString('pt-BR')} verificados, ${localChanged} alterados…`
        : `${cumProcessed.toLocaleString('pt-BR')} verificados, ${cumChanged} alterados…`,
      ticketsRefreshed: cumProcessed,
      ticketsChanged: cumChanged,
      allChanges,
      currentEscopo: escopo || null,
      escopoProgress: updatedEscopoProgress,
    });
  }

  return { processed: localProcessed, changed: localChanged, changes: localChanges };
}

export async function runRefreshExistingTickets({ onlyOpen = false, escopos = null, onProgress, signal } = {}) {
  let totalProcessed = 0;
  let totalChanged = 0;

  // Mode: Por Escopo — iterate each selected escopo one by one
  let allChanges = [];

  if (Array.isArray(escopos) && escopos.length > 0) {
    const escopoProgress = escopos.map(e => ({ escopo: e, processed: 0, changed: 0, done: false }));

    onProgress?.({ status: 'running', percent: 0, message: 'Iniciando por escopo…', ticketsRefreshed: 0, ticketsChanged: 0, allChanges: [], escopoProgress });

    for (let i = 0; i < escopos.length; i++) {
      const esc = escopos[i];
      if (signal?.aborted) throw new Error('Atualização cancelada pelo usuário.');

      const { processed, changed, changes } = await _processRefreshBatch({
        escopo: esc, onlyOpen: false, onProgress, signal,
        totalProcessed, totalChanged, totalChanges: allChanges,
        pageOffset: Math.ceil(totalProcessed / 50),
        escopoProgress,
      });

      totalProcessed += processed;
      totalChanged += changed;
      allChanges = [...allChanges, ...changes];
      escopoProgress[i] = { escopo: esc, processed, changed, done: true };

      const percent = Math.min(95, Math.round(((i + 1) / escopos.length) * 95));
      onProgress?.({
        status: 'running',
        percent,
        message: `${esc} concluído (${i + 1}/${escopos.length}). Total: ${totalProcessed.toLocaleString('pt-BR')} verificados.`,
        ticketsRefreshed: totalProcessed,
        ticketsChanged: totalChanged,
        allChanges,
        currentEscopo: escopos[i + 1] || null,
        escopoProgress: [...escopoProgress],
      });
    }
  } else {
    onProgress?.({ status: 'running', percent: 0, message: 'Lendo tickets do SGT…', ticketsRefreshed: 0, ticketsChanged: 0, allChanges: [] });
    const { processed, changed, changes } = await _processRefreshBatch({
      escopo: null, onlyOpen, onProgress, signal,
      totalProcessed: 0, totalChanged: 0, totalChanges: [], pageOffset: 0, escopoProgress: null,
    });
    totalProcessed = processed;
    totalChanged = changed;
    allChanges = changes;
  }

  const finalMsg = `Concluído: ${totalProcessed.toLocaleString('pt-BR')} verificados, ${totalChanged} atualizados.`;
  onProgress?.({ status: 'success', percent: 100, message: finalMsg, ticketsRefreshed: totalProcessed, ticketsChanged: totalChanged, allChanges });

  return { status: 'success', percent: 100, message: finalMsg, ticketsRefreshed: totalProcessed, ticketsChanged: totalChanged, allChanges };
}

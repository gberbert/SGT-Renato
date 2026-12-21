/**
 * backup_firestore.mjs
 * 
 * Exporta todas as coleções do Firestore (projeto sgt-renato) para JSON local.
 * Usa o access_token do Firebase CLI — sem necessidade de service account key.
 * 
 * Uso:
 *   node scripts/_refresh_token.mjs   ← garante token fresco (rodar antes se necessário)
 *   node scripts/backup_firestore.mjs
 * 
 * Resultado:
 *   backup/firestore-YYYY-MM-DD/
 *     tickets_global.json
 *     ciclos.json
 *     users.json
 *     ... (uma collection por arquivo)
 *     _summary.json  ← resumo com contagem de docs por coleção
 */

import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'fs';
import { request } from 'https';

// ─── Config ──────────────────────────────────────────────────────────────────
const PROJECT_ID = 'sgt-renato';
const CFG_PATH = '/Users/rhonorin/.config/configstore/firebase-tools.json';

// Coleções raiz conhecidas (incluindo variações de nome)
const KNOWN_COLLECTIONS = [
  'tickets_global',
  'ciclos',
  'releases',
  'users',
  'squads',
  'systems',
  'grupo_atendimento',
  'ticket_classificacoes',
  'purchase_orders',
  'operacao_stats',
  'operacao_carga_configs',
  'permission_profiles',
  'squad_roles',
  'squad_role_assignments',
  'holidays',
  'jql_configs',
  'settings',
  'financeiro_controles',
  'financeiro_expenses',
  'financeiro_receita',
  'financeiro_termos',
  'financeiro_gl_accounts',
  'financeiro_fiscal_years',
  'financeiro_alocacoes',
  'subcontratados',
  'baseline_percentual',
  'audit_logs',
];

// ─── Helpers HTTP ─────────────────────────────────────────────────────────────
function httpsGet(hostname, path, token) {
  return new Promise((resolve, reject) => {
    const req = request(
      { hostname, path, method: 'GET', headers: { Authorization: `Bearer ${token}` } },
      res => {
        let buf = '';
        res.on('data', d => (buf += d));
        res.on('end', () => resolve({ status: res.statusCode, body: buf }));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function firestoreGet(path, token) {
  const res = await httpsGet(
    'firestore.googleapis.com',
    `/v1/projects/${PROJECT_ID}/databases/default/documents/${path}`,
    token
  );
  if (res.status === 404) return null;
  if (res.status !== 200) {
    throw new Error(`Firestore GET ${path} → HTTP ${res.status}: ${res.body.substring(0, 200)}`);
  }
  return JSON.parse(res.body);
}

// Converte um valor Firestore (formato REST API) para JS nativo
function fromFirestoreValue(val) {
  if (!val) return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return parseInt(val.integerValue, 10);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('bytesValue' in val) return val.bytesValue;
  if ('referenceValue' in val) return val.referenceValue;
  if ('geoPointValue' in val) return val.geoPointValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const fields = val.mapValue.fields || {};
    return Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [k, fromFirestoreValue(v)])
    );
  }
  return val;
}

function convertDocument(doc) {
  if (!doc || !doc.name) return null;
  const id = doc.name.split('/').pop();
  const fields = doc.fields || {};
  const data = Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, fromFirestoreValue(v)])
  );
  return { _id: id, ...data };
}

// Lê todos os documentos de uma coleção (paginado via pageToken)
async function readCollection(collectionPath, token) {
  const docs = [];
  let pageToken = null;
  let page = 0;

  do {
    const qp = pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : '';
    let res;
    try {
      res = await firestoreGet(`${collectionPath}${qp}`, token);
    } catch (err) {
      console.warn(`  ⚠ Erro ao ler ${collectionPath}: ${err.message}`);
      break;
    }
    if (!res) break;

    const documents = res.documents || [];
    docs.push(...documents.map(convertDocument).filter(Boolean));
    pageToken = res.nextPageToken || null;
    page++;
    if (page > 500) { console.warn('  ⚠ Limite de paginação atingido (500 páginas)'); break; }
  } while (pageToken);

  return docs;
}

// Lê subcoleções de um documento via REST (lista subcollectionIds)
async function listSubcollections(docPath, token) {
  const res = await httpsGet(
    'firestore.googleapis.com',
    `/v1/projects/${PROJECT_ID}/databases/default/documents/${docPath}:listCollections`,
    token
  );
  if (res.status !== 200) return [];
  const data = JSON.parse(res.body);
  return (data.collectionIds || []);
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  // 1. Obter token
  if (!existsSync(CFG_PATH)) {
    console.error(`❌ firebase-tools.json não encontrado em ${CFG_PATH}`);
    console.error('   Execute: firebase login');
    process.exit(1);
  }
  const cfg = JSON.parse(readFileSync(CFG_PATH, 'utf8'));
  const token = cfg?.tokens?.access_token;
  if (!token) {
    console.error('❌ Nenhum access_token encontrado. Execute:');
    console.error('   node scripts/_refresh_token.mjs');
    process.exit(1);
  }

  // 2. Criar pasta de backup
  const dateStr = new Date().toISOString().slice(0, 10);
  const backupDir = `backup/firestore-${dateStr}`;
  mkdirSync(backupDir, { recursive: true });
  console.log(`\n📦 Backup Firestore → ${backupDir}/`);
  console.log(`   Projeto: ${PROJECT_ID}`);
  console.log('─'.repeat(60));

  const summary = { date: new Date().toISOString(), project: PROJECT_ID, collections: {} };
  let totalDocs = 0;

  // 3. Iterar cada coleção
  for (const col of KNOWN_COLLECTIONS) {
    process.stdout.write(`  📁 ${col.padEnd(40)}`);
    
    let docs;
    try {
      docs = await readCollection(col, token);
    } catch (err) {
      console.log(`ERRO: ${err.message}`);
      summary.collections[col] = { error: err.message };
      continue;
    }

    if (docs.length === 0) {
      console.log('(vazia ou não existe)');
      summary.collections[col] = { count: 0 };
      continue;
    }

    // Verificar subcoleções nos primeiros docs (ex: tickets_global → statusChangeLog)
    const withSubcols = {};
    if (['tickets_global', 'ciclos', 'releases'].includes(col)) {
      const sampleDoc = docs[0];
      if (sampleDoc?._id) {
        const subcols = await listSubcollections(`${col}/${sampleDoc._id}`, token);
        if (subcols.length > 0) {
          process.stdout.write(`\n    └─ subcoleções: ${subcols.join(', ')} (exportando amostra...)`);
          for (const sub of subcols) {
            withSubcols[sub] = [];
            // Lê subcoleção dos primeiros 10 docs como amostra
            for (const doc of docs.slice(0, 10)) {
              const subdocs = await readCollection(`${col}/${doc._id}/${sub}`, token);
              if (subdocs.length > 0) {
                withSubcols[sub].push({ _parentId: doc._id, docs: subdocs });
              }
            }
          }
          process.stdout.write('\n  ');
        }
      }
    }

    // Salvar arquivo JSON da coleção
    const output = { collection: col, count: docs.length, documents: docs };
    if (Object.keys(withSubcols).length > 0) {
      output.subcollections = withSubcols;
    }
    const filePath = `${backupDir}/${col}.json`;
    writeFileSync(filePath, JSON.stringify(output, null, 2));

    console.log(`${docs.length} docs → ${col}.json`);
    summary.collections[col] = { count: docs.length };
    totalDocs += docs.length;
  }

  // 4. Salvar resumo
  summary.totalDocs = totalDocs;
  writeFileSync(`${backupDir}/_summary.json`, JSON.stringify(summary, null, 2));

  console.log('─'.repeat(60));
  console.log(`\n✅ Backup concluído!`);
  console.log(`   Total: ${totalDocs} documentos em ${Object.keys(summary.collections).filter(k => summary.collections[k].count > 0).length} coleções`);
  console.log(`   Local: ${backupDir}/`);
  console.log(`   Resumo: ${backupDir}/_summary.json\n`);
}

main().catch(err => {
  console.error('\n❌ FATAL:', err.message);
  process.exit(1);
});

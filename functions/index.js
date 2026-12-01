const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");
admin.initializeApp();

const { onRequest } = require("firebase-functions/v2/https");

exports.onCreateNotification = onDocumentCreated({
    document: 'notifications/{notificationId}',
    database: 'default'
}, async (event) => {
    const snap = event.data;
    if (!snap) {
      return null;
    }
    const notification = snap.data();

    // Verifique se a notificação possui o ID do usuário de destino
    if (!notification.userId) {
      console.log('Sem userId na notificação.');
      return null;
    }

    // Use a instância do Firestore do próprio documento que acionou o trigger
    const db = event.data.ref.firestore;
    
    // Busque o perfil do usuário no Firestore para pegar o FCM Token
    const userDoc = await db.collection('users').doc(notification.userId).get();
    
    if (!userDoc.exists) {
      console.log('Usuário não encontrado.');
      return null;
    }

    const userData = userDoc.data();
    const fcmToken = userData.fcmToken;

    if (!fcmToken) {
      console.log(`Usuário ${notification.userId} não possui um token FCM registrado.`);
      return null;
    }

    const title = notification.senderName || notification.title?.split(':')[0] || 'SGT - Nova Notificação';
    const bodyText = notification.ticketTitle 
          ? `[${notification.ticketTitle}]\n${notification.textSnippet || notification.message}`
          : (notification.textSnippet || notification.message);

    const payload = {
      token: fcmToken,
      notification: {
        title: title,
        body: bodyText,
      },
      webpush: {
        fcmOptions: {
          link: notification.link ? `https://sgt-renato.web.app/?ticket=${notification.link}` : "https://sgt-renato.web.app"
        },
        notification: {
          icon: '/vite.svg',
          badge: '/vite.svg'
        }
      }
    };

    try {
      const response = await admin.messaging().send(payload);
      console.log('Notificação push enviada com sucesso:', response);
    } catch (error) {
      console.error('Erro ao enviar push notification:', error);
      
      // Se o token for inválido, podemos querer removê-lo do banco
      if (error.code === 'messaging/invalid-registration-token' ||
          error.code === 'messaging/registration-token-not-registered') {
        console.log('Removendo token inválido do usuário.');
        await db.collection('users').doc(notification.userId).update({
          fcmToken: admin.firestore.FieldValue.delete()
        });
      }
    }
  });

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { GoogleGenerativeAI } = require("@google/generative-ai");

exports.generateFunctionalSpec = onCall({
    maxInstances: 10,
    timeoutSeconds: 540,
    memory: "512MiB"
}, async (request) => {
    const { apiKey, initialPrompt, userRequirements, previousMarkdown, userAdjustments, attachments, specType = 'EF' } = request.data;

    if (!apiKey) {
        throw new HttpsError("invalid-argument", "API Key do Gemini não está configurada.");
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    
    let finalPrompt = '';

    // Adicionar textos extraídos dos arquivos (.txt, .md) aos requisitos
    let finalRequirements = userRequirements || '';
    const validAttachments = attachments || [];
    validAttachments.forEach(att => {
        if (att.mimeType === 'text/plain' || att.mimeType === 'text/markdown') {
            finalRequirements += `\n\n--- CONTEÚDO DO ANEXO (${att.name}) ---\n${att.text}\n`;
        }
    });

    if (specType === 'ET') {
        if (previousMarkdown && userAdjustments) {
            finalPrompt = `
${initialPrompt}

--- VERSÃO ATUAL DA ESPECIFICAÇÃO TÉCNICA ---
${previousMarkdown}

--- SOLICITAÇÃO DE AJUSTE DO USUÁRIO ---
${userAdjustments}

REGRAS CRÍTICAS DE GERAÇÃO:
1. ESTRUTURA RIGOROSA: A sua resposta deve ser APENAS o conteúdo da Especificação em formato Markdown. Aplique os ajustes solicitados seguindo rigorosamente a estrutura e template originais.
2. RETENÇÃO TOTAL (PROIBIDO RESUMIR): É terminantemente PROIBIDO resumir, abreviar ou parafrasear o conteúdo original. Se o usuário forneceu listas, regras ou critérios, você deve COPIAR EXATAMENTE o texto original (Ctrl+C / Ctrl+V) e apenas adicionar/expandir novos pontos.
3. DIAGRAMAS E VISUAL: Sempre preserve e expanda os diagramas visuais (Mermaid) e tabelas.
4. AUTO-CORREÇÃO DE SINTAXE (CRÍTICO): O sistema renderiza apenas "Mermaid.js" padrão. Não utilize "usecaseDiagram" ou "actor" (sintaxe PlantUML). Se houver fluxos de arquitetura, converta-os OBRIGATORIAMENTE para "flowchart TD" ou "flowchart LR" no formato Mermaid válido.
5. Não adicione saudações, conclusões ou explicações fora do Markdown.
            `.trim();
        } else {
            finalPrompt = `
${initialPrompt}

--- REQUISITOS DO USUÁRIO E CONTEXTO ---
${finalRequirements}

REGRAS CRÍTICAS DE GERAÇÃO:
1. ESTRUTURA RIGOROSA (9 TÓPICOS): A sua resposta deve ser APENAS o conteúdo da Especificação em formato Markdown. OS TÍTULOS DOS TÓPICOS DEVEM SER EXATAMENTE ESTES (NÃO MUDE UMA VÍRGULA):
   # 1. Objetivo
   # 2. Visão técnica da solução
   # 3. Arquitetura
   # 4. Detalhamento das alterações técnicas
   # 5. Dados e banco de dados
   # 6. Estratégia de testes técnicos
   # 7. Impactos, riscos e dependências técnicas
   # 8. Referências e anexos técnicos
   # 9. Glossário técnico

2. CONTEÚDO DE CADA TÓPICO: Siga as diretrizes abaixo para preencher cada um dos tópicos acima:
   - Objetivo: Detalhar a solução técnica descrevendo arquitetura, componentes, integrações, alterações, dados, etc.
   - Visão técnica da solução: Solução técnica proposta de forma objetiva, sem regras funcionais.
   - Arquitetura: Registrar arquitetura, componentes, pipelines. Usar mermaid para desenhos. Incluir: Arquitetura da Solução, Detalhamento das Alterações Técnicas, Configurações Específicas, Pipelines de Build/Deploy.
   - Detalhamento das alterações técnicas: Alterações em frontend, backend/serviços, jobs, relatórios, logs, tratamento de erro.
   - Dados e banco de dados: Bancos de dados, Tabelas, Procedures afetados.
   - Estratégia de testes técnicos: Tabela com Unitário, Integração, API, Performance, Segurança, Regressão.
   - Impactos, riscos e dependências técnicas: Tabela de riscos RT-001 e listar dependências técnicas, de negócio, impacto em sistemas, usuários e infraestrutura.
   - Referências e anexos técnicos: Links para documentos, demandas relacionadas.
   - Glossário técnico: Tabela com Termo/sigla e Definição.

3. INFORMAÇÕES AUSENTES: Se os "Requisitos do Usuário" não fornecerem informações suficientes para preencher um determinado tópico do template, você DEVE gerar o título do tópico normalmente e inserir como conteúdo exatamente este texto: "[PENDENTE: Informação técnica ausente no requisito original]".
3. NÍVEL DE DETALHE EXTREMO: Defina nomes de tabelas, atributos de banco de dados, payloads de API (JSON), endpoints, verbos HTTP e códigos de status esperados quando for pertinente.
4. DIAGRAMAS E VISUAL: Use a sessão 3 para gerar e preservar diagramas visuais (Mermaid). A renderização aceita APENAS sintaxe padrão do Mermaid.js. Não suportamos PlantUML.
5. Não adicione saudações, conclusões verbais ou explicações fora do Markdown. Não crie um tópico de Sumário, pois o sistema já gera índices automaticamente.
            `.trim();
        }
    } else {
        // EF Rules
        if (previousMarkdown && userAdjustments) {
            finalPrompt = `
${initialPrompt}

--- VERSÃO ATUAL DA ESPECIFICAÇÃO ---
${previousMarkdown}

--- SOLICITAÇÃO DE AJUSTE DO USUÁRIO ---
${userAdjustments}

REGRAS CRÍTICAS DE GERAÇÃO:
1. ESTRUTURA RIGOROSA: A sua resposta deve ser APENAS o conteúdo da Especificação em formato Markdown. Aplique os ajustes solicitados seguindo rigorosamente a estrutura e template originais.
2. RETENÇÃO TOTAL (PROIBIDO RESUMIR): É terminantemente PROIBIDO resumir, abreviar ou parafrasear o conteúdo original. Se o usuário forneceu listas, regras ou critérios, você deve COPIAR EXATAMENTE o texto original (Ctrl+C / Ctrl+V) e apenas adicionar/expandir novos pontos.
3. DIAGRAMAS E VISUAL: Sempre preserve e expanda os diagramas visuais (Mermaid) e tabelas.
4. AUTO-CORREÇÃO DE SINTAXE (CRÍTICO): O sistema renderiza apenas "Mermaid.js" padrão. Não utilize "usecaseDiagram" ou "actor" (sintaxe PlantUML). Se houver fluxos de caso de uso, converta-os OBRIGATORIAMENTE para "flowchart TD" ou "flowchart LR" no formato Mermaid válido.
5. Não adicione saudações, conclusões ou explicações fora do Markdown.
            `.trim();
        } else {
            finalPrompt = `
${initialPrompt}

--- REQUISITOS DO USUÁRIO E CONTEXTO ---
${finalRequirements}

REGRAS CRÍTICAS DE GERAÇÃO:
1. ESTRUTURA RIGOROSA (12 TÓPICOS): A sua resposta deve ser APENAS o conteúdo da Especificação em formato Markdown, contendo OBRIGATORIAMENTE OS 12 TÓPICOS ABAIXO, NA ORDEM EXATA:
   1. Plano de comunicação (Momento [Pré-deploy, deploy, pós-deploy], Público, Canal, Conteúdo)
   2. Objetivo
   3. Contexto e Justificativa de Negócio
   4. Escopo Funcional
   5. Requisitos Funcionais (RF-001 - Descrição, Atores, Resultado. OBRIGATÓRIO: Tabela de "Alterações funcionais em tela, relatório ou processo" com as colunas: Campo/elemento, Descrição funcional, Tipo/formato, Obrigatório, Regra/domínio, Exemplo).
   6. Requisitos Não Funcionais (Listar explicitamente itens que não serão tratados nesta demanda para evitar interpretações divergentes).
   7. Diagramas e Fluxos Visuais (Mermaid) (Desenhar fluxos de sistema, sequência, estados ou casos de uso pertinentes aos requisitos).
   8. Regras de Negócio (RN-001 - Fluxo Principal, Alternativos, Exceção, Validações obrigatórias, Permissões funcionais, Cálculos).
   9. Premissas, restrições, riscos e dependências (OBRIGATÓRIO: Uma tabela para Premissas com [ID, Premissa, Responsável] e uma tabela para Restrições com [ID, Restrição, Impacto funcional]).
   10. Critérios de Aceite
   11. Anexos funcionais (Apenas citar necessidade de mockups/regras).
   12. Glossário (OBRIGATÓRIO: Tabela com [Termo/sigla, Definição]).

2. INFORMAÇÕES AUSENTES: Se os "Requisitos do Usuário" não fornecerem informações suficientes para preencher um determinado tópico do template (dos 12 acima), você DEVE gerar o título do tópico normalmente (Ex: "# 10. Critérios de Aceite") e inserir como conteúdo exatamente este texto: "[PENDENTE: Informação ausente no requisito original]".
3. RETENÇÃO TOTAL (PROIBIDO RESUMIR): É terminantemente PROIBIDO resumir, abreviar ou parafrasear. Se o usuário forneceu textos densos, cenários BDD, regras de negócio ou Critérios de Aceite, você DEVE preservar as sentenças originais (copiar e colar o texto base) e APENAS EXPANDIR adicionando novos cenários ou detalhes que faltaram. Nunca condense listas.
4. DIAGRAMAS E VISUAL: Use a sessão 7 para gerar e preservar diagramas visuais (Mermaid). A renderização aceita APENAS sintaxe padrão do Mermaid.js. Não suportamos "usecaseDiagram", "actor" ou PlantUML. Caso haja diagramas de uso na origem, converta-os OBRIGATORIAMENTE para um Diagrama de Fluxo (flowchart TD/LR) em sintaxe Mermaid válida.
5. ENROBUSTECIMENTO: Transforme anotações em uma especificação de nível Sênior/Especialista. Expanda os conceitos com casos de borda (sad paths), tratamentos de erro, regras de validação e requisitos não-funcionais (performance, segurança).
6. Não adicione saudações, conclusões verbais ou explicações fora do Markdown. Não crie um tópico de Sumário, pois o sistema já gera índices automaticamente.
            `.trim();
        }
    }

    const tryGenerateWithModel = async (modelName) => {
        const model = genAI.getGenerativeModel({ model: modelName });
        
        // Separa os anexos que devem ser enviados via inlineData (imagens e PDFs)
        const mediaAttachments = validAttachments.filter(a => 
            a.mimeType === 'application/pdf' || a.mimeType.startsWith('image/')
        );
        
        if (mediaAttachments.length === 0) {
            return await model.generateContent(finalPrompt);
        } else {
            const promptParts = [ finalPrompt ];
            mediaAttachments.forEach(att => {
                if (att.data) {
                    promptParts.push({
                        inlineData: {
                            data: att.data,
                            mimeType: att.mimeType
                        }
                    });
                }
            });
            return await model.generateContent(promptParts);
        }
    };

    let result;
    try {
        result = await tryGenerateWithModel("gemini-3.1-pro");
    } catch (err0) {
        console.warn("Falha com gemini-3.1-pro, tentando fallback gemini-3.5-flash...", err0);
        try {
            result = await tryGenerateWithModel("gemini-3.5-flash");
        } catch (err) {
            console.error("Falha com os modelos.", err);
            throw new HttpsError("internal", "Falha na comunicação com a API do Gemini: " + err.message);
        }
    }

    try {
        const response = await result.response;
        return { text: response.text() };
    } catch (error) {
        console.error("Erro ao processar resposta da especificação:", error);
        throw new HttpsError("internal", "Erro ao processar a resposta do Gemini: " + error.message);
    }
});

exports.importJiraTicket = onCall({
    maxInstances: 10,
    timeoutSeconds: 30,
    memory: "256MiB"
}, async (request) => {
    const { ticketKey } = request.data;

    if (!ticketKey) {
        throw new HttpsError("invalid-argument", "Chave do ticket (ticketKey) não fornecida.");
    }

    const token = process.env.JIRA_API_TOKEN;
    const email = process.env.JIRA_USER_EMAIL;
    const domain = process.env.JIRA_DOMAIN || 'jiracpfl.atlassian.net';

    if (!token || !email) {
        throw new HttpsError("failed-precondition", "Credenciais do Jira não configuradas no servidor.");
    }

    const authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;
    const jiraUrl = `https://${domain}/rest/api/3/issue/${ticketKey}?expand=changelog`;

    try {
        const response = await fetch(jiraUrl, {
            method: 'GET',
            headers: {
                'Authorization': authHeader,
                'Accept': 'application/json'
            }
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Jira retornou ${response.status}: ${errorText}`);
        }

        const data = await response.json();
        const fields = data.fields || {};
        const changelog = data.changelog || { histories: [] };

        const formatDate = (isoString) => {
            if (!isoString) return '';
            return isoString.split('T')[0];
        };

        const jiraDatesFlow = {
            dataAnaliseTshirt: formatDate(fields.created),
            tshirtEnviada: '',
            aprovacao1: '',
            planejamentoSLA: '',
            planejamentoEnviado: '',
            deadlineAprovacao: '',
            aprovacao2: formatDate(fields.customfield_10259),
            inicioDemanda: formatDate(fields.customfield_10260),
            dataEntregaPlanejada: '',
            dataEntrega: '',
            aprovacaoHomologacao: formatDate(fields.customfield_10432)
        };

        const sortedHistories = [...(changelog.histories || [])].sort((a, b) => new Date(a.created) - new Date(b.created));
        for (const history of sortedHistories) {
            const items = history.items || [];
            for (const item of items) {
                if (item.field === 'status') {
                    const statusStr = (item.toString || '').toLowerCase().trim();
                    const dateStr = formatDate(history.created);
                    
                    if (statusStr === 'aprovação interna ti' && !jiraDatesFlow.tshirtEnviada) {
                        jiraDatesFlow.tshirtEnviada = dateStr;
                    }
                    if (statusStr === 'planejamento atendimento' && !jiraDatesFlow.aprovacao1) {
                        jiraDatesFlow.aprovacao1 = dateStr;
                    }
                    if (statusStr === 'aprovação gerencial' && !jiraDatesFlow.planejamentoEnviado) {
                        jiraDatesFlow.planejamentoEnviado = dateStr;
                    }
                    if (statusStr === 'aprovação qa' && !jiraDatesFlow.dataEntrega) {
                        jiraDatesFlow.dataEntrega = dateStr;
                    }
                }
            }
        }
        
        // Tratar ADF (Atlassian Document Format) para extrair texto
        let description = '';
        if (fields.description) {
           if (typeof fields.description === 'string') {
               description = fields.description;
           } else if (fields.description.content) {
               description = fields.description.content.map(block => {
                   if (block.type === 'paragraph' && block.content) {
                       return block.content.map(textNode => textNode.text || '').join('');
                   }
                   if (block.type === 'bulletList' && block.content) {
                       return block.content.map(li => {
                          if (li.content && li.content[0] && li.content[0].content) {
                             return '- ' + li.content[0].content.map(t => t.text || '').join('');
                          }
                          return '- item';
                       }).join('\n');
                   }
                   return '';
               }).filter(t => t.length > 0).join('\n\n');
           }
        }

        return {
            code: data.key,
            title: fields.summary || '',
            description: description || '',
            priority: fields.priority?.name || 'Média',
            status: fields.status?.name || 'Aguardando Atendimento',
            jiraCreator: fields.creator?.displayName || fields.reporter?.displayName || '',
            jiraAssignee: fields.assignee?.displayName || '',
            jiraType: fields.issuetype?.name || '',
            jiraDueDate: fields.duedate || '',
            jiraEnvironment: (typeof fields.environment === 'string') ? fields.environment : '',
            jiraLabels: fields.labels || [],
            createdAt: fields.created,
            rawUrl: `https://${domain}/browse/${data.key}`,
            jiraDatesFlow,
            jiraAssociatedSystems: Array.isArray(fields.customfield_10325) ? fields.customfield_10325.map(s => s.value) : []
        };
    } catch (error) {
        console.error("Erro na integração com Jira:", error);
        throw new HttpsError("internal", "Falha de Leitura do Jira: " + error.message);
    }
});

const jiraGlobalSync = require("./jiraGlobalSync");
const { getFirestore } = require("firebase-admin/firestore");

exports.searchJiraTickets = onCall({
    maxInstances: 10,
    timeoutSeconds: 120,
    memory: "512MiB"
}, async (request) => {
    // Desembrulha payload: pode vir como request.data ou request.data.data
    let payload = request.data || {};
    if (payload.data && typeof payload.data === 'object' && !payload.jql) {
        payload = payload.data;
    }

    if (payload.approximateCount === true) {
        if (!payload.jql) {
            throw new HttpsError("invalid-argument", "jql é obrigatório para contagem aproximada.");
        }
        try {
            const token = process.env.JIRA_API_TOKEN;
            const email = process.env.JIRA_USER_EMAIL;
            const domain = process.env.JIRA_DOMAIN || "jiracpfl.atlassian.net";
            const authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;

            // Endpoint correto: /rest/api/3/search/jql (cursor-based, classic foi removido 410)
            // Usa maxResults:1 para ver se há pelo menos 1 resultado
            const jqlToSend = payload.jql || "";
            console.log("[searchJiraTickets] approximateCount JQL FULL:", jqlToSend);
            const rawResp = await fetch(`https://${domain}/rest/api/3/search/jql`, {
                method: "POST",
                headers: {
                    Authorization: authHeader,
                    Accept: "application/json",
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    jql: jqlToSend,
                    maxResults: 1,
                    fields: ["summary"],
                }),
            });

            const rawStatus = rawResp.status;
            let rawData = {};
            try { rawData = await rawResp.json(); } catch(_) {}

            console.log("[searchJiraTickets] approximateCount result:", JSON.stringify({
                httpStatus: rawStatus,
                issuesLength: (rawData.issues || []).length,
                isLast: rawData.isLast,
                errorMessages: rawData.errorMessages,
                topLevelKeys: Object.keys(rawData),
            }));

            if (!rawResp.ok) {
                throw new Error(`Jira retornou ${rawStatus}: ${JSON.stringify(rawData.errorMessages || rawData)}`);
            }

            // Se retornou pelo menos 1 issue, usa contagem paginada real
            if ((rawData.issues || []).length > 0 || rawData.isLast === false) {
                const count = await jiraGlobalSync.getApproxCount(jqlToSend);
                return { count, approximate: true };
            }

            // isLast:true + issues:[] = genuinamente 0 resultados para essas credenciais
            return { count: 0, approximate: false, jqlSent: jqlToSend.substring(0, 200) };
        } catch (error) {
            console.error("Erro na contagem Jira:", error);
            throw new HttpsError("failed-precondition", error.message || "Falha ao consultar contagem no Jira.");
        }
    }

    if (payload.operacao === true) {
        if (!payload.jql) {
            throw new HttpsError("invalid-argument", "jql é obrigatório para carga operação.");
        }
        try {
            return await jiraGlobalSync.searchOperacaoIssues({
                jql: payload.jql,
                nextPageToken: payload.nextPageToken || null,
                escopo: payload.escopo || null,
                syncBatch: payload.syncBatch || payload.escopo || null,
                maxResults: payload.maxResults || 50,
            });
        } catch (error) {
            console.error("Erro na busca operação Jira:", error);
            throw new HttpsError("failed-precondition", error.message || "Falha ao buscar tickets no Jira.");
        }
    }

    const token = process.env.JIRA_API_TOKEN;
    const email = process.env.JIRA_USER_EMAIL;
    const domain = process.env.JIRA_DOMAIN || 'jiracpfl.atlassian.net';

    if (!token || !email) {
        throw new HttpsError("failed-precondition", "Credenciais do Jira não configuradas no servidor.");
    }

    if (!payload.jql) {
        throw new HttpsError("invalid-argument", "jql é obrigatório para busca de tickets.");
    }

    const authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;
    const jql = payload.jql;
    const maxResults = payload.maxResults || 100;
    const nextPageToken = payload.nextPageToken || undefined;
    const jiraUrl = `https://${domain}/rest/api/3/search/jql`;

    try {
        const response = await fetch(jiraUrl, {
            method: 'POST',
            headers: {
                'Authorization': authHeader,
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                jql: jql,
                maxResults,
                ...(nextPageToken ? { nextPageToken } : {}),
                fields: ["summary", "description", "priority", "status", "creator", "reporter", "assignee", "issuetype", "duedate", "environment", "labels", "created"]
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Jira retornou ${response.status}: ${errorText}`);
        }

        const data = await response.json();
        const issues = data.issues || [];

        const mapped = issues.map(issue => {
            const fields = issue.fields || {};
            
            let description = '';
            if (fields.description) {
               if (typeof fields.description === 'string') {
                   description = fields.description;
               } else if (fields.description.content) {
                   description = fields.description.content.map(block => {
                       if (block.type === 'paragraph' && block.content) {
                           return block.content.map(textNode => textNode.text || '').join('');
                       }
                       if (block.type === 'bulletList' && block.content) {
                           return block.content.map(li => {
                              if (li.content && li.content[0] && li.content[0].content) {
                                 return '- ' + li.content[0].content.map(t => t.text || '').join('');
                              }
                              return '- item';
                           }).join('\n');
                       }
                       return '';
                   }).filter(t => t.length > 0).join('\n\n');
               }
            }

            return {
                code: issue.key,
                title: fields.summary || '',
                description: description || '',
                priority: fields.priority?.name || 'Média',
                status: fields.status?.name || 'Aguardando Atendimento',
                jiraCreator: fields.creator?.displayName || fields.reporter?.displayName || '',
                jiraAssignee: fields.assignee?.displayName || '',
                jiraType: fields.issuetype?.name || '',
                jiraDueDate: fields.duedate || '',
                jiraEnvironment: (typeof fields.environment === 'string') ? fields.environment : '',
                jiraLabels: fields.labels || [],
                createdAt: fields.created,
                rawUrl: `https://${domain}/browse/${issue.key}`
            };
        });

        return {
            issues: mapped,
            nextPageToken: data.nextPageToken || null,
            isLast: data.isLast !== false,
        };
    } catch (error) {
        console.error("Erro ao pesquisar no Jira:", error);
        throw new HttpsError("internal", "Falha de Pesquisa no Jira: " + error.message);
    }
});

const OPERACAO_SYNC_OPTIONS = {
    maxInstances: 3,
    timeoutSeconds: 540,
    memory: "1GiB",
};

async function assertOperacaoAdmin(request) {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Autenticação necessária.");
    }
    const userDoc = await getFirestore(undefined, "default").collection("users").doc(request.auth.uid).get();
    if (!userDoc.exists || userDoc.data().role !== "admin") {
        throw new HttpsError("permission-denied", "Apenas administradores podem gerenciar a carga Jira global.");
    }
}

exports.getJiraGlobalJqlConfig = onCall(OPERACAO_SYNC_OPTIONS, async (request) => {
    await assertOperacaoAdmin(request);
    try {
        return await jiraGlobalSync.getJqlConfig();
    } catch (error) {
        console.error("Erro ao carregar config JQL:", error);
        throw new HttpsError("internal", error.message);
    }
});

exports.previewJiraGlobalCarga = onCall(OPERACAO_SYNC_OPTIONS, async (request) => {
    await assertOperacaoAdmin(request);
    try {
        return await jiraGlobalSync.previewCarga();
    } catch (error) {
        console.error("Erro no preview Jira global:", error);
        throw new HttpsError("internal", error.message);
    }
});

exports.startJiraGlobalSync = onCall(OPERACAO_SYNC_OPTIONS, async (request) => {
    await assertOperacaoAdmin(request);
    const { totalEstimated } = request.data || {};
    try {
        return await jiraGlobalSync.createSyncRun({
            startedBy: request.auth.uid,
            totalEstimated: totalEstimated || 0,
        });
    } catch (error) {
        console.error("Erro ao iniciar sync Jira global:", error);
        throw new HttpsError("internal", error.message);
    }
});

exports.processJiraGlobalSyncStep = onCall(OPERACAO_SYNC_OPTIONS, async (request) => {
    await assertOperacaoAdmin(request);
    const { runId } = request.data || {};
    if (!runId) {
        throw new HttpsError("invalid-argument", "runId é obrigatório.");
    }
    try {
        return await jiraGlobalSync.processSyncStep(runId);
    } catch (error) {
        console.error("Erro no passo de sync Jira global:", error);
        const db = getFirestore(undefined, "default");
        await db.collection("jira_sync_runs").doc(runId).set({
            status: "error",
            error: error.message,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        throw new HttpsError("internal", error.message);
    }
});

exports.getJiraGlobalSyncStatus = onCall({
    maxInstances: 10,
    timeoutSeconds: 30,
    memory: "256MiB",
}, async (request) => {
    await assertOperacaoAdmin(request);
    const { runId } = request.data || {};
    if (!runId) {
        throw new HttpsError("invalid-argument", "runId é obrigatório.");
    }
    try {
        return await jiraGlobalSync.getSyncStatus(runId);
    } catch (error) {
        console.error("Erro ao consultar status sync:", error);
        throw new HttpsError("internal", error.message);
    }
});

exports.getOperacaoRadarBootstrap = onCall(
    {
        maxInstances: 5,
        timeoutSeconds: 60,
        memory: "512MiB",
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "Autenticação necessária.");
        }

        try {
            const db = getFirestore(undefined, "default");

            const operacaoStatsSnap = await db.collection("operacao_stats").doc("summary").get();
            const stats = operacaoStatsSnap.exists ? operacaoStatsSnap.data() : null;

            // squads
            const squadsSnap = await db.collection("squads").get();
            const squads = squadsSnap.docs
                .map((d) => ({ id: d.id, ...d.data() }))
                .sort((a, b) => String(a.sigla || a.name || "").localeCompare(String(b.sigla || b.name || ''), 'pt-BR'));

            // grupos
            const gruposSnap = await db.collection("grupo_atendimento").get();
            const grupos = gruposSnap.docs
                .map((d) => {
                    const nome = d.data().nome || d.id;
                    return { id: nome, nome, total: 0 };
                })
                .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

            // helper para squadGrupoMap (mesma lógica do front)
            const ticketGrupoNames = (ticket) => [ticket.grupoSuporte, ticket.grupoSolucionador].filter(Boolean);

            const buildSquadGrupoMap = (squads, grupoNames) => {
                const map = new Map();
                for (const squad of squads) {
                    const sigla = String(squad.sigla || '').trim().toUpperCase();
                    const nome = String(squad.name || squad.nome || '').trim().toUpperCase();
                    const tokens = [sigla, ...nome.split(/\s+/).filter((t) => t.length >= 3)];
                    const matches = grupoNames.filter((grupo) => {
                        const g = grupo.toUpperCase();
                        return tokens.some((token) => token && g.includes(token));
                    });
                    map.set(squad.id, matches);
                }
                return map;
            };

            const squadOptions = squads.map((s) => ({
                id: s.id,
                nome: s.name || s.nome || s.sigla || s.id,
                sigla: s.sigla || '',
                total: 0,
            }));

            const squadGrupoMap = buildSquadGrupoMap(squads, grupos.map((g) => g.nome));

            // statsRadar (usa regras do front, reimplementar mínimo compatível)
            const ESCOPO_RADAR_ORDER = [
                { key: 'PROBLEMAS', label: 'PROBLEMAS', color: '#f87171' },
                { key: 'DEMANDA FAST', label: 'DEMANDA FAST', color: '#fb923c' },
                { key: 'DEMANDA', label: 'DEMANDA', color: '#facc15' },
                { key: 'INCIDENTE', label: 'INCIDENTE', color: '#4ade80' },
                { key: 'SOLICITACAO', label: 'SOLICITAÇÃO', color: '#22d3ee' },
                { key: 'CATALOGO', label: 'CATÁLOGO', color: '#a78bfa' },
            ];

            const normalizeEscopoKey = (raw) => {
                const value = String(raw || '')
                    .trim()
                    .toUpperCase()
                    .replace(/\s+/g, ' ');
                if (!value) return '';
                if (value.startsWith('SOLICIT')) return 'SOLICITACAO';
                if (value.startsWith('CATAL')) return 'CATALOGO';
                return value;
            };

            const buildStatusOptionsFromStats = (st) => {
                const byStatus = st?.byStatus || {};
                return Object.entries(byStatus)
                    .map(([nome, total]) => ({ id: nome, nome, total: Number(total) || 0 }))
                    .filter((item) => item.total > 0)
                    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
            };

            // statsRadar: se stats.radarByEscopo existir, a app já sabe interpretar; aqui mantemos fallback simples
            let statsRadar = null;
            if (stats?.radarByEscopo && Array.isArray(stats.radarByEscopo) && stats.radarByEscopo.length) {
                const escopos = stats.radarByEscopo
                    .map((item) => {
                        const meta = ESCOPO_RADAR_ORDER.find((e) => e.key === (item.key || item.label));
                        const key = meta ? meta.key : (item.key || item.label);
                        const meta2 = meta || { key, label: key, color: '#22d3ee' };
                        return {
                            key: meta2.key,
                            label: item.label || meta2.label,
                            color: item.color || meta2.color,
                            total: Number(item.total) || 0,
                            issueTypes: item.issueTypes || [],
                        };
                    })
                    .filter((x) => x.total > 0);

                const total = Number(stats.totalTicketsExact) || Number(stats.totalTickets) || escopos.reduce((a, b) => a + b.total, 0) || 0;
                if (total || escopos.length) statsRadar = { total, escopos };
            }

            let statuses = buildStatusOptionsFromStats(stats);

            // Se byStatus vier vazio no doc agregado, NÃO varremos tickets_global (custoso/lento).
            // O painel exibirá sem opções de status até a próxima carga popular operacao_stats/summary.
            if (!Array.isArray(statuses)) statuses = [];

            // squads totals por grupo: não calculado aqui por performance (feito no front quando filtra)
            squadOptions.forEach((sq) => { sq.total = 0; });

            // squadGrupoMap (precisa serializável). No front espera Map, mas no bootstrap é colocado na store.
            const squadGrupoMapSerializable = {};
            for (const [k, v] of squadGrupoMap.entries()) squadGrupoMapSerializable[k] = v;

            // statsRadar: se ainda nulo, usa contagens agregadas por escopo (6 aggregation queries,
            // baratas e rápidas — NÃO faz full-scan de tickets_global).
            if (!statsRadar) {
                const countEntries = await Promise.all(
                    ESCOPO_RADAR_ORDER.map(async (item) => {
                        const snap = await db
                            .collection("tickets_global")
                            .where("escopo", "==", item.key)
                            .count()
                            .get();
                        return [item.key, snap.data().count || 0];
                    })
                );
                const countsByKey = Object.fromEntries(countEntries);
                statsRadar = {
                    total: Object.values(countsByKey).reduce((a, b) => a + b, 0),
                    escopos: ESCOPO_RADAR_ORDER
                        .filter((item) => countsByKey[item.key] > 0)
                        .map((item) => ({
                            key: item.key,
                            label: item.label,
                            color: item.color,
                            total: countsByKey[item.key],
                            issueTypes: [],
                        })),
                };
            }

            return {
                stats,
                statsRadar,
                squads,
                filterOptions: {
                    grupos,
                    squads: squadOptions,
                    statuses,
                },
                // retorna serializável
                squadGrupoMap: squadGrupoMapSerializable,
            };
        } catch (error) {
            console.error("Erro ao carregar bootstrap radar operação:", error);
            throw new HttpsError("internal", error.message || String(error));
        }
    }
);

exports.getOperacaoStats = onCall({
    maxInstances: 10,
    timeoutSeconds: 30,
    memory: "256MiB",
}, async (request) => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Autenticação necessária.");
    }
    try {
        return await jiraGlobalSync.getOperacaoStats();
    } catch (error) {
        console.error("Erro ao carregar stats operação:", error);
        throw new HttpsError("internal", error.message);
    }
});

/**
 * Atualização de tickets existentes via JQL de recência (sem restrição de grupo/fila).
 * Busca tickets modificados recentemente no Jira e atualiza o Firestore preservando
 * o escopo/syncBatch já gravado (evita reclassificação indevida).
 *
 * Parâmetros:
 *   jql           {string}  JQL a executar (ex: "project = SERVICE AND updated >= -7d ORDER BY key")
 *   nextPageToken {string?} Token de paginação cursor-based
 *   maxResults    {number?} Máximo de tickets por chamada (padrão 50, máximo 100)
 */
/**
 * Atualiza APENAS status e grupos de uma lista de issueKeys existentes no SGT.
 * Parâmetros: { issueKeys: string[] }
 */
exports.refreshTicketsStatus = onCall(OPERACAO_SYNC_OPTIONS, async (request) => {
    await assertOperacaoAdmin(request);
    const { issueKeys } = request.data || {};
    if (!Array.isArray(issueKeys) || issueKeys.length === 0) {
        throw new HttpsError("invalid-argument", "issueKeys deve ser um array não-vazio.");
    }
    if (issueKeys.length > 100) {
        throw new HttpsError("invalid-argument", "Máximo de 100 issueKeys por chamada.");
    }
    try {
        return await jiraGlobalSync.refreshTicketsByKeys({ issueKeys });
    } catch (error) {
        console.error("Erro ao atualizar tickets (refresh):", error);
        throw new HttpsError("internal", error.message);
    }
});

/**
 * Lista issueKeys de tickets_global para paginação pelo frontend.
 * Parâmetros: { lastDocId?: string, limit?: number, onlyOpen?: boolean }
 */
exports.listTicketKeysForRefresh = onCall({
    maxInstances: 5, timeoutSeconds: 60, memory: "256MiB",
}, async (request) => {
    await assertOperacaoAdmin(request);
    const { lastDocId, limit, onlyOpen, escopo } = request.data || {};
    try {
        return await jiraGlobalSync.listTicketKeys({
            lastDocId: lastDocId || null,
            limit: Math.min(Number(limit) || 50, 200),
            onlyOpen: !!onlyOpen,
            escopo: escopo || null,
        });
    } catch (error) {
        console.error("Erro ao listar ticket keys:", error);
        throw new HttpsError("internal", error.message);
    }
});

/**
 * Cloud Function HTTP: List all JQL configurations
 * Requer autenticação de admin
 */
exports.listJqlConfigsHttp = onRequest(async (request, response) => {
    if (request.method !== "GET") {
        response.status(405).json({ ok: false, error: "Method Not Allowed. Use GET." });
        return;
    }

    try {
        await requireAdminFromAuthorization(request);
        const configs = await jiraGlobalSync.listJqlConfigs();
        response.status(200).json({ ok: true, configs });
    } catch (e) {
        const statusCode = e?.code === "permission-denied" ? 403 : e?.code === "unauthenticated" ? 401 : 500;
        response.status(statusCode).json({ ok: false, error: e?.message || String(e) });
    }
});

/**
 * Cloud Function HTTP: Save/Update a JQL configuration
 * Requer autenticação de admin
 * Body: { escopoId, jql, description? }
 */
exports.saveJqlConfigHttp = onRequest(async (request, response) => {
    if (request.method !== "POST") {
        response.status(405).json({ ok: false, error: "Method Not Allowed. Use POST." });
        return;
    }

    try {
        const uid = await requireAdminFromAuthorization(request);
        const { escopoId, jql, description } = request.body || {};

        if (!escopoId || !jql) {
            response.status(400).json({ ok: false, error: "escopoId e jql são obrigatórios." });
            return;
        }

        await jiraGlobalSync.saveJqlConfig({
            escopoId,
            jql,
            updatedBy: uid,
            description: description || null,
        });

        response.status(200).json({ ok: true, message: "JQL salva com sucesso." });
    } catch (e) {
        const statusCode = e?.code === "permission-denied" ? 403 : e?.code === "unauthenticated" ? 401 : 500;
        response.status(statusCode).json({ ok: false, error: e?.message || String(e) });
    }
});

/**
 * Cloud Function HTTP: Delete a JQL configuration
 * Requer autenticação de admin
 * Body: { escopoId }
 */
exports.deleteJqlConfigHttp = onRequest(async (request, response) => {
    if (request.method !== "POST") {
        response.status(405).json({ ok: false, error: "Method Not Allowed. Use POST." });
        return;
    }

    try {
        await requireAdminFromAuthorization(request);
        const { escopoId } = request.body || {};

        if (!escopoId) {
            response.status(400).json({ ok: false, error: "escopoId é obrigatório." });
            return;
        }

        const db = getFirestore(undefined, "default");
        await db.collection("jql_configs").doc(escopoId).delete();

        response.status(200).json({ ok: true, message: "JQL deletada com sucesso." });
    } catch (e) {
        const statusCode = e?.code === "permission-denied" ? 403 : e?.code === "unauthenticated" ? 401 : 500;
        response.status(statusCode).json({ ok: false, error: e?.message || String(e) });
    }
});

function requireAdminFromAuthorization(request) {
  return (async () => {
    const authHeader = request.headers.authorization || request.headers.Authorization;
    if (!authHeader || typeof authHeader !== "string") {
      throw new HttpsError("unauthenticated", "Authorization Bearer token necessário.");
    }
    const match = authHeader.match(/^Bearer (.+)$/);
    if (!match) {
      throw new HttpsError("unauthenticated", "Formato Authorization inválido. Use: Bearer <ID_TOKEN>.");
    }
    const token = match[1];

    const decoded = await admin.auth().verifyIdToken(token);
    const uid = decoded.uid;

    const fs = getFirestore(undefined, "default");
    const userDoc = await fs.collection("users").doc(uid).get();
    if (!userDoc.exists) {
      throw new HttpsError("permission-denied", "Usuário não encontrado para checagem de admin.");
    }
    if (userDoc.data()?.role !== "admin") {
      throw new HttpsError("permission-denied", "Apenas administradores podem executar este endpoint.");
    }
    return uid;
  })();
}

const FIELDS = [
  "cidade",
  "contrato",
  "dataInicio",
  "dataNascimento",
  "foundation",
  "perfilNTT",
  "perfilRatecard",
  "senioridade",
  "status",
  "uf",
];

exports.seedSquadRoles = onCall({
    maxInstances: 1,
    timeoutSeconds: 30,
    memory: "256MiB",
}, async (request) => {
    // Requer autenticação de admin
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Autenticação necessária.");
    }

    const db = getFirestore(undefined, "default");
    const userDoc = await db.collection("users").doc(request.auth.uid).get();
    
    if (!userDoc.exists || userDoc.data()?.role !== "admin") {
        throw new HttpsError("permission-denied", "Apenas administradores podem seedear roles.");
    }

    try {
        const SQUAD_ROLES = [
            { name: "Arquiteto", description: "Responsável pela arquitetura e design de soluções", order: 1 },
            { name: "Developer", description: "Desenvolvedor de software", order: 2 },
            { name: "Functional", description: "Analista funcional", order: 3 },
            { name: "GP", description: "Gerente de Projeto", order: 4 },
            { name: "Scrum Master", description: "Scrum Master", order: 5 },
        ];

        let created = 0;
        let skipped = 0;

        for (const role of SQUAD_ROLES) {
            const docId = role.name.toLowerCase().replace(/\s+/g, "_");
            const ref = db.collection("squadroles").doc(docId);
            const existing = await ref.get();

            if (existing.exists) {
                skipped++;
                console.log(`[seedSquadRoles] Role ${role.name} já existe, pulando.`);
                continue;
            }

            const roleDoc = {
                name: role.name,
                description: role.description,
                order: role.order,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            };

            await ref.set(roleDoc);
            created++;
            console.log(`[seedSquadRoles] Role criada: ${role.name}`);
        }

        return {
            ok: true,
            created,
            skipped,
            message: `${created} roles criados, ${skipped} já existiam.`,
        };
    } catch (error) {
        console.error("[seedSquadRoles] ERROR:", error);
        throw new HttpsError("internal", error.message || String(error));
    }
});

exports.enrichUsersFromTeamHttp = onRequest(async (request, response) => {
  if (request.method !== "POST") {
    response.status(405).json({ ok: false, error: "Method Not Allowed. Use POST." });
    return;
  }

  try {
    await requireAdminFromAuthorization(request);

    const db = getFirestore(undefined, "default");

    const teamSnap = await db.collection("team").get();

    let updated = 0;
    let skippedNoEmail = 0;
    let skippedNoUser = 0;

    for (const teamDoc of teamSnap.docs) {
      const teamData = teamDoc.data() || {};
      const email = (teamData.email || "").toString().trim().toLowerCase();
      if (!email) {
        skippedNoEmail++;
        continue;
      }

      const usersQuery = db.collection("users").where("email", "==", email).limit(10);
      const usersSnap = await usersQuery.get();

      if (usersSnap.empty) {
        skippedNoUser++;
        continue;
      }

      for (const userDoc of usersSnap.docs) {
        const userData = userDoc.data() || {};
        const patch = {};

        for (const field of FIELDS) {
          const incoming = teamData[field];
          const current = userData[field];

          const currentIsEmpty =
            current === null ||
            current === undefined ||
            (typeof current === "string" && current.trim() === "");

          if (!currentIsEmpty) continue;

          if (incoming === null || incoming === undefined) continue;
          patch[field] = incoming;
        }

        delete patch.email;
        delete patch.displayName;

        if (Object.keys(patch).length === 0) continue;

        await userDoc.ref.set(
          {
            ...patch,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        updated++;
      }
    }

    response.status(200).json({
      ok: true,
      updated,
      skippedNoEmail,
      skippedNoUser,
      totalTeamDocs: teamSnap.size,
    });
  } catch (e) {
    const statusCode = e?.code === "permission-denied" ? 403 : e?.code === "unauthenticated" ? 401 : 500;
    response.status(statusCode).json({
      ok: false,
      error: e?.message || String(e),
      code: e?.code || "unknown",
    });
  }
});

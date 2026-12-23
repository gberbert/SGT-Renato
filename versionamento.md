## v0.1.641
- Radar Operação — GERAL — melhorias adicionais nos filtros e gráficos:
  - **Indicador de carregamento**: badge "X/5 escopos" (índigo) durante o carregamento progressivo; badge "✓ N tickets" (verde) quando todos os 5 escopos GERAL estão carregados
  - **Filtro STATUS padrão**: inicializado com todos os status NÃO de nível CONCLUIDO via `workflow_statuses.nivel`, substituindo a lista hardcoded `GERAL_STATUS_EXCLUIDOS`
  - **Filtro FILA ATENDIMENTO**: removido da UI (grupoSuporte era no-op)
  - **Gráficos Donut, Por Escopo, Por Status**: dados de fila agora obtidos dinamicamente via `getTicketFila(t)` (statusToFila do workflow_statuses) com fallback para STATUS_FILA_BY_ESCOPO estático
  - **Click handlers Por Status**: atualizados para usar `getTicketFila` ao filtrar drill-down por fila
  - **Gráfico Por Classificação**: exibe badge de RESPONSÁVEL (do cadastro ticket_classificacoes) ao lado de cada classificação
  - **Planejamento de Ciclos**: filtro STATUS padrão já usava nivel CONCLUIDO do workflow_statuses (implementado em v0.1.637, confirmado funcional com carregamento progressivo)

## v0.1.640
- Radar Operação — GERAL — melhorias nos filtros e gráficos:
  - Filtro STATUS: multi-seleção agrupada por NÍVEL (do cadastro workflow_statuses em Configurações > Workflow); usa GroupedMultiSelectFilter; fallback para combobox simples quando cadastro vazio
  - Filtro FILA: opções dinâmicas dos `responsavel` do cadastro workflow_statuses (em vez de lista fixa); fallback para NTT Data/CPFL/CPFL Prevista
  - Filtro FILA ATENDIMENTO: removido da UI (grupoSuporte sempre empty set, sem impacto nos filtros)
  - Filtro GRUPO SOLUCIONADOR: escopo DEMANDA excluído da filtragem por grupo solucionador (apenas PROBLEMAS, FAST, INCIDENTE, SOLICITACAO)
  - Lógica de fila (`getTicketFila`): todos os gráficos e filtros usam `statusToFila` (mapa dinâmico de workflow_statuses) como prioridade; fallback para STATUS_FILA_BY_ESCOPO estático
  - Computed memos: `statusToFila`, `statusGroupsForFilter`, `filaOptionsFromWorkflow`, `classifToResponsavel`
  - Subscriptions: `subscribeToWorkflowStatuses` e `subscribeToTicketClassificacoes` adicionados ao componente

## v0.1.639
- Radar Operação - mesmas otimizações arquiteturais aplicadas ao Planejamento de Ciclos:
  - `loadTicketsData` agora usa `fetchTicketsForRoadmap` com carregamento PARALELO (Promise.all) em vez de `fetchTicketsGlobalForRadar` (scan sequencial paginado)
  - Mapa SLIM (~40 campos vs 60+) para todos os escopos — `estimativaMacroJira`, `estimativaTotal`, `motivoImpedimento`, `observacaoAdicional` incluídos para manter drill-table funcional
  - Renderização PROGRESSIVA: `ticketsCache` e `loadedEscopos` atualizados via `onBatch` assim que cada escopo termina — gráficos começam a renderizar antes de todos os 6 escopos terminarem
  - Cache sessionStorage persistido por escopo (mantém compatibilidade com restauração na sessão)

## v0.1.638
- Planejamento de Ciclos - otimização arquitetural de carregamento de tickets:
  - Carregamento PARALELO de todos os 6 escopos (Promise.all) em vez de sequencial — reduz latência total ao tempo do escopo mais lento
  - Mapa SLIM (mapSlimTicketDoc) para carga inicial: ~30 campos vs 60+, reduz payload de rede e uso de memória JS
  - Renderização PROGRESSIVA: lista de tickets aparece assim que o primeiro escopo termina, sem esperar todos os 6
  - Banner de progresso "X/6 escopos concluídos · Y tickets disponíveis" com spinner durante carga adicional
  - Detail-on-demand: ao clicar em um ticket slim, busca os dados completos (fetchTicketById) em background e enriquece o modal transparentemente; abre imediatamente com dados disponíveis
  - Cache inteligente: ticket enriquecido é salvo no cache em memória para aberturas subsequentes sem nova busca
  - @keyframes spin adicionado ao index.css para o spinner do banner de progresso

## v0.1.637
- Planejamento de Ciclos - corrige erro de memória 128MiB no Firestore: query por escopo agora pagina com PAGE_SIZE=500 via orderBy(documentId())+startAfter
- Planejamento de Ciclos - filtro STATUS: multi-seleção agrupada por NÍVEL (do cadastro workflow_statuses em Configurações > Workflow); padrão pré-seleciona todos os status exceto nível CONCLUIDO
- Planejamento de Ciclos - filtro CLASSIFICAÇÃO: multi-seleção agrupada por NÍVEL (do cadastro ticket_classificacoes)
- Planejamento de Ciclos - filtro FILAS: exibe RESPONSÁVEIS (campo responsavel) do cadastro de status (workflow_statuses), dinâmico
- Novo componente GroupedMultiSelectFilter com suporte a grupos, checkbox indeterminado por grupo e busca

## v0.1.618
**Data:** 21/12/2026
**Descrição:** Configurações → Sistemas → Gerenciar Sistemas — 3 novos campos por sistema: (1) **Status** (Ativo/Inativo) — select com indicador colorido (🟢/🔴), coluna na tabela com badge verde/vermelho, padrão "Ativo" para sistemas existentes sem o campo; (2) **Tecnologias** — multi-seleção por chips clicáveis (.NET, Visual Basic 6, Visual Basic .NET, Java, Python, Mobile, Acquia, SharePoint), armazenado como array no Firestore, coluna na tabela com badges azuis; (3) **Banco de Dados** — multi-seleção por chips clicáveis (Oracle, Postgresql, SQL Server), armazenado como array no Firestore, coluna na tabela com badges teal.

## v0.1.617
**Data:** 20/12/2026
**Descrição:** Financeiro — Termos — **Melhorias na grade de termos e exportação XLSX:** (1) Coluna **Nome do Termo** adicionada à tabela principal (após STATUS), com truncamento via ellipsis; (2) Coluna **Mês Fat.** adicionada (após Mês Ref.), exibindo o mês de faturamento previsto em ciano; (3) Coluna **Itens Adic.** adicionada (após Catálogo), mostrando a soma dos itens adicionais do termo em rosa/vermelho quando negativo; (4) Coluna **💰 Valor Total** destacada visualmente com fundo índigo sutil e bordas coloridas, font-size 14px / weight 900; (5) Botão **Excel** (verde) no toolbar exporta todos os termos filtrados para arquivo `.xlsx` com 13 colunas (Status, Nome, Contrato, Cód. Projeto, Mês Ref., Mês Fat., Tabela ARC, Alocações, Demandas, Dem. Fast, Catálogo, Itens Adicionais, Valor Total); (6) Colunas Nome Termo e Mês Fat. são ordenáveis pelo cabeçalho da tabela.

## v0.1.616
**Data:** 20/12/2026
**Descrição:** Radar Operação — Geral — **Filtro Fila pré-selecionado (NTT Data + CPFL):** o filtro de Fila na aba Geral agora é inicializado com NTT Data e CPFL selecionados por padrão, exibindo apenas tickets em filas ativas ao abrir a tela. O botão ✕ Limpar só aparece quando o filtro difere do padrão (sentinela `filaIsDefault`); ao limpar, o filtro retorna a NTT Data + CPFL em vez de ficar vazio. Melhoria de UX: a visão inicial já filtra tickets pertinentes sem ação manual.

## v0.1.615
**Data:** 20/12/2026
**Descrição:** Radar Operação — Geral — (1) **Squad para INCIDENTE/SOLICITACAO via de-para com grupo:** tickets dos escopos INCIDENTE e SOLICITACAO agora resolvem a squad pela coluna SQUAD usando o campo `grupoSolucionador`/`grupoSuporte` do ticket, fazendo um de-para com `sistemas.grupoSuporte → squadId → squad.name` (nova função `resolveSquadFromGrupo`). A resolução usa `resolveTicketSquadNames` unificado que tenta: (a) `squadPrincipal`, (b) `sistemasImpactados → squad`, (c) para INCIDENTE/SOLICITACAO: `grupoSolucionador → sistema → squad`. Aplicado na coluna SQUAD da tabela drill, nos filtros de Squad do GERAL e no novo gráfico. (2) **Novo gráfico "Por Escopo · Squad":** gráfico de barras horizontais segmentadas por squad, posicionado entre o donut de filas e o gráfico "Por Escopo" (por fila). Cada linha = um escopo; barra segmentada por squad com cores únicas via `hashColor`; cabeçalho com top-8 squads como legenda; legenda inferior com top-12 squads clicáveis (abre drill filtrado por squad); recolhível via toggle ▶/▼.

## v0.1.614
**Data:** 20/12/2026
**Descrição:** Configurações → Sistemas — 4 novos filtros multi-seleção: **Equipe**, **Classificação**, **Tipo de Atendimento** e **ARC/RRC** usando o componente `OperacaoMultiCombobox` (dropdown com busca + checkboxes + selecionar todos). Lógica de filtragem aplicada à tabela de sistemas. Botão "× Limpar filtros extras" exibido quando qualquer um dos 4 filtros está ativo.

## v0.1.613
**Data:** 20/12/2026
**Descrição:** Radar Operação — Geral — Cards por Escopo com seleção múltipla e gráfico recolhido por padrão: (1) Cards de totais por escopo (PROBLEMAS, DEMANDA FAST, DEMANDA, INCIDENTE, SOLICITACAO) agora permitem **seleção múltipla** — clicar em vários cards acumula a seleção no Set `geralActiveEscopo`, filtrando os gráficos inferiores para os escopos selecionados; drill-down é aberto apenas quando exatamente 1 escopo está ativo. (2) O gráfico de barras temporais (`OperacaoTicketsByPeriodChart`) agora começa **recolhido por padrão** — o header exibe "▼ Expandir gráfico" e só expande o corpo ao clicar; ao fechar via ✕ a seleção de escopos internos é limpa. Botão "✕ Limpar" do painel GERAL também reseta a seleção dos cards.

## v0.1.612
**Data:** 18/12/2026
**Descrição:** Exportar Relatório Completo (XLSX) — aba RESUMO agora usa corretamente os dados de Expenses e Receita da Estabilização (financeiro_expenses_estab / financeiro_receita_estab) quando o modo for Estabilização ou Comparativo; anteriormente usava sempre os dados de Estimativa independente do modo selecionado

# Versionamento do Projeto

## v0.1.611
- **Fix (Financeiro — Resumo — Exportar Relatório Completo XLSX):** A sheet **RESUMO** do arquivo exportado agora respeita a seleção de visão ativa no momento do clique. Quando **Estabilização** está selecionada, a planilha usa `rowsEstab` (horas e CSR de estabilização) e `horaAdicionaisEstab` para calcular custo de pessoas/HE-HN. Quando **Comparativo**, exporta colunas duplas `[Estima]` e `[Estab]` lado a lado por mês e no TOTAL para todos os projetos e seção consolidada. Quando **Estimativa** (padrão), mantém comportamento original.

## v0.1.610
- **Fix (Radar Operação — Geral — Cards por Escopo):** Cards grandes (PROBLEMAS, DEMANDA FAST, DEMANDA, INCIDENTE, SOLICITACAO) agora aplicam **todos os filtros ativos** do painel ao abrir o drill-down: Fila, Fila Atend. (grupoSuporte), Grupo Solucionador e Tipo — além de Status e Datas já aplicados anteriormente. Dependency array do `useCallback` atualizado com os 4 novos filtros.

## v0.1.609
- **Feature (Planejamento de Ciclos — Exportar XLSX):** Coluna **Classificação** adicionada ao arquivo XLSX exportado em Exportar XLSX, posicionada na 8ª coluna (após Impedido) tanto no cabeçalho quanto nos dados de cada linha. Lê o campo `t.classificacao` que agora é corretamente retornado por `mapFirestoreTicketDoc`.

## v0.1.608
- **Feature (Configurações — Usuários — Status):** Nova coluna **Status** na tabela de Gestão de Usuários com dropdown por linha (🟢 Ativo / 🔴 Bloqueado). Bloquear aplica diretamente. Desbloquear abre modal de senha de autorização com senha fixa `Fin@SGT2026` — senha incorreta exibe erro inline, correta salva `{ status: 'Ativo' }` via `updateDoc` em `users/{id}`.

## v0.1.607
- **Fix (Radar Operação — CLASSIFICAÇÃO em mapFirestoreTicketDoc):** Campo `classificacao` adicionado ao mapeamento explícito de campos em `mapFirestoreTicketDoc` em `operacaoRadarService.js`. Sem este campo na lista, todos os tickets retornados pelo `fetchTicketsForRoadmap` chegavam sem `classificacao`, fazendo o filtro de Classificação em Planejamento de Ciclos retornar zero resultados mesmo com o campo salvo no Firestore.

## v0.1.606
- **Fix (DemandaDetailsModal — CLASSIFICAÇÃO usa merged.classificacao):** Campo CLASSIFICAÇÃO no modal de detalhes do ticket agora lê de `merged.classificacao` (ticket + freshData do Firestore via subscription live) em vez de `ticket.classificacao` (prop que pode estar desatualizado). Corrige exibição de classificação recém-salva sem fechar e reabrir o modal.
- **Fix (PlanejamentoCiclo — sync _cache.tickets ao salvar campo):** `handleSaveField` agora sincroniza `_cache.tickets` ao atualizar qualquer campo via `setTickets`, garantindo que o filtro de Classificação funcione imediatamente após salvar sem necessidade de recarregar a página.

## v0.1.601
- **UX (Team — Subcontratados — Alertas — Calendário):** Layout da seção de vencimentos de contratos redesenhado no estilo Team Capacity: **calendário único navegável** (mês atual, setas ‹ ›) à esquerda e **lista de subcontratados com vencimento no mês selecionado** à direita. Cada item da lista exibe avatar, nome, contrato, data de vencimento e badge de urgência (VENCIDO / dias restantes). A lista é filtrada dinamicamente ao navegar entre meses.

## v0.1.600
- **Feature (Planejamento de Ciclos — Detalhes do Ticket — Classificação):** Campo **CLASSIFICAÇÃO** adicionado ao lado do campo IMPEDIDO na aba GERAL do `DemandaDetailsModal`. Em modo edição, apresenta dropdown filtrado pelos itens cadastrados em Configurações → Classificações com `escopoRelacionado` igual ao escopo do ticket (ex: ticket DEMANDA mostra apenas classificações de DEMANDA). Em modo leitura, exibe badge teal. Valor salvo no campo `classificacao` do documento `tickets_global`.

## v0.1.599
- **Feature (Configurações — Classificações):** Nova aba **🏷️ Classificações** em Configurações. Permite cadastrar classificações para os escopos dos tickets com os campos: **Escopo Relacionado** (DEMANDA, DEMANDA FAST, PROBLEMA, INCIDENTE, SOLICITACOES), **Tipo** (IMPEDIMENTO, FUNCIONAL) e **Classificação** (texto livre). Tabela com filtros por Escopo e Tipo. Modal de criação/edição. Dados persistidos na nova coleção Firestore `ticket_classificacoes`. Regra de segurança adicionada em `firestore.rules`.

## v0.1.598
- **Feature (Team — Tabela TEAM — Escopo Principal):** Coluna **Escopo Principal** adicionada à tabela da aba TEAM (badge teal), exibindo os escopos únicos do membro combinados com " + " (ex: Susten + Dem). Coluna **Cód. Projeto** revisada para exibir o valor completo sem truncamento. Coluna **Email** reduzida com truncamento via ellipsis. Exportação XLSX inclui coluna **Escopo Principal** após "Papel na Squad".

## v0.1.587
- **Feature (Configurações — Sistemas — Campos vinculados):** Modal de Gerenciar Sistema agora inclui 4 novos combobox de seleção única: Equipe, Classificação Sistemas, Tipo Atendimento e ARC/RRC. Tabelas de cada parâmetro exibem coluna **Descrição** (Equipe/Classificação/TipoAtendimento) e colunas de pricing (Preço, Total Sistemas, Vl. Mensal, Vl. Anual, Vl. Total 3 anos) para ARC/RRC. Modal de cadastro ARC/RRC inclui campo Preço e painel de totais calculados (read-only). Modais de Equipe, Classificação e Tipo Atendimento incluem campo Descrição.

## v0.1.586
- **Feature (Configurações — Sistemas — Parâmetros):** Sub-navegação adicionada dentro da aba Sistemas com 5 botões no estilo do layout de referência: 🖥️ Gerenciar Sistemas (lista existente), 👥 Equipe, 🏷️ Classificação Sistemas, 📋 Tipo Atendimento e ⚡ ARC/RRC. Cada seção exibe tabela com CRUD completo (adicionar, editar, excluir) persistido em Firestore com subscriptions em tempo real. Novas coleções: `equipes`, `classificacaoSistemas`, `tipoAtendimento`, `arcRrc`.

## v0.1.571
- **EXPENSES**: coluna 1 aumentada para 300px — textos longos como "Traspaso RC Cost Oct'26" exibidos integralmente
- **EXPENSES / TODOS**: alinhamento das colunas de meses corrigido nos cards de actualLineDetail (layout flex com 300px fixo)
- **EXPENSES / single-code**: alinhamento de colunas de meses corrigido nos cards L1/L2/L3 do actualLineDetail (flex: 0 0 300px)
- **RECEITA / EXPENSES snapshot**: botão "Atualizar Snapshot" reabilitado — funciona mesmo com controle fechado (estilo âmbar)
- **Snapshots RECEITA & EXPENSES**: save agora faz leitura direta do Firestore (documento completo, todos os meses) em vez do estado merged de 6 meses — elimina contaminação cross-period
- **Snapshots imutáveis para períodos passados**: RECEITA e EXPENSES exibem "🔒 Período encerrado" para períodos passados com snapshot existente, impedindo sobrescrita acidental (mesmo comportamento do HORA)

## v0.1.570
- Financeiro > Expenses > Importar Actual Line (EXT): **Preview** — coluna SUBCATEGORIA DESTINO nos itens filhos, resolvida por matching de prefixo do campo `Comment` contra o campo `comentario` das taxonomias cadastradas em Configurações → Financeiro → G/L Acct (match mais específico/longo primeiro via `resolveSubcategoria`)
- Financeiro > Expenses > Projeção Pendente: **hierarquia 3 níveis** (L1 = G/L Acct, L2 = Subcategoria com badge violet, L3 = linhas de comment editáveis); todos os níveis recolhidos por padrão; totais de coluna no cabeçalho da tabela (mês + grand total)
- Financeiro > Expenses > Confirmar Valores: **histórico completo** salvo em `financeiro_actual_line_history` com `projectCode`, `mode`, `confirmedAt`, `confirmedBy` e array `rows` com `glAcct`, `nomeAmigavel`, `subcategoria`, `comment`, `tipoCusto`, `category`, `values`

## v0.1.556
- Financeiro HORA/Estimativa: `closeControl` agora auto-salva snapshot de estimativa (`financeiro_hora_estimativa_snapshot`) antes de fechar o controle — garante que o período fechado sempre tenha um snapshot histórico congelado
- Financeiro HORA/Estimativa: botão "Salvar Snapshot" agora visível mesmo com controle fechado (amber) — permite admin salvar/corrigir snapshot corretivo para períodos encerrados; resolve erro de "Nenhum snapshot salvo para este período" ao navegar para meses anteriores
- Financeiro HORA: botão "🔄 Recarregar" ao lado do seletor de período — limpa o cache `sessionStorage` de configurações de capacidade (`financeiro_capacity_configs_v2_*`) e força releitura do Firestore; necessário quando o Team Capacity é atualizado após a Estimativa ter sido carregada (ex: corrigir horas de um membro em um mês específico sem precisar abrir nova sessão no browser)
- Financeiro EXPENSES: barra 📸 Snapshot na visão Estimativa — Live/Histórico toggle, salvar/atualizar snapshot; `closeControl` auto-salva snapshot; snapshot armazenado em `financeiro_expenses_snapshot/{periodoYM}` como `allData` keyed por projectCode; modo Histórico passa `snapshotData` para `FinanceiroExpenses` que exibe os valores congelados (read-only)
- Financeiro RECEITA: barra 📸 Snapshot na visão Estimativa — idêntico ao EXPENSES; `closeControl` auto-salva snapshot em `financeiro_receita_snapshot/{periodoYM}`; modo Histórico passa `snapshotData` para `FinanceiroReceita`
- Financeiro RESUMO: barra 📸 Snapshot na visão Estimativa — salva totais consolidados por projeto (custo, receita net, margem% por mês) em `financeiro_resumo_snapshot/{periodoYM}`; botão habilitado **somente** quando HORA + EXPENSES + RECEITA já possuem snapshot salvo (gate visual com indicadores ✓/✗ por aba); `closeControl` auto-salva o RESUMO após os outros 3
- Firestore rules: novas coleções `financeiro_expenses_snapshot`, `financeiro_receita_snapshot` e `financeiro_resumo_snapshot` com read/write para usuários autenticados

## v0.1.555
- Controle CAB: corrigido - apos salvar AMBIENTES AFETADOS, chama onSave para atualizar estado do parent (tickets) em tempo real, refletindo no Controle CAB sem reload

## v0.1.554
- Demanda Details Modal: AMBIENTES AFETADOS - sincroniza com freshData do Firestore para refletir valor salvo sem fechar o modal
- Gestao Release: secao "Sistemas Alterados" renomeada para "Ambientes Afetados"
- Controle CAB: corrigido hasSystem para suportar array de objetos {id,nome} do campo sistemasAfetados

## v0.1.553
- Demanda Details Modal: AMBIENTES AFETADOS agora salva imediatamente ao selecionar (nao depende do botao Salvar)
- Gestao Release > Controle CAB: respeita os filtros aplicados na barra de filtros do Planejamento de Ciclos (squad, status, etc)

## v0.1.552
- Demanda Details Modal: PLAN. HORAS DEMANDA FAST ao lado de ESTIMATIVA TOTAL; DEMANDA VULNERABILIDADE ao lado de SEVERIDADE; SQUAD PRINCIPAL, PACOTE, ADOCAO DE IA, AMBIENTES AFETADOS em uma linha; SISTEMAS AFETADOS renomeado para AMBIENTES AFETADOS

## v0.1.551
- Gestao Release: botoes Releases e Controle CAB para sub-visualizacoes
- Controle CAB: tabela agrupada por release com colunas dinamicas de Sistemas Alterados, mostrando X para sistemas impactados por cada ticket

## v0.1.550
- Gestao Release: contadores de escopo alinhados a direita nos cards
- Gestao Release: filtro por Status da Release ao lado do titulo (default: Unreleased); botao "Todos" para ver todas

## v0.1.549
- Release Notes: modal acessivel pelo icone 🚀 ao lado da versao no rodape do menu lateral; lista todas as versoes com mudancas classificadas em Nova Funcionalidade, Melhoria e Correcao; pesquisa por versao ou funcionalidade

## v0.1.548
- Gestao Release: contador de tickets por escopo (DEMANDA, DEMANDA FAST, etc.) em cada linha de pacote
- Gestao Release: badge de status da release clicavel para alterar diretamente (dropdown inline)

## v0.1.547
- Gestao Release: filtro por squad nos tickets do pacote selecionado
- Gestao Release > Nova Release: campo "Status da Release" (Unreleased/Released/Archived) e campo "Change" para vinculo do ticket
- Gestao Release: exibicao do status da release e change ticket nos cards da lista

## v0.1.546
- Planejamento > Planejamento de Ciclos: filtro de status inicializado automaticamente excluindo status terminais (Cancelada, Cancelado, Canceled, Concluída, Congelada, Fechada, Fechado, Horas Aprovadas, Horas Reprovadas, Reprovado, Resolvido)

## v0.1.545
- Financeiro > Termos: campo editável corrigido para FAT (H) em vez de EST. TOTAL; EST. TOTAL permanece somente leitura
- Financeiro > Abas DEMANDAS: marcação ✎ âmbar movida para coluna FAT (H) em vez de EST. TOTAL

## v0.1.544
- Financeiro > Termos: botão Editar disponível apenas quando o status do termo é "Criado"

## v0.1.543
- Financeiro > Termos > Gerenciar Termos: habilitada edição de horas (EST. TOTAL) nos blocos DEMANDAS e DEMANDAS FAST no modo edição do termo; valores ajustados manualmente ficam destacados em âmbar com indicador ✎ e botão de reset
- Financeiro > Abas DEMANDAS e DEMANDAS FAST: demandas com horas ajustadas manualmente no termo ficam marcadas com ✎ âmbar na coluna EST. TOTAL / PL. HRS FAST

## 0.1.540 - 2026-11-27
- **Feature (Adocao IA — Filtros interativos no painel de stats):** KPIs e breakdown de sub-status agora sao clicaveis e filtram a lista de tickets abaixo. Novos KPIs: **Com Esforco Manual** (tickets com `estimativaInterna` preenchido) e **Com Esforco IA** (tickets com `iaEsforcoComIA` preenchido), ambos clicaveis. KPI **Total Tickets** limpa o filtro ativo. Cada sub-status (Analise IA, Deploy QA, etc.) mostra linha **Nao informado** com contagem de tickets sem o campo preenchido. Banner azul indica filtro ativo com contagem `X de Y tickets` e botao Limpar. Cards ativos ganham borda colorida destacada.

## 0.1.539 - 2026-11-27
- **Feature (Planejamento de Ciclos — Adocao de IA — Stats):** Aba **ADOCAO DE IA** incrementada com painel de grandes numeros acima do agrupamento: Total de Tickets, Esforco Manual (h), Esforco com IA (h), Eficiencia global. Breakdown por sub-status (Status Adocao IA, Analise IA, Analise Humana, Deploy QA, Deploy PRD) mostrando contagem e % por valor. Botao **Modo IA** no toolbar: quando ativo exibe `iaAnaliseIA`, esforco manual, esforco IA e eficiencia% nas linhas dos tickets; oculta prioridade, pacote, % conclusao e % teste interno. Correcoes de sintaxe no `PlanejamentoCicloHelpers.jsx` (secao duplicada removida).

## 0.1.538 - 2026-11-27
- **Fix (Team — Subcontratados — Calendarios):** Calendarios de vencimento ampliados para 6 meses. Sistema de urgência por cores: **VENCIDO** (expirado, tachado + neon vermelho), **<=15 dias** (neon vermelho com glow), **<=20 dias** (âmbar/amarelo), **>20 dias** (indigo sutil, sem neon). Tooltip por dia mostra nome do membro e dias restantes/vencido. Legenda por data abaixo de cada mês com label de urgência. Badge `!` no cabeçalho do mês com vencimentos. `alertCount` conta apenas expired/critical.

## 0.1.537 - 2026-11-27
- **Feature (Team — Subcontratados — Alertas):** Aba SUBCONTRATADOS agora abre por padrão na visão **ALERTAS** com dois painéis: (1) calendários dos 3 meses vigentes marcando as datas de Fim Contrato dos membros subcontratados (highlight vermelho neon com tooltip do nome); (2) uso de saldo por empresa agrupando POs com barra de progresso colorida e alerta vermelho neon para empresas com >=80% utilizado. Botão renomeado de "GERENCIAR POs" para "GERENCIAR PURCHASE ORDERS (POs)". Badge de contagem de alertas no botão ALERTAS.

## 0.1.536 - 2026-11-27
- **Feature (Team — Subcontratados — Purchase Orders):** Nova aba **SUBCONTRATADOS** na tela Team. Botão **GERENCIAR POs** abre painel de gestão de Purchase Orders com tabela CRUD completa (criar, editar, excluir). Campos: Código PO, Empresa (dropdown Foundation), Saldo Total, Saldo Utilizado e Saldo Restante (calculado). Inputs financeiros com máscara pt-BR. Cards de totais consolidados (Total POs, Saldo Total, Utilizado, Restante) na toolbar. Linha de totais no rodapé da tabela. Nova coleção Firestore `purchase_orders` com regra de segurança adicionada.

## 0.1.535 - 2026-11-26
- **Fix (Team — Contratação — Saldos PO):** Campos financeiros alinhados em 3 colunas side-by-side (SALDO TOTAL, SALDO UTILIZADO, SALDO RESTANTE). Inputs editáveis com máscara financeira pt-BR (ex: `1.234,56`) via componente `CurrencyInput` (foco mostra valor bruto, blur formata). Alterações em `dataFimContrato`, `saldoTotalContrato` e `saldoUtilizado` agora registradas corretamente no histórico de alterações com labels legíveis e valores formatados (`R$ X.XXX,XX`). `persistVal` atualizado para serializar campos numéricos como `float`.

## 0.1.534 - 2026-11-26
- **Feature (Team — Contratação — Saldos PO):** Campos financeiros adicionados à aba Contratação do modal de detalhes do membro: **Saldo Total (PO)** (`saldoTotalContrato`) e **Saldo Utilizado** (`saldoUtilizado`) — editáveis como decimais em layout de duas colunas. **Saldo Restante** exibido como campo calculado somente-leitura (`saldoTotalContrato − saldoUtilizado`) com indicador colorido (verde positivo / vermelho negativo), visível apenas quando pelo menos um dos valores está preenchido.

## 0.1.533 - 2026-11-26
- **Feature (Team — Contratação):** Campo **FIM CONTRATO** (`dataFimContrato`) adicionado à aba Contratação do modal de detalhes do membro, posicionado ao lado de **INÍCIO CONTRATO** em layout de duas colunas. Label "INÍCIO NTT" renomeado para "INÍCIO CONTRATO".

## 0.1.531 - 2026-11-19
- **Fix (Radar Operação — Donut clicável):** Total central do gráfico donut na aba Geral agora é clicável e abre a tabela com todos os tickets filtrados.
- **Fix (Excel — GRUPO_SOLUCIONADOR):** Coluna renomeada de `FILA_ATENDIMENTO` para `GRUPO_SOLUCIONADOR`; campo corrigido para usar `grupoSolucionador` (campo correto do Firestore). Coluna `DATA_CRIACAO` adicionada ao export.
- **Fix (Carga Jira — status):** Campos `status`, `statusCategory`, `statusCategoryKey`, `resolution`, `resolvedAt` e `updatedAt` adicionados ao conjunto `ALWAYS_WRITE_FIELDS` — nunca são removidos do payload pelo null-stripping, garantindo que o status do Firestore sempre reflita o valor atual do Jira.
- **Fix (Carga Jira — statusHistory):** Ao detectar mudança de status entre o Firestore (SGT) e o Jira, registra automaticamente a transição como entrada `{fromStatus, toStatus, source: "sgt_sync"}` em `statusHistory` antes da sobrescrita, garantindo rastreabilidade completa do histórico de status.

## 0.1.529 - 2026-11-15
- **Refactor (WorkflowReferenceModal):** Novo módulo compartilhado `src/components/WorkflowReferenceModal.jsx` exportando as constantes de workflow (`WORKFLOW_STEPS_DEMANDAS`, `WORKFLOW_STEPS_FAST`, `WORKFLOW_STEPS_SERVICES`, `WORKFLOW_STEPS_PROBLEMAS`) e o componente `WorkflowModal`. Elimina duplicação entre `PlanejamentoCiclo.jsx` e `OperacaoHome.jsx`.
- **Refactor (PlanejamentoCiclo):** Componentes locais `FilaTag`, `EscopoTag` e `WorkflowModal` removidos; `WorkflowModal` agora importado de `WorkflowReferenceModal`; `WORKFLOW_STEPS_SERVICES` adicionado localmente para o mapa de fila.
- **Feature (Radar Operação — Fila por Status):** `OperacaoHome` importa os steps de workflow do módulo compartilhado, constrói `STATUS_FILA_BY_ESCOPO` e renderiza `FilaTagInline` (NTT Data / CPFL / CPFL Prevista) ao lado de cada status no breakdown de escopo. Stats por status usam `byStatusByEscopo` pré-computado do Firestore quando disponível, com fallback para scan local do `ticketsCache`.
- **Backend (jiraGlobalSync — byStatusByEscopo):** `incrementStatsCounters` agora computa e persiste a distribuição de status por escopo (`byStatusByEscopo`) em `operacao_stats/summary` via `FieldValue.increment`, mantendo contagem cumulativa precisa sem full-scan no cliente.
- **Feature (Financeiro — Termos — Valor Hora Override):** Campo **Valor Hora (R$/h)** adicionado ao cabeçalho do `ViewTermoModal` — editável em modo edição (input com indicador "★ override" em âmbar quando diverge da base), somente-leitura em modo visualização. Override salvo no documento do termo como `valorHoraBase`; afeta todos os cálculos de blocos (ARC, Alocações, Demandas, Fast, Catálogo).
- **Feature (Financeiro — Termos — Totais por Bloco):** `updateDoc` ao fechar o modal agora persiste `valorArc`, `valorAlocacoes`, `valorDemandas`, `valorDemandaFast` e `valorCatalogo` além de `valorTotal`, disponibilizando os totais por bloco para leitura externa (ex.: resumo financeiro).
- **Feature (Financeiro — Termos — Tabela Ordenável):** Tabela principal de termos agora possui cabeçalhos clicáveis com ordenação bidirecional (asc/desc) por qualquer coluna; padrão: `mesReferencia` desc. Layout com `colgroup` e `minWidth: 1200px` / `overflowX: auto`.
- **Fix (Financeiro — TermoPicker multi-termo):** Lógica de toggle do `TermoPicker` em `FinanceiroHorasEvolutivos` corrigida para permitir o mesmo termo selecionado múltiplas vezes (slots distintos de milestone) em DEMANDA; `disabled` apenas quando todos os slots estão preenchidos com termos distintos. Dropdown de termos ordenado desc por `mesReferencia`.

## 0.1.489 - 2026-11-12
- **Feature (Financeiro — Termos — Demandas Fast):** Coluna "AVANÇO" removida da tabela do botão "⚡ DEMANDAS FAST"; filtro multi-seleção de **Status** adicionado à barra de filtros (`FinanceiroHorasEvolutivos`, prop `showStatusFilter`), com dropdown estilo amber e opção "— Todos —".
- **Feature (Configurações — Sistemas):** Novo filtro multi-seleção **CONTRATO** na aba Sistemas, com opção **— Sem Contrato** (laranja) para sistemas sem contrato e um pill por contrato distinto (índigo). Filtro aplicado tanto na tabela exibida quanto na exportação XLSX.
- **Feature (Financeiro — Exportar XLSX):** Coluna **Cód. SAP** (`sapId`) incluída nas duas exportações XLSX do Financeiro: "Exportar Excel" (aba HORA) e "⬇ Exportar Relatório Completo" (sheet HORA), posicionada após "Membro".

## 0.1.456 - 2026-11-07
- **Feature (Team — Filtro Cód. Projeto):** Novo filtro multiselect **CÓD. PROJETO** na área de filtros colapsável do Team (Row 3), com opção **SEM CÓDIGO** (tomato) para membros sem código cadastrado e um botão amber por código único encontrado. Filtro aplicado em `usersFiltered` e `usersFilteredNoContract`, integrado ao botão "Limpar filtros".
- **Feature (Team — Coluna Cód. Projeto):** Coluna **Cód. Projeto** adicionada à tabela do TEAM tab (badge amber) e ao grid do TEAM CAPACITY tab, com exibição "—" para membros sem código.
- **UX (Team — Ícones de Ação no início):** Coluna **Ações** (Eye/Edit) movida para a primeira posição nas três abas: TEAM, TEAM CAPACITY e CONTROLE DE JORNADA. Clique em qualquer aba abre o `UserDetailsModal` do membro.
- **UX (UserDetailsModal — Squad inline):** Badges de squad do membro exibidos inline ao lado do nome no cabeçalho do modal (estilo cyan, uppercase), removidos do rodapé abaixo do e-mail.

## 0.1.455 - 2026-11-04
- Planejamento de Ciclos: nova aba **Gestão de Release** com criação de releases (Nome, Ambiente: Homologação/Produção, Tipo: Janela Fixa/Variável, Data Alvo), calendário mensal de janelas de deploy e CABs
- Detalhe da demanda: novo campo **Pacote (Release)** na aba GERAL — dropdown com releases cadastradas
- Novo serviço Firestore `ciclo_releases` com regra de segurança adicionada

## [0.1.407] - 2026-11-03
- **Fix (DemandaDetailsModal — ESTIMATIVA MACRO):** Campo exibe fallback `estimativaMacroJira` quando `estimativaMacro` está vazio.
- **Feature (DemandaDetailsModal — Aba GERAL):** Campo **% CONCLUSÃO HOMOLOGAÇÃO** adicionado ao lado de % Conclusão e % Conclusão Teste Interno (editável, `percentualConclusaoHomologacao`).
- **UX (DemandaDetailsModal — Aba GERAL):** Campo **CICLO** movido para Row 2c ao lado de DEMANDA VULNERABILIDADE.
- **Feature (DemandaDetailsModal — Aba PLANO DE TESTE):** Card **PROGRESSO DO TESTE** com cálculo `(Aprovados + Atenção + Não Aplicável) / Casos de Teste` e barra de progresso com cor adaptativa.

## [0.1.321] - 2026-10-02
- **Fix (Firestore Security Rules — journeyPeriods):** Restauradas regras de segurança do Firestore corrigidas. As regras anteriormente eram muito restritivas e bloqueavam a leitura e escrita de dados de usuários, impedindo o salvamento e consulta de `journeyPeriods` (férias) no modal "Controle de Jornada". Novas regras permitem:
  1. Leitura pública para usuários autenticados em todas as coleções
  2. Escrita controlada: usuários podem escrever em seu próprio documento (`users/{userId}`) ou admins podem escrever em qualquer lugar
  3. Proteção de coleções críticas (perfis de permissão, projetos) restrita a admins
  - Afeta: `UserDetailsModal.jsx` → `JornadaTab` → `journeyPeriods` salvos e recuperados via `settingsService.js`
  - Deploy: Firestore Console → Aba Segurança (règles atualizadas manualmente)

## [0.1.320] - 2026-10-02
(anterior)

## [0.1.316] - 2026-10-02
- **UX (Planejamento de Ciclos — Layout):** Título e subtítulo da página repositionados — título "Planejamento de Ciclos" e descrição "Organize tickets em ciclos de entrega" movidos para o header acima da barra de ações. Botões (Visões Salvas, Exportar XLSX, Workflow, Novo Ciclo) reposicionados abaixo do título como segunda linha, mantendo alinhamento visual consistente. Layout responsivo e melhorada legibilidade da interface.

## [0.1.315] - 2026-10-01
- **Feature (Planejamento de Ciclos — Exportar PDF A4):** Novo botão "Exportar PDF" na tela de Planejamento de Ciclos, gerando retrato em formato A4 com contagem total de tickets por status (Em Homologação, Aprovação da Planejamento, Execução, Em homologação, Revisão de homologação, Aguardando Mudança) exibidos em grandes números no cabeçalho. Layout responsivo com paginação automática, respeitando a ordem de status conforme especificado no wireframe. Componente `CicloPdfExport.jsx` implementa toda a lógica: coleta de tickets do estado atual (ciclos selecionados ou backlog), agrupa por status, renderiza cards visuais com cores e ícones, e exporta via `html2pdf`. Incluído o import e integração no `PlanejamentoCiclo.jsx` com ícone `FileText` e tooltip descritivo.

## [0.1.314] - 2026-10-01
- **Feature (Configurações — Sistemas — Exportar XLSX):** Botão "Exportar XLSX" adicionado na tela de Sistemas em Configurações do Sistema. Exporta todos os sistemas exibidos (respeitando filtros ativos de nome e squad) com todos os campos do cadastro: Nome, Projeto, Grupo de Suporte, Squad, Descrição, Tags, Repositório, Documentação, Natureza da Iniciativa, Natureza da Operação e Data de Criação. Utiliza a biblioteca `xlsx` já presente no projeto para geração do arquivo `.xlsx`.

## [0.1.313] - 2026-10-01
- **Feature (Configurações — Sistemas — Exportar XLSX):** Botão "Exportar XLSX" adicionado na tela de Sistemas em Configurações do Sistema. Exporta todos os sistemas exibidos (respeitando filtros ativos de nome e squad) com todos os campos do cadastro: Nome, Projeto, Grupo de Suporte, Squad, Descrição, Tags, Repositório, Documentação, Natureza da Iniciativa, Natureza da Operação e Data de Criação.

## [0.1.310] - 2026-10-01
- **Deploy (Configurações — Sistemas — Exportar CSV):** Deploy de produção da versão 0.1.309 — botão "Exportar CSV" na tela de Sistemas em Configurações do Sistema.

## [0.1.309] - 2026-10-01
- **Feature (Configurações — Sistemas — Exportar CSV):** Adicionado botão "Exportar CSV" na tela de Sistemas em Configurações do Sistema. Exporta todos os sistemas exibidos (respeitando filtros ativos de nome e squad) com todos os campos do cadastro: Nome, Projeto, Grupo de Suporte, Squad, Descrição, Tags, Repositório, Documentação e Data de Criação.

## [0.1.308] - 2026-09-30
- **Fix (Sync Jira — SGT_MANAGED_FIELDS):** Listas `SGT_MANAGED_FIELDS` em `operacaoFirestoreService.js` (client) e `functions/jiraGlobalSync.js` (Cloud Function) sincronizadas com os mesmos 23 campos protegidos (`estimativaMacro`, `impedimento`, `impedido`, `observacao`, `percentualConclusao`, `squad`, `squadPrincipal`, `dataFimTesteInterno`, `dataConclusao`, `cicloId`, `ticketsVinculados`, entre outros). Garante que o sync do Jira não sobrescreve dados gerenciados internamente pelo SGT em nenhum caminho de escrita.

## [0.1.306] - 2026-09-30
- **Fix (Configuração JQL — DEMANDA duplicado):** `CONSULTA 7 PRECIFICACAO DEMANDAS` do arquivo `jqls_carga.txt` normalizava incorretamente para `DEMANDA` (escopoId `demanda`), causando dois cards com o mesmo título na tela de Configuração JQL. `normalizeEscopo` agora detecta `PRECIF` antes do check genérico de `DEMANDA`, retornando `DEMANDA PRECIFICACAO` (escopoId `demanda-precificacao`). `ESCOPO_SEED`, `escopoNomeToId` e `ESCOPOS_VALIDOS` atualizados com a nova entrada.

## [0.1.305] - 2026-09-30
- **UX (Planejamento Ciclo — Exportar XLSX — ordem de colunas):** As 10 colunas prioritárias do export XLSX (`Issue_Key`, `Resumo`, `Status`, `Estimativa Macro`, `Sistemas Impactados`, `Squad`, `Impedido`, `Observação`, `Data Fim Teste Interno`, `% Conclusão`) foram reposicionadas como primeiras colunas da planilha, facilitando a leitura imediata dos campos mais relevantes sem necessidade de rolar horizontalmente.

## [0.1.304] - 2026-09-30
- **Fix (Planejamento Ciclo — Total Est. Interna condicional):** O badge de total de estimativas internas (`⏱ Xh`) no cabeçalho de cada ciclo agora só é exibido quando o toggle "Est. Interna" está ativo na toolbar de exibição, alinhando o comportamento do cabeçalho do grupo com as linhas de ticket.
- **Feature (Planejamento Ciclo — Exportar XLSX completo):** Exportação XLSX expandida para 47 colunas cobrindo todos os campos da Collection `ciclos_tickets`: identificação (ISSUE_KEY, JIRA_ID, SUMMARY, ISSUE_TYPE, ESCOPO, PROJECT_KEY, PROJECT_NAME), status/fluxo (Status Category, Resolução, % Conclusão), responsáveis (Grupo Suporte, Grupo Solucionador, Fila, Assignee, Reporter, Criado Por, Resp. Desenvolvimento, Resp. Teste Interno, Resp. Atual, Resp. Execução), classificação (Torre de Atuação, Empresa, Ambiente), estimativas (Estimativa Macro, Estimativa Interna (h), Estimativa Total), impedimentos/observações (Tickets Vinculados), datas completas (Criação, Atualização, Fim Desenvolvimento, Fim Teste QA, Fim Homologação), além de Ciclo ID, URL Jira e Sync Batch. Filtros ativos são respeitados integralmente.

## [0.1.303] - 2026-09-30
- **Fix (Planejamento Ciclo — Est. Interna condicional):** Total de estimativa interna (`⏱ Xh`) nos cabeçalhos de ciclo e na seção Backlog agora só é exibido quando o toggle "Est. Interna" estiver ativo na toolbar de exibição, alinhando o comportamento do cabeçalho do grupo com a coluna já existente nas linhas de ticket.
- **Feature (Planejamento Ciclo — Exportar XLSX completo):** Exportação XLSX agora inclui todos os campos da Collection `ciclos_tickets` (25+ colunas: chave, título, squad, escopo, status, prioridade, grupo solucionador, sistemas impactados, responsáveis, estimativas, percentual de conclusão, ciclo, datas, etc.), respeitando integralmente os filtros ativos na tela no momento da exportação.

## [0.1.302] - 2026-09-30
- **Feature (Planejamento Ciclo — Filtro Sistemas Impactados):** Adicionado filtro `MultiSelectFilter` por "Sistemas Impactados" (`sistemasImpactados`) na toolbar do Planejamento de Ciclo. Suporta valores em array ou string CSV. O filtro é incluído no contador de "Filtros ativos" e limpo pelo botão "Limpar filtros".
- **UX (Planejamento Ciclo — Badge % Conclusão):** Badge colorido de `percentualConclusao` exibido em cada linha da tabela de tickets (`TicketRow`), com paleta progressiva (vermelho → amarelo → ciano → verde) refletindo o progresso do ticket visualmente.
- **UX (Modal Demanda — Aba "Plano de Ação"):** Nova aba **PLANO DE AÇÃO** adicionada ao `DemandaDetailsModal` (entre os tabs existentes). Campo **ESTIMATIVA INTERNA (h)** movido da aba Geral para esta nova aba, agrupado sob seção "Estimativas & Execução".

## [0.1.297] - 2026-09-30
- **UX (Modal Demanda — Header):** Badge colorido de escopo exibido no header do modal (`DemandaDetailsModal`), com paleta de cores por tipo (PROBLEMAS, DEMANDA, DEMANDA FAST, INCIDENTE, SOLICITACAO, CATÁLOGO). Campo **SEVERIDADE** adicionado na aba Geral.
- **Feature (Radar Operação — Fluxo DEMANDA FAST):** Adicionado mapa de status `DEMANDA_FAST_STATUS_FLOW` em `OperacaoHome` com todos os estados do fluxo de DEMANDA FAST e respectivos responsáveis (NTT Data / CPFL).
- **Fix (Planejamento Ciclo — Dropdown MultiSelect):** Dropdown `MultiSelectFilter` migrado de `position: absolute` para `position: fixed` com cálculo de coordenadas via `getBoundingClientRect`. Resolve clipping em containers com `overflow: hidden`; `zIndex` elevado para 9999.

## [0.1.296] - 2026-09-29
- **Fix (Radar Operação — Stats desatualizados):** Removidos 982 tickets classificados incorretamente como INCIDENTE e DEMANDA FAST do Firestore (`tickets_global`). Corrigido `operacao_stats/summary`: totais de INCIDENTE (179→0), DEMANDA FAST (980→0) e `totalTickets` (10.483→9.324) ajustados via script `fix_stats_incidente.mjs`.
- **Feature (Radar Operação — Auto-refresh em tempo real):** O store do radar (`operacaoRadarStore.js`) agora assina `onSnapshot` em `operacao_stats/summary` logo no primeiro bootstrap. Quando o documento é atualizado (ex.: após carga JQL), um debounce de 2s dispara `runBootstrapLoad({ force: true })` automaticamente — o painel do radar atualiza sem necessidade de reload manual. O listener é cancelado em `resetOperacaoRadarStore()`.
- **Backend:** Nova função `subscribeOperacaoStats` em `operacaoRadarService.js` expõe o listener real-time do doc de stats para consumo pelo store.

## [0.1.236] - 2026-08-25
- **UX (Roadmap Geral — Toolbar):** "Agrupar por" movido para o lado de "Filtros" na mesma barra de controles. Adicionados badges/chips exibindo os filtros ativos diretamente na toolbar (Escopo, Squad, Grupo, Status), permitindo visualizar rapidamente o que está filtrado sem reabrir o popover.

## [0.1.235] - 2026-08-25
- **Perf/UX (Roadmap Geral — Carregamento):** Tela de carregamento substituída por indicador mais informativo: spinner animado + barra de progresso (`Progress` do Radix) + contagem de tickets carregados em tempo real (`X de Y tickets (Z%)`) + mensagem de "aguarde".
- **Perf (Roadmap Geral — Reaproveitamento de cache):** A tela reaproveita o mesmo cache de tickets do Radar Operação (`sessionStorage`, chave baseada no fingerprint de `operacao_stats/summary`) — se o usuário já abriu o Radar Operação na sessão, o Roadmap Geral carrega instantaneamente sem repetir a varredura completa de `tickets_global`. Squads também são reaproveitadas do contexto do Radar quando disponíveis.

## [0.1.234] - 2026-08-25
- **UX (Roadmap Geral):** Toolbar simplificada — "Filtros" e "Agrupamento" unificados em um único popover para reduzir a poluição visual da tela.
- **Feature (Roadmap Geral — Campos de Data do Jira):** Adicionados novos campos de datas de planejamento/homologação do Jira em `tickets_global` (Data de Aprovação EF/SR, Data Início/Fim do Atendimento Planejada/Efetiva, Data Aprovação QA Planejada, Data Início/Fim Homologação Planejada/Efetiva, Data Entrega em Produção Prevista), disponíveis no seletor de "Configurar Datas da Timeline" do Roadmap Geral.
- **Backend (Ingestão Jira):** Novos mapeamentos em `TICKET_FIELD_DEFINITIONS` (`functions/jqlCarga.js`) e persistência dos novos campos em `functions/jiraGlobalSync.js`.

## [0.1.233] - 2026-08-25
- **Feature (Roadmap Geral):** Adicionado ícone de configuração (⚙) permitindo selecionar quais campos de data do ticket definem o início e o fim de cada barra na timeline (ex: Data de Criação, Data de Resolução, Data de Previsão), com fallback para "hoje" quando a data de fim escolhida está vazia (ticket ainda em andamento).

## [0.1.232] - 2026-08-25
- **Feature (Roadmap Geral):** Novo menu "Roadmap Geral" (abaixo de Radar Operação na Sidebar), com visão de timeline no estilo Jira Plans a partir da coleção `tickets_global`. Inclui Filtros (Escopo, Squad, Grupo de Atendimento, Status), Agrupamento (Nenhum, Escopo, Squad, Grupo, Status), Visões Salvas (Firestore, por usuário) e seletor de granularidade da linha do tempo (Dia, Semana, Mês, Trimestre, Quarter, Ano) no rodapé.
- **Backend:** Nova coleção `roadmap_geral_views` e serviço `roadmapGeralViewsService.js` para persistir/carregar/excluir visões salvas por usuário.
- **Novos utilitários:** `src/utils/roadmapGeralUtils.js` (geração de colunas contínuas da timeline, posicionamento de barras, agrupamento de super-cabeçalhos).
- **Permissão:** Nova chave `ROADMAP_GERAL_VIEW` em `permissionKeys.js`, gerenciável em Configurações → SECOPS → Gerenciar Permissões; migração aplicada em produção para perfis com `RADAR_VIEW`/`ADMIN_ALL`.

## [0.1.231] - 2026-08-25
- **Bugfix (Permissões — Abas do Radar ignoravam toggle individual):** Corrigido bug onde desativar uma aba específica (ex: `RADAR_PROBLEMAS_VIEW`) no gerenciador de permissões (SECOPS) não tinha efeito para perfis que possuíam `ADMIN_ALL` marcado (ex: `admin`) — a aba continuava aparecendo mesmo desabilitada. Causa: `hasFn()` em `OperacaoHome.jsx` concedia acesso automático a qualquer chave sempre que `ADMIN_ALL` estivesse presente no perfil, ignorando o toggle individual de cada aba. Agora a visibilidade de cada aba depende exclusivamente da sua chave própria (`RADAR_GERAL_VIEW`, `RADAR_PROBLEMAS_VIEW`, etc.), respeitando fielmente o que foi configurado em Configurações → SECOPS → Gerenciar Permissões.
- **Feature (Tabela de Permissões — Coluna Rota):** Adicionada coluna "Rota (URL)" na tabela de `PermissionsManager.jsx`, exibindo a URL correspondente a cada funcionalidade (ex: `RADAR_PROBLEMAS_VIEW` → `/radar/problemas`), permitindo validar visualmente o vínculo entre cada chave de permissão e a rota real do sistema.
- **Deploy:** Build de produção + deploy de `hosting` no projeto `sgt-renato`.

## [0.1.230] - 2026-08-25
- **Feature (Radar Operação — Rotas por aba):** Cada aba do Radar (Geral, Problemas, Demandas, Incidentes, Solicitações, Catálogo, Eficiência) agora possui rota própria (`/radar/:tabParam`, ex: `/radar/problemas`, `/radar/eficiencia`), permitindo acesso direto via URL/favoritos e navegação com histórico do browser. A aba "Geral" continua acessível pela raiz (`/`).
- **Feature (Controle de Permissões por aba):** Novas chaves de permissão em `permissionKeys.js` — `RADAR_GERAL_VIEW`, `RADAR_PROBLEMAS_VIEW`, `RADAR_DEMANDAS_TAB_VIEW`, `RADAR_INCIDENTES_VIEW`, `RADAR_SOLICITACOES_VIEW`, `RADAR_CATALOGO_VIEW`, `RADAR_EFICIENCIA_VIEW` — gerenciáveis em Configurações → SECOPS → Gerenciar Permissões (`PermissionsManager.jsx`), permitindo habilitar/desabilitar o acesso a cada aba individualmente por perfil. Abas sem permissão simplesmente não aparecem na lista de tabs do usuário; se a aba ativa deixar de estar visível, o sistema redireciona automaticamente para a primeira aba permitida.
- **Migração de dados:** Novo script `scripts/migrate_add_radar_tab_permissions.mjs` (Admin SDK) que adiciona as 7 novas chaves de aba a todos os perfis que já possuíam `RADAR_VIEW` ou `ADMIN_ALL`, preservando o comportamento anterior (quem já via o Radar continua vendo todas as abas). Executado em produção — perfil `admin` atualizado; perfis sem `RADAR_VIEW` (ex.: `squad_leader`, `user`, `financeiro`) não foram alterados.
- **Deploy:** Build de produção + deploy de `hosting` no projeto `sgt-renato`.

## [0.1.229] - 2026-08-25
- **Bugfix (Radar Operação — Filtros bloqueados):** Corrigido bug onde os 3 filtros (Grupo de Atendimento, Squad, Status) ficavam permanentemente desabilitados mesmo com os dados já carregados. Causa raiz: a Cloud Function `getOperacaoRadarBootstrap` retorna `filterOptions.statuses = []` quando `operacao_stats/summary.byStatus` está vazio (para evitar full-scan de `tickets_global`), e o front exigia que os 3 filtros estivessem populados para habilitar qualquer um deles. Agora, quando o backend não fornece opções de status, elas são derivadas localmente a partir dos tickets já carregados em memória (`ticketsCache`), habilitando os filtros normalmente sem custo extra de leituras no Firestore.
- **Deploy:** Build de produção + deploy de `hosting` no projeto `sgt-renato`.

## [0.1.228] - 2026-08-25
- **Feature (Radar Operação — Campos Gerenciados Internamente):** Adicionados 4 novos campos em `tickets_global`, preenchidos manualmente pela equipe (não vêm do Jira): **Responsável Atual** (string), **Data de Previsão** (date), **Observação Adicional** (string) e **Estimativa Macro** (integer). Os 4 campos aparecem como novas colunas editáveis (inputs inline, salvos em `onBlur`) na grid de detalhes (drill-down) do Radar Operação, em todas as abas de escopo.
- **Backend:** Nova função `updateTicketRadarFields(issueKey, patch)` em `operacaoRadarService.js`, que grava com `setDoc(..., { merge: true })` diretamente no documento do ticket em `tickets_global`, junto com um timestamp `radarFieldsUpdatedAt`. Os campos são lidos e mapeados em `mapFirestoreTicketDoc` e `mapDrillTicket` para popular a grid.
- **UX:** Edição otimista — ao salvar um campo, o estado local (`drillTickets` e `ticketsCache`) é atualizado imediatamente, refletindo a mudança sem precisar recarregar a página.
- **Deploy:** Build de produção + deploy de `hosting` no projeto `sgt-renato`.

## [0.1.227] - 2026-08-25
- **Feature (Radar Operação — Gráfico de Pizza por Status):** Adicionado gráfico de pizza (`OperacaoStatusPieChart.jsx`, recharts, lazy-loaded) consolidando o total de tickets por `status`, exibido ao lado do gráfico de barras "Criados x Resolvidos" (em cada aba de escopo) e ao lado do gráfico composto de "Eficiência" (aba Eficiência). Novo utilitário `src/utils/statusDistribution.js` agrupa e ordena os status por volume, agregando os menos frequentes em "Outros" (máx. 8 fatias) para manter a legenda legível.
- **Deploy:** Build de produção + deploy de `hosting` no projeto `sgt-renato`.

## [0.1.226] - 2026-08-24
- **Feature (Organograma):** Nova tela `/organograma` (`src/components/Organograma.jsx`) — visão em cards por squad, destacando o membro com papel `GP` (foto + nome), no layout escuro com destaque ciano solicitado. Ao clicar no card de uma squad, abre um modal com contagem por papel (roles herdados de `squad.users[].role`) e lista de integrantes agrupados por papel, refletindo em tempo real a coleção `squads` (mesma fonte de dados usada em `SquadDetailsModal`/`Team`).
- **Navegação:** Novo item "Organograma" na Sidebar (ícone `Network`), controlado pela mesma permissão `TEAM_VIEW` já usada pelo item "Team" — perfis que já veem "Team" passam a ver "Organograma" automaticamente, sem necessidade de reconfigurar perfis de permissão.
- **Deploy:** Build de produção + deploy de `hosting` no projeto `sgt-renato`.

## [0.1.225] - 2026-08-24
- **Feature (Radar Operação — Aba Eficiência):** Nova aba "Eficiência" no Radar Operação com gráfico de barras empilhadas comparando tickets resolvidos **sem reabertura** vs **com reabertura** (campo Jira `Quantidade de Reaberturas` → `reopenCount` no Firestore, reaberto quando > 0), sobreposto por uma linha de % de eficiência (resolução sem reabertura / total resolvido), agrupável por Dia/Semana/Mês/Trimestre/Quarter/Ano. Cards de resumo (Resolvidos, Sem reabertura, Com reabertura, % Eficiência) considerando o período/filtros ativos. A aba usa tickets de todos os escopos (métrica transversal), respeitando os filtros de grupo/squad/status/datas aplicados acima das abas.
- **Backend (Ingestão Jira):** Adicionado `quantidade_reaberturas` em `TICKET_FIELD_DEFINITIONS` (`functions/jqlCarga.js`) mapeando o customfield Jira "Quantidade de Reaberturas" (`customfield_10915`, tipo Number); persistido como `reopenCount` em cada documento de `tickets_global` na carga (`functions/jiraGlobalSync.js`). Tickets sincronizados antes desta mudança ficam com `reopenCount` ausente/0 até a próxima carga.
- **Novos utilitários:** `src/utils/efficiencyMetrics.js` (`buildEfficiencySeries`, `computeEfficiencySummary`) e componente `src/components/operacao/OperacaoEfficiencyChart.jsx` (recharts `ComposedChart`, lazy-loaded).
- **Fix (Filtros de Data):** Corrigido visual dos filtros "Data de Criação" e "Data de Resolução" que apareciam colados um no outro; adicionada borda/gap de separação.
- **Fix (Gráfico Criados x Resolvidos):** Adicionados rótulos numéricos no topo de cada barra, na mesma cor dos ticks dos eixos, para leitura rápida dos valores sem depender do tooltip.
- **Deploy:** Build de produção + deploy de `hosting` e `functions` no projeto `sgt-renato`.

## [0.1.223] - 2026-08-24
- **Feature (Radar Operação — Filtros de Data):** Adicionados filtros de intervalo de `createdAt` e `resolvedAt` no painel superior de filtros, com seletor de período fixo (Dia, Semana, Mês, Trimestre corrido, Quarter civil, Semestre, Ano, Personalizado) além de inputs de calendário — novo utilitário `src/utils/dateRangePresets.js` e componente `OperacaoDateRangeFilter.jsx`.
- **Feature (Radar Operação — Abas por Escopo):** Substituídos os tiles fixos por abas (`Geral`, `Problemas`, `Demandas`, `Incidentes`, `Solicitações`, `Catálogo`). A aba "Geral" mantém todos os totais/tiles; as demais abas mostram o total do escopo + o novo gráfico "Criados x Resolvidos". Os filtros (grupo/squad/status/datas) ficam acima das abas e se aplicam a todas elas de forma consistente.
- **Feature (Radar Operação — Gráfico Criados x Resolvidos):** Novo gráfico de barras verticais (recharts, lazy-loaded para não inflar o bundle principal) comparando `createdAt` vs `resolvedAt`, com seletor de agrupamento (Dia/Semana/Mês/Trimestre/Quarter/Ano) — novo utilitário `src/utils/timeSeriesBuckets.js` e componente `OperacaoEscopoTimelineChart.jsx`. Exibido apenas nas abas de escopo (não em "Geral").
- **Perf/Fix (Cloud Function `getOperacaoRadarBootstrap`):** Removidos os fallbacks de full-scan de `tickets_global` (paginação de 500 em 500 na própria function) que causavam timeouts/travamentos no boot do Radar quando `operacao_stats/summary` estava com `byStatus`/`radarByEscopo` vazios. Agora, quando os agregados não existem, usa-se 6 aggregation queries (`count()`) por escopo — baratas e rápidas — em vez de escanear a coleção inteira.
- **Deploy:** Build de produção + deploy de `hosting` e `functions` no projeto `sgt-renato`.

## [0.1.220] - 2026-08-24
- **UX (Modal Detalhes do Membro):** Campos `STATUS`, `FOUNDATION`, `UF`, `CONTRATO`, `CARGO`, `SENIORIDADE`, `SENIORIDADE RATECARD` e `PERFIL RATECARD` no `UserDetailsModal.jsx` passaram de inputs de texto livre para `Select` do Radix UI com listas fixas de opções, ordenadas alfabeticamente (novo arquivo `src/utils/userFieldOptions.js`).
- **Bugfix (Modal Detalhes do Membro):** Corrigido fechamento indesejado do modal ao interagir com os novos combobox (clique fora/`Escape` disparava `onOpenChange(false)` do Radix Dialog). O fechamento agora só ocorre pelo botão "Fechar" (`onPointerDownOutside`, `onInteractOutside` e `onEscapeKeyDown` interceptados com `preventDefault`).
- **Deploy:** Build de produção + deploy de `hosting` no projeto `sgt-renato`.

## [0.1.219] - 2026-08-24
- **Feature (Team & Permissões):** Novo módulo `Team` (visão de equipe consolidada com dados de CSR/Ratecard) e sistema de perfis de permissão (`PermissionsManager.jsx`, `permissionService.js`, `permissionKeys.js`) controlando visibilidade de itens de menu na Sidebar via `allowedFunctions` por perfil.
- **Backend (Cloud Functions):** Nova função `getOperacaoRadarBootstrap` (Admin SDK) que monta o bootstrap do Radar Operação (stats, squads, grupos, filtros) no servidor, evitando varredura pesada de `tickets_global` no browser. Nova função HTTP `enrichUsersFromTeamHttp` para enriquecer usuários a partir da coleção `team` (protegida por checagem de admin via Bearer token).
- **Fix (Cloud Functions):** Removido `require("firebase/firestore")` morto/inexistente dentro de `getOperacaoRadarBootstrap` (a função já usa exclusivamente o Admin SDK via `getFirestore`).
- **Deploy:** Build de produção + deploy de `hosting` e `functions` no projeto `sgt-renato`.

## [0.1.218] - 2026-08-19
- **Perf (Radar Operação):** painel montado a partir de `operacao_stats/summary` (1 read); drill-down por escopo sob demanda; subtotais por issue type persistidos na carga (`byIssueTypeByEscopo` + `radarByEscopo`).
- **Fix (Carga):** reset de stats não apaga mais agregados; gravação única de stats no fim da carga; fallback com count queries quando escopos ausentes.

## [0.1.217] - 2026-08-17
- **Perf (Firestore):** carga de tickets só ao abrir o Radar; removidos writes extras em pais; fingerprint de cache usa apenas `lastSyncAt` final.

## [0.1.216] - 2026-08-17
- **Fix (Radar Operação):** coluna TICKETS_VINCULADOS usa Linked work items do Jira (parent, issuelinks, subtasks) e filhos via parentKey.

## [0.1.215] - 2026-08-17
- **Radar Operação:** campo `agingDays` em `tickets_global` (data atual − created_at); colunas AGING e TICKETS_VINCULADOS na tabela drill-down.

## [0.1.214] - 2026-08-17
- **Perf (Radar Operação):** carga de tickets em background persiste ao navegar no app; cache local por usuário (IndexedDB + sessionStorage) evita recarga completa na mesma máquina/sessão.

## [0.1.213] - 2026-08-17
- **Fix (Radar Operação):** badge de carregamento ao lado do total geral; corrige reset prematuro de `ticketsLoading` na carga em background.

## [0.1.212] - 2026-08-17
- **UX (Radar Operação):** badge de carregamento ao lado dos totais; subtotais por issue type nas caixas de escopo; removida meta redundante nas raias.

## [0.1.211] - 2026-08-17
- **UX (Radar Operação):** tabela drill-down com hierarquia pai/filho via `parentKey` e expansão por ticket pai.

## [0.1.210] - 2026-08-17
- **UX (Radar Operação):** coluna ISSUETYPE e filtro por ISSUE_KEY na tabela drill-down.

## [0.1.209] - 2026-08-17
- **Fix (Radar Operação):** restaura totais por escopo — leitura correta de `byEscopo` no Firestore e preservação dos KPIs durante carga em background.

## [0.1.208] - 2026-08-17
- **Nav:** Radar Operação como tela inicial (`/`); menu Dashboard removido.

## [0.1.207] - 2026-08-17
- **Perf (Radar Operação):** totais por escopo carregam via `operacao_stats/summary`; detalhes dos tickets em background para filtros e drill-down.
- **Fix:** import `doc` em `operacaoRadarService.js` (tela em branco no dev local).

## [0.1.206] - 2026-08-17
- **Refactor (módulo único):** removido portal pós-login; Radar Operação no menu principal; Configuração/Carga Jira na aba Jira Operação em Configurações.

## [0.1.205] - 2026-08-15
- **UX (Radar Operação):** busca textual nos combobox de filtros, botão limpar filtros, rodapé com usuário autenticado e rotas Config/Carga restritas a Admin.

## [0.1.204] - 2026-08-15
- **Feature (Radar Operação):** Visão Geral com filtros (grupo, squad, status), total consolidado, KPIs por escopo clicáveis e tabela drill-down de tickets.

## [0.1.203] - 2026-08-15
- **UI (Operação Carga):** Painel de progresso com barra, percentual grande, lote atual e mini-barras por escopo.

## [0.1.202] - 2026-08-15
- **Bugfix (Operação JQL):** Corrigido parêntese faltante na consulta PROBLEMAS (`fixProblemasJql`) que causava erro 400 do Jira na prévia/carga.

## [0.1.201] - 2026-08-15
- **Refactor (Operação AMS):** Carga Jira orquestrada pelo frontend (padrão Kanban): lê Jira via `searchJiraTickets` estendida e grava em `tickets_global`, `escopo`, `grupo_atendimento` e `operacao_stats/summary` direto no Firestore.
- **Cloud Functions:** `searchJiraTickets` agora aceita `approximateCount` e `operacao` (sem depender das functions novas dedicadas).
- **UI:** Visão Geral lê stats direto do Firestore; Carga exibe aviso de deploy único de functions.

## [0.1.200] - 2026-08-15
- **Feature (Operação AMS — Fase 0 + Fase 1):** Carga Jira amplificada com 6 JQLs (`jqls_carga.txt`), preview com contagem aproximada, sync chunked para Firestore (`tickets_global`, `escopo`, `grupo_atendimento`, `jira_sync_runs`, `operacao_stats/summary`).
- **Cloud Functions:** `getJiraGlobalJqlConfig`, `previewJiraGlobalCarga`, `startJiraGlobalSync`, `processJiraGlobalSyncStep`, `getJiraGlobalSyncStatus`, `getOperacaoStats`.
- **UI Operação:** Menu Configuração Jira (JQLs read-only), tela Carga com prévia e progresso, Visão Geral com stats agregados.
- **Mitigação ~31k tickets:** documentos enxutos (sem `raw_fields`), batch writes, sync por escopo com `pageToken`, agregados em 1 doc para evitar leituras massivas no painel.

## [0.1.199] - 2026-08-13
- **Feature (Module Portal):** Added a post-login module selector so users can choose between **Gestão de Demandas** (existing SGT workflow) and **Operação AMS** (new operational shell prepared for future imports).
- **Architecture:** Introduced `ModulePortal`, `ModuleGuard`, `DemandasLayout`, and `OperacaoLayout` with session-based module routing (`sgt_active_module`).
- **Navigation:** Added "Trocar módulo" action in both module sidebars; logout now clears the selected module.

## [0.1.197] - 2026-07-28
- **Feature (Capacity Planning):** Added a new filter by Activity Type (T-Shirt, Estimativa, EF, ET, Desenvolvimento) in the Capacity Planning screen. The filter defaults to "T-Shirt" to streamline initial planning. The pending activities badge now displays the count of filtered items versus total pending items (e.g., "Pendentes (2/10)").

- **Bugfix (Capacity Planning):** Fixed an issue where Estimativas and other activities were not being removed from the "Pending Activities" list after being allocated to a user's calendar cell, allowing duplicate allocations. Unified the pending filter check and ensured all activity types properly inherit their assigned user state in the planning context.

- **Bugfix (Mermaid Decoder):** Added robust sanitation to `CodeRenderer.jsx` to decode HTML entities (like `&quot;`) injected by ReactMarkdown, replace invisible non-breaking spaces generated by LLMs with normal spaces, and strictly convert ambiguous `subgraph "Title"` definitions into universally supported `subgraph sg_X ["Title"]` structures to prevent silent syntax errors in the Mermaid parser.

- **Bugfix (Mermaid):** Removed the experimental Regex Sanitizer from `CodeRenderer.jsx` as it was corrupting correctly quoted Mermaid nodes by nesting quotes around parentheses. The solution relies strictly on the updated AI prompt which forces proper quotes on generation.

## [0.1.193] - 2026-07-28
- **Bugfix (PDF Print Margins):** Fixed the right margin cutoff issue entirely by enforcing `table-layout: fixed` and `max-width: 100%` on the outermost `.print-content-table` and adjusting `.pdf-page` padding to `0 5mm !important` during print.

## [0.1.192] - 2026-07-28
- **Bugfix (PDF Print CSS):** Fixed `min-width: 800px` causing print dialogs to overflow the A4 boundaries on the right margin. Implemented global `box-sizing: border-box` and `min-width: auto` on `@media print` query in `CpflPdfTemplate.css`.

## [0.1.191] - 2026-07-28
- **Bugfix (PDF & UI):** Fixed PDF right margin overflow in `CpflPdfTemplate.css` by forcing `max-width`, `table-layout: fixed`, and `word-break` on Markdown tables.
- **Bugfix (Mermaid Parser):** Implemented a Regex Sanitizer in `CodeRenderer.jsx` to automatically enclose unquoted node labels with double quotes, preventing fatal Mermaid parse errors when special characters (like parentheses) are generated by AI.

## [0.1.190] - 2026-07-28
- **Features:** Added a dynamic search field to the User Management screen in the Admin area, allowing filtering by display name, email, and short name.

## [0.1.117] - 2026-07-12
- **Bugfix (Capacity Planning):** Corrigido bug de mapeamento visual no Kanban de planejamento onde Especificações Técnicas (ET) e Funcionais (EF) recém-criadas pelo sistema não apareciam na lista de pendentes caso o usuário de destino fosse "Não Atribuído" em vez de nulo ou "Sem responsável". O filtro de mapeamento agora considera `assignee` e o fallback para `authorName`.

## [0.1.116] - 2026-07-12
- **Documentation:** Updated the UML Sequence diagrams in the Help Flow (`HelpFlow.jsx`) to separate the T-Shirt step and explicitly show the automated generation of Development cards for Estimations per system/functionality.

## [0.1.55] - 2026-07-09
- **Cascade Updates (Real-time):** Alterações no Squad da Demanda Pai agora são instantaneamente sincronizadas para todas as Atividades filhas no Firestore, dispensando a necessidade de re-salvar a Estimativa original.
- **UI Bugfix:** Corrigido o `Select` component do Radix UI que exibia uma caixa vazia ao invés de "Sem Squad" ou "Sem responsável" quando os valores originais eram vazios.
- **Access Control:** Removido o mock que forçava acesso de 'Admin' no frontend e substituído por uma busca segura e direta do nível de acesso na base de usuários.

## [0.1.45 a 0.1.54] - 2026-07-09
- **Módulo de Estimativas de Esforço:** Lançamento do novo motor de Estimativas. Criação e gestão de linhas detalhadas de escopo com cálculo automático de horas baseadas nas Regras de Negócio e complexidade cadastradas no Admin.
- **Kanban Segregado:** Demandas e Atividades agora vivem em pranchas visuais separadas (`board: 'demandas'` vs `board: 'atividades'`), limpando a visão gerencial.
- **Autogeração de Atividades:** O fluxo de "Salvar" de uma estimativa agora sincroniza e converte automaticamente linhas de escopo em cards de Atividades atrelados nativamente à Demanda Pai, sem duplicidade de IDs, realizando limpeza orfã dinâmica.
- **UI Enhancements:** Atualização do Kanban Card e Ticket Details Modal para exibir títulos contextualizados em badgets (ex: "DEM-777") no lugar de IDs internos de atividades geradas (ex: "SGT-4062") para maior clareza hierárquica.

## [0.1.44] - 2026-07-08
- **Background Push Notifications:** Migrated push system to FCM (Firebase Cloud Messaging) and Firebase Cloud Functions. Implemented `firebase-messaging-sw.js` and server-side APNs/FCM dispatch to support true background notifications when iOS/Android apps are minimized or devices are locked.


## [0.1.43] - 2026-07-08
- **Web Push Notifications:** Restored and fully implemented native OS notifications for incoming messages in real-time. Added a snapshot differential checker to fire `new Notification()` only for newly added database records, fixing the silent behavior on iOS PWAs.


## [0.1.42] - 2026-07-08
- **Bugfix (Chat Mentions):** Fixed a bug where marking a user in the chat would no longer trigger a notification. The HTML parsing logic was brittle and failed when TipTap changed the order of HTML attributes. Replaced Regex with a robust `DOMParser`.


## [0.1.41] - 2026-07-08
- **UI Adjustments:** Fixed the flexbox wrapping issue inside the iOS installation instruction modal, ensuring the text flows naturally and the Share icon aligns properly with the text.


## [0.1.40] - 2026-07-08
- **Notifications UX:** Clicking a notification now fully deletes it from the user's list (instead of merely marking it as read), cleaning up the inbox automatically as they navigate to the mentioned ticket.


## [0.1.39] - 2026-07-08
- **UI Adjustments & Mobile Enhancements:** Multi-component UX optimizations.
  - **Squad Management:** Forced full-screen layout on mobile using the `.ticket-modal` rules, preventing viewport overflow and improving touch interactions.
  - **Settings Menu:** Redesigned mobile navigation by encapsulating the traditional Tab list into a modern Dropdown Select menu, heavily reducing visual clutter on small screens.
  - **Roadmap Filters:** Encapsulated individual select filters into a single "Filtros e Agrupamento" popover, freeing up valuable vertical space for the Gantt timeline view.


## [0.1.38] - 2026-07-08
- **UI Adjustments:** Revised Kanban header layout for mobile devices.
  - Replaced horizontal scroll with a stacked column layout (`flex-direction: column`).
  - Placed Project/Squad dropdown filters on the first row and view toggle buttons on the second row.
  - Forced elements to split available width evenly using `flex: 1` to ensure they fit harmoniously on screen without wrapping or scrolling.


## [0.1.37] - 2026-07-08
- **UI Adjustments:** Refined mobile Kanban header.
  - Reduced font sizes for dropdowns and buttons on narrow screens.
  - Abbreviated button texts on mobile to save horizontal space.
  - Applied horizontal scrolling to the header container avoiding awkward line breaks.


## [0.1.36] - 2026-07-08
- **Hotfix:** Mobile Layout Optimizations for Ticket Modal.
  - Forced `position: fixed` and `inset: 0` for mobile modals to bypass Radix UI's internal overlay padding and translate matrix, fixing horizontal overflow.
  - Applied horizontal scroll (`overflow-x: auto`) and hidden scrollbars to the `Tabs.List` component, ensuring long tab labels do not stretch the viewport on small screens.
  - Hardcoded width constraint to `100vw` with `box-sizing: border-box` to ensure pixel-perfect boundary mapping on iOS Safari.


## [0.1.35] - 2026-07-08
- **Features:** Major UI/UX Overhaul for Ticket Details Modal.
  - Implemented full-screen responsive layout for mobile and fixed dimensions for desktop.
  - Restructured Chat section with WhatsApp-style bottom alignment and fixed Radix UI flex-grow collapses.
  - Redesigned Modal Header adopting Jira/Linear modern layout (Top metadata, bottom title).
  - Enhanced Tiptap mention system: removed '@' prefix in rendered text and styled with WhatsApp blue directly in chat balloons.
  - Added `@Todos` superuser mention for batch Firebase notifications to all squad members.


## [0.1.34] - 2026-07-08
- **Features:** Implementação de Gestão Avançada de Squads.
  - Vinculação de tickets a Squads na criação e edição.
  - Associação de Sistemas a Squads.
  - Definição de Perfis/Papéis (Arquiteto, Developer, Tester, Functional, Scrum Master, GP) por usuário na squad.
  - Filtro de tickets por Squad no Kanban e Tags de indicação visual de squad nos Cards.

## [0.1.33] - 2026-07-07
- **Features:** Improved Roadmap UI contrast and weekend/holiday highlighting logic.

## [0.1.2] - 2026-07-06
- **Features:** Enterprise Evolution Phases 1, 2, and 3 completed (Rich text, Dark mode, RBAC, Automations, Dashboard Analytics, Subtasks).

## [0.1.1] - 2026-07-06
- **Features:** Expose dynamic App Version in Sidebar footer (`__APP_VERSION__`).
## [0.1.0] - 2026-07-06
- **Features:** Implementation of dynamic System and Component settings.
- **Features:** Overhaul of Ticket Creation form (fixed Backlog status, Date inputs, external ticket).
- **Features:** Kanban Board now supports List View toggling.
- **Features:** Roadmap enhanced with advanced multi-filtering and persistent saved views.

## [0.0.0] - Inicial
- **Data:** 2026-07-06
- **Alterações:** Inicialização do arquivo de versionamento e setup base da aplicação.

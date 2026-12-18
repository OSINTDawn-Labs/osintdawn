# Manual do usuário

## 1. Primeiro acesso

1. Inicie com `npm start` (ou o aplicativo empacotado, quando existir).
2. Abra a URL local exibida no terminal.
3. Crie um **workspace**: nome, descrição, classificação, senha mestra forte.
4. Guarde a **chave de recuperação** exibida uma única vez, em local seguro.
5. O workspace abre automaticamente após a criação.

A senha mestra protege os dados em repouso. Sem ela e sem a chave de
recuperação, os dados são irrecuperáveis. Não reutilize senhas de outros
serviços.

## 2. Navegação

Barra lateral com os módulos; paleta de comandos com `Ctrl+K`; tema claro/escuro
no ícone de sol/lua. A barra inferior mostra o estado offline, o workspace e a
versão. Um workspace aberto por vez.

## 3. Workspaces

- **Criar** define o cofre e a política inicial.
- **Abrir** exige senha ou chave de recuperação.
- **Bloquear** fecha o cofre e descarta as chaves da sessão.
- **Renomear/arquivar** organiza sem apagar dados.

## 4. Casos

Casos guardam pergunta central, objetivo, finalidade, escopo incluído/excluído,
metodologia, limitações, responsável, prazos e retenção. Use sempre uma
finalidade declarada quando houver dados pessoais.

## 5. Fontes

Registre autor, publicador, data, idioma, confiabilidade e limitações. URLs são
texto documental: o OSINTDawn **nunca** as visita.

## 6. Evidências

1. Abra **Cofre de evidências** → Importar.
2. Selecione o arquivo (limite padrão 50 MiB) e vincule a casos.
3. O tipo real é detectado por assinatura; extensão mentirosa gera aviso.
4. O original é preservado cifrado e identificado por SHA-256.
5. Cada item tem **cadeia de custódia** (importação, verificação, exportação).
6. **Verificar** recalcula o hash do objeto; **Exportar** gera cópia controlada.

Formatos com parser: texto, Markdown, CSV/TSV, JSON/JSONL, XML e XLSX.
PDF é preservado como original (sem extração), imagens são armazenadas,
áudio/vídeo apenas como arquivo.

## 7. Base de conhecimento

Notas em Markdown com prévia, autossalvamento e histórico de versões. Links:
`[[Nota]]`, `[[Nota#Seção|alias]]`, `[[entity:UUID]]`, `[[case:UUID]]`,
`[[evidence:UUID]]`, `[[source:UUID]]`, `[[claim:UUID]]`. O painel direito exibe
backlinks, tags, pasta e versão. Links quebrados aparecem na lateral.

## 8. Entidades e Link Analysis

Entidades têm tipo, aliases, identificadores e atributos com proveniência.
Relações ligam objetos reais, com tipo, confiança, status e descrição. O grafo é
interativo. Nenhuma pontuação de rede indica culpa ou suspeição.

## 9. Linha do tempo

Eventos separam início/fim, precisão (exata, dia, mês, ano, intervalo,
aproximada, desconhecida), fuso, confiança e epistemologia. Datas de publicação,
obtenção e importação são campos distintos.

## 10. Análise de inteligência

- **Afirmações**: classifique como observado, reportado, inferência, hipótese,
  avaliação ou conclusão.
- **Matriz de evidências**: vincule cada evidência como apoia, contradiz,
  apoia parcialmente, contextualiza, não se relaciona ou insuficiente, sempre
  com justificativa.
- **Hipóteses e ACH**: hipóteses concorrentes × evidências, com peso e
  justificativa.
- O sistema nunca decide qual fonte é verdadeira nem conclui automaticamente.

## 11. Data Lab

Importe CSV/TSV/JSON/JSONL/XLSX com prévia, colunas, amostra, duplicatas e
avisos. Confirme para gravar; linhas ficam cifradas. Exporte CSV (fórmulas
neutralizadas) ou XLSX. Fórmulas e macros nunca são executadas.

## 12. Pesquisa

Barra global: termos, `"frase"`, `OR`, `NOT`/`-termo`, prefixo `termo*` e filtros
`type:`, `status:`, `case:`, `entity:`, `source:`, `tag:`, `hash:`, `date:`.
Acentos são normalizados (português).

## 13. Tarefas

Kanban local com vínculos a casos. Mova tarefas entre status; prazos e
prioridades são exibidos.

## 14. Reports Studio

Escolha caso, modelo e título. O relatório é emitido como **snapshot imutável**
com dataHash, manifestHash e referências `[E1]`, `[S1]`, `[H1]`. Exporte
Markdown, HTML seguro ou JSON. Regerações criam novos snapshots; o antigo não
muda.

## 15. Auditoria e integridade

Consulta da trilha encadeada, verificação da cadeia e visualização da custódia
por evidência. Timestamps locais não são atestação temporal independente.

## 16. Governança e retenção

Objetos vencidos são sinalizados para revisão humana. Decisões (manter,
arquivar, sinalizar, anonimizar, excluir) exigem justificativa e vão para a
auditoria. Exclusão exige confirmação explícita.

## 17. Backup e restauração

Crie backups com **senha própria de backup** (distinta da senha do workspace).
O pacote é cifrado, possui manifesto por arquivo e é verificado. Restaure como
novo workspace e abra com a senha original do workspace. Teste restaurações
regularmente.

## 18. Configurações e diagnóstico

Tema, idioma, troca de senha mestra (invalida a chave de recuperação anterior) e
diagnóstico local (integridade, custódia, cofre, disco, versões) sem conteúdo de
documentos.

## 19. Limitações conhecidas

- Shell Tauri/instaladores ainda não compilados.
- PDF/OCR/EXIF indisponíveis.
- Exportação PDF/DOCX/ODT de relatórios bloqueada.
- Um workspace aberto por vez; uso individual local.
- Sem auditoria externa; não trate saídas como prova jurídica.

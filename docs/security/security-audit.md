# Revisão de segurança interna

Data: 2026-12-18 · Escopo: código desta sessão no repositório `osintdawn`.

Esta é uma revisão **interna** do autor. Não é auditoria independente e não
produz certificação.

## Verificado

| Classe | Caso | Evidência |
|---|---|---|
| Injeção de HTML/XSS | `<script>` em Markdown, `javascript:`/`data:` links, atributos maliciosos | tests/unit/markdown.test.mjs |
| Path traversal | estática `/../../package.json`, nome original `../../etc/evil` no cofre | api.test.mjs; evidence.test.mjs |
| Symlink escape | serving estático resolve `realpath` antes de ler | backend/server.mjs |
| Zip bomb / archive limites | XLSX com limite de expansão | datalab.test.mjs |
| XML/XXE | rejeição de `<!DOCTYPE`/`<!ENTITY` antes do parser | datalab.test.mjs + xlsx.mjs |
| MIME falso | extensão `.pdf` com PNG | evidence.test.mjs |
| Injeção de fórmula CSV | `=`, `+`, `-`, `@`, TAB, CR | datalab.test.mjs |
| SQL injection | não há SQL exposto à UI; store é documental e valida ids/coleções | store.test.mjs |
| Senha errada | desbloqueio falha sem escrever plaintext | workspace-service/crypto/backup tests |
| Adulteração | WAL, objeto do cofre, custódia, auditoria, backup | tests de tamper |
| Lock concorrente | segunda instância não abre o mesmo workspace | workspace-service.test.mjs; store.test.mjs |
| Segredos em logs/arquivos | keyring não contém senha em claro | workspace-service.test.mjs |
| Token de sessão | todas as rotas `/api/*` exigem header; Host/Origin validados | api.test.mjs |
| Offline | nenhuma chamada externa no código; CSP restritiva | offline-check.mjs; api.test.mjs |

## Achados e correções nesta sessão

1. **Selects vazios enviavam string vazia para enums** (erro 400 na criação de caso
   pela UI). Corrigido: campos vazios são omitidos do payload e o schema aplica
   o default; selects têm valor inicial explícito.
2. **Topbar/barra lateral divergiam da view efetiva** quando o workspace estava
   bloqueado. Corrigido.
3. **`htm` reprovado na política MIT** (Apache-2.0). Substituído por motor
   próprio MIT com 11 testes.
4. **Template JS mal formado no whiteboard** (backtick ausente). Corrigido após
   depuração; `node --check` agora passa.

## Riscos residuais

- Token de sessão acessível a qualquer processo local que leia a página.
- Sem isolamento de processo para parsers (feito apenas em memória com limites).
- Sem teste de rede instrumentada por firewall real; verificação é estática +
  observação de tráfego local no navegador.
- A criptografia em repouso depende de engine própria (ADR-0003), ainda não
  avaliada independentemente.
- CSP inclui `style-src 'unsafe-inline'` por estilos dinâmicos do React.

## Recomendações antes do lançamento

1. Auditoria externa de criptografia e fluxo de evidências.
2. Isolar parsers em worker/processo com limites de CPU/memória.
3. Fuzzing contínuo dos formatos suportados.
4. Testes E2E de UI + acessibilidade com leitor de tela.
5. Avaliar Turso Database ou obter revisão formal do store próprio.
6. Confirmar ausência de tráfego externo com captura de rede no instalador final.

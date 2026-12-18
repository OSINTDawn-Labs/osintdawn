# Relatório de testes

Executado em 2026-12-18, Linux, Node v22.24.0.

## Resultado

```
npm test
# tests 110
# pass 110
# fail 0
```

| Arquivo | Testes | Foco |
|---|---:|---|
| tests/unit/store.test.mjs | 11 | persistência, WAL, transações, FK, índice único, tamper, lock |
| tests/unit/crypto.test.mjs | 6 | Argon2id, AEAD, keyring, troca de senha, recovery key |
| tests/unit/audit.test.mjs | 3 | cadeia de auditoria e detecção de alteração/remoção |
| tests/unit/workspace-service.test.mjs | 7 | criação, lock, concorrência, senha, registro |
| tests/unit/evidence.test.mjs | 10 | cofre, verificação, custódia, duplicatas, limites, exportação |
| tests/unit/markdown.test.mjs | 9 | XSS, links externos, blocos, wikilinks, atributos |
| tests/unit/wikilinks.test.mjs | 3 | gramática de wikilinks |
| tests/unit/notes.test.mjs | 6 | versões, backlinks, refs tipadas, grafo, tags |
| tests/unit/search.test.mjs | 8 | acentos, frase, AND/OR/NOT, filtros, snippet, rebuild |
| tests/unit/datalab.test.mjs | 11 | CSV, XLSX, JSON/JSONL, fórmulas, limites |
| tests/unit/domain-services.test.mjs | 9 | CRUD auditado, relações, matrizes, timeline, kanban |
| tests/unit/reports-governance.test.mjs | 5 | relatórios, snapshots, retenção, diagnóstico |
| tests/unit/backup.test.mjs | 6 | backup cifrado, restore, senha errada, tamper |
| tests/unit/html-template.test.mjs | 11 | motor de templates próprio |
| tests/integration/api.test.mjs | 5 | API HTTP, token, Host, ciclo completo, uploads |

## Outras verificações executadas

| Verificação | Resultado |
|---|---|
| `npm run offline:check` | PASS — 62 arquivos, nenhum caminho de egresso de rede |
| `npm run license:audit` | PASS — 41/41 pacotes MIT |
| `npm run sbom` | PASS — 41 componentes |
| `npm run build` | PASS |
| UI em navegador real | PASS — shell, criação de workspace, caso via formulário, dashboard com dados reais; sem erros de console |
| `node --check` no frontend | PASS após correção de template |

## Limitações

Os testes não substituem auditoria externa, testes em hardware real de falha de
energia, fuzzing prolongado ou QA multiplataforma. O shell Tauri não foi
compilado neste ambiente.

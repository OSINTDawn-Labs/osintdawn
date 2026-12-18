# Implementation status

Atualizado em **2026-12-18** pela sessão de implementação do OpenCode.

## Baseline inicial

O repositório local estava **vazio** (apenas os diretórios `osintdawn/` e
`osintdawn-website/`), sem Git inicializado e sem código pré-existente. Os dois
repositórios remotos oficiais existiam vazios. Não havia toolchain Rust nem
bibliotecas GTK/WebKit de desenvolvimento.

## Legenda

**I** implementado · **T** testado automatizado · **P** parcial · **N** não
implementado · **B** bloqueado · **R** reprovado

| Área | Estado | Evidência / limite |
|---|---|---|
| Store documental (WAL, snapshot, transações, índices, FK, recuperação, tamper) | I T | `tests/unit/store.test.mjs` |
| Criptografia (Argon2id, XChaCha20-Poly1305, keyring, rotação, recovery key) | I T | `tests/unit/crypto.test.mjs` |
| Auditoria encadeada | I T | `tests/unit/audit.test.mjs` |
| Workspaces (registro, lock, senha, recuperação) | I T | `tests/unit/workspace-service.test.mjs` |
| Cofre de evidências + custódia + exportação | I T | `tests/unit/evidence.test.mjs` |
| Markdown seguro + wikilinks + notas/backlinks | I T | `markdown/wikilinks/notes` |
| Busca local pt-BR (acentos, frase, filtros, negação, prefixo) | I T | `tests/unit/search.test.mjs` |
| Data Lab CSV/TSV/JSON/JSONL/XLSX + neutralização de fórmulas | I T | `tests/unit/datalab.test.mjs` |
| CRUD auditado, relações, matrizes claim/ACH, timeline, kanban, canvas | I T | `tests/unit/domain-services.test.mjs` |
| Reports Studio (14 modelos, snapshot imutável, MD/HTML/JSON) | I T | `tests/unit/reports-governance.test.mjs` |
| Governança/retenção (revisão humana) | I T | idem |
| Diagnóstico local | I T | idem |
| Backup cifrado/manifesto/restore | I T | `tests/unit/backup.test.mjs` |
| API HTTP local (token, Host/Origin, CSP, estática) | I T | `tests/integration/api.test.mjs` |
| Interface React (shell, 21 módulos, tema, comandos) | I P | build OK; validação manual em navegador; sem testes E2E automatizados |
| i18n | P | pt-BR completo na UI principal; catálogo en preparado, incompleto |
| Shell Tauri 2 + empacotamento | B | scaffold não compilado (sem Rust/GTK/WebKit); sidecar pendente |
| Instaladores .deb/.rpm/AppImage/Windows/macOS/mobile | N B | depende do shell; assinatura não exigida |
| Extração de PDF, OCR, EXIF | B | sem dependência MIT aprovada |
| FTS dedicado | P | índice invertido próprio em memória, reconstruível |
| Multiusuário/colaboração | N | fora do escopo 1.0 (single-user local) |
| Auditoria externa independente | N | gate de lançamento |
| Criptografia at-rest “production ready” | B | decisão de engine aberta (ADR-0003) |

## Gates de lançamento (não todos PASS)

- [x] Política MIT aplicada por script; árvore instalada aprovada (41/41)
- [x] Nenhuma comunicação externa em runtime (verificação de código + rede local)
- [x] Evidências preservadas; cadeia de custódia verificável
- [x] Backups cifrados; restore testado em novo workspace
- [x] Migração não aplicável ainda; recuperação de crash testada
- [ ] Banco/criptografia estáveis e avaliados independentemente (ADR-0003)
- [ ] Shell desktop Tauri compilado/empacotado
- [ ] Auditoria externa de segurança e criptografia
- [ ] Instaladores validados por plataforma
- [ ] Testes E2E de UI e acessibilidade com leitor de tela

**Release 1.0: BLOCKED** pelos itens acima. O desenvolvimento continua nas áreas
não bloqueadas.

## Próximos passos técnicos

1. Instalar toolchain Rust + GTK/WebKit e compilar o shell Tauri com sidecar.
2. Avaliar Turso Database (criptografia/maturidade) ou manter o store próprio com
   revisão independente.
3. Automatizar testes E2E da UI e auditoria de acessibilidade.
4. Completar o catálogo `en` e revisar toda a UI.
5. Publicar instaladores com hashes SHA-256.

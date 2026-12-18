# Manual de desenvolvimento

## Requisitos

Node.js ≥ 22.5 (MIT) e npm. Rust/GTK/WebKit somente para o shell Tauri
(opcional e não compilado neste ambiente).

## Instalação

```bash
npm install
npm run build
npm start
```

## Estrutura

```text
backend/
  server.mjs                 servidor HTTP local + estática + token
  src/
    core/                    erros, validação, fs seguro
    store/                   document store (WAL/snapshot/hash chain)
    security/                Argon2id + XChaCha20-Poly1305 + keyring
    audit/                   trilha encadeada
    domains/                 schemas, CRUD, workspaces, evidências, notas, datasets, custódia
    datalab/                 CSV/TSV e XLSX
    imports/                 inspeção de arquivos
    storage/                 cofre de objetos cifrados
    search/                  índice invertido pt-BR
    reports/                 relatórios e snapshots
    governance/              retenção
    backup/                  pacote cifrado + restore
    diagnostics/             saúde sem conteúdo
    http/                    router, contexto, rotas, corpo
frontend/
  index.html
  styles/app.css
  src/
    app/                     App
    shell/                   chrome: sidebar, topbar, statusbar, comandos
    modules/                 views por domínio
    ui/                      html próprio + componentes
    services/ state.js api.js i18n.js
shared/                      markdown, wikilinks e enums compartilhados
tests/                       unit, integration
scripts/                     build, offline-check, license-audit, sbom
docs/                        arquitetura, ADRs, manuais, status
```

## Convenções

- ESM, JavaScript, sem TypeScript.
- Identificadores e comentários de código em inglês; textos de produto em pt-BR.
- Toda mutação de domínio passa por serviço com auditoria transacional.
- Nunca acesse o sistema de arquivos fora de `core/fs-util.mjs` (`safeJoin`).
- A UI nunca recebe caminhos arbitrários nem faz parsing de documentos.
- Dependências: apenas MIT auditada (`npm run license:audit`).

## Fluxo TDD

1. Escreva o teste e rode para vê-lo falhar.
2. Implemente o mínimo.
3. Rode a suíte inteira.
4. Refatore mantendo verde.

## Adicionando um módulo

1. Declare o schema em `backend/src/domains/schemas.mjs` (campos, refs, índices).
2. Crie/estenda o serviço de domínio e registre em `createDomainServices`.
3. Adicione rotas específicas em `backend/src/http/routes.mjs` se necessário.
4. Escreva testes unitários e de integração.
5. Crie a view em `frontend/src/modules/` e registre em `registry.js`/`App.js`.
6. Atualize a matriz de rastreabilidade.

## Build de release

```bash
npm run license:audit
npm run sbom
npm test
npm run offline:check
npm run build
```

Instaladores dependem do shell Tauri (ver `src-tauri/README.md`) e de CI por
plataforma. Assinatura digital não é dependência do release; hashes SHA-256 são
obrigatórios.

# Arquitetura

## Visão geral

```text
┌────────────────────────────────────────────────────────────────────────┐
│ OSINTDawn (processo local)                                             │
│                                                                        │
│  ┌────────────────────┐        HTTP 127.0.0.1 + token de sessão         │
│  │ React UI           │ ◄──────────────────────────────────────────┐   │
│  │ (WebView / browser)│                                            │   │
│  │ - shell, módulos   │                                            │   │
│  │ - sem acesso a FS  │                                            │   │
│  └────────────────────┘                                            │   │
│                                                                    │   │
│  ┌────────────────────────────────────────────────────────────────┴──┐│
│  │ Node backend (MIT)                                                ││
│  │  http/router ─► routes ─► domínios                                 ││
│  │    │                     ├─ workspace-service                     ││
│  │    │                     ├─ crud-services                         ││
│  │    │                     ├─ evidence-service ── object-vault      ││
│  │    │                     ├─ notes-service                         ││
│  │    │                     ├─ dataset-service                       ││
│  │    │                     ├─ reports-service                       ││
│  │    │                     ├─ search-service                        ││
│  │    │                     ├─ governance-service                    ││
│  │    │                     ├─ backup-service                        ││
│  │    │                     └─ diagnostics-service                   ││
│  │    │                                                              ││
│  │    ├─ document-store (WAL + snapshot + hash chain)                 ││
│  │    ├─ audit-service (hash chain)                                    ││
│  │    └─ crypto (Argon2id + XChaCha20-Poly1305)                        ││
│  └───────────────────────────────────────────────────────────────────┘│
│                                                                        │
│  Disco (workspace):                                                    │
│   keyring.json  workspace.json  store.meta.json  store.wal              │
│   store.snapshot.json  objects/<sha>.dawn  datasets/*.sealed            │
│   backups/*.dawnbackup  exports/                                        │
└────────────────────────────────────────────────────────────────────────┘
        Sem rede externa em runtime · sem telemetria
```

## Limites de confiança

| Componente | Confiança | Regra |
|---|---|---|
| UI React | não confiável | nunca recebe caminhos arbitrários; toda validação é repetida no backend |
| Backend | confiável | autoriza, valida, audita e acessa disco |
| Store | confiável | acesso somente por serviços de domínio |
| Documentos importados | não confiáveis | nunca executados; inspeção por assinatura; parser limitado |
| Cofre | restrito | acesso por `ObjectVault`, sempre verifica hash |
| Pacote de backup | não confiável | AEAD + manifesto por arquivo |

## Camadas

1. **Interface** (`frontend/src`): shell, módulos, i18n, estado, cliente de API.
2. **HTTP local** (`backend/src/http`): token, Host/Origin, roteamento, corpo.
3. **Domínios** (`backend/src/domains`, `evidence`, `datalab`, `reports`,
   `search`, `governance`, `backup`, `diagnostics`, `audit`): regras de negócio.
4. **Persistência** (`backend/src/store`): documento, índice, transação, WAL,
   snapshot, cadeia de hashes.
5. **Segurança** (`backend/src/security`): KDF, AEAD, keyring, recovery key.
6. **Armazenamento de objetos** (`backend/src/storage`): cofre cifrado por hash.

## Modelo de dados

Coleções declarativas em `backend/src/domains/schemas.mjs`, com tipos, enums,
referências e índices. Visão completa em [`docs/database/schema.md`](../database/schema.md).

## Decisões

ADRs em [`docs/adr/`](../adr/). As mais relevantes: licenciamento
(ADR-0002), banco/criptografia (ADR-0003), offline/CSP (ADR-0005).

## Fluxo de evidência

```text
arquivo → limites de tamanho → detecção real de tipo (magic bytes)
        → avisos de divergência de extensão → seal no cofre por SHA-256
        → registro evidence (metadados) → evento de custódia encadeado
        → verificação on-demand → exportação controlada
```

## Multiplataforma

O backend e a UI são portáveis (Node.js + WebView). O shell Tauri 2 está
preparado em `src-tauri/`, com suporte desktop e mobile previsto pelo Tauri 2,
mas **não compilado neste ambiente**. Matrizes de plataforma e arquitetura
(x86_64, ARM64, ARM32 quando viável) serão validadas por CI dedicada antes de
qualquer anúncio de suporte.

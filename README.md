# OSINTDawn

**Local Intelligence & Knowledge Workstation** — estação desktop local-first
para análise OSINT documental, gestão de evidências e conhecimento conectado.

- Website institucional: <https://github.com/OSINTDawn-Labs/osintdawn-website>
- Licença do código original: **MIT**

> O OSINTDawn analisa materiais locais e licitamente obtidos. Ele **não** faz
> vigilância, coleta online, scraping, rastreamento de pessoas, reconhecimento
> facial ou contato com terceiros.

## Estado do projeto

Versão **0.1.0** em desenvolvimento ativo. A matriz completa de estado está em
[`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md). Resumo honesto:

| Área | Estado |
|---|---|
| Backend local (Node 22) com API HTTP tokenizada | Implementado e testado |
| Store documental cifrado (WAL + snapshot + hash chain) | Implementado e testado |
| Workspaces, cofre de evidências, custódia, notas/wikilinks, busca, Data Lab, relatórios, auditoria, retenção, backup/restore | Implementado e testado |
| Interface React (21 módulos navegáveis) | Implementada; validada em navegador real |
| Shell Tauri 2 | Scaffold não compilado neste ambiente (sem Rust/GTK/WebKit) |
| Extração de PDF, OCR, EXIF | Bloqueado por ausência de dependência MIT aprovada |
| Auditoria externa independente | Não realizada |

## Requisitos

- Linux Mint/Ubuntu (prioridade), Windows ou macOS
- Node.js ≥ 22.5 (runtime local; Node.js é MIT)
- npm para desenvolvimento

## Executar

```bash
npm install
npm run build       # compila o frontend para frontend/dist
npm start           # inicia o servidor local em 127.0.0.1
```

O terminal exibe a URL local (por exemplo `http://127.0.0.1:7799`). Os dados
ficam em `~/.local/share/osintdawn` (ou em `OSINTDAWN_HOME`).

## Testes e verificações

```bash
npm test                 # suíte completa (unit, integração, segurança, recuperação)
npm run license:audit    # política MIT estrita sobre as dependências instaladas
npm run sbom             # regenera SBOM.cdx.json
npm run build            # build do frontend
```

## Arquitetura (resumo)

```text
┌─────────────────────────── OSINTDawn (local) ───────────────────────────┐
│  React UI (WebView)  ──HTTP localhost + token──►  Node backend           │
│                                                  ├─ domains/services    │
│                                                  ├─ document store      │
│                                                  ├─ encrypted vault     │
│                                                  ├─ search index        │
│                                                  └─ audit chain         │
│                  evidências / notas / datasets armazenados cifrados     │
└──────────────────────────────────────────────────────────────────────────┘
Sem rede externa em runtime. Sem telemetria.
```

Detalhes: [`docs/architecture/overview.md`](docs/architecture/overview.md).

## Segurança

Leia [`SECURITY.md`](SECURITY.md) e o
[`threat model`](docs/security/threat-model.md). Nenhuma alegação de
“in violável” ou “100% seguro” é feita: hashes e AEAD detectam adulteração, mas
não resistem a um adversário que controla o sistema e as chaves.

## Licenciamento

Código original MIT (`LICENSE`). Dependências auditadas sob a política MIT
estrita (`docs/licensing/license-policy.md`, `licenses/dependency-audit.json`,
`THIRD_PARTY_NOTICES.md`, `SBOM.cdx.json`).

## Identidade visual

As logos oficiais fornecidas pelo proprietário devem ser copiadas para
`assets/brand/source/` (ver [`assets/brand/README.md`](assets/brand/README.md)).
Enquanto não estiverem presentes, a interface usa um fallback textual
documentado.

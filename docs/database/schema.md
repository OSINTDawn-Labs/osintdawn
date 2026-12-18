# Banco de dados e modelo de dados

## Engine atual

Store documental próprio (MIT): WAL JSONL append-only, snapshot atômico,
hash-chain SHA-256, índices em memória, integridade referencial declarativa e
criptografia por linha (XChaCha20-Poly1305). Decisão e alternativas em
[ADR-0003](../adr/ADR-0003-database-encryption.md).

```text
workspace/
├── workspace.json          metadados públicos do workspace
├── keyring.json            KDF + chave de dados embrulhada + recovery
├── store.meta.json         formato, id, descritor de criptografia
├── store.wal               transações encadeadas (append-only)
├── store.snapshot.json     estado periódico (cifrado, checksum)
├── store.lock              exclusividade por processo
├── objects/<aa>/<bb>/<sha>.dawn   evidências cifradas por hash
├── datasets/*.sealed       linhas e originais de datasets
├── backups/*.dawnbackup    pacotes cifrados
└── exports/                cópias controladas exportadas
```

## Garantias

- ACID por transação: uma linha de WAL é gravada e sincronizada antes de
  tornar-se visível; falha antes do commit descarta.
- Recuperação: cauda parcial após crash é descartada; qualquer linha completa
  inválida no meio do arquivo → erro `INTEGRITY`.
- Detecção de adulteração: hash de cada transação encadeia a anterior.
- Lock: um processo por workspace.

## Limitações

- Não é SQL: sem planejador, joins SQL, FTS nativo ou views.
- Índices em memória são reconstruídos na abertura.
- A criptografia é de aplicação, não de páginas do banco.
- Revisão independente da criptografia ainda pendente.

## Coleções

Declaradas em `backend/src/domains/schemas.mjs`: workspaces (registro),
cases, sources, evidence, custody_events, entities, relationships, claims,
claim_evidence, hypotheses, hypothesis_evidence, events, notes, note_versions,
note_links, tags, object_tags, mindmaps, whiteboards, datasets, tasks, reports,
report_snapshots, audit_events, security_events, retention_policies,
retention_events, backup_records, saved_searches, app_settings,
local_profiles, import_jobs.

Relações N:N usam tabelas de associação (ex.: claim_evidence), nunca listas JSON
quando a integridade referencial importa. JSON é usado apenas para payloads
(canvas, atributos, relatórios), com validação de schema.

# ADR-0003 — Banco de dados e criptografia em repouso

- **Status:** provisório / gate de lançamento aberto
- **Data:** 2026-12-18

## Contexto
O produto exige armazenamento local embutido, integridade transacional,
criptografia autenticada em repouso e licenciamento MIT estrito. SQLite é
domínio público; SQLCipher é BSD-style; SQLite3MultipleCiphers mistura ISC/BSD/
CC0/Apache/domínio público. Nenhum deles satisfaz a regra MIT sem aprovação
expressa do titular.

## Opções avaliadas

### A. Turso Database (Rust, SQLite-compatible, MIT)
- **Prós:** projeto MIT, embutido, SQL familiar, transações.
- **Contras/lacunas:** criptografia at-rest historicamente marcada como
  experimental; maturidade e compatibilidade SQL precisam ser medidas. Exige
  toolchain Rust, ausente no ambiente desta sessão.
- **Decisão:** candidato principal para uma migração futura, **não adotado**.

### B. SQLite + extensão de criptografia
- Qualquer variante precisa ser compilada com a cadeia exata de fontes
  identificada. SQLCipher e SQLite3MultipleCiphers não são integralmente MIT;
  o SQLite base é domínio público.
- **Decisão:** rejeitada sob a regra atual, a menos que o titular aprove
  expressamente uma exceção de licença.

### C. Engine própria MIT, em arquivo, com criptografia de aplicação
- Implementada nesta sessão: store documental append-only (WAL JSONL + snapshot
  atômico), hash-chain SHA-256, índices, integridade referencial, transações,
  recuperação de cauda truncada, detecção de adulteração e bloqueio por
  processo.
- Criptografia: Argon2id (KDF) + XChaCha20-Poly1305 (AEAD) via `@noble/hashes` e
  `@noble/ciphers`, ambos MIT. Chave de dados aleatória embrulhada por KEK
  derivada da senha; objetos de evidência cifrados individualmente.
- **Limitações:** não é SQL/relacional completo; a integridade é garantida na
  camada de serviços/testes, não por um planejador SQL; não há FTS nativo; a
  criptografia é de aplicação, não de páginas do banco.
- **Decisão:** adotada como engine funcional da versão 0.1 (desenvolvimento),
  com gate bloqueado para dados reais até avaliação independente.

## Consequências
- O produto funciona hoje com um engine MIT próprio, testado.
- A abstração de persistência permite migrar para Turso (ou outra engine MIT
  verificada) sem reescrever a UI.
- **Nenhuma alegação de “banco criptografado pronto para produção”** é feita.
- Criptografia de disco do sistema operacional continua recomendada.

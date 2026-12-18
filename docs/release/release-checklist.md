# Release checklist

Versão avaliada: 0.1.0 (desenvolvimento) · Data: 2026-12-18

| Gate | Status | Evidência / motivo |
|---|---|---|
| Licença MIT e cadeia de dependências auditada | PASS | `licenses/dependency-audit.json` 41/41 |
| Nenhuma dependência não-MIT distribuída | PASS | auditoria reproduzível |
| Banco/criptografia estáveis e avaliados | **BLOCKED** | ADR-0003; store próprio, sem revisão independente |
| Nenhuma comunicação externa no runtime | PASS | `offline-check` + CSP + revisão de rota |
| Threat model aprovado | PARTIAL | documento criado; aprovação externa pendente |
| Proteção de parsers/visualizadores | PARTIAL | limites e bloqueios implementados; isolamento em processo pendente |
| Evidências originais preservadas e cadeia verificável | PASS | testes de cofre/custódia |
| Backups cifrados e restore testado | PASS | `tests/unit/backup.test.mjs` |
| Migrações e recuperação testadas | PARTIAL | recuperação de WAL testada; migrações ainda não existem |
| Logs não vazam segredos | PASS | revisão + testes de keyring |
| Testes de segurança e regressão passam | PASS | 110/110 |
| Instaladores validados | **BLOCKED** | shell Tauri não compilado neste ambiente; sem CI multiplataforma |
| Requisitos e testes rastreados | PASS | `docs/requirements/traceability-matrix.csv` |
| Documentação, LICENSE, notices e SBOM prontos | PASS | arquivos no repositório |
| Auditoria externa independente | **BLOCKED** | não contratada/realizada |
| Acessibilidade validada com leitor de tela | **BLOCKED** | não executada |

## Decisão

**Release 1.0: BLOCKED.** Não pode ser marcado pronto para produção nem
recomendado para dados sensíveis reais. Uso permitido: desenvolvimento,
avaliação e demonstração com dados descartáveis.

## Condições para desbloquear

1. Revisão independente de criptografia e do modelo de dados.
2. Shell desktop compilado + instaladores por plataforma.
3. Auditoria de acessibilidade e E2E automatizados.
4. Teste de ausência de tráfego em ambiente instrumentado.
5. Aprovação do threat model por revisor externo.

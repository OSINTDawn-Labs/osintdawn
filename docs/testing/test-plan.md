# Plano de testes

## Camadas e ferramentas

- Runner: `node:test` (Node 22, MIT), sem dependências de teste adicionais.
- Unit: domínios, store, cripto, parsers, busca, relatórios, retenção.
- Integração: API HTTP real (processo filho do servidor, workspace temporário).
- Segurança: casos maliciosos dentro dos arquivos de teste (XSS, traversal,
  zip/XXE, fórmula CSV, senha errada, adulteração).
- Recuperação: cauda truncada de WAL, restore em workspace novo, transação
  abortada.
- Offline: verificação estática (`scripts/offline-check.mjs`) + observação de
  rede local no navegador.
- UI: validação manual em navegador real com inspeção do DOM e console.

## Comandos

```bash
npm test              # tudo
npm run test:unit
npm run test:integration
npm run offline:check
npm run license:audit
npm run build
```

## Critérios

- Nenhum teste pode ser marcado como aprovado sem execução real registrada.
- Casos negativos são obrigatórios para cada parser e fronteira de confiança.
- Testes usam diretórios temporários e nunca tocam dados do usuário.
- Cobertura é medida pelos requisitos rastreados
  (`docs/requirements/traceability-matrix.csv`), não por percentual decorativo.

## O que ainda falta

- E2E automatizado de UI (hoje manual).
- Acessibilidade com leitor de tela real.
- Fuzzing contínuo de parsers (nenhum fuzzer não-MIT foi adicionado).
- Testes de falha de energia em hardware real (apenas simulação de cauda truncada).
- Testes multiplataforma (somente Linux neste ambiente).

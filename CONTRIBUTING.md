# Contribuindo com o OSINTDawn

Obrigado pelo interesse. Este projeto é uma estação local de inteligência
documental sob licença MIT.

## Antes de contribuir

- Leia [`SECURITY.md`](SECURITY.md) e [`docs/adr/`](docs/adr/).
- Todas as dependências precisam passar na política MIT estrita
  (`npm run license:audit`). Licenças ISC/BSD/Apache-only/GPL são rejeitadas.
- Não envie conteúdo remoto, telemetria, CDN, fontes externas ou chamadas de
  rede em tempo de execução.

## Fluxo

1. Abra uma issue descrevendo o problema ou a proposta.
2. Faça um fork e crie uma branch a partir de `main`.
3. Escreva testes primeiro (TDD). O projeto só aceita código com teste que
   falhou antes da implementação.
4. Rode `npm test`, `npm run license:audit` e `npm run build`.
5. Envie um Pull Request com: o que mudou, por quê, evidências de teste e
   impacto em segurança/privacidade.

## Padrões

- JavaScript ESM, sem TypeScript (o compilador TS é Apache-2.0).
- UI em pt-BR, com textos centralizados em `frontend/src/i18n.js`.
- Nada de `eval`, HTML bruto não sanitizado ou acesso direto da UI ao
  sistema de arquivos.
- Dados de usuário nunca são apagados por migrações ou testes.
- Comentários e identificadores em inglês; documentação de produto em
  português.

## Commits

Mensagens curtas e imperativas (`add custody verifier`, `fix csv export`).
Commits que misturam refatoração e comportamento são desencorajados.

## Conduta

Seja respeitoso e construtivo. Assédio, discriminação ou publicação de dados
pessoais de terceiros não são aceitos. Violações podem ser reportadas ao
mantenedor indicado em `CODEOWNERS`.

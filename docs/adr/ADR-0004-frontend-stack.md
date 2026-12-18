# ADR-0004 — Stack do frontend

- **Status:** aceito
- **Data:** 2026-12-18

## Contexto
O prompt mestre prefere React com JavaScript/JSX e proíbe TypeScript enquanto
a política MIT estrita estiver vigente (o compilador TS é Apache-2.0). O
template `htm` avaliado para evitar JSX é Apache-2.0 e foi reprovado.

## Decisão
- React 19 + JSX compilado por esbuild (MIT).
- Motor próprio de templates por tagged template (`frontend/src/ui/html.js`),
  MIT, compatível com o subconjunto usado: elementos, atributos dinâmicos,
  componentes, fragmentos, elementos vazios.
- Sem TypeScript, sem Vite (opcional), sem CSS frameworks, sem fontes remotas.
- CSS próprio com tokens de tema escuro/claro e media queries.

## Consequências
- Todo o código de UI é MIT puro.
- O motor próprio precisa de testes permanentes (`tests/unit/html-template.test.mjs`).
- JSX também é suportado pelo esbuild caso o time prefira a sintaxe nativa.

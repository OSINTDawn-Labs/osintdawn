# ADR-0005 — Operação 100% offline e CSP

- **Status:** aceito
- **Data:** 2026-12-18

## Contexto
A versão instalada deve operar com a rede desligada, sem telemetria, CDNs,
fontes remotas, APIs externas ou verificação automática de atualizações.

## Decisão
- Nenhuma dependência de rede em runtime. O frontend é servido localmente pelo
  próprio backend; a UI fala apenas com `127.0.0.1` via token de sessão.
- CSP: `default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self'
  data:; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`.
- Sem `eval`, sem iframe, sem scripts remotos.
- Servidor escuta apenas em `127.0.0.1`; valida `Host` (previne DNS rebinding) e
  `Origin`; exige token de sessão por header em todas as rotas `/api/*`.
- Links externos em Markdown são texto não clicável; o conteúdo jamais é
  buscado.
- Atualizações são pacotes offline manuais, nunca automáticas.
- Testes/offline check garantem ausência de chamadas externas no código e no
  runtime empacotado.

## Consequências
- Nenhuma fonte remota pode ser usada, inclusive Google Fonts.
- A rede só é usada em tempo de build (instalação de dependências), nunca no
  aplicativo distribuído.

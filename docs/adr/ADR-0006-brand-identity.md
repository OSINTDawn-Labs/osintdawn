# ADR-0006 — Identidade visual e logos oficiais

- **Status:** aceito
- **Data:** 2026-12-18

## Contexto
O proprietário forneceu duas imagens oficiais: logo com tipografia e símbolo
isolado (WebP 1254 × 1254, RGBA, transparência real). Os binários foram anexados
na conversa, mas não existiam como arquivos no ambiente de execução.

## Decisão
- As imagens são a fonte única da marca; nunca são redesenhadas, recoloridas,
  deformadas ou substituídas por ícones genéricos.
- Estrutura de destino: `assets/brand/source/` com os nomes canônicos
  `osintdawn-logo-completo.webp` e `osintdawn-simbolo.webp`.
- Enquanto os arquivos não estiverem no repositório, a UI usa fallback textual
  documentado (wordmark estilizado / glifo “O”), nunca uma logo falsa.
- Paleta oficial de referência aplicada em tokens de tema.

## Consequências
- O proprietário deve copiar os dois arquivos para o repositório (e para o
  repositório do website).
- O build copia os assets de marca presentes automaticamente.
- Direitos de marca pertencem ao proprietário; a licença MIT cobre o código e
  os assets originais conforme autorização do proprietário.

# ADR-0002 — Política de licenciamento MIT estrita

- **Status:** aceito
- **Data:** 2026-12-18

## Contexto
O proprietário exige que todo o código original e todas as dependências
distribuídas sejam MIT (ou expressão dual com alternativa MIT efetivamente
escolhida). A licença do repositório não prova a licença de cada arquivo.

## Decisão
1. Código original do OSINTDawn é MIT.
2. Dependência só entra após auditoria da versão instalada, incluindo LICENSE
   do pacote e dependências transitivas. O script `scripts/license-audit.mjs`
   reprova licença ausente ou não-MIT e gera `licenses/dependency-audit.json`.
3. Expressões duais só são aceitas quando a alternativa MIT é escolhida e
   registrada: Tauri (`Apache-2.0 OR MIT` → MIT), React/outras `MIT OR
   Apache-2.0` → MIT.
4. Rejeições documentadas nesta sessão:
   - `htm` (Apache-2.0) → substituído por implementação própria MIT em
     `frontend/src/ui/html.js`;
   - SQLite puro (domínio público) → não adotado como engine oficial;
   - SQLCipher (BSD-style) → rejeitado;
   - PDF.js / pdf-parse / Tesseract.js (Apache-2.0) → rejeitados;
   - ExifPy (BSD-3) → rejeitado;
   - TypeScript (compilador Apache-2.0) → não utilizado; JS/JSX apenas.
5. Runtimes do sistema (WebKitGTK, WebView2, WKWebView, GTK, Node.js) são
   pré-requisitos externos, não redistribuídos por este repositório. Instaladores
   que os incluam exigem auditoria específica antes de distribuição.

## Consequências
- Menos bibliotecas disponíveis; algumas funcionalidades ficam bloqueadas até
  existir alternativa MIT comprovada (ex.: extração de PDF, OCR, EXIF).
- A auditoria pode ser reexecutada por qualquer pessoa: `npm run license:audit`.
- O gate permanece aberto para dependências de build não empacotadas, que também
  são auditadas.

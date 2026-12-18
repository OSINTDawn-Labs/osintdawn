# Política de licenciamento

## Regra
Código original e toda dependência distribuída: **MIT** ou expressão dual com a
alternativa MIT efetivamente escolhida e registrada. Sem exceções silenciosas.

## Processo antes de adicionar um pacote
1. Ler a licença da versão/tag exata no pacote publicado.
2. Identificar dependências transitivas, WASM, workers, fontes, ícones, dados.
3. Comparar repositório × tarball publicado.
4. Registrar versão, URL, SPDX, modo de incorporação, avisos e decisão.
5. Rodar `npm run license:audit` (reprova licença ausente ou não-MIT).
6. Regenerar `SBOM.cdx.json` e `THIRD_PARTY_NOTICES.md`.

## Decisões registradas
- Tauri: `Apache-2.0 OR MIT` → **MIT** escolhida (ADR-0002).
- React e demais duais com alternativa MIT: **MIT** escolhida.
- Rejeitados: SQLCipher (BSD), SQLite (domínio público) como engine oficial,
  PDF.js/pdf-parse/Tesseract.js (Apache-2.0), ExifPy (BSD-3), htm (Apache-2.0),
  Leaflet (BSD-2), TypeScript (Apache-2.0).
- SQLite3MultipleCiphers: não aceito integralmente (mistura ISC/BSD/CC0/Apache/
  domínio público).

## Artefatos
- `LICENSE` — MIT do projeto.
- `THIRD_PARTY_NOTICES.md` — avisos das dependências aprovadas.
- `LICENSES/` — textos integrais por componente.
- `licenses/dependency-audit.json` — relatório legível por máquina.
- `SBOM.cdx.json` — CycloneDX da versão.
- `scripts/license-audit.mjs` — auditor reproduzível.

## Runtimes externos
WebView (WebKitGTK/WebView2/WKWebView), GTK e Node.js não são redistribuídos
como código do OSINTDawn; suas licenças se aplicam quando usados como
pré-requisitos do sistema. Um instalador que os inclua exige nova auditoria.

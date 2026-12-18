# ADR-0001 — Dois repositórios independentes

- **Status:** aceito
- **Data:** 2026-12-18

## Contexto
O proprietário determinou que software desktop e website institucional devem ser
projetos separados, sob a mesma organização GitHub, sem monorepo e sem
submódulos.

## Decisão
- `OSINTDawn-Labs/osintdawn`: aplicação desktop, backend, testes, instaladores.
- `OSINTDawn-Labs/osintdawn-website`: website institucional estático.
- Cada repositório tem LICENSE, SBOM, auditoria de dependências, testes,
  versionamento e pipeline próprios.
- Compartilham apenas identidade visual e informações públicas.

## Consequências
- Assets da marca são copiados deliberadamente entre os repositórios, com
  origem documentada.
- Nenhum código do desktop é importado pelo website e vice-versa.
- O desktop funciona integralmente sem o website.

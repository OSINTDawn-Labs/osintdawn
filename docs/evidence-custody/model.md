# Cadeia de custódia

## Modelo

Cada evidência possui uma cadeia própria de eventos append-only:

```text
GENESIS
  └─ seq 1: imported        prevHash=GENESIS  newHash=H1
       └─ seq 2: verified   prevHash=H1       newHash=H2
            └─ seq 3: exported  prevHash=H2   newHash=H3
```

`newHash = SHA-256(canonical(evento))` sobre: evidenceId, seq, ação, ator,
timestamp, método, justificativa, prevHash, versão do app, resultado e detalhes.

Ações registradas: `imported`, `quarantined`, `rejected`, `opened`, `annotated`,
`verified`, `verification_failed`, `derivative_created`, `exported`.

## Verificação

`GET /api/custody/:evidenceId` retorna os eventos e a verificação da cadeia.
Qualquer alteração de um campo auditado, remoção ou reordenação quebra a
verificação.

## Três camadas separadas

1. **Original recebido** — bytes preservados no cofre cifrado, endereçados por SHA-256.
2. **Derivado** — resultado de processamento, ligado por `derived_from`.
3. **Registro de evidência** — metadados, relevância, vínculos e custódia.

Anotações nunca modificam o original.

## Limites honestos

- Timestamps de máquina offline **não** são carimbo temporal independente.
- Hash prova correspondência com o conteúdo de referência; **não** prova
  autenticidade da fonte, licitude da obtenção ou veracidade.
- A cadeia é tamper-evident localmente; um adversário que controla a máquina,
  o banco e as chaves pode reescrever a história e recomputar hashes.
- Admissibilidade jurídica não é garantida.

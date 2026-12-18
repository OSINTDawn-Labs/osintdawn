# Assets oficiais da marca

As duas imagens oficiais fornecidas pelo proprietário são a **única** fonte da
identidade visual. Elas não são redesenhadas, recortadas ou recoloridas por
scripts.

## Estrutura

```text
assets/brand/
├── source/            # arquivos originais, intocados
├── app-icons/         # derivados para ícone de aplicativo (gerados manualmente)
├── splash/            # derivados para tela de abertura
└── README.md
```

## Arquivos esperados em `source/`

| Arquivo canônico | Original fornecido | Uso |
|---|---|---|
| `osintdawn-logo-completo.webp` | `logo com tipografia.webp` | página inicial, About, splash, documentação |
| `osintdawn-simbolo.webp` | `logo sem tipografia.webp` | ícone do app, favicon, marca compacta |

Os arquivos originais têm 1254 × 1254, WebP RGBA com transparência real. O canal
alpha é preservado em todos os derivados.

## Status

Os binários das logos foram anexados na conversa com o agente, mas **não
estavam presentes como arquivos no ambiente de execução**; portanto não foram
gravados no repositório. Até que o proprietário copie os originais para
`source/`, a interface usa um fallback textual documentado
(`OSINTDawn` / glifo `O`) e **nenhuma imagem foi inventada**.

Para ativar a marca oficial: copie os dois arquivos para `source/` com os nomes
canônicos acima, execute `npm run build` e recarregue a aplicação.

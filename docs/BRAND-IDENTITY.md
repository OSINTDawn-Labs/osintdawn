# Identidade visual

## Fonte da marca

As duas imagens oficiais fornecidas pelo proprietário (logo com tipografia e
símbolo isolado) são a única fonte da identidade. Elas nunca são redesenhadas,
recoloridas, deformadas ou substituídas por ícones genéricos.

## Paleta oficial

| Token | Cor | Uso |
|---|---|---|
| Azul elétrico | `#245BFF` | Ação primária, foco, arestas |
| Azul royal | `#3650FF` | Gradientes de destaque |
| Azul-marinho | `#071426` / `#0B1730` | Superfícies escuras |
| Ciano | `#00E5FF` | Destaques, links, estados |
| Turquesa | `#00D6C9` | Dados, gráficos |
| Verde aurora | `#00F5B8` | Sucesso, confirmação |
| Violeta | `#925CFF` | Categorias, gradiente da marca |
| Dourado aurora | `#FFC247` | Atenção, precisão aproximada |
| Branco frio / cinzas | superfícies claras | Tema claro |

Os tokens estão implementados em `frontend/styles/app.css` (aplicativo) e
`styles/main.css` (website).

## Marca tipográfica (fallback documentado)

Enquanto os arquivos WebP oficiais não estiverem no repositório, a marca
aparece como wordmark tipográfico **OSINTDawn** com gradiente ciano → violeta →
dourado, ou glifo “O” em bloco azul/violeta para o ícone compacto. Isso é um
fallback explícito, não uma logo substituta.

## Ativação das logos oficiais

```bash
node scripts/install-brand.mjs <pasta-com-os-arquivos-originais>
npm run build
```

O instalador valida WebP, dimensões e alpha, preserva os originais byte a byte
e grava os nomes canônicos. A interface e o build detectam os arquivos
automaticamente.

## Temas

Tema escuro e claro com contraste equivalente. No escuro, superfícies em
azul-marinho/grafite, texto de alto contraste e cores vibrantes apenas para
estados, gráficos e destaques.

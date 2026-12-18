# Formatos suportados

Matriz honesta do que é realmente suportado nesta versão. "Preservar" significa
armazenar o original cifrado e seus metadados; "processar" significa existir
parser MIT testado.

| Formato | Preservar | Detectar | Processar | Observações |
|---|---|---|---|---|
| TXT / MD | sim | sim | sim (UTF-8) | sem HTML ativo |
| CSV / TSV | sim | sim | sim | Data Lab, delimitador detectado, prévia |
| JSON / JSONL | sim | sim | sim | Array de objetos/linhas |
| XML | sim | sim | apenas via XLSX/Office | DTD/entidades externas bloqueadas |
| XLSX | sim | sim | sim (OOXML via fflate) | macros nunca executadas; limites de expansão |
| DOCX | sim | zip | não | extração pendente de parser MIT aprovado |
| ODT | sim | zip | não | idem |
| PDF | sim | sim | não | sem PDF.js (Apache-2.0); metadados básicos/anotação manual |
| PNG / JPEG / WebP | sim | sim | metadados básicos apenas | sem EXIF (ExifPy é BSD) |
| Áudio / vídeo | sim | por assinatura | não | apenas armazenamento/metadados |
| ZIP genérico | sim | sim | não (inspeção limitada) | nunca descompacta automaticamente |
| Executáveis | sim (como evidência) | sim | nunca | marcados, nunca abertos/executados |

## Limites

- Tamanho padrão de importação: 50 MiB por arquivo, 200 itens por lote.
- Dataset: 100 MiB, 200.000 linhas.
- XLSX: 200 MiB de expansão total, 100 MiB por entrada.
- Textos indexáveis: máximo de 2 milhões de caracteres por nota.

Formatos não listados não têm promessa de suporte.

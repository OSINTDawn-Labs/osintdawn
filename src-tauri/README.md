# src-tauri

Shell desktop Tauri 2 do OSINTDawn.

## Estado real: NÃO COMPILADO NESTE AMBIENTE

Este scaffold foi escrito para a arquitetura oficial, mas **não foi compilado
nem executado** durante a sessão que o criou, porque o ambiente não possuía:

- toolchain Rust (`cargo`/`rustc`);
- bibliotecas de desenvolvimento WebKitGTK/GTK (`libwebkit2gtk-4.1-dev`,
  `libgtk-3-dev`, `libsoup-3.0-dev`, `librsvg2-dev`, `build-essential`).

Ele não deve ser apresentado como “aplicação Tauri funcional” até compilar e
executar em uma máquina com esses pré-requisitos. O runtime desktop usado e
testado nesta versão é o servidor local em Node + WebView do navegador.

## Lacuna arquitetural pendente

O backend atual é um processo Node (sidecar). Para distribuição desktop final é
necessário empacotar o sidecar e inicializá-lo com o shell Tauri, ou portar os
serviços para Rust. A integração do sidecar **não está implementada**.

## Licenciamento

O Tauri declara `Apache-2.0 OR MIT`; este projeto escolhe explicitamente a
alternativa **MIT** e registra a decisão no ADR-0002. WebView do sistema
(WebKitGTK, WebView2, WKWebView) e GTK são pré-requisitos externos do sistema
operacional, não dependências redistribuídas por este repositório.

## Comandos (em máquina com pré-requisitos)

```bash
npm run build            # compila o frontend em frontend/dist
cd src-tauri
cargo tauri dev          # desenvolvimento
cargo tauri build        # instaladores
```

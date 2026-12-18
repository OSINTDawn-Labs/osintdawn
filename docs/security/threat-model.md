# Threat model

## Ativos

- Conteúdo de workspaces (casos, fontes, notas, entidades, afirmações).
- Evidências originais e derivados.
- Chaves (senha mestra, chave de dados, chave de recuperação, senha de backup).
- Trilhas de auditoria e custódia.
- Backups e exports.

## Limites de confiança

```text
Usuário ── UI (não confiável) ── HTTP localhost+token ── Backend (confiável)
                                                         │
                              ┌──────────────────────────┼───────────────────┐
                              ▼                          ▼                   ▼
                         Store cifrado             Cofre de objetos     Sistema de arquivos
```

Documentos importados entram como **não confiáveis** e nunca são executados.

## Riscos e mitigações

| # | Risco | Mitigação implementada | Limite residual |
|---|---|---|---|
| 1 | Roubo do dispositivo/disco | AEAD por linha/objeto, Argon2id, keyring embrulhado | Sem disco cifrado pelo SO, dados podem vazar por swap/crash dump |
| 2 | Outro usuário local abre o app | Senha mestra, lock por processo, token de sessão | Mesmo usuário do SO pode ler memória/arquivos |
| 3 | Acesso administrativo/malware | Sem rede; validação no backend; dependências MIT auditadas | Root pode alterar tudo; hash-chain apenas detecta |
| 4 | Parser comprometido/documento malformado | Limites de tamanho, magic bytes, sem execução, sem macros, XML com DTD bloqueado, ZIP com limites | Parsers existentes (CSV/JSON/XLSX OOXML) precisam de fuzzing contínuo |
| 5 | Corrupção de dados | WAL fsync, snapshot atômico, recuperação de cauda, testes de crash | Falha física de disco exige backup |
| 6 | Manipulação da custódia | Hash-chain por evento e verificação | Quem controla chave/máquina pode forjar nova cadeia |
| 7 | Roubo de backup | Pacote selado com senha de backup separada + manifesto | Senha fraca de backup é vulnerável a brute force |
| 8 | Chave perdida/roubada | Recovery key gerada localmente, exibida uma vez, rotação | Sem recovery key, perda da senha = perda total |
| 9 | Dependência comprometida | Lockfile, auditoria MIT, SBOM, poucas dependências | Supply chain de build ainda possível |
| 10 | Downgrade/atualização adulterada | Atualizações offline manuais; hashes de release | Assinatura criptográfica ainda não implementada |
| 11 | XSS via conteúdo importado | Markdown escape-first, sem HTML bruto, sem links externos clicáveis, CSP | Campos JSON exibidos como texto via React |
| 12 | Path traversal/symlink | `safeJoin`, static serving com realpath, storage por hash | Rotas futuras devem reutilizar a mesma disciplina |
| 13 | CSRF/DNS rebinding | Token por header, validação Host e Origin, bind 127.0.0.1 | Qualquer processo local que leia a página obtém o token |
| 14 | Exfiltração por rede | Nenhuma chamada externa; CSP `connect-src 'self'` | Usuário abre links externos manualmente no navegador |

## Fora de escopo

- Vigilância, rastreamento de pessoas, biometria, interceptação, coleta online.
- Multiusuário/colaboração em tempo real.
- Garantia jurídica ou forense de admissibilidade.

## Não alegações

O projeto **não** afirma inviolabilidade, segurança absoluta, auditoria externa
concluída, conformidade LGPD automática ou prontidão de produção da criptografia
até que os gates correspondentes sejam fechados e documentados.

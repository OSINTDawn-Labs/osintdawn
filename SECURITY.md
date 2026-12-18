# Política de segurança

O OSINTDawn processa material documental sensível e é um produto **local-first**.
Esta política descreve o que o projeto garante, o que ele não garante e como
vulnerabilidades devem ser reportadas.

## Versões suportadas

| Versão | Suporte |
|---|---|
| 0.1.x (desenvolvimento) | Correções de segurança pontuais |

## Como reportar

Enquanto o domínio institucional não estiver publicado, abra um aviso privado
via *Security advisories* no repositório oficial
<https://github.com/OSINTDawn-Labs/osintdawn>. Não publique detalhes de
exploração em issues públicas antes de uma correção.

Inclua: versão, plataforma, descrição, passos para reproduzir, impacto e, se
possível, prova de conceito mínima e dados sanitizados.

## Escopo e modelo de ameaça (resumo)

Ativos protegidos: conteúdo de workspaces, evidências originais, notas,
índices de pesquisa, chaves e backups.

Adversários considerados:
- uso local não autorizado (outra pessoa na mesma máquina);
- roubo do dispositivo ou do disco;
- malware local com os mesmos privilégios do processo;
- documentos malformados e parsers hostis;
- adulteração do histórico de auditoria/custódia;
- dependência comprometida;
- backup roubado ou adulterado.

Limites reconhecidos e documentados:
- Se o adversário controlar o sistema operacional, o processo e as chaves em
  memória, ele pode ler e alterar dados. Hashes encadeados e AEAD fornecem
  **detecção de adulteração**, não inviolabilidade.
- Timestamps locais **não** são atestação temporal independente.
- Hashes comprovam correspondência de bytes com uma referência; não atestam
  autenticidade, licitude ou veracidade da fonte.
- Criptografia de aplicação em repouso não substitui criptografia de disco.
- A versão 1.0 é single-user local; não há multiusuário ou colaboração em tempo
  real.
- Não há auditoria independente externa concluída. Nenhuma alegação de
  “auditado” deve ser feita até que exista um relatório independente.

## Princípios

- Sem rede em tempo de execução, sem telemetria e sem atualização automática.
- Menor privilégio: a UI não acessa arquivos diretamente; o backend valida tudo.
- Evidências importadas nunca são executadas.
- Criptografia autenticada com primitivas padrão (`XChaCha20-Poly1305`,
  `Argon2id`), sem algoritmos próprios.
- Dependências sob política MIT estrita, auditadas por script.

## Divulgação coordenada

Buscamos corrigir e publicar um aviso em até 90 dias após a triagem, com
crédito ao pesquisador quando desejado. Correções de emergência podem ser mais
rápidas.

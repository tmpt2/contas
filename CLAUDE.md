# Contas

App web privada para as contas de várias entidades: a empresa, o dono e a família. As entidades criam-se no ecrã e a app começa vazia. Corre num contentor no Unraid do dono. É uma réplica para controlo: a contabilidade oficial e a faturação são do contabilista. Escreve tudo em português de Portugal: código, ecrãs, mensagens e commits.

Usam-na duas pessoas. A mulher regista o dia a dia, por isso os formulários têm de ser curtos e sem termos contabilísticos. O dono é consultor SAP e quer ver débitos, créditos e contas.

## Estrutura

- `app/public/config.js`: **todas** as definições: classes do SNC, tipos de conta, tipos de movimento, planos de origem, taxas, feriados e palavras das importações. O motor e os ecrãs só leem daqui.
- `app/public/core.js`: motor. Corre igual no servidor e no browser. **Todas** as alterações a dados passam por `OPS`, e todos os lançamentos saem de `lancamentos()`.
- `app/server.js`: servidor Node sem dependências. Login, SQLite (`linhas` guarda cada registo em JSON), ficheiros e cópias diárias.
- `app/public/app.js` e `style.css`: ecrãs. HTML feito com h`...`, que protege o que é inserido.
- `app/bluecoins.js`: lê o backup do Bluecoins no servidor. O destino das contas e a gravação estão em `OPS.bluecoins`.
- `test/`: `node --test test/*.test.js`
- `build-demo.sh`: cria `demo/`, a mesma app sem servidor e com dados fictícios. Para ver: `python3 -m http.server -d demo`.
- `Dockerfile`: imagem que corre no Unraid. A pasta `/data` do contentor é a única com dados.

## Contas

Só há uma lista: o plano de contas de cada entidade (`plano`). Uma despesa, um rendimento ou um bem guarda o `id` da sua conta em `conta`. Um banco é uma conta do plano com um registo em `accounts` (tipo e saldo inicial), sempre um para um: `proprias()` garante isso. O `mapa` só diz de que conta é cada banco (`din:`) e onde caem os lançamentos automáticos. Quem altera o plano acaba em `arruma()`, para nada ficar sem conta. Cada entidade tem um `tipo` de plano, `snc` ou `pessoal`: pergunta-o com `snc(db, e)`, nunca pelo `id`. As oito classes são as do SNC nos dois tipos, e os bens ficam sempre na 4. Uma entidade com `medida` começou sem contas: `soUsadas()` cria-lhe as automáticas só quando há lançamentos que as usem, e procura-as pelo nome. `exemplo()` cria três entidades para a demonstração e para os testes. No ecrã, usa sempre `rot()`: mostra o número só nas entidades com `numeros`. No plano e ao criar contas, as classes levam sempre o número (`nomeClasse()`). As categorias e os tipos de conta escolhem-se sempre com `opsClasse()` e `tiposDe()`, em todos os ecrãs. `categories`, `tipos`, `items` e `stock` são registos antigos, que só se guardam.

## Regras

1. Sem dependências npm e sem passo de compilação. É o que torna a app fácil de manter.
2. Dinheiro em cêntimos inteiros. Datas em texto `AAAA-MM-DD`.
3. Cada origem tem de ficar equilibrada por entidade (débitos = créditos). Há um teste, `equilibrado()`. Usa-o em cada funcionalidade nova.
4. Há dados reais em uso. Uma mudança na forma dos dados precisa de subir `VERSAO`, de um passo em `migrar()` e de um teste com dados antigos. A migração nunca altera valores nem apaga registos.
5. Tabela nova: acrescentar em `TABELAS`. Lançamento automático novo: `auto` nos dois `PLANOS` de `config.js`, `chaves()` e `nomeChave()`.
6. Funcionalidade nova traz testes. Corre todos antes de cada commit.
7. Nunca pôr dados reais, palavras-passe ou ficheiros de `data/` no repositório.
8. Nunca escrever num ecrã ou no motor um nome, uma taxa, um código de conta ou uma lista que já esteja em `config.js`. `test/config.test.js` apanha as cópias.
9. Os ecrãs têm de funcionar a 390 px de largura e em tema escuro.

## Publicar

Um commit em `main` publica logo uma versão: `.github/workflows/publicar.yml` corre os testes, cria a imagem, confirma que arranca e envia-a para `ghcr.io`. O dono atualiza no separador Docker do Unraid. Por isso, trabalha sempre num ramo e junta a `main` só quando o dono aprovar.

A imagem é **pública**: nada de dados, nomes, moradas ou segredos no código, nem nos dados fictícios.

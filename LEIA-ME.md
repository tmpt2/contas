# Contas

Contas da empresa, pessoais e da família. Um só contentor, sem base de dados à parte.

## Como se publica

O código vive num repositório privado no GitHub. Quando algo entra em `main`, o GitHub corre os testes, cria a imagem Docker, confirma que arranca e publica-a em `ghcr.io/UTILIZADOR/contas`, com a etiqueta `latest` e o número da versão. O Unraid mostra a atualização no separador Docker. Os dados e as faturas ficam só no Unraid.

## Montar pela primeira vez

1. **GitHub:** cria um repositório privado e vazio chamado `contas` e envia para lá o conteúdo desta pasta, para o ramo `main`.
2. **Actions:** espera que "Testar e publicar" fique verde.
3. **Imagem pública:** no teu perfil do GitHub, Packages, `contas`, Package settings, Change visibility, Public. Uma imagem pública não pode voltar a ser privada.
4. **Unraid:** separador Docker, Add Container.

   | Campo | Valor |
   |---|---|
   | Name | `contas` |
   | Repository | `ghcr.io/UTILIZADOR/contas:latest` (tudo em minúsculas) |
   | Network Type | `bridge` |
   | WebUI (vista avançada) | `http://[IP]:[PORT:8080]/` |
   | Port | Container `8080`, Host `8480`, TCP |
   | Path | Container `/data`, Host `/mnt/user/appdata/contas/data`, Read/Write |

5. Abre os Logs do contentor, copia o **código de instalação** e entra em `http://IP-DO-UNRAID:8480`.
6. A app começa vazia. Cria a primeira entidade (empresa, tu ou a família) e as contas bancárias dela. Em Definições, cria o acesso da outra pessoa.

Para experimentar com dados fictícios, junta a variável `DEMO` com o valor `1` antes do primeiro arranque. Só conta com a pasta `data` vazia: antes de pôr dados reais, para o contentor, apaga o conteúdo da pasta e tira a variável.

## Atualizar e voltar atrás

- **Atualizar:** separador Docker, Check for Updates, Apply Update. Ao arrancar com uma versão nova, a app guarda primeiro uma cópia dos dados em `data/backups/antes-de-atualizar-....db`.
- **Voltar atrás:** edita o contentor e troca `latest` pelo número da versão, por exemplo `ghcr.io/UTILIZADOR/contas:12`. Os números estão na página do pacote no GitHub. A versão em uso vê-se em Definições.

## Usar com o teu domínio

Aponta o teu proxy (Nginx Proxy Manager, SWAG ou Cloudflare Tunnel) para `http://IP-DO-UNRAID:8480`, com certificado HTTPS. O Android só instala a app com HTTPS.

- Não abras a porta 8480 no router. Só o proxy deve ficar acessível de fora.
- Se só vocês os dois usam a app, uma VPN (Tailscale ou WireGuard) é mais segura do que a expor à internet.
- **Android:** abre o endereço no Chrome, menu ⋮, "Adicionar ao ecrã principal".
- **Windows:** no Edge ou no Chrome, ícone de instalar na barra de endereço.

## Cópias de segurança

- `data/contas.db`: os dados.
- `data/backups/`: uma cópia por dia, últimos 30 dias. Está no mesmo disco, por isso inclui `appdata/contas/data` na tua cópia do Unraid.
- `data/files/`: as faturas. Não entram nas cópias diárias, só na do Unraid.

Para repor: para o contentor, apaga `contas.db-wal` e `contas.db-shm`, substitui `contas.db` pela cópia do dia e volta a arrancar.

Em Definições, "Apagar todos os dados" volta ao primeiro dia: a app fica vazia, sem entidades. Pede que escrevas APAGAR e guarda antes uma cópia em `data/backups/antes-de-apagar-tudo-....db`. Os acessos e os ficheiros das faturas ficam.

## Entidades

Em Definições, Entidades, podes criar uma a qualquer momento. Dizes se é uma empresa (plano com base no SNC) ou pessoal (plano simples), e se começa com uma lista de contas já feita ou só com as essenciais, que são as que a app usa sozinha. Escolhe as essenciais se vais trazer as tuas contas do Bluecoins ou de um CSV. Também pode começar sem nenhuma: crias tu as contas, e a app só junta uma (por exemplo "Por pagar" ou "IRS") quando um registo precisar dela. Uma entidade só se pode apagar enquanto não tiver nada registado.

## Vir do Bluecoins

1. No Bluecoins, faz uma cópia de segurança e guarda o ficheiro `.fydb`.
2. Na app, cria a entidade, se ainda não existir, abre Importar e escolhe-o em "Vir do Bluecoins".
3. Diz o que é cada conta: dinheiro, investimento, bens, a receber de uma pessoa, ou dívida de outra entidade. As contas fechadas guardam o histórico, mas não aparecem nas listas.

As categorias com movimentos passam a contas de gasto e de rendimento, com os mesmos nomes e dentro da mesma categoria de cima. Se já houver uma conta com esse nome nesse sítio, a app usa-a. O que não tem categoria vai para "Por classificar". Contas e categorias sem nenhum movimento não entram.

Antes de gravar, a app guarda uma cópia em `data/backups/antes-do-bluecoins-....db`. Podes repetir com um backup mais recente: só entram os movimentos novos. O que mudares no Bluecoins em movimentos já importados não passa para cá. "Desfazer a importação" tira tudo o que veio de lá.

Não entram: a hora, as etiquetas e as fotografias (o backup só tem o nome delas).

## Plano de contas

Só há uma lista de contas: o plano de cada entidade. Uma despesa, um rendimento, um bem, um banco ou uma caixa é sempre uma conta desse plano. Em Contabilidade, escolhe a entidade.

1. **Plano**: toca numa conta para mudar o nome, o sítio ou o saldo inicial de um banco, ou para a esconder das listas. "Criar conta" pergunta o que é e dentro de que conta fica. "Importar contas" dá-te um modelo CSV para preencheres: tipo, nome, dentro de que conta fica, código e saldo inicial. Só o tipo e o nome são obrigatórios. Também lê o plano do contabilista em Excel (.xlsx), CSV, SAF-T da contabilidade (.xml) ou numa lista colada, com código e nome.
2. **Lançamentos automáticos** (IVA, salários, desvalorização, dívidas entre entidades): já têm conta. Para mudar, abre a conta de destino e escolhe o que trazer para lá. Vale também para o que já está registado.
3. **Diário** mostra todos os lançamentos, a débito e crédito. "Novo lançamento" serve para acertos, saldos de abertura ou capital. Só grava se o débito for igual ao crédito.
4. **Balancete** e **Impostos** mostram o resultado.

Em cada formulário, "Contabilidade" mostra o lançamento enquanto preenches. Fica aberto ou fechado conforme o deixaste nesse aparelho.

Cada entidade tem o seu plano. Uma empresa começa com um resumo do SNC, as outras com um plano simples. São só pontos de partida.

Em Definições, Entidades, escolhes se os números das contas aparecem. Começam visíveis nas empresas e escondidos nas outras.

Em Definições, Pessoas, indica se cada pessoa é gerente ou empregado: o gerente usa a 631 e a 2311, o empregado a 632 e a 2312. Mudar isto vale também para os salários já lançados.

As taxas da Segurança Social (11 % e 23,75 %) preenchem-se sozinhas e mudam-se em Definições, Pessoas. Vale sempre o que está no recibo do contabilista.

## Férias e feriados

Em Horas e férias. Os feriados nacionais calculam-se sozinhos em cada ano e podem ser desligados um a um; o Carnaval começa desligado. Regista tu o feriado municipal. As férias contam só dias úteis, de segunda a sexta, sem feriados. O direito começa em 22 dias por ano e muda-se por pessoa e por ano.

## Esqueci a palavra-passe

Outra pessoa com acesso remove e volta a criar o teu utilizador em Definições. Se ninguém conseguir entrar, corre isto no terminal do Unraid. Aparece um código de instalação novo e os dados mantêm-se:

```
docker exec -u 99:100 contas node -e "new (require('node:sqlite').DatabaseSync)('/data/contas.db').exec('DELETE FROM sessions; DELETE FROM users')"
docker restart contas && sleep 3 && docker logs --tail 5 contas
```

# Changelog

Mudanças de cada versão do Sinqfy. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

## [1.9.0] - 2026-12-04

### Removido
- Tela **Agências** e as rotas `/agencies`. Quem instala é o Admin de todos os clientes; para dar a alguém todos os funis de um cliente, use o papel **Dono** em Equipe ([ADR 0028](docs/adr/0028-sem-agencias.md)). Os sites e as pessoas que já existiam continuam onde estão.

## [1.8.0] - 2026-12-04

### Novo
- Papel **Dono** por cliente: em Equipe, o Dono recebe clientes em vez de sites e vê e configura todos os sites de cada cliente liberado, inclusive os que o cliente ganhar depois, com a visão somada "Todos os funis". Não mexe na equipe nem cria ou apaga site.

### Mudou
- O papel que vê tudo na agência agora se chama **Admin** (antes "Dono"). Quem já tinha esse papel continua com o mesmo acesso.

## [1.7.3] - 2026-12-04

### Novo
- Ficha do contato: **Respostas do formulário** do Lead Ads que chegam pela planilha (pergunta e resposta legíveis, guardadas só cifradas). Para receber, cole de novo o script da tela Colunas e entradas na planilha; ele reenvia as linhas uma vez e preenche as respostas dos leads que já estavam no CRM, sem repetir o `Lead` para a Meta.
- Ficha do contato com e-mail: botão **Enviar e-mail**.

### Corrigido
- E-mail aparecia como `[email protected]` no painel publicado pela Cloudflare com a Ofuscação de e-mail ligada (o script dela não roda por causa da CSP). As páginas do painel agora ficam fora dessa troca.

## [1.7.2] - 2026-12-04

### Novo
- CRM: etiqueta **Novo** no card e na ficha de quem chegou (planilha, formulário, webhook, Lead Ads, WhatsApp) e ainda não foi atendido. Sai quando alguém do time move o card, salva o valor, liga o código do WhatsApp ou clica em **Marcar como atendido**; só abrir a ficha não conta. Lead cadastrado à mão já nasce atendido, e os contatos que já existiam contam como atendidos.

## [1.7.1] - 2026-12-04

### Mudou
- CRM: no computador, o quadro ocupa a largura toda e mostra todas as colunas (a partir de 1.600 px de tela, as 6 colunas padrão cabem sem rolar).
- CRM: ao levar para a coluna de venda (evento `Purchase`) um card sem valor, o painel pergunta o valor da venda, que vai junto no `Purchase` para a Meta. Na ficha, coluna e valor ficam no mesmo formulário. O valor aceita o padrão brasileiro (`1.500,00`), também no Novo lead.

### Novo
- Ficha do contato com telefone: botão **Conversar no WhatsApp**, que abre a conversa no WhatsApp do celular ou do computador.

## [1.7.0] - 2026-12-04

### Novo
- **Papel Comercial na Equipe.** Para o time de vendas: entra direto no CRM e só vê CRM, Contatos e Conversas dos sites liberados. Move cards (a coluna com evento avisa a Meta), cadastra lead e edita o valor do negócio; não vê vendas, campanhas, tráfego nem configurações, não muda as colunas e não exclui contato.

## [1.6.2] - 2026-12-04

### Mudou
- Planilha do Lead Ads: o `Lead` para a Meta sai com a data em que o formulário foi enviado (`created_time`). Lead com mais de 7 dias entra no CRM sem mandar `Lead` (a Meta já contou e a Conversions API recusaria), então instalar o script numa planilha antiga não dispara uma rajada de eventos; as etapas seguintes desses leads saem normalmente.

## [1.6.1] - 2026-12-04

### Mudou
- Planilha do Lead Ads: a coluna `lead_status`, que a integração da Meta já cria, também move o contato no CRM (antes só a coluna `status`). Aceita `nome_completo` e ignora as colunas das perguntas do formulário.

## [1.6.0] - 2026-12-03

### Novo
- **Instalação em um comando, sem domínio e sem SSH.** O `instalar.sh` pergunta só o e-mail do admin e se há domínio. Sem domínio, descobre o IP público da VPS e publica o painel com HTTPS automático (Caddy e Let's Encrypt) em `https://<ip-com-hífens>.sslip.io`. Túnel da Cloudflare e proxy próprio viraram opção avançada.
- Instalação sem perguntas, para o campo **User data** (cloud-init) da VPS: as respostas vêm de `SINQFY_EMAIL`, `SINQFY_PASSWORD`, `SINQFY_DOMAIN`, `SINQFY_MODE` e `SINQFY_TUNNEL_TOKEN`.
- O instalador abre as portas 80 e 443 no `ufw` (se ativo), grava link, e-mail e senha em `~/sinqfy/CREDENCIAIS.txt` (só o dono lê), testa o link de fora no fim e diz o que conferir se não abrir (firewall do provedor, DNS).
- Imagem Docker pronta em `ghcr.io/igs-wbr/sinqfy` (amd64 e arm64), com a tag de cada versão e `latest`. O instalador baixa a imagem em vez de compilar na VPS; `SINQFY_VERSION` no `.env` fixa uma versão e `docker compose build app` continua compilando do código.
- Tela **Está funcionando?** (`/sites/<id>/saude`, no menu Visão): checklist verde, amarelo e vermelho de script no site, domínio `t.`, Meta (conexão, último envio aceito e falhas da fila), vendas e leads, UTM nos anúncios e modo de teste da Meta, cada item com o que fazer para corrigir.
- Lead Ads pela planilha Google (`/hooks/<token>/leads-sheet` e Apps Script pronto em CRM, Colunas e entradas): leads com campanha, conjunto, anúncio e `lead_id`; a coluna `status` move o contato e manda o evento da coluna à Meta. O webhook de leads aceita `stage` e `lead_id`, para a troca de etapa vinda de outro CRM. Conversões de CRM saem com `lead_event_source: Sinqfy` e `lead_id` de 17 dígitos sem perder precisão.

### Mudou
- Guia do iniciante: a etapa do servidor virou criar a VPS (Hetzner, Hostinger ou Oracle), colar o comando e abrir o link. Domínio e Cloudflare deixaram de ser pré-requisito.
- Quem já instalou: rodar o instalador de novo atualiza código e imagem e mantém o `deploy/.env` e o banco.

## [1.5.0] - 2026-12-03

### Mudou
- **O Sinqfy agora é MIT** (ADR 0027): open source de verdade, sem plano pago. Todos os sites e recursos ficam liberados em qualquer instalação, sem limite de 1 site, chave de licença ou teste de 7 dias. Versões até a 1.4.1 seguem sob a FCL-1.0-MIT com que foram publicadas.

### Removido
- Plano Pro, página de plano, ativação de chave e venda da licença pela Hubla (`/hooks/hubla` e `/licenca`). As tabelas `install` e `license_orders` ficam no banco sem uso. A Hubla continua como plataforma de venda para os seus webhooks de vendas.

## [1.4.1] - 2026-12-01

### Novo
- Página de resgate da licença (`/licenca`, só na instalação que vende): depois que a chave aparece, um bloco oferece a revisão do rastreamento em 30 min (R$ 97) com o link de 1 clique da Hubla.

## [1.4.0] - 2026-12-01

### Novo
- Primeiros passos em 5 passos obrigatórios (projeto, script, Meta, plataforma de venda e teste final). O domínio próprio `t.` virou melhoria opcional no fim: sem ele, o script vem do próprio painel, o visitante é contado por um código diário e a venda casa com o anúncio pela UTM.
- Assistente de webhook por plataforma (Hotmart, Kiwify, Eduzz, Hubla, Asaas, Shopify, WooCommerce e Stripe) no passo de venda: URL pronta, onde cadastrar, eventos para marcar, segredo e aviso do último webhook recebido ou com erro.
- Anúncios sem UTM: a sincronização da Meta lê os parâmetros de URL de cada criativo e a tela lista os anúncios ativos cuja UTM não leva a venda ao anúncio, com o texto para colar. Só leitura (ADR 0004).
- Asaas como plataforma de venda, eventos do produto (funil self-serve) e métrica de conversão escolhida no topo da aba Campanhas.
- Guia do iniciante reescrito para o caminho novo e também em PDF (`docs/ebook/Sinqfy-guia-iniciante.pdf`).

### Corrigido
- Visitas de robôs que fingem ser navegador não entram mais nos números: a borda informa a rede de origem (nome do ASN, sem gravar IP) e a coleta descarta datacenters (Amazon, Google, Microsoft, Meta, DigitalOcean, OVH e outros), como o verificador de links da Meta e as varreduras de domínio novo. Também cai a visita de celular com tela de computador. Redes do iCloud Private Relay (Akamai, Cloudflare, Fastly) continuam contando.

## [1.3.3] - 2026-11-25

### Novo
- Integrações → Plataformas de venda: card **Plataformas conectadas** com as lojas que já mandaram webhook ou têm segredo salvo (estado do segredo e último webhook); clicar numa delas abre a configuração dela.
- Logos oficiais de Hotmart, Kiwify, Eduzz, WooCommerce e Hubla na lista de plataformas; escolher uma loja nas URLs troca também o seletor dos segredos.
- Integrações → Rastreamento no site: **Gerar UTMs orgânicas**, que monta o link com as cinco UTMs e parâmetros extras (xcod, sck…) para bio, stories e e-mail.

### Mudou
- "Eventos de conversão" explica o que o script já registra sozinho e quando usar `data-rastro` ou `rastro()`.

### Corrigido
- O botão de copiar não falha quando o navegador nega a área de transferência.

### Segurança
- Sugestão de coluna pela IA (WhatsApp): a conversa do cliente vai separada das instruções, entre marcadores, e o modelo é orientado a nunca seguir pedidos que estejam nela (proteção contra prompt injection). A sugestão continua só valendo depois de aceita no painel.
- Todas as páginas do painel saem com `X-Robots-Tag: noindex, nofollow`, para não aparecerem em buscadores nem em IAs.

## [1.3.2] - 2026-11-25

### Novo
- Hubla como plataforma de venda: webhook com os eventos de fatura (valor, líquido do vendedor, UTMs e o `rid` do link de pagamento), com o token conferido no cabeçalho.
- Integrações → Plataformas de venda: as URLs dos webhooks viram uma lista com o logo de cada plataforma, que mostra só a escolhida.

### Corrigido
- O log de webhook não mostra mais "objectObject" quando o campo do evento é um objeto.

### Mudou
- O Pro passa a custar R$ 45, em pagamento único e vitalício (era R$ 97).

## [1.3.1] - 2026-11-25

### Mudou
- O Pro agora é vitalício: pagamento único com atualizações e uso para sempre (antes eram 12 meses de atualizações). Chaves já emitidas passam a valer da mesma forma.

## [1.3.0] - 2026-11-25

### Novo
- **Instalação com um comando:** `curl -fsSL https://github.com/igs-wbr/sinqfy/releases/latest/download/instalar.sh | bash` instala o Docker se faltar, baixa a versão mais recente, gera as senhas e sobe o painel. Rodar de novo atualiza. Cada versão também sai como `sinqfy.zip` para baixar pelo site (ADR 0026).
- **Compra do Pro pela Hubla:** depois de pagar, o comprador pega a chave em `/licenca` com o e-mail e o número do pedido. Reembolso e chargeback bloqueiam o resgate. O botão "Comprar licença" aparece no Plano.

### Segurança
- Chave do Pro emitida por uma chave emissora certificada, para trocar a emissora sem invalidar a chave de quem já comprou. Pedidos reembolsados e emissoras vazadas passam a ser revogados nas versões novas, sem servidor de ativação.

## [1.2.0] - 2026-11-24

### Novo
- Tráfego → Comportamento, uma tela nova com o que acontece dentro da página. Tudo fica em somas por dia, página e aparelho, sem nada por visitante (ADR 0025):
  - **Rolagem:** quantas leituras chegam a 25, 50, 75 e 100% de cada página.
  - **Tempo ativo:** só conta com a aba visível.
  - **Mapa de cliques:** separado por celular e computador, com linhas de quantos chegam a cada quarto da página.
  - **Links e botões mais clicados:** captura automática do texto e do destino, que não vira evento de conversão nem vai para Meta, GA4 ou Google Ads.
  - **Retorno em 1, 7 e 30 dias:** só para visitantes com o cookie `_rid`, porque sem ele o id muda todo dia.
- Google Ads em Integrações: compras aprovadas e eventos escolhidos vão ao Google Ads como conversões, pela Data Manager API, com `gclid`/`gbraid`/`wbraid` e e-mail e telefone em SHA-256. Order bump e upsell do mesmo comprador viram uma conversão só, como na Meta, e quem clicou em anúncio da Meta e do Google tem a compra enviada só para o último clique. Login por conta de serviço do Google Cloud, com a chave cifrada no banco (ADR 0024).

### Mudou
- O snippet `s.js` passa a ter até 4 KB (era 3,25 KB): 4030 bytes, ou 2165 com gzip (eram 1783). Tudo continua num arquivo só, sem mudança no Worker da borda.

### Melhorou
- Purchase na Meta: quando a venda não traz endereço e não há local do clique no checkout, a UF vai pelo DDD do celular brasileiro (em hash), o que melhora a qualidade da correspondência das compras sem clique.
- Webhook personalizado: campos novos para o sobrenome (somado ao nome) e o país do comprador, como no webhook V2 da OnProfit (`customer.lastname`, `customer_address.country`). "Brasil" por extenso vira BR.

### Documentação
- ADR 0019 e guia: a espera do Purchase para somar order bump e upsell é de 5 minutos (era 15 na documentação). O ADR explica que um pedido do mesmo comprador que chega depois do envio perde só o valor na Meta, não a conversão nem a atribuição.

## [1.1.0] - 2026-11-23

### Mudou
- O produto agora se chama **Sinqfy**. Logotipo novo no mesmo desenho do anterior (símbolo, azul e traço iguais, letras novas), em todas as variações, no painel, no app instalável e na documentação. Arquivos da marca renomeados para `sinqfy-*`.
- O repositório passou a ser `igs-wbr/sinqfy` (o endereço antigo redireciona).

### Mantido de propósito
- Nada muda nos sites que já rastreiam: `data-rastro`, `window.rastro`, o cookie `_rid` e os cabeçalhos da borda continuam iguais, e o Worker da Cloudflare segue com o nome `trackify` (as rotas dos domínios dos clientes apontam para ele). Detalhes no ADR 0023.

## [1.0.0] - 2026-11-23

Primeira versão estável, em produção desde 17/11/2026.

### Vendas e anúncios
- Resumo com faturamento líquido e bruto, gastos, ROAS, lucro, ROI, CPA, ticket médio, reembolsos e chargeback, comparando com o período anterior.
- Webhooks da Hotmart, Kiwify, Eduzz, Shopify, WooCommerce e Stripe, formato genérico, mapa de campos personalizado e Google Sheets, com assinatura conferida.
- Campanhas, conjuntos e anúncios da Meta (somente leitura) cruzados com as vendas pela UTM, com funil e gargalo por campanha.
- Pedidos, vendas por forma de pagamento, origem por campanha e fonte, produtos e plataformas.

### Envio server-side
- Conversions API da Meta e Measurement Protocol do GA4, com fila, reenvio e diagnóstico por evento.
- PageView, InitiateCheckout, Lead e Purchase; order bump e upsell do mesmo comprador viram uma compra só, com o valor somado.
- Purchase com o clique do anúncio (fbc, fbp, user agent), o IP do checkout e cidade, UF e CEP do comprador, sempre em hash.
- Venda aprovada há mais de 3 dias (ex.: "Compra completa" da Hotmart no fim da garantia) é gravada, mas não vai à Meta nem ao GA4 como compra de hoje.

### Tráfego
- Visão geral, tempo real, eventos, funis, caminhos e atribuição por sequência de anúncios, com visitante anônimo e cookies primários pelo subdomínio `t.` (Worker da Cloudflare).

### Relacionamento
- CRM em quadro, contatos com dados pessoais cifrados, evento offline por coluna e conversas do WhatsApp ligadas ao anúncio.
- Recursos por site: recuperação de venda pendente, públicos para remarketing, retenção de vídeo, robô por palavra-chave e checkout com Pix.

### Agências e clientes
- Várias agências na mesma instalação, cada uma com equipe, papéis e sites próprios.
- Cliente com vários sites (um por funil): seletor agrupado por cliente, visão "Todos os funis" sem pedido duplicado, comparação dos funis e gasto da conta dividido pelo nome da campanha.
- Painel instalável no celular (PWA) e link público de tráfego somente leitura.

### Licença e planos
- Licença Fair Core 1.0 com MIT futura (FCL-1.0-MIT): uso livre, sem revenda concorrente; cada versão vira MIT dois anos depois.
- Plano Grátis com 1 site e todos os recursos; Pro por pagamento único (R$ 97) com sites ilimitados, até 2 instalações, 12 meses de atualizações e 7 dias de teste. Chave assinada e validada offline.

[Não lançado]: https://github.com/igs-wbr/sinqfy/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/igs-wbr/sinqfy/releases/tag/v1.2.0
[1.1.0]: https://github.com/igs-wbr/sinqfy/releases/tag/v1.1.0
[1.0.0]: https://github.com/igs-wbr/sinqfy/releases/tag/v1.0.0

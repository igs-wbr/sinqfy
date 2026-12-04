# Guia do iniciante: do zero ao rastreamento funcionando

Para quem nunca configurou rastreamento. Siga na ordem; cada etapa termina com um sinal claro de que deu certo.

O caminho padrão **não pede Cloudflare nem domínio `t.`**: o script vem do próprio painel, o visitante é contado por um código diário e a venda casa com o anúncio pela UTM. O domínio próprio é uma melhoria para depois ([Depois do básico](#depois-do-básico-quando-quiser)).

![As 6 etapas: servidor, site, script, Meta, vendas e teste final; o domínio t. fica para depois](img/caminho-do-iniciante.svg)

| Etapa | Obrigatória? | Tempo estimado |
|---|---|---|
| 1. Painel no ar (servidor) | Sim | 15 a 30 min (criar a VPS e colar um comando) |
| 2. Cadastrar o site | Sim | 5 min |
| 3. Script no site | Sim | 10 a 20 min |
| 4. Meta: pixel, UTM e gastos | Sim | 30 a 60 min |
| 5. Plataforma de venda | Sim | 10 a 20 min |
| 6. Teste final | Recomendada | 15 min |
| Domínio próprio `t.` | Opcional, depois | 10 min + espera do DNS |

Tempos estimados para quem nunca fez, sem contar a espera de aprovação de contas.

## Antes de começar: o que você precisa ter

- [ ] **Uma conta num provedor de VPS** (servidor na nuvem): Hetzner, Hostinger ou Oracle Cloud (tem plano grátis). Outras servem também: [onde hospedar](hospedagem.md).
- [ ] **Business Manager da Meta** com um pixel (conjunto de dados) e a conta de anúncios.
- [ ] **Acesso de administrador** à plataforma de venda (Hotmart, Kiwify, Eduzz, Shopify, WooCommerce ou Stripe).
- [ ] Acesso para editar o site (WordPress, Elementor, Google Tag Manager ou o HTML).

Não precisa de domínio nem de Cloudflare para começar: sem domínio, o painel ganha um endereço com HTTPS sozinho.

## Onde pegar cada coisa

A tabela que você vai consultar o tempo todo. Os nomes de menu das plataformas mudam de vez em quando; se não achar, procure pela palavra em negrito.

| O que | Onde pegar | Onde colar no Sinqfy |
|---|---|---|
| **ID do pixel** | Meta: Gerenciador de Eventos → Fontes de dados → seu pixel. É o número embaixo do nome | Primeiros passos → passo 3 |
| **Token da Conversions API** | Gerenciador de Eventos → seu pixel → Configurações → **API de Conversões** → Gerar token de acesso | Primeiros passos → passo 3 |
| **Código de teste da Meta** (opcional) | Gerenciador de Eventos → seu pixel → **Testar eventos** → código `TEST...` | Integrações → 7 · Meta: envio server-side |
| **ID da conta de anúncios** | Gerenciador de Anúncios: o número depois de `act=` no endereço da página (use com `act_` na frente) | Integrações → 6 · Meta Ads |
| **Token de leitura dos anúncios** | Configurações do negócio → Usuários → **Usuários do sistema** → Gerar token, permissão `ads_read`, com a conta de anúncios atribuída | Integrações → 6 · Meta Ads |
| **URL de webhook de vendas** | Já vem pronta no Sinqfy | Integrações → 2 · Plataformas de venda → cole na plataforma |
| **Hottok da Hotmart** (assinatura) | Hotmart: Ferramentas → **Webhook** → Autenticação | Integrações → 2 · Plataformas de venda → Segredos de assinatura |
| **ID de medição do GA4** (opcional) | Google Analytics: Administrador → **Fluxos de dados** → seu site → `G-...` | Integrações → 8 · GA4 |
| **Segredo do Measurement Protocol** (opcional) | Mesmo fluxo de dados → **Chaves secretas da API do Measurement Protocol** → Criar | Integrações → 8 · GA4 |
| **ID da conta do WhatsApp Business** (opcional) | Gerenciador do WhatsApp → Configurações da conta → **ID da conta** | WhatsApp → Cloud API |
| **Chave secreta do app** (opcional) | developers.facebook.com → seu app → Configurações do app → **Básico** → Chave secreta do aplicativo | WhatsApp → Cloud API |
| **ID do número de telefone** (opcional) | developers.facebook.com → seu app → WhatsApp → **Configuração da API** | WhatsApp → Cloud API |
| **Token de envio do WhatsApp** (opcional) | Usuário do sistema com a permissão `whatsapp_business_messaging` → Gerar token | WhatsApp → Cloud API |

> Token é senha. Cole só no Sinqfy, nunca em grupo, print ou e-mail.

## Etapa 1: painel no ar

O Sinqfy roda num servidor seu (uma VPS), ligado 24 horas. Você cria a VPS e cola **um comando**; o instalador faz o resto: instala o Docker, baixa o Sinqfy, gera as senhas internas, liga o HTTPS e mostra o link do painel.

### 1.1 Crie a VPS

Escolha **Ubuntu 24.04**, com 1 GB de memória ou mais (2 GB é mais folgado). Os nomes dos menus mudam de vez em quando *(não conferido em cada provedor)*:

| Provedor | Onde criar | Onde colar o comando sem usar terminal |
|---|---|---|
| **Hetzner** | Cloud → **Add Server** → Ubuntu 24.04 → tipo CX22 (ou CAX11, ARM) | Campo **Cloud config**, na mesma tela |
| **Hostinger** | VPS → escolha o plano → sistema **Ubuntu 24.04** (sem painel extra) | Use o **Terminal do navegador** no painel da VPS (passo 1.2) |
| **Oracle Cloud** (grátis) | Compute → Instances → **Create instance** → Ubuntu, forma Ampere (ARM). Detalhes: [guia da Oracle](deploy-oracle.md) | **Show advanced options** → Management → **Initialization script** → Paste |

### 1.2 Cole o comando

**Jeito A, no terminal** (o do navegador do provedor ou SSH). Cole e responda às duas perguntas (seu e-mail e se tem domínio; sem domínio, só aperte Enter):

```sh
curl -fsSL https://github.com/igs-wbr/sinqfy/releases/latest/download/instalar.sh | bash
```

**Jeito B, sem terminal** (campo Cloud config, User data ou Initialization script, na criação da VPS). Troque o e-mail e escolha uma senha de 12 caracteres ou mais:

```sh
#!/bin/bash
export SINQFY_EMAIL=voce@seuemail.com.br
export SINQFY_PASSWORD='escolha-12-caracteres-ou-mais'
curl -fsSL https://github.com/igs-wbr/sinqfy/releases/latest/download/instalar.sh | bash
```

Tem domínio e quer o painel nele (ex.: `app.seudominio.com.br`)? Crie antes no DNS um registro **A** com esse nome apontando para o IP da VPS e acrescente `export SINQFY_DOMAIN=app.seudominio.com.br`. Túnel da Cloudflare ou proxy próprio são opções avançadas: [onde hospedar](hospedagem.md#os-três-jeitos-de-publicar-o-painel).

### 1.3 Abra o link

- **Jeito A:** no fim, o terminal mostra o link, o e-mail e a senha.
- **Jeito B:** espere uns 10 minutos depois de criar a VPS. Sem domínio, o link é o IP da VPS com hífens no lugar dos pontos e `.sslip.io` no fim: IP `203.0.113.7` vira `https://203-0-113-7.sslip.io`.

O link, o e-mail e a senha ficam guardados no servidor, em `~/sinqfy/CREDENCIAIS.txt` (no Jeito B, `/root/sinqfy/CREDENCIAIS.txt`). Para atualizar o Sinqfy depois, rode o mesmo comando do Jeito A: ele mantém as configurações e os dados.

**Deu certo quando:** o link abre a tela de login com cadeado (HTTPS) e você entra com o e-mail e a senha.

### Portas 80 e 443 (firewall do provedor)

Se o link não abrir, o motivo mais comum é o firewall do **provedor** fechando as portas 80 e 443 (o HTTPS precisa delas). O instalador já libera no firewall do sistema (ufw), mas não consegue mexer no do provedor:

| Provedor | O que fazer |
|---|---|
| **Hetzner** | Sem firewall criado, já está aberto. Se criou um: Firewalls → regra de entrada TCP 80 e 443 |
| **Hostinger** | VPS → **Firewall**: se estiver ligado, adicione regras aceitando TCP 80 e 443 |
| **Oracle** | Página da instância → Subnet → **Security Lists** → Default Security List → **Add Ingress Rules**: Source CIDR `0.0.0.0/0`, TCP, portas `80,443` ([detalhes](deploy-oracle.md)) |

Com domínio próprio, confira também o registro A (pode levar algumas horas para valer). Depois de corrigir, espere um minuto e abra o link de novo: o certificado é pedido sozinho.

## Etapa 2: cadastrar o site

1. No menu de baixo, **Sites** → **Novo site**.
2. Preencha: **id** (curto, sem espaço, ex.: `loja`), **nome**, **fuso horário** e **moeda**.
3. Abra o site criado → **Configurações** → em **Domínios do site**, escreva o domínio (ex.: `meusite.com.br`). Assim o Sinqfy recusa eventos de sites que não são seus.
4. Se paga imposto sobre o faturamento, preencha a porcentagem: ela sai do lucro.

**Deu certo quando:** o site aparece no seletor do topo do menu e o assistente **Primeiros passos** abre com o passo 1 verde.

## Etapa 3: colar o script no site

1. **Primeiros passos** → passo 2 → copie o código. Ele é assim (o endereço é o do seu painel; com domínio próprio, vira o `t.` do seu site):
   ```html
   <script defer data-site="loja" src="https://app.seudominio.com.br/s.js"></script>
   ```
2. Cole no `<head>` de **todas as páginas**:

   | Onde o site está | Como colar |
   |---|---|
   | WordPress | Plugin **WPCode** (ou "Insert Headers and Footers") → Cabeçalho |
   | Elementor | Elementor → **Código personalizado** → Adicionar novo → local: `<head>` |
   | Google Tag Manager | Nova tag → **HTML personalizado** → acionador **All Pages** → Publicar |
   | Página HTML | Dentro de `<head>...</head>` em cada página |
   | Construtor de página (Hotmart Pages, Greatpages, etc.) | Campo de **scripts no cabeçalho** ou "código de rastreamento" |

3. Abra o seu site numa **aba anônima** (o Sinqfy ignora `localhost`).

**Deu certo quando:** o passo 2 fica verde com "Primeiro evento recebido" e a visita aparece em **Eventos**.

> **LGPD:** se o site tem banner de cookies, use `data-consent="required"` no script e chame `rastro('consent')` quando a pessoa aceitar. Antes disso, só a contagem anônima.

## Etapa 4: conectar a Meta

### 4.1 Pixel e Conversions API (envio pelo servidor)

1. Pegue o **ID do pixel** e gere o **token da Conversions API** (veja [Onde pegar cada coisa](#onde-pegar-cada-coisa)).
2. **Primeiros passos** → passo 3 → cole os dois → **Salvar** → **Testar conexão**.

**Deu certo quando:** aparece "Pixel conectado". Em **Eventos**, os eventos novos ganham o selo verde da Meta.

> Já usa o pixel no navegador? Mantenha. Para não contar em dobro, use `data-pixel="mirror"` no script e apague a linha `fbq('track','PageView')` do código do pixel: o Sinqfy repete cada evento no pixel com o mesmo id, e a Meta conta uma vez só.

### 4.2 UTM em todos os anúncios

Sem isso, o Sinqfy não sabe qual anúncio vendeu. No **Gerenciador de Anúncios**, em cada anúncio → **Rastreamento** → **Parâmetros de URL**, cole:

```
utm_source=FB&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{placement}}
```

Dica: selecione vários anúncios de uma vez e edite em massa. Depois de conectar os gastos (4.3), **Primeiros passos → UTM nos anúncios** lista sozinho os anúncios ativos sem a UTM certa, com o texto para colar. O Sinqfy só lê os anúncios: quem altera é você.

### 4.3 Gastos dos anúncios (somente leitura)

1. Crie o **usuário do sistema** e o token com `ads_read` (veja a tabela).
2. **Integrações** → **6 · Meta Ads** → ID da conta (`act_...`) e token → Salvar.

**Deu certo quando:** a primeira sincronização traz 30 dias de gasto e a tela **Campanhas** mostra as suas campanhas. Depois disso, atualiza sozinha a cada hora.

## Etapa 5: conectar a plataforma de venda

O jeito mais fácil: **Primeiros passos** → passo 4 → escolha a sua plataforma. O assistente mostra a URL, onde cadastrar, que eventos marcar e avisa quando o primeiro webhook chegar (ou se chegou com erro).

Se preferir fazer à mão:

1. **Integrações** → **2 · Plataformas de venda** → copie a URL da sua plataforma.
2. Cole na plataforma:

   | Plataforma | Onde cadastrar | Eventos para marcar |
   |---|---|---|
   | **Hotmart** | Ferramentas → **Webhook** (versão 2.0) → Cadastrar | Compra aprovada, completa, boleto impresso, atrasada, cancelada, reembolsada, chargeback |
   | **Kiwify** | Apps → **Webhooks** → Criar | Compra aprovada, Pix e boleto gerados, recusada, reembolso, chargeback |
   | **Eduzz** | Área de integrações → **Webhook** | Fatura paga, aberta, cancelada, reembolsada |
   | **Shopify** | Configurações → Notificações → **Webhooks** (formato JSON) | Pagamento do pedido e Atualização do pedido |
   | **WooCommerce** | WooCommerce → Configurações → Avançado → **Webhooks** | Pedido atualizado |
   | **Stripe** | Developers → **Webhooks** → Add endpoint | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `async_payment_failed`, `charge.refunded`, `charge.dispute.created` |
   | Outra | Use o **webhook personalizado** ou o **Google Sheets** em Integrações | |

3. Recomendado: cadastre o **segredo de assinatura** (Hottok na Hotmart, segredo do webhook nas outras) em **Integrações → 2 · Plataformas de venda → Segredos de assinatura**. Assim ninguém consegue inventar venda.
4. Faça um **pedido de teste** (ou use o botão de teste da plataforma).

**Deu certo quando:** o assistente mostra "Webhook recebido" e o pedido aparece em **Pedidos**. A coluna **Origem** diz como a venda casou: sem domínio próprio, o esperado é "UTM"; com o domínio `t.`, "Clique (rid)", o melhor resultado.

## Etapa 6: teste final

1. Abra o seu site numa aba anônima com um clique de teste no endereço:
   `https://meusite.com.br/?utm_source=FB&utm_campaign=Teste|123&fbclid=teste123`
2. Clique no botão de compra e faça um pedido de teste.
3. Volte a **Primeiros passos**.

**Deu certo quando:** o passo 5 mostra as duas linhas verdes: eventos do site (com domínio próprio: visitante com cookie `_rid`) e envios aceitos pela Meta. Em **Pedidos**, a venda tem origem "UTM" (ou "Clique (rid)" com domínio próprio).

Pronto: o rastreamento está completo.

## Depois do básico (quando quiser)

### Domínio próprio (`t.`): mais precisão

Opcional. Faça quando o básico estiver funcionando.

É o que faz o cookie durar 400 dias, inclusive no iPhone, e o rastreamento passar pelos bloqueadores.

1. **Primeiros passos** → **Domínio próprio (opcional)** → digite o domínio do seu site. Pode digitar só `meusite.com.br`: o `t.` entra sozinho.
2. O Sinqfy mostra um registro para criar. Vá ao **DNS do seu domínio** (na Cloudflare: seu domínio → **DNS** → **Records** → **Add record**) e crie:

   | Tipo | Nome | Destino | Proxy |
   |---|---|---|---|
   | CNAME | `t` | o destino que o Sinqfy mostrou | desligado (nuvem cinza) |

3. Volte e clique em **Verificar agora**. A propagação leva de minutos a algumas horas; a tela confere sozinha a cada 5 minutos.

**Deu certo quando:** o domínio mostra o selo **Ativo**. Troque o script do site pelo novo código do passo 2 (agora com o `t.`).

> Se você é o dono da instalação e o domínio é o mesmo do painel, o `t.seudominio` já foi criado pelo Worker no [guia da Cloudflare](guia-cloudflare.md#parte-3-worker-da-borda-tseudominio) e não precisa de CNAME.

### Outros recursos

- **WhatsApp:** troque o link `wa.me` do botão por um **link rastreável** (tela WhatsApp). Com a Cloud API oficial, as conversas chegam no Sinqfy ligadas ao anúncio. Detalhes em [Integrações, seção 7](integracoes.md#7-whatsapp).
- **CRM:** formulários do site viram leads sozinhos. Monte as colunas do seu processo e ligue um evento à coluna "Qualificado" para a Meta aprender quem vira cliente.
- **Recursos opcionais** (Configurações → Recursos): recuperação de boleto e Pix pelo WhatsApp, públicos para remarketing, retenção de vídeo, robô por palavra-chave e checkout com Pix. O que cada um faz está no [manual](manual.md#recursos-que-cada-site-liga-ou-desliga).
- **Equipe e clientes:** convide pessoas em **Equipe** (Admin, Dono do cliente, Gestor, Cliente ou Comercial, que só vê o CRM) ou mande o **link público** de tráfego.

## Deu errado? Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| O link do painel não abre | Portas 80 e 443 fechadas no provedor ou DNS do domínio ainda sem valer | Veja [Portas 80 e 443](#portas-80-e-443-firewall-do-provedor). No servidor, `cd ~/sinqfy/deploy && sudo docker compose logs caddy` mostra o motivo |
| Passo 2 (script) não fica verde | Script no lugar errado, cache do site ou teste no `localhost` | Confira o script no código-fonte da página (Ctrl+U, procure `s.js`), limpe o cache do WordPress e teste numa aba anônima |
| Domínio fica em "Aguardando DNS" | CNAME com nome errado ou com proxy ligado | Nome é só `t`, destino exatamente o mostrado, nuvem **cinza**. Espere até algumas horas |
| "Testar conexão" da Meta falha | Token de outro pixel ou expirado | Gere um token novo no mesmo pixel do ID informado |
| Webhook com erro 401 | Segredo de assinatura diferente do da plataforma | Copie de novo o segredo da plataforma ou apague o do Sinqfy para testar |
| Webhook com erro 404 | URL incompleta ou de outra plataforma | Copie de novo a URL da plataforma certa em Integrações |
| Venda com origem "Sem origem" | Link de compra sem `rid` e sem UTM | Confira se o botão de compra é um link (`<a href>`) para o checkout e se o anúncio tem a UTM. Para link que o Sinqfy não reconhece sozinho, adicione o atributo `data-rastro-rid` |
| Eventos do Safari duram pouco | Site principal fora da Cloudflare | Para os 400 dias no Safari, o site principal também precisa passar pela Cloudflare |

Ainda travado? Abra a tela **Eventos**: ela mostra cada evento, o que foi enviado e a resposta da Meta.

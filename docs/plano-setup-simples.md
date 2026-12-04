# Plano: setup simples para quem não é técnico

Data: 2026-12-01. Atualizado em 2026-12-01: a fase 1 (itens 4, 6a e detector de UTM) saiu na versão 1.4.0; a versão hospedada foi descartada pelo dono (ver [Descartado](#descartado)). Atualizado em 2026-12-03: a fase 2 (P1, P2 e P3, servidor em um comando) saiu na versão 1.6.0. Esforços e tempos são **estimativas** do Engenheiro, não medições. Itens marcados *(não conferido)* dependem de fonte externa que não verifiquei.

## a) Caminho atual (docs/guia-iniciante.md)

| # | Passo | Obrig.? | Tempo de um leigo | Onde trava |
|---|---|---|---|---|
| 0 | Contas: domínio, Cloudflare, Oracle Cloud (cartão), BM da Meta com pixel, admin da plataforma de venda | Sim (Cloudflare e Oracle: só pelo caminho dos guias) | 30 a 60 min | Oracle recusa cartão ou não tem máquina ARM livre na região; muita gente não tem BM organizado |
| 1 | Servidor: criar VPS, SSH, rodar `instalar.sh`, `.env`, túnel Cloudflare (`deploy-oracle.md`, `guia-cloudflare.md`) | Sim | 1 a 3 h | **Maior trava.** Chave SSH, terminal, firewall da Oracle, túnel, mover DNS para a Cloudflare. Leigo desiste aqui |
| 2 | Cadastrar site (id, fuso, moeda, domínios) | Sim | 5 min | Pouca |
| 3 | Domínio `t.` (CNAME, nuvem cinza, esperar DNS) | Opcional (sem ele: visitante por código diário e venda casada só por UTM: `docs/hospedagem.md`, "E sem Cloudflare?") | 10 min + espera | Achar o painel de DNS; proxy laranja ligado; espera de horas sem feedback |
| 4 | Script no `<head>` | Sim | 10 a 20 min | Depende da ferramenta do site; cache do WordPress; testar em `localhost` |
| 5.1 | Pixel + token CAPI | Sim (para o envio à Meta) | 10 min | Achar "API de Conversões" no Gerenciador de Eventos |
| 5.2 | UTM em todos os anúncios | Sim (sem ela não sabe qual anúncio vendeu) | 10 a 40 min | Esquecer anúncios novos; edição em massa reinicia aprendizado *(não conferido)* |
| 5.3 | Usuário do sistema + token `ads_read` + `act_` | Sim (para gasto/ROAS) | 20 a 40 min | **Segunda maior trava.** Usuário do sistema, atribuir ativo, escolher permissão, token expira |
| 6 | Webhook na plataforma + segredo | Sim (vendas) | 10 a 20 min | Marcar os eventos certos; Hottok |
| 7 | Teste final | Recomendado | 15 min | Entender o que é "Clique (rid)" |

Total realista para leigo: **3 a 6 horas**, com alta chance de desistência no passo 1 e no 5.3. O guia diz "uma tarde".

## b) Melhorias

| # | Melhoria | Esforço | Risco | Setup que elimina |
|---|---|---|---|---|
| 2 | **Login com Facebook** (em vez de colar tokens) | 5 a 8 dias de código + revisão da Meta 2 a 6 semanas *(não conferido)* | Médio | Passos 5.1 e 5.3 viram 1 clique + escolher pixel e conta |
| 3 | **Plugin WordPress / template GTM** | GTM 1 a 2 dias; plugin WP 2 a 4 dias + revisão do diretório WP (1 a 4 semanas, opcional) | Baixo | Passo 4 vira "instalar e colar o id" |
| 4 | **Começar sem Cloudflare e sem `t.`** | 1 a 2 dias (já funciona; é guia e tela) | Baixo | Passo 3 e a conta Cloudflare no início |
| 5 | **UTM em massa pela API** | 3 a 5 dias | **Alto** | Passo 5.2 |
| 6a | **Assistente de webhook por plataforma** (URL + lista de eventos + botão "recebi?") | 1 a 2 dias | Baixo | Reduz erros do passo 6 |
| 6b | **Hostname do `t.` automático** já existe (Cloudflare for SaaS, `src/cloudflare.js:1-3`); basta ligar `CF_API_TOKEN`/`CF_ZONE_ID` na instalação | 0,5 dia | Baixo | Cliente não precisa de conta Cloudflare para ter o `t.` |
| 6c | **Instalador em 1 clique** em VPS de marketplace (imagem pronta DigitalOcean/Hostinger) | 2 a 3 dias | Baixo | Metade do passo 1 |

### Detalhes

**2. Login com Facebook.** Facebook Login for Business com `ads_read` e acesso ao pixel (`business_management` ou o fluxo de "system user" pelo login *(não conferido)*). Exigências *(não conferidas, conferir na doc da Meta)*: app próprio, verificação do negócio (CNPJ, documentos), política de privacidade pública, Acesso Avançado às permissões via App Review com vídeo da tela, uso de dados declarado; prazo típico de semanas e reprovações comuns. Sem a versão hospedada, cada instalação teria de usar um app nosso com redirect para o domínio do comprador ou o comprador criaria app próprio; nos dois casos o esforço e a revisão da Meta pesam mais. **Situação em 01/12: só ideia, sem início.** Token de usuário de longa duração expira em ~60 dias *(não conferido)*: precisa renovação ou aviso. Hoje o ADR 0004 fixa somente leitura: manter.

**3. Plugin/GTM.** Template de GTM (Community Template Gallery) é o mais barato. Plugin WP: campo "id do site" e domínio, injeta a tag; manter compatível com cache. Elimina o passo de editar `<head>`, não o de saber o id.

**4. Sem Cloudflare/`t.` no início.** Já suportado (`docs/hospedagem.md`, "E sem Cloudflare?"; `src/cloudflare.js:90` `edgeUrlFor` cai no `EDGE_URL`/painel). Mudança é de produto: tornar o passo 2 do "Primeiros passos" opcional com "faça depois", e um aviso honesto do que se perde (cookie de 400 dias, casamento por `rid`).

**5. UTM em massa.** Exige `ads_management` (escrita), o que o ADR 0004 rejeitou por decisão do dono. Riscos: editar o anúncio pode mandá-lo de volta à revisão ou reiniciar a fase de aprendizado *(não conferido)*; erro afeta dinheiro real. Alternativa sem escrita: o painel **detecta anúncios sem UTM** pela Marketing API (já lida com `ads_read`) e mostra a lista com o texto para colar: 1 a 2 dias, risco baixo. Recomendo essa.

## Fase 2: servidor em um comando (versão 1.6.0)

Ataca o passo 1 (1 a 3 h), a maior trava. Meta: criar a VPS, colar um comando (ou o User data, sem SSH) e abrir o link.

| # | Item | Situação |
|---|---|---|
| P1 | **Instalador sem perguntas**: `deploy/instalar.sh` aceita as respostas por variável (`SINQFY_EMAIL`, `SINQFY_PASSWORD`, `SINQFY_DOMAIN`, `SINQFY_MODE`, `SINQFY_TUNNEL_TOKEN`) e roda no cloud-init sem `/dev/tty`. Interativo pergunta só e-mail e domínio; túnel e proxy viram opção avançada. Abre 80/443 no `ufw`, grava `CREDENCIAIS.txt` (600) e testa o link de fora no fim | **Feito** (1.6.0) |
| P2 | **Sem domínio**: detecta o IP público e usa `<ip-com-hífens>.sslip.io` com o Caddy (Let's Encrypt). Sem registro A, sem Cloudflare | **Feito** (1.6.0) |
| P3 | **Imagem pronta**: `release.yml` publica `ghcr.io/igs-wbr/sinqfy` (amd64 e arm64) com `vX.Y.Z` e `latest`; o compose usa a imagem e mantém `build: ..` como alternativa; o instalador faz `pull` em vez de compilar | **Feito** (1.6.0) |

Tempo do passo 1 depois da fase 2 (estimativa, não medido com leigo): 15 a 30 min, quase tudo criando a conta e a VPS no provedor. A trava que sobra é o firewall do provedor (Oracle Security List); o instalador avisa e o guia mostra onde abrir.

## c) Ordem recomendada (revisada em 01/12)

1. **4 + 6a + detector de UTM (5 alternativo).** Feito: versão 1.4.0.
2. **3, template GTM** (depois plugin WP): 2 a 4 dias.
3. **6c, imagem de marketplace**: em parte coberto pela fase 2 (1.6.0: comando único, User data e imagem pronta no GHCR). Imagem de marketplace de cada provedor fica para depois, se ainda fizer falta.
4. **2, login com Facebook**: só ideia, sem início; reavaliar depois do 3.
5. **5 com escrita**: não recomendo sem nova decisão do dono (contraria ADR 0004).

## Descartado

**Versão hospedada (antigo item 1), descartada pelo dono em 01/12/2026** ("não vamos ter versão hospedada"). A análise fica registrada abaixo.

**1. Hospedado.** A base existe: multi-agência com isolamento por `agency_id` (`docs/adr/0009-multi-cliente.md`, `src/auth.js` `allowedSites`/`canView`), custom hostnames (`src/cloudflare.js:60`). Falta: cadastro público e criação de agência no pagamento, plano por `agency_id`, limites por agência (eventos, sites), RLS no Postgres como segunda barreira (prevista no ADR 0009, não feita), backup e monitoramento por cliente, termos/LGPD como operador de dados. Risco: um bug de isolamento expõe dados de um cliente a outro; vira operação 24 h nossa.
Custo de servidor (estimativa, preços públicos *(não conferidos hoje)*): uma VPS 4 vCPU / 8 GB (Hetzner CX32 ~€7 a 8/mês) aguenta da ordem de 50 a 150 clientes pequenos; backup em R2/B2 ~US$1 a 3/mês; Cloudflare for SaaS: 100 hostnames grátis, depois ~US$0,10/hostname/mês. **≈ R$ 1 a 3 por cliente/mês** com 50+ clientes; o custo dominante é suporte, não máquina. Precisa medir carga real (eventos/dia) antes de prometer limite.
Desde a 1.5.0 o auto-hospedado é MIT, sem checagem de licença ([ADR 0027](adr/0027-licenca-mit.md)).

Sem versão hospedada, o servidor era o passo mais longo (1 a 3 h); com a fase 2 (1.6.0) cai para 15 a 30 min (estimativa). Com a fase 1, o resto leva cerca de 1 a 2 h para um leigo (estimativa).

# Plano: setup simples para quem não é técnico

Data: 2026-12-01. Somente análise; nenhum código foi alterado. Esforços e tempos são **estimativas** do Engenheiro, não medições. Itens marcados *(não conferido)* dependem de fonte externa que não verifiquei.

## a) Caminho atual (docs/guia-iniciante.md)

| # | Passo | Obrig.? | Tempo de um leigo | Onde trava |
|---|---|---|---|---|
| 0 | Contas: domínio, Cloudflare, Oracle Cloud (cartão), BM da Meta com pixel, admin da plataforma de venda | Sim (Cloudflare e Oracle: só pelo caminho dos guias) | 30–60 min | Oracle recusa cartão ou não tem máquina ARM livre na região; muita gente não tem BM organizado |
| 1 | Servidor: criar VPS, SSH, rodar `instalar.sh`, `.env`, túnel Cloudflare (`deploy-oracle.md`, `guia-cloudflare.md`) | Sim | 1–3 h | **Maior trava.** Chave SSH, terminal, firewall da Oracle, túnel, mover DNS para a Cloudflare. Leigo desiste aqui |
| 2 | Cadastrar site (id, fuso, moeda, domínios) | Sim | 5 min | Pouca |
| 3 | Domínio `t.` (CNAME, nuvem cinza, esperar DNS) | Opcional (sem ele: visitante por código diário e venda casada só por UTM — `docs/hospedagem.md`, "E sem Cloudflare?") | 10 min + espera | Achar o painel de DNS; proxy laranja ligado; espera de horas sem feedback |
| 4 | Script no `<head>` | Sim | 10–20 min | Depende da ferramenta do site; cache do WordPress; testar em `localhost` |
| 5.1 | Pixel + token CAPI | Sim (para o envio à Meta) | 10 min | Achar "API de Conversões" no Gerenciador de Eventos |
| 5.2 | UTM em todos os anúncios | Sim (sem ela não sabe qual anúncio vendeu) | 10–40 min | Esquecer anúncios novos; edição em massa reinicia aprendizado *(não conferido)* |
| 5.3 | Usuário do sistema + token `ads_read` + `act_` | Sim (para gasto/ROAS) | 20–40 min | **Segunda maior trava.** Usuário do sistema, atribuir ativo, escolher permissão, token expira |
| 6 | Webhook na plataforma + segredo | Sim (vendas) | 10–20 min | Marcar os eventos certos; Hottok |
| 7 | Teste final | Recomendado | 15 min | Entender o que é "Clique (rid)" |

Total realista para leigo: **3 a 6 horas**, com alta chance de desistência no passo 1 e no 5.3. O guia diz "uma tarde".

## b) Melhorias

| # | Melhoria | Esforço | Risco | Setup que elimina |
|---|---|---|---|---|
| 1 | **Versão hospedada** (comprador só cria conta) | 8–15 dias | Médio-alto | Passos 0 (Oracle/Cloudflare) e 1 inteiros; o `t.` vira só um CNAME para nós |
| 2 | **Login com Facebook** (em vez de colar tokens) | 5–8 dias de código + revisão da Meta 2–6 semanas *(não conferido)* | Médio | Passos 5.1 e 5.3 viram 1 clique + escolher pixel e conta |
| 3 | **Plugin WordPress / template GTM** | GTM 1–2 dias; plugin WP 2–4 dias + revisão do diretório WP (1–4 semanas, opcional) | Baixo | Passo 4 vira "instalar e colar o id" |
| 4 | **Começar sem Cloudflare e sem `t.`** | 1–2 dias (já funciona; é guia e tela) | Baixo | Passo 3 e a conta Cloudflare no início |
| 5 | **UTM em massa pela API** | 3–5 dias | **Alto** | Passo 5.2 |
| 6a | **Assistente de webhook por plataforma** (URL + lista de eventos + botão "recebi?") | 1–2 dias | Baixo | Reduz erros do passo 6 |
| 6b | **Hostname do `t.` automático** já existe (Cloudflare for SaaS, `src/cloudflare.js:1-3`); na versão hospedada basta ligar `CF_API_TOKEN`/`CF_ZONE_ID` | 0,5 dia | Baixo | Cliente não precisa de conta Cloudflare para ter o `t.` |
| 6c | **Instalador em 1 clique** em VPS de marketplace (imagem pronta DigitalOcean/Hostinger) para quem não quer hospedado | 2–3 dias | Baixo | Metade do passo 1 |

### Detalhes

**1. Hospedado.** A base existe: multi-agência com isolamento por `agency_id` (`docs/adr/0009-multi-cliente.md`, `src/auth.js` `allowedSites`/`canView`), webhook Hubla que pode criar agência por pagamento (`docs/adr/0026-venda-do-pro-pela-hubla.md`, Consequências), custom hostnames (`src/cloudflare.js:60`). Falta: cadastro público e criação de agência no pagamento, plano por `agency_id` no lugar da tabela `install` (licença), limites por agência (eventos, sites), RLS no Postgres como segunda barreira (prevista no ADR 0009, não feita), backup e monitoramento por cliente, termos/LGPD como operador de dados. Risco: um bug de isolamento expõe dados de um cliente a outro; vira operação 24 h nossa.
Custo de servidor (estimativa, preços públicos *(não conferidos hoje)*): uma VPS 4 vCPU / 8 GB (Hetzner CX32 ~€7–8/mês) aguenta da ordem de 50–150 clientes pequenos; backup em R2/B2 ~US$1–3/mês; Cloudflare for SaaS: 100 hostnames grátis, depois ~US$0,10/hostname/mês. **≈ R$ 1 a 3 por cliente/mês** com 50+ clientes; o custo dominante é suporte, não máquina. Precisa medir carga real (eventos/dia) antes de prometer limite.
**Não mexe na checagem de licença** do auto-hospedado: o hospedado usa plano por agência ao lado dela.

**2. Login com Facebook.** Facebook Login for Business com `ads_read` e acesso ao pixel (`business_management` ou o fluxo de "system user" pelo login *(não conferido)*). Exigências *(não conferidas, conferir na doc da Meta)*: app próprio, verificação do negócio (CNPJ, documentos), política de privacidade pública, Acesso Avançado às permissões via App Review com vídeo da tela, uso de dados declarado; prazo típico de semanas e reprovações comuns. Só faz sentido **com a versão hospedada** (um app nosso, um redirect fixo); no auto-hospedado cada comprador teria de criar app próprio. Token de usuário de longa duração expira em ~60 dias *(não conferido)*: precisa renovação ou aviso. Hoje o ADR 0004 fixa somente leitura — manter.

**3. Plugin/GTM.** Template de GTM (Community Template Gallery) é o mais barato. Plugin WP: campo "id do site" e domínio, injeta a tag; manter compatível com cache. Elimina o passo de editar `<head>`, não o de saber o id.

**4. Sem Cloudflare/`t.` no início.** Já suportado (`docs/hospedagem.md`, "E sem Cloudflare?"; `src/cloudflare.js:90` `edgeUrlFor` cai no `EDGE_URL`/painel). Mudança é de produto: tornar o passo 2 do "Primeiros passos" opcional com "faça depois", e um aviso honesto do que se perde (cookie de 400 dias, casamento por `rid`).

**5. UTM em massa.** Exige `ads_management` (escrita), o que o ADR 0004 rejeitou por decisão do dono. Riscos: editar o anúncio pode mandá-lo de volta à revisão ou reiniciar a fase de aprendizado *(não conferido)*; erro afeta dinheiro real. Alternativa sem escrita: o painel **detecta anúncios sem UTM** pela Marketing API (já lida com `ads_read`) e mostra a lista com o texto para colar — 1–2 dias, risco baixo. Recomendo essa.

## c) Ordem recomendada

1. **4 + 6a + detector de UTM (5 alternativo)** — 1 semana, risco baixo, corta o `t.`/Cloudflare do início e reduz erros de webhook e UTM.
2. **3, template GTM** (depois plugin WP) — 2–4 dias.
3. **1, versão hospedada** — o que mais elimina setup (tira VPS, Docker, `.env`, Cloudflare); começar com poucos clientes beta.
4. **2, login com Facebook** — pedir verificação do negócio e App Review **em paralelo ao item 3**, porque a espera da Meta é o caminho crítico.
5. **6c, imagem de marketplace** — só se o auto-hospedado continuar sendo vendido.
6. **5 com escrita** — não recomendo sem nova decisão do dono (contraria ADR 0004).

Com 1–4 prontos, o setup do leigo fica: criar conta → entrar com Facebook e escolher pixel/conta → instalar plugin ou template → colar URL do webhook. Estimativa: 20–40 min.

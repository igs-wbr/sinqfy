# Onde hospedar o Sinqfy

O Sinqfy não depende de um provedor. Ele precisa de três coisas, e cada uma pode vir de onde você preferir:

| Peça | O que é | Exemplos (os guias usam os marcados) |
|---|---|---|
| **Servidor** | Uma máquina Linux com Docker, ligada 24 horas | **Oracle Cloud (Always Free)**, Hetzner, DigitalOcean, Contabo, Hostinger VPS, Magalu Cloud, AWS Lightsail, Google Cloud, um computador seu |
| **Endereço com HTTPS** | Como o painel chega à internet | **Caddy** (HTTPS automático na própria VPS, o padrão do instalador), túnel da Cloudflare, Nginx ou Traefik que você já usa |
| **Borda (opcional)** | Serve o script no seu domínio e grava o cookie de 400 dias | **Cloudflare Workers**. Sem borda, o script sai do próprio painel e o visitante é contado por um código diário |

O [guia do iniciante](guia-iniciante.md#etapa-1-painel-no-ar) mostra Hetzner, Hostinger e Oracle; o [guia da Oracle](deploy-oracle.md) e o da [Cloudflare](guia-cloudflare.md) detalham o caminho com túnel. Trocar de provedor muda só a parte de criar a máquina; o resto é igual.

## Requisitos do servidor

| Item | Mínimo | Recomendado |
|---|---|---|
| Sistema | Qualquer Linux com Docker e Docker Compose | Ubuntu 24.04 |
| Processador | 1 vCPU (x86 ou ARM) | 2 vCPU |
| Memória | 1 GB | 2 GB ou mais |
| Disco | 10 GB | 25 GB ou mais |
| Rede | Saída para a internet (Meta, GA4, Cloudflare) | IPv4 público e portas 80 e 443 abertas, se for usar o Caddy (o padrão) |

O banco PostgreSQL roda na mesma máquina, dentro do Docker. Se preferir um banco gerenciado (Neon, Supabase, RDS), aponte `DATABASE_URL` para ele e tire o serviço `postgres` do `docker-compose.yml`.

## Os três jeitos de publicar o painel

Escolha em `COMPOSE_PROFILES`, no `deploy/.env` ([modelo](../deploy/.env.example)):

| `COMPOSE_PROFILES` | Como funciona | Quando usar | Portas abertas na VPS |
|---|---|---|---|
| `caddy` | O Caddy pede e renova o certificado Let's Encrypt sozinho | **Padrão.** Com domínio em qualquer DNS ou sem domínio (`sslip.io`) | 80 e 443 |
| `cloudflare` | Um túnel sai da VPS para a Cloudflare, que entrega o HTTPS | Avançado: domínio na Cloudflare; nenhuma porta aberta | Nenhuma (só SSH) |
| (vazio) | O painel fica em `127.0.0.1:8080` | Você já tem Nginx, Traefik ou outro proxy | As do seu proxy |

**Sem domínio (padrão do instalador):** o painel fica em `https://<ip com hífens>.sslip.io` (ex.: `https://203-0-113-7.sslip.io` para o IP `203.0.113.7`). O [sslip.io](https://sslip.io) é um DNS público e gratuito que responde a esse nome com o próprio IP, e o Caddy pede o certificado para ele como para qualquer domínio. Basta abrir as portas 80 e 443. Dá para trocar por um domínio seu depois: mude `DOMAIN` e `PUBLIC_URL` no `.env` e rode `docker compose up -d`. Use domínio próprio quando puder: o `sslip.io` não está na Public Suffix List, então o nome é compartilhado com todo mundo que usa o serviço (o navegador trata os painéis de outras pessoas em `sslip.io` como o mesmo site para cookies). O que muda nas URLs já cadastradas (webhooks nas plataformas, script nos sites) é o endereço: cadastre de novo com o domínio novo.

**Com Caddy e domínio próprio:** crie no DNS um registro **A** com o nome do painel (ex.: `app`) apontando para o IP da VPS, libere as portas 80 e 443 no firewall do provedor e no do sistema (`sudo ufw allow 80,443/tcp`, se usar o ufw), e preencha `DOMAIN=app.seudominio.com.br`.

**Com proxy próprio:** encaminhe para `http://127.0.0.1:8080`, mantendo `X-Forwarded-For` e `X-Forwarded-Proto: https`, e **remova** o cabeçalho `CF-Connecting-IP` vindo do visitante (o painel confia nele para saber o IP).

## Passo a passo em qualquer VPS

1. Crie a máquina no provedor (Ubuntu 24.04). Passo a passo para leigo: [guia do iniciante, etapa 1](guia-iniciante.md#etapa-1-painel-no-ar).
2. Rode o instalador ([deploy/instalar.sh](../deploy/instalar.sh)) no terminal: `curl -fsSL https://github.com/igs-wbr/sinqfy/releases/latest/download/instalar.sh | bash`. Ele instala o Docker se faltar, baixa a versão mais recente em `~/sinqfy`, pergunta o e-mail do admin e se há domínio (sem domínio, usa `sslip.io`), gera os segredos no `deploy/.env`, abre 80 e 443 no `ufw` (se ativo), baixa a imagem pronta e sobe tudo. No fim, testa o link de fora e grava link, e-mail e senha em `~/sinqfy/CREDENCIAIS.txt` (só o dono lê). Rodar de novo atualiza e mantém o `.env` e o banco.
3. Sem terminal: cole no campo **User data** (cloud-init) da VPS um script com as respostas em variáveis; com `SINQFY_EMAIL` definida, o instalador não pergunta nada:

   | Variável | Para quê |
   |---|---|
   | `SINQFY_EMAIL` | E-mail do admin (obrigatória no modo sem perguntas) |
   | `SINQFY_PASSWORD` | Senha do admin, 12 caracteres ou mais, sem `$`, `#`, aspas, barra invertida nem espaço (vazia: gerada e gravada só em `CREDENCIAIS.txt`) |
   | `SINQFY_DOMAIN` | Endereço do painel; vazio: `<ip>.sslip.io` |
   | `SINQFY_MODE` | `caddy` (padrão), `cloudflare` ou `proxy` |
   | `SINQFY_TUNNEL_TOKEN` | Token do túnel, só com `cloudflare` |
   | `SINQFY_DIR` | Pasta da instalação (padrão `~/sinqfy`) |

   A senha e o token passados no User data ficam visíveis no painel do provedor: depois de instalar, troque a senha no painel (Conta).

4. Sem o instalador: baixe o [pacote .zip](https://github.com/igs-wbr/sinqfy/releases/latest/download/sinqfy.zip) (ou `git clone`), e na pasta `deploy` faça `cp .env.example .env`, preencha (o que é cada variável: [guia da Oracle, parte 7](deploy-oracle.md#parte-7-as-configurações-env)) e rode `docker compose pull && docker compose up -d`.
5. Imagem: o painel vem pronto de `ghcr.io/igs-wbr/sinqfy` (amd64 e arm64), na versão de `SINQFY_VERSION` no `.env` (vazio: `latest`). Para compilar a partir do código em vez de baixar: `docker compose build app && docker compose up -d`.
6. Confira com `docker compose logs -f app` até aparecer "Sinqfy rodando".
7. Pacote, instalador e imagem saem de cada tag `vX.Y.Z` pelo workflow `.github/workflows/release.yml`.
8. Backup: `deploy/backup.sh` com o rclone apontando para qualquer armazenamento compatível com S3 (Cloudflare R2, Backblaze B2, AWS S3, Wasabi), em `BACKUP_REMOTE`.

## E a Vercel?

A Vercel roda o painel como função serverless ([guia](deploy-vercel.md)), com um banco PostgreSQL gerenciado (Neon ou Supabase têm plano gratuito). Funciona, mas com limites:

- O plano gratuito (Hobby) é **só para uso não comercial**.
- Não há processo ligado: os envios para a Meta e o GA4, a recuperação e a sincronização dos anúncios só rodam quando um agendador externo chama `/cron`.
- Cada página faz várias consultas ao banco, então a distância entre a função e o banco pesa.

Para uso de verdade, uma VPS (mesmo gratuita) é o caminho recomendado.

## E sem Cloudflare (ou sem domínio)?

É o caminho padrão e tudo funciona, com uma diferença: sem um serviço de borda no seu domínio, o script vem do endereço do painel e o navegador não aceita gravar o cookie primário de 400 dias. O visitante passa a ser contado por um código que muda todo dia (como no [ADR 0002](adr/0002-sem-cookies-salt-diario.md)), e a venda casa com o clique pelas UTMs em vez do `rid`. O painel em `sslip.io` não muda nada disso: o que conta é ter ou não o `t.` no domínio do seu site. O cookie de 400 dias e o casamento pelo `rid` continuam opcionais, para quando você quiser ([guia do iniciante, depois do básico](guia-iniciante.md#domínio-próprio-t-mais-precisão)).

Outra borda serve se fizer o mesmo que o `edge/worker.js`: responder em `t.seudominio`, gravar os cookies `_rid`, `_fbp` e `_fbc` e repassar o evento ao painel com o cabeçalho `x-edge-secret`. O código do Worker é JavaScript padrão (`fetch`, `Request`, `Response`) e roda em ambientes parecidos com poucas mudanças.

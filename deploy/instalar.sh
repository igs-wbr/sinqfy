#!/usr/bin/env bash
# Instala ou atualiza o Sinqfy numa VPS Linux (Ubuntu, Debian e afins) com um comando:
#   curl -fsSL https://github.com/igs-wbr/sinqfy/releases/latest/download/instalar.sh | bash
# Sem perguntas (campo "User data"/cloud-init da VPS, sem SSH): defina as respostas antes, por exemplo
#   curl -fsSL .../instalar.sh | SINQFY_EMAIL=voce@email.com SINQFY_PASSWORD='senha-com-12+' bash
# Variáveis (todas opcionais no modo com perguntas):
#   SINQFY_EMAIL         e-mail do admin; definida, o instalador não pergunta nada
#   SINQFY_PASSWORD      senha do admin (12+ caracteres); vazia, é gerada
#   SINQFY_DOMAIN        endereço do painel (ex.: app.seudominio.com.br); vazio, usa <ip>.sslip.io
#   SINQFY_MODE          caddy (padrão, HTTPS automático), cloudflare (túnel) ou proxy (o seu Nginx/Traefik)
#   SINQFY_TUNNEL_TOKEN  token do túnel, só com SINQFY_MODE=cloudflare
#   SINQFY_DIR           pasta da instalação (padrão ~/sinqfy)
# Baixa a versão mais recente, instala o Docker se faltar, gera os segredos, baixa a imagem pronta e sobe o painel.
# Rodar de novo atualiza o código e a imagem e mantém deploy/.env (configuração e segredos) e o banco.
set -euo pipefail

REPO=igs-wbr/sinqfy
GUIA="https://github.com/$REPO/blob/main/docs/guia-iniciante.md#portas-80-e-443-firewall-do-provedor"

ask() { local v; read -r -p "$1" v </dev/tty; printf '%s' "$v"; }
hex() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
# umask 077: o .env.tmp (e o .env que o substitui) nasce só para o dono, sem perder o chmod 600.
setenv() { (umask 077; grep -v "^$1=" .env > .env.tmp) || true; mv .env.tmp .env; printf '%s=%s\n' "$1" "$2" >> .env; }
envget() { grep "^$1=" .env | tail -1 | cut -d= -f2- || true; }
die() { echo "Erro: $*" >&2; exit 1; }
valid_ipv4() { [[ "$1" =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] || return 1; local n; for n in "${BASH_REMATCH[@]:1}"; do [ "$n" -le 255 ] || return 1; done; }
# sslip.io responde 1-2-3-4.sslip.io com o IP 1.2.3.4: um endereço com HTTPS sem comprar domínio.
sslip_domain() { printf '%s.sslip.io' "${1//./-}"; }
# Minúsculas antes de tirar o esquema: HTTPS://App.Ex.com/x vira app.ex.com.
clean_domain() { local d=${1,,}; d=${d#https://}; d=${d#http://}; d=${d%%/*}; printf '%s' "$d"; }
valid_domain() { [[ "$1" =~ ^[a-z0-9.-]+$ ]]; }
valid_email() { [[ "$1" == ?*@?*.?* && ! "$1" =~ [[:space:]] ]]; }
# No .env, $ # aspas e barra invertida mudam o valor lido pelo Docker Compose; espaço e quebra de linha cortam.
valid_pass_chars() { ! [[ "$1" =~ [[:space:]] || "$1" == *[\$\#\'\"\\]* ]]; }
public_ip() { local ip; for u in https://api.ipify.org https://ifconfig.me; do ip=$(curl -4 -fsS --max-time 10 "$u" 2>/dev/null) && valid_ipv4 "$ip" && { printf '%s' "$ip"; return; }; done; return 1; }

main() {
  local DIR="${SINQFY_DIR:-${HOME:-/root}/sinqfy}" SUDO= DOCKER=docker auto=
  [ "$(id -u)" -eq 0 ] || SUDO=sudo
  [ -n "${SINQFY_EMAIL:-}" ] && auto=1

  if ! command -v docker >/dev/null; then
    echo "Instalando o Docker..."
    # ponytail: no primeiro boot (cloud-init) o apt pode estar preso nas atualizações automáticas; 3 tentativas bastam.
    for _ in 1 2 3; do curl -fsSL https://get.docker.com | $SUDO sh && break; echo "Tentando de novo em 30 s..."; sleep 30; done
    command -v docker >/dev/null || die "não consegui instalar o Docker. Rode o comando de novo em alguns minutos."
  fi
  docker info >/dev/null 2>&1 || DOCKER="$SUDO docker"

  # A tag da versão mais recente (ex.: v1.6.0): código e imagem da mesma versão. Sem ela, latest.
  local tag
  tag=$(curl -fsSIL -o /dev/null -w '%{url_effective}' --max-time 15 "https://github.com/$REPO/releases/latest" 2>/dev/null | sed -n 's#.*/releases/tag/##p') || tag=
  [[ "$tag" =~ ^v[0-9][0-9A-Za-z.-]*$ ]] || tag=
  echo "Baixando a versão ${tag:-mais recente} do Sinqfy em $DIR..."
  mkdir -p "$DIR"
  local rel=latest/download; [ -z "$tag" ] || rel="download/$tag"
  curl -fsSL "https://github.com/$REPO/releases/$rel/sinqfy.tar.gz" | tar -xz -C "$DIR" --strip-components=1
  cd "$DIR/deploy"

  local first= email= pass= domain= mode= ip= shown=
  if [ ! -f .env ]; then
    first=1
    if [ -z "$auto" ] && ! { : </dev/tty; } 2>/dev/null; then
      die "sem terminal para perguntar. Defina SINQFY_EMAIL (e, se quiser, SINQFY_PASSWORD e SINQFY_DOMAIN) antes do comando."
    fi
    email=${SINQFY_EMAIL:-}
    domain=$(clean_domain "${SINQFY_DOMAIN:-}")
    mode=${SINQFY_MODE:-}
    if [ -z "$auto" ]; then
      until valid_email "$email"; do email=$(ask "E-mail do administrador do painel: "); done
      [ -n "$domain" ] || domain=$(clean_domain "$(ask "Tem domínio para o painel? Digite o endereço (ex.: app.seudominio.com.br) ou deixe vazio se não tiver: ")")
      if [ -n "$domain" ] && [ -z "$mode" ]; then
        case "$(ask "Avançado, Enter para pular. 2 = túnel da Cloudflare, 3 = meu próprio proxy (Nginx, Traefik): ")" in
          2) mode=cloudflare ;;
          3) mode=proxy ;;
        esac
      fi
    fi
    valid_email "$email" || die "e-mail do administrador inválido (sem espaço nem quebra de linha): '$email'."
    [ -z "$domain" ] || valid_domain "$domain" || die "domínio inválido: '$domain'. Use só letras, números, ponto e hífen (ex.: app.seudominio.com.br)."
    mode=${mode:-caddy}
    case "$mode" in caddy|cloudflare|proxy) ;; *) die "SINQFY_MODE deve ser caddy, cloudflare ou proxy." ;; esac

    if [ -z "$domain" ]; then
      [ "$mode" = caddy ] || die "o modo $mode precisa de um domínio (SINQFY_DOMAIN)."
      ip=$(public_ip) || die "não consegui descobrir o IP público desta VPS. Informe um domínio (SINQFY_DOMAIN)."
      domain=$(sslip_domain "$ip")
      echo "Sem domínio: o painel vai ficar em https://$domain (sslip.io aponta esse nome para o IP $ip)."
    fi

    local token=
    if [ "$mode" = cloudflare ]; then
      token=${SINQFY_TUNNEL_TOKEN:-}
      [ -n "$token" ] || [ -n "$auto" ] || token=$(ask 'Token do túnel da Cloudflare: ')
      [ -n "$token" ] || die "o modo cloudflare precisa do token do túnel (SINQFY_TUNNEL_TOKEN)."
    fi

    pass=${SINQFY_PASSWORD:-}
    if [ -n "$pass" ]; then
      # Mesma regra de src/db.js, que recusa subir com senha fraca.
      [ "${#pass}" -ge 12 ] && ! [[ "${pass,,}" =~ troque|change|senha|password|123456 ]] \
        || die "SINQFY_PASSWORD precisa ter 12 caracteres ou mais e não conter senha, password, troque, change ou 123456."
      valid_pass_chars "$pass" || die "SINQFY_PASSWORD não pode ter $ # aspas (simples ou duplas), barra invertida, espaço nem quebra de linha."
    else
      pass=$(head -c 18 /dev/urandom | base64 | tr '+/' '-_')
      # No modo automático (cloud-init) o log fica no servidor: a senha só vai para CREDENCIAIS.txt.
      [ -n "$auto" ] || shown=1
    fi

    cp .env.example .env
    chmod 600 .env
    local profile=$mode; [ "$mode" = proxy ] && profile=
    setenv COMPOSE_PROFILES "$profile"
    setenv TUNNEL_TOKEN "$token"
    setenv DOMAIN "$domain"
    setenv PUBLIC_URL "https://$domain"
    setenv ADMIN_EMAIL "$email"
    setenv ADMIN_PASSWORD "$pass"
    setenv POSTGRES_PASSWORD "$(hex)"
    setenv CRON_SECRET "$(hex)"
    setenv DATA_KEY "$(hex)"
    chmod 600 .env

    (umask 077; cat > "$DIR/CREDENCIAIS.txt" <<EOF
Sinqfy: acesso ao painel
Endereço: https://$domain
E-mail:   $email
Senha:    $pass

Troque a senha no painel (Conta) se quiser. Guarde também uma cópia de $DIR/deploy/.env
fora do servidor: a DATA_KEY dele abre os contatos do CRM e não tem como recuperar.
EOF
    )
  fi

  # Imagem da mesma versão do código baixado (em toda execução, também na atualização).
  setenv SINQFY_VERSION "${tag:-latest}"

  local profiles url
  profiles=$(envget COMPOSE_PROFILES)
  url=$(envget PUBLIC_URL)

  if [[ ",$profiles," == *,caddy,* ]] && command -v ufw >/dev/null && $SUDO ufw status 2>/dev/null | grep -q '^Status: active'; then
    echo "Abrindo as portas 80 e 443 no firewall do sistema (ufw)..."
    $SUDO ufw allow 80,443/tcp >/dev/null
  fi

  echo "Baixando a imagem pronta e subindo o Sinqfy (a primeira vez leva alguns minutos)..."
  # Sem a imagem no registro (ou sem acesso a ele), o compose compila a partir do código baixado.
  $DOCKER compose pull --ignore-pull-failures
  $DOCKER compose up -d

  for _ in $(seq 60); do curl -fs -o /dev/null http://127.0.0.1:8080/login && break; sleep 2; done
  curl -fs -o /dev/null http://127.0.0.1:8080/login || die "o painel não subiu. Veja o motivo com: cd $DIR/deploy && $DOCKER compose logs app"

  local ok=
  if [ -n "$profiles" ]; then
    echo "Conferindo $url (o certificado HTTPS pode levar alguns minutos)..."
    for _ in $(seq 18); do curl -fsS -o /dev/null --max-time 10 "$url/login" 2>/dev/null && { ok=1; break; }; sleep 10; done
  fi

  echo
  if [ -n "$ok" ]; then
    echo "Pronto! Abra o painel: $url"
  elif [ -z "$profiles" ]; then
    echo "O painel está em http://127.0.0.1:8080. Aponte o seu proxy para ele e abra $url"
  else
    echo "O painel está rodando, mas $url ainda não respondeu de fora."
    if [[ ",$profiles," == *,caddy,* ]]; then
      echo "  1. Portas: libere 80 e 443 (TCP, origem 0.0.0.0/0) no firewall do PROVEDOR da VPS"
      echo "     (na Oracle: Security List da subnet). Como fazer em cada provedor: $GUIA"
      [[ "$url" == *.sslip.io ]] || echo "  2. DNS: o registro A de ${url#https://} precisa apontar para o IP desta VPS (pode levar algumas horas)."
      echo "  Depois, espere um minuto e abra o link de novo. Detalhes: cd $DIR/deploy && $DOCKER compose logs caddy"
    else
      echo "  Confira o túnel na Cloudflare (Zero Trust, Networks, Tunnels): ele deve estar Healthy e apontar para http://app:8080."
      echo "  Detalhes: cd $DIR/deploy && $DOCKER compose logs cloudflared"
    fi
  fi
  [ -n "$first" ] && echo "Login: $email"
  # Só mostra a senha gerada aqui; a que veio em SINQFY_PASSWORD a pessoa já sabe (e não vai para o log do cloud-init).
  [ -n "$shown" ] && echo "Senha: $pass"
  [ -f "$DIR/CREDENCIAIS.txt" ] && echo "Link, e-mail e senha guardados em $DIR/CREDENCIAIS.txt (só o dono do servidor lê)."
  return 0
}

# Tudo dentro de main: com `curl | bash`, um download cortado no meio não roda pela metade.
# SINQFY_SO_FUNCOES=1 carrega só as funções (para testar sem rede).
[ "${SINQFY_SO_FUNCOES:-}" = 1 ] || main "$@"

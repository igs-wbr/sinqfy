# ADR 0028: Sem tela de agências; Admin e Dono por cliente

## Status
Aceito. Revê o [ADR 0009](0009-multi-cliente.md) na parte das agências.

## Data
2026-12-04

## Contexto
O [ADR 0009](0009-multi-cliente.md) previa várias agências isoladas na mesma instalação, criadas pelo dono da plataforma na tela Agências. Na prática, quem instala o Sinqfy é o admin de todos os próprios clientes, e as duas instalações em produção têm uma agência só. O que faltava era dar a alguém de fora o acesso a todos os funis de um cliente, sem marcar site por site.

## Decisão
- A tela e as rotas `/agencies` saem do painel (1.9.0).
- O papel que vê tudo passa a se chamar **Admin** (1.8.0). O novo papel **Dono** (`owner`) recebe clientes, guardados em `user_sites` como `~chave` (a chave de `clientKey`), e vê e configura todos os sites desses clientes, inclusive os criados depois. Não mexe na equipe nem cria ou apaga site.
- A coluna `agency_id` e os filtros por ela ficam no código: tudo está na agência 1, e tirá-los mexeria em todas as consultas sem ganho para o usuário.

## Consequências
- Quem precisar de instalações separadas por agência sobe outra instalação.
- Renomear o cliente de um site desfaz o vínculo do Dono com ele: é preciso marcar o cliente de novo em Equipe.

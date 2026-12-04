# ADR 0027: Licença MIT, sem plano pago

## Status
Aceito. Substitui o [ADR 0022](0022-licenca-fair-core.md) e, em parte, o [ADR 0026](0026-venda-do-pro-pela-hubla.md): sai a venda do Pro, fica o pacote de release (`release.yml`, `instalar.sh`, `export-ignore`).

## Data
2026-12-03

## Contexto
Desde a 1.0 o Sinqfy era Fair Source ([ADR 0022](0022-licenca-fair-core.md)): licença FCL-1.0-MIT, plano Grátis com 1 site e Pro por pagamento único, liberado por chave Ed25519 validada offline, com teste de 7 dias. A venda e a entrega da chave passaram a ser automáticas pela Hubla ([ADR 0026](0026-venda-do-pro-pela-hubla.md)). O autor decidiu que o software deixa de ser vendido: o código fica aberto de verdade e todos os sites ficam liberados em qualquer instalação. O autor é o único contribuidor, e o `CONTRIBUTING.md` já autorizava a troca de licença.

## Decisão
- **Licença MIT** a partir da versão 1.5.0, com o texto oficial em `LICENSE` ("Copyright (c) 2026 Iegos Weber"). `package.json` declara `"license": "MIT"`.
- **Sem plano pago:** acabam o Pro, o teste de 7 dias, a chave de licença e a venda da licença pela Hubla (`/hooks/hubla` e `/licenca`). Nenhuma instalação tem limite de sites nem página de plano.
- **A permissão adicional para agências** (fim do antigo `LICENSE`) deixa de ser necessária: a MIT já permite dar acesso aos próprios clientes.
- **A revisão do rastreamento em 30 min, paga, continua** como serviço opcional do autor, separado do software. Ela não libera nada no painel.

## Consequências
- Não há mais checagem de plano no código: nenhuma rota, menu ou criação de site depende de chave.
- As tabelas `install` e `license_orders` ficam no banco sem uso. O schema é aditivo, então nada é apagado nas instalações que já existem.
- Versões até a 1.4.1 seguem sob a FCL-1.0-MIT, como foram publicadas (e viram MIT dois anos depois, pelos próprios termos). A partir da 1.5.0, MIT.
- Chaves do Pro já emitidas perdem o efeito: tudo o que elas liberavam passa a ser liberado para todos.
- A Hubla continua como plataforma de venda dos usuários (webhook de vendas em `src/sales/`); só sai a venda da licença.
- O projeto pode ser chamado de open source no sentido oficial.

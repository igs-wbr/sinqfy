// Assistente de webhook por plataforma (Primeiros passos, passo de venda): onde cadastrar a URL e que eventos marcar.
// Os nomes de menu vêm do guia do iniciante e de docs/integracoes.md; as plataformas mudam menus às vezes.
export const HOOK_GUIDE = {
  hotmart: { where: 'Hotmart: Ferramentas → Webhook (versão 2.0) → Cadastrar', events: 'Compra aprovada, completa, boleto impresso, atrasada, cancelada, reembolsada e chargeback', secret: 'Hottok: Ferramentas → Webhook → Autenticação' },
  kiwify: { where: 'Kiwify: Apps → Webhooks → Criar', events: 'Compra aprovada, Pix e boleto gerados, recusada, reembolso e chargeback' },
  eduzz: { where: 'Eduzz: Área de integrações → Webhook', events: 'Fatura paga, aberta, cancelada e reembolsada' },
  hubla: { where: 'Hubla: Integrações → Webhook', events: 'Eventos de fatura (invoice): paga, não paga/vencida, cancelada, reembolsada e chargeback', secret: 'Token do webhook (Integrações → Webhook)' },
  asaas: { where: 'Asaas: Integrações → Webhooks (cobranças)', events: 'Cobrança confirmada e recebida, criada, vencida, reembolsada e chargeback', secret: 'Token de autenticação do webhook' },
  shopify: { where: 'Shopify: Configurações → Notificações → Webhooks (formato JSON)', events: 'Pagamento do pedido e Atualização do pedido', secret: 'Segredo do webhook (Configurações → Notificações)' },
  woocommerce: { where: 'WooCommerce → Configurações → Avançado → Webhooks', events: 'Pedido atualizado', secret: 'Campo Segredo do webhook' },
  stripe: { where: 'Stripe: Developers → Webhooks → Add endpoint', events: 'checkout.session.completed, checkout.session.async_payment_succeeded, async_payment_failed, charge.refunded e charge.dispute.created', secret: 'Signing secret (whsec_...)' },
};
export const GUIDE_KEYS = Object.keys(HOOK_GUIDE);

// Número do pedido para mostrar ("#42"): loja de 1 a 99, delivery de 200 a 299.
// Pedido do iFood usa o número do próprio iFood, o mesmo que o cliente e o
// entregador veem no app. O id do pedido continua único; pedido antigo (sem
// número) usa o fim do id.
export function ifoodDisplayNumber(order) {
  if (order?.externalDisplayId) return String(order.externalDisplayId);
  const match = String(order?.notes || "").match(/^Pedido iFood #([^|]+)/);
  return match ? match[1].trim() : "";
}

export function orderNumber(order) {
  const ifood = ifoodDisplayNumber(order);
  if (ifood) return `#${ifood}`;
  if (order?.number) return `#${order.number}`;
  const id = String(order?.id ?? order?.orderId ?? "");
  return id ? `#${id.slice(-6).toUpperCase()}` : "#";
}

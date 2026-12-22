// Complementos cobrados à parte: produtos de categoria própria no admin
// (o preço é o do tamanho cadastrado). A API soma o preço no item do pedido.
export const MILKSHAKE_COMPLEMENT_CATEGORY = "complemento milkshake";
export const ACAI_PREMIUM_CATEGORY = "complemento acai premium";
// Sugestões da casa: aparecem antes de todos os complementos, cada uma com seu preço
export const ACAI_SUGGESTION_CATEGORY = "complemento acai sugestao";

const normalizeText = (value) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

export function paidComplementOptions(products, categoryNeedle) {
  return (products ?? [])
    .filter(
      (product) =>
        product.isActive !== false &&
        normalizeText(product.category).includes(categoryNeedle),
    )
    .map((product) => ({
      id: product.id,
      name: product.name,
      imageUrl: product.imageUrl ?? "",
      price: Number(product.sizes?.[0]?.price ?? 0),
    }))
    .filter((product) => product.name && product.price > 0);
}

// Item do carrinho que é milk shake (montado com "Linha: ..." nas notas)
export function isMilkshakeCartItem(item) {
  return /Linha:/i.test(String(item?.observation ?? item?.notes ?? ""));
}

// Item do carrinho que é açaí (montado, puro ou copo pronto da casa)
export function isAcaiCartItem(item) {
  const notes = String(item?.observation ?? item?.notes ?? "");
  if (isMilkshakeCartItem(item) || /Oferta do dia/i.test(notes)) return false;
  return /Complementos:/i.test(notes) || normalizeText(item?.nome).includes("acai");
}

// "4 complementos extras" cobre do 5º ao 8º complemento já escolhido: não dá
// para tirar sozinho, senão a cozinha faria os 8 sem cobrar.
export const ACAI_EXTRA_ADDON_ID = "db_addon_acai_extra_complementos";

// Liga/desliga um complemento pago no item. Ao tirar, também sai da lista
// "Complementos:" que a cozinha lê (no açaí puro eles estão nos dois lugares).
export function togglePaidAddon(item, option) {
  const name = option.nome || option.name;
  const addons = item.addons ?? [];
  const removing = addons.some((addon) => addon.id === option.id);
  const next = removing
    ? addons.filter((addon) => addon.id !== option.id)
    : [...addons, { id: option.id, nome: name, price: option.price }];
  const isPuro = (item.payload?.productId ?? item.id) === "db_acai_puro";
  const observation =
    removing && isPuro
      ? String(item.observation ?? "").replace(
          /(Complementos:\s*)([^|]*?)(\s*(?:\||$))/i,
          (_match, label, list, end) => {
            const left = list
              .split(",")
              .map((entry) => entry.trim())
              .filter((entry) => entry && entry !== name);
            return `${label}${left.join(", ") || "nenhum"}${end}`;
          },
        )
      : item.observation;
  return {
    ...item,
    addons: next,
    observation,
    payload: { ...item.payload, addonIds: next.map((addon) => addon.id) },
  };
}

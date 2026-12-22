// Painel Delivery: os pedidos do site (entrega e retirada) e do iFood passam
// só por aqui: quem atende aceita (e imprime o pedido para a entrega) ou recusa
// com o motivo, prepara, marca pronto e despacha.
import { parseItemNotes } from "./itemNotes.js";
import { getCustomerName, isCounterOrder, isIfoodOrder } from "./orderCustomer.js";
import { orderNumber, ifoodDisplayNumber } from "./orderNumber.js";

function isTotemOrder(order) {
  return (
    order?.paymentMethod === "MAQUININHA_TOTEM" ||
    String(order?.notes || "").includes("Pedido feito no Totem")
  );
}

// Pedido de entrega/retirada do site ou do iFood (mesa, comanda, totem e
// balcão são da loja e vão direto para a cozinha normal)
export function isDeliveryPanelOrder(order) {
  return (
    !order?.mesaId &&
    !order?.comandaId &&
    !isTotemOrder(order) &&
    !isCounterOrder(order)
  );
}

// Aceito no painel. Pedido que já andou (preparo, pronto...) conta como
// aceito: é de antes do painel existir.
export function isAcceptedOrder(order) {
  return (
    Boolean(order?.externalPayload?.aceite) ||
    // iFood confirmado direto no app do iFood conta como aceito
    Boolean(order?.externalPayload?.confirmado) ||
    order?.status !== "RECEBIDO"
  );
}

// Ainda esperando o painel aceitar ou recusar
export function isAwaitingAcceptance(order) {
  return isDeliveryPanelOrder(order) && !isAcceptedOrder(order);
}

const PAYMENT_LABELS = {
  PIX: "Pix",
  DINHEIRO: "Dinheiro",
  PRESENCIAL: "Pix ou cartão na entrega",
  CREDITO: "Cartão de crédito",
  DEBITO: "Cartão de débito",
  PAGAR_DEPOIS: "Paga na entrega",
  MERCADO_PAGO: "Mercado Pago",
  IFOOD_ONLINE: "Pago no iFood",
  IFOOD_CASH: "Dinheiro",
  IFOOD_CREDIT: "Cartão de crédito",
  IFOOD_DEBIT: "Cartão de débito",
  IFOOD_MEAL_VOUCHER: "Vale-refeição",
  IFOOD_FOOD_VOUCHER: "Vale-alimentação",
  IFOOD_PIX: "Pix",
};

export function paymentMethodLabel(order) {
  const method = String(order?.paymentMethod ?? "");
  return PAYMENT_LABELS[method] ?? (method ? method.replace(/^IFOOD_/, "").replace(/_/g, " ") : "Não informado");
}

export function isPaid(order) {
  return order?.paymentStatus === "APROVADO";
}

// Partes das notas do pedido ("a | b | c")
function noteParts(order) {
  return String(order?.notes || "")
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);
}

function notePart(order, label) {
  const found = noteParts(order).find((part) => part.toLowerCase().startsWith(`${label.toLowerCase()}:`));
  return found ? found.slice(label.length + 1).trim() : "";
}

export function getCustomerPhone(order) {
  return order?.contactPhone || notePart(order, "Tel") || "";
}

export function formatPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return String(phone || "");
}

export function getReference(order) {
  return notePart(order, "Ref");
}

export function getIfoodNumber(order) {
  return ifoodDisplayNumber(order);
}

// Tipo do pedido para quem atende e para o papel da entrega
export function getOrderKind(order) {
  if (isIfoodOrder(order)) {
    const parts = noteParts(order);
    if (parts.includes("Entrega própria")) return "Entrega própria (iFood)";
    if (parts.includes("Entrega iFood")) return "Entregador do iFood";
    return "Retirada no balcão (iFood)";
  }
  return order?.isPickup ? "Retirada no balcão" : "Entrega";
}

// Quem leva o pedido até o cliente é a loja (motoboy nosso)
export function isStoreDelivery(order) {
  if (isIfoodOrder(order)) return noteParts(order).includes("Entrega própria");
  return !order?.isPickup;
}

// O que sobra das notas depois de mostrar cliente, telefone e referência
const SHOWN_SEPARATELY = /^(Pedido iFood #|Cliente:|Tel:|Ref:|Entrega própria$|Entrega iFood$|Retirada no balcão$)/i;
export function getExtraNotes(order) {
  return noteParts(order).filter((part) => !SHOWN_SEPARATELY.test(part));
}

// Nome do item: o do iFood quando veio de lá, senão o do cardápio
export function getItemName(item) {
  const ifood = String(item?.notes || "").match(/(?:^|\|)\s*iFood:\s*([^|]+)/);
  return ifood?.[1].trim() || item?.product?.name || item?.productName || item?.name || "Item";
}

function addonsText(value) {
  if (!value) return "";
  if (Array.isArray(value)) {
    return value
      .map((entry) => (typeof entry === "string" ? entry : (entry?.name ?? entry?.label ?? "")))
      .filter(Boolean)
      .join(", ");
  }
  if (typeof value === "object") return Object.values(value).filter(Boolean).join(", ");
  return String(value);
}

// Detalhes de cada item: escolhas, complementos, adicionais, sem e observação
export function getItemDetails(item) {
  const { fields, complements, observation } = parseItemNotes(item?.notes);
  const lines = fields.map((field) => `${field.label}: ${field.value}`);
  if (complements.length) lines.push(`Complementos: ${complements.join(", ")}`);
  const addons = addonsText(item?.addons);
  if (addons) lines.push(`Adicionais: ${addons}`);
  if (item?.removedIngredients) lines.push(`Sem: ${addonsText(item.removedIngredients)}`);
  if (observation) lines.push(`Obs: ${observation}`);
  return lines;
}

export function money(value) {
  return Number(value ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function getSubtotal(order) {
  return (order?.items ?? []).reduce(
    (sum, item) => sum + Number(item.totalPrice ?? Number(item.unitPrice ?? 0) * Number(item.quantity ?? 1)),
    0,
  );
}

// ---------------------------------------------------------------------------
// Impressão do pedido para a entrega (bobina 80 mm). Usa a impressão do
// navegador: no computador do balcão, deixe a térmica como impressora padrão
// (no Chrome, o atalho com --kiosk-printing imprime sem abrir a janela).

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function paymentBlock(order) {
  if (isPaid(order)) {
    return `<p class="pay paid">PAGO - ${escapeHtml(paymentMethodLabel(order))}</p>`;
  }
  const charge = isIfoodOrder(order)
    ? noteParts(order).find((part) => part.startsWith("Cobrar na entrega"))
    : null;
  return `<p class="pay due">COBRAR NA ENTREGA: ${escapeHtml(money(order?.total))}</p>
    <p>${escapeHtml(charge ? charge.replace(/^Cobrar na entrega[^:]*:\s*/, "") : paymentMethodLabel(order))}</p>`;
}

export function buildDeliveryReceiptHtml(order, { logo = null } = {}) {
  const created = order?.createdAt ? new Date(order.createdAt) : new Date();
  const when = created.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const ifoodNumber = isIfoodOrder(order) ? getIfoodNumber(order) : "";
  const name = getCustomerName(order) || "Cliente";
  const phone = formatPhone(getCustomerPhone(order));
  const reference = getReference(order);
  const showAddress = isStoreDelivery(order) && order?.deliveryAddress;
  const deliveryFee = Number(order?.deliveryFee ?? 0);
  const subtotal = getSubtotal(order);

  const items = (order?.items ?? [])
    .map((item) => {
      const qty = Number(item.quantity ?? 1);
      const price = item.totalPrice ?? Number(item.unitPrice ?? 0) * qty;
      const details = getItemDetails(item)
        .map((line) => `<div class="detail">${escapeHtml(line)}</div>`)
        .join("");
      return `<div class="item"><div class="row"><b>${qty}x ${escapeHtml(getItemName(item))}</b><span>${escapeHtml(money(price))}</span></div>${details}</div>`;
    })
    .join("");

  const extras = getExtraNotes(order)
    .filter((part) => !part.startsWith("Cobrar na entrega") && part !== "Pago no iFood")
    .map((part) => `<p>${escapeHtml(part)}</p>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido ${escapeHtml(orderNumber(order))}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; }
  body { width: 72mm; margin: 0 auto; padding: 3mm 0 8mm; font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #000; }
  p { margin: 1px 0; }
  .center { text-align: center; }
  .brand { font-size: 22px; font-weight: 900; letter-spacing: 1px; }
  .logo { display: block; width: 40mm; margin: 0 auto 2mm; }
  .number { font-size: 34px; font-weight: 900; line-height: 1.1; }
  .kind { font-size: 15px; font-weight: 900; text-transform: uppercase; border: 2px solid #000; padding: 2px; margin: 4px 0; }
  .label { font-size: 10px; font-weight: 900; text-transform: uppercase; margin-top: 6px; }
  .big { font-size: 15px; font-weight: 900; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .row span { white-space: nowrap; }
  .item { margin-bottom: 4px; }
  .detail { padding-left: 10px; font-size: 11px; }
  .total { font-size: 16px; font-weight: 900; }
  .pay { font-size: 14px; font-weight: 900; }
  .due { border: 2px solid #000; padding: 2px; text-align: center; }
</style></head>
<body>
  <div class="center">
    ${logo ? `<img class="logo" src="${logo}" alt="Dubob">` : `<div class="brand">DUBOB</div>`}
    <div class="number">${escapeHtml(orderNumber(order))}</div>
    ${ifoodNumber ? `<p class="big">Pedido iFood</p>` : ""}
    <p>${escapeHtml(when)}</p>
    <div class="kind">${escapeHtml(getOrderKind(order))}</div>
  </div>

  <p class="label">Cliente</p>
  <p class="big">${escapeHtml(name)}</p>
  ${phone ? `<p>Tel: ${escapeHtml(phone)}</p>` : ""}

  ${
    showAddress
      ? `<p class="label">Endereço de entrega</p>
  <p class="big">${escapeHtml(order.deliveryAddress)}</p>
  ${reference ? `<p>Ref: ${escapeHtml(reference)}</p>` : ""}`
      : ""
  }
  <hr>
  <p class="label">Itens</p>
  ${items}
  <hr>
  <div class="row"><span>Subtotal</span><span>${escapeHtml(money(subtotal))}</span></div>
  ${deliveryFee > 0 ? `<div class="row"><span>Taxa de entrega</span><span>${escapeHtml(money(deliveryFee))}</span></div>` : ""}
  <div class="row total"><span>TOTAL</span><span>${escapeHtml(money(order?.total))}</span></div>
  <hr>
  <p class="label">Pagamento</p>
  ${paymentBlock(order)}
  ${extras ? `<hr><p class="label">Observações</p>${extras}` : ""}
  <hr>
  <p class="center">Obrigado pela preferência!</p>
  <p class="center">Documento sem valor fiscal</p>
</body></html>`;
}

// Logo do Dubob no papel. O PNG é branco sobre rosa: na térmica o rosa sairia
// cinza. Fica só a marca (o branco), em preto sobre fundo transparente.
const LOGO_URL = "/LogoDuBob.png";
const LOGO_WIDTH = 480;
const LOGO_TIMEOUT_MS = 4000;
let logoPromise = null;

const isLogoInk = (data, i) =>
  data[i + 3] > 128 && Math.min(data[i], data[i + 1], data[i + 2]) > 170;

function renderPrintLogo() {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error("logo não carregou"));
    image.onload = () => {
      const source = document.createElement("canvas");
      source.width = image.naturalWidth;
      source.height = image.naturalHeight;
      const ctx = source.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(0, 0, source.width, source.height);
      let minX = source.width;
      let minY = source.height;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < source.height; y += 1) {
        for (let x = 0; x < source.width; x += 1) {
          if (isLogoInk(data, (y * source.width + x) * 4)) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < 0) {
        reject(new Error("logo sem parte branca"));
        return;
      }
      const cropW = maxX - minX + 1;
      const cropH = maxY - minY + 1;
      const target = document.createElement("canvas");
      target.width = LOGO_WIDTH;
      target.height = Math.max(1, Math.round((cropH * LOGO_WIDTH) / cropW));
      const tctx = target.getContext("2d", { willReadFrequently: true });
      tctx.imageSmoothingQuality = "high";
      tctx.drawImage(source, minX, minY, cropW, cropH, 0, 0, target.width, target.height);
      const out = tctx.getImageData(0, 0, target.width, target.height);
      const px = out.data;
      for (let i = 0; i < px.length; i += 4) {
        const ink = isLogoInk(px, i);
        px[i] = 0;
        px[i + 1] = 0;
        px[i + 2] = 0;
        px[i + 3] = ink ? 255 : 0;
      }
      tctx.putImageData(out, 0, 0);
      resolve(target.toDataURL("image/png"));
    };
    image.src = LOGO_URL;
  });
}

// Logo pronta para o cupom (ou null: o cupom sai com "DUBOB" escrito)
export function loadPrintLogo() {
  if (typeof document === "undefined") return Promise.resolve(null);
  if (!logoPromise) {
    logoPromise = renderPrintLogo().catch((error) => {
      console.warn("Logo do cupom indisponível:", error?.message);
      logoPromise = null;
      return null;
    });
  }
  const timeout = new Promise((resolve) => window.setTimeout(() => resolve(null), LOGO_TIMEOUT_MS));
  return Promise.race([logoPromise, timeout]);
}

// Imprime por um iframe escondido (não troca de tela nem abre aba)
export async function printDeliveryReceipt(order) {
  if (typeof document === "undefined") return;
  const logo = await loadPrintLogo();
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(buildDeliveryReceiptHtml(order, { logo }));
  doc.close();
  window.setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 60_000);
    }
  }, 300);
}

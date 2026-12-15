// Impressão do comprovante no totem (impressora térmica PM801, ESC/POS).
// Bobina de 80 mm com 72 mm impressos = 576 pontos; fonte padrão 12x24 =
// 48 colunas. A página de código padrão da impressora já é WPC1252 (Latin I),
// então o texto vai em CP1252 e os acentos saem certos sem trocar nada nela.
//
// Quem imprime, em ordem de preferência:
//  1. Fully Kiosk Browser (Android) + app RawBT: o site chama
//     fully.startIntent com o cupom em base64 e o RawBT manda para a USB.
//     No Fully: Advanced Web Settings > Enable JavaScript Interface (PLUS).
//  2. App Android próprio do totem (window.DubobPrinter, ver
//     dubobTotemApp/.../TotemPrinter.java).
// No navegador comum nada acontece.
import { orderNumber } from "./orderNumber.js";
import { parseItemNotes } from "./itemNotes.js";

const COLUMNS = 48;
const PRINTED_KEY = "pc_totem_printed_orders";
const PRINT_TIMEOUT_MS = 40000;

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

// Caracteres do CP1252 fora do Latin-1 (0x80–0x9F).
const CP1252_EXTRA = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87,
  "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91,
  "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98,
  "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

function encodeCp1252(text) {
  const bytes = [];
  // O "R$ 10,00" do toLocaleString usa espaço especial; vira espaço comum.
  const clean = String(text ?? "").replace(/[\u00a0\u202f]/g, " ").normalize("NFC");
  for (const char of clean) {
    const code = char.codePointAt(0);
    if (code === 0x0a || (code >= 0x20 && code < 0x7f) || (code >= 0xa0 && code <= 0xff)) {
      bytes.push(code);
    } else if (CP1252_EXTRA[char]) {
      bytes.push(CP1252_EXTRA[char]);
    } else if (char === "\t") {
      bytes.push(0x20);
    } else if (code > 0xff) {
      // Emoji e afins: a impressora não tem; tira o acento se for letra composta.
      const plain = char.normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (plain.length === 1 && plain.codePointAt(0) < 0x7f) bytes.push(plain.codePointAt(0));
    }
  }
  return bytes;
}

function money(value) {
  return Number(value ?? 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

// Quebra o texto em linhas de até `width` colunas, sem cortar palavras.
function wrap(text, width, indent = "") {
  const words = String(text ?? "").replace(/\s+/g, " ").trim().split(" ");
  const lines = [];
  let line = indent;
  for (const word of words) {
    if (!word) continue;
    const candidate = line.trim() ? `${line} ${word}` : `${indent}${word}`;
    if (candidate.length <= width) {
      line = candidate;
    } else {
      if (line.trim()) lines.push(line);
      line = `${indent}${word}`;
      while (line.length > width) {
        lines.push(line.slice(0, width));
        line = indent + line.slice(width);
      }
    }
  }
  if (line.trim()) lines.push(line);
  return lines;
}

// "2x Açaí 500 ml ........ R$ 30,00" com o preço alinhado à direita.
function leftRight(left, right, width = COLUMNS) {
  const room = width - right.length - 1;
  const leftLines = wrap(left, room);
  if (!leftLines.length) leftLines.push("");
  const last = leftLines.pop();
  return [...leftLines, `${last.padEnd(room)} ${right}`];
}

function paymentLabel(order, isCash) {
  if (order?.offline) return "PAGAR NO CAIXA";
  if (isCash) return "PAGAR EM DINHEIRO NO CAIXA";
  const method = String(order?.paymentMethod ?? "").toUpperCase();
  if (method.includes("PIX")) return "Pix - PAGO";
  if (method.includes("DEBIT") || method.includes("DEBITO")) return "Cartão de débito - PAGO";
  if (method.includes("CREDIT") || method.includes("CREDITO")) return "Cartão de crédito - PAGO";
  return "Cartão na maquininha - PAGO";
}

// Monta o cupom. "escpos": bytes com comandos da impressora (negrito, letra
// grande, corte). "text": o mesmo cupom em texto puro, centralizado com espaços
// (para o RawBT grátis, que não aceita comandos de impressora vindos do site).
function renderReceipt(order, { customerName, totemName, isCash = false, logo = null } = {}, mode) {
  const textMode = mode === "text";
  const out = [];
  let centered = false;
  const raw = (...bytes) => {
    if (textMode) {
      bytes.forEach((byte) => byte === LF && out.push("\n"));
    } else {
      out.push(...bytes);
    }
  };
  const text = (value) => {
    if (textMode) {
      const content = String(value ?? "");
      const pad = centered ? Math.max(0, Math.floor((COLUMNS - content.length) / 2)) : 0;
      out.push(" ".repeat(pad) + content);
    } else {
      out.push(...encodeCp1252(value));
    }
  };
  const line = (value = "") => {
    text(value);
    raw(LF);
  };
  const align = (alignMode) => {
    centered = alignMode === 1;
    raw(ESC, 0x61, alignMode); // 0 esquerda, 1 centro
  };
  const bold = (on) => raw(ESC, 0x45, on ? 1 : 0);
  const size = (w, h) => raw(GS, 0x21, ((w - 1) << 4) | (h - 1));
  const divider = () => line("-".repeat(COLUMNS));

  raw(ESC, 0x40); // reinicia a impressora

  align(1);
  if (logo && !textMode) {
    raw(...logo);
    raw(LF);
  } else {
    bold(true);
    size(2, 2);
    line("DUBOB");
    size(1, 1);
    bold(false);
  }
  if (order?.offline) {
    bold(true);
    line("*** SEM INTERNET ***");
    bold(false);
  }
  line(order?.offline || isCash ? "Pedido - pagar no caixa" : "Comprovante do pedido");
  raw(LF);

  line("SENHA");
  bold(true);
  size(4, 4);
  line(orderNumber(order));
  size(1, 1);
  bold(false);
  if (customerName) {
    bold(true);
    size(2, 1);
    wrap(customerName, COLUMNS / 2).forEach(line);
    size(1, 1);
    bold(false);
  }
  raw(LF);

  align(0);
  const createdAt = order?.createdAt ? new Date(order.createdAt) : new Date();
  line(
    createdAt.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
  if (totemName) line(totemName);
  divider();

  for (const item of order?.items ?? []) {
    const quantity = Number(item.quantity ?? 1);
    const name = item.product?.name || item.productName || item.name || "Item";
    const price = item.totalPrice ?? Number(item.unitPrice ?? 0) * quantity;
    bold(true);
    leftRight(`${quantity}x ${name}`, money(price)).forEach(line);
    bold(false);
    const { fields, complements, observation } = parseItemNotes(item.notes);
    fields.forEach((field) => wrap(`${field.label}: ${field.value}`, COLUMNS, "   ").forEach(line));
    if (complements.length) {
      wrap(`Complementos: ${complements.join(", ")}`, COLUMNS, "   ").forEach(line);
    }
    if (item.removedIngredients) {
      wrap(`Sem: ${item.removedIngredients}`, COLUMNS, "   ").forEach(line);
    }
    if (observation) wrap(`Obs: ${observation}`, COLUMNS, "   ").forEach(line);
  }

  divider();
  bold(true);
  size(1, 2);
  leftRight("TOTAL", money(order?.total)).forEach(line);
  size(1, 1);
  bold(false);
  line(paymentLabel(order, isCash));
  divider();

  align(1);
  if (order?.offline) {
    bold(true);
    wrap("Estamos sem internet. Leve este papel ao caixa para pagar.", COLUMNS).forEach(line);
    bold(false);
  } else if (isCash) {
    wrap("Leve este papel ao caixa e pague para o pedido ir para a cozinha.", COLUMNS).forEach(line);
  } else {
    wrap("Aguarde sua senha ser chamada. Obrigado pela preferência!", COLUMNS).forEach(line);
  }
  line("Documento sem valor fiscal");

  if (textMode) {
    raw(LF, LF, LF, LF); // espaço para passar da lâmina
    return out.join("");
  }
  raw(ESC, 0x64, 4); // avança 4 linhas para passar da lâmina
  raw(GS, 0x56, 0x42, 0x00); // corte parcial

  return Uint8Array.from(out);
}

export function buildTotemReceipt(order, options = {}) {
  return renderReceipt(order, options, "escpos");
}

export function buildTotemReceiptText(order, options = {}) {
  return renderReceipt(order, options, "text");
}

// Logo do Dubob no topo do cupom. O PNG é branco sobre rosa: na térmica, o
// branco vira tinta preta e o rosa vira papel. Recorta o que é branco, reduz
// para LOGO_WIDTH_DOTS pontos e monta o comando de imagem GS v 0.
const LOGO_URL = "/LogoDuBob.png";
const LOGO_WIDTH_DOTS = 320; // ~40 mm dos 72 mm
const LOGO_TIMEOUT_MS = 4000;
let logoPromise = null;

const isLogoInk = (data, index) =>
  data[index + 3] > 128 &&
  Math.min(data[index], data[index + 1], data[index + 2]) > 170;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("logo não carregou"));
    image.src = url;
  });
}

async function renderLogo() {
  const image = await loadImage(LOGO_URL);
  const source = document.createElement("canvas");
  source.width = image.naturalWidth;
  source.height = image.naturalHeight;
  const sourceCtx = source.getContext("2d", { willReadFrequently: true });
  sourceCtx.drawImage(image, 0, 0);
  const { data } = sourceCtx.getImageData(0, 0, source.width, source.height);

  // Caixa só com a parte branca (a marca), sem o fundo rosa em volta.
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
  if (maxX < 0) throw new Error("logo sem parte branca");

  const cropWidth = maxX - minX + 1;
  const cropHeight = maxY - minY + 1;
  const width = LOGO_WIDTH_DOTS;
  const height = Math.max(1, Math.round((cropHeight * width) / cropWidth));
  const target = document.createElement("canvas");
  target.width = width;
  target.height = height;
  const targetCtx = target.getContext("2d", { willReadFrequently: true });
  targetCtx.imageSmoothingQuality = "high";
  targetCtx.drawImage(source, minX, minY, cropWidth, cropHeight, 0, 0, width, height);
  const pixels = targetCtx.getImageData(0, 0, width, height).data;

  const bytesPerRow = Math.ceil(width / 8);
  const raster = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (isLogoInk(pixels, (y * width + x) * 4)) {
        raster[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return { width, height, bytesPerRow, raster };
}

// Bytes ESC/POS da logo (ou null se não deu para montar: o cupom sai sem ela).
export function loadReceiptLogo() {
  if (typeof document === "undefined") return Promise.resolve(null);
  if (!logoPromise) {
    logoPromise = renderLogo()
      .then(({ height, bytesPerRow, raster }) =>
        Uint8Array.from([
          GS, 0x76, 0x30, 0x00,
          bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
          height & 0xff, (height >> 8) & 0xff,
          ...raster,
        ]),
      )
      .catch((error) => {
        console.warn("Logo do cupom indisponível:", error?.message);
        logoPromise = null; // tenta de novo no próximo cupom
        return null;
      });
  }
  const timeout = new Promise((resolve) => window.setTimeout(() => resolve(null), LOGO_TIMEOUT_MS));
  return Promise.race([logoPromise, timeout]);
}

// Para a página de teste mostrar como a logo vai sair no papel.
export async function receiptLogoPreview() {
  const { width, height, bytesPerRow, raster } = await renderLogo();
  return { width, height, isInk: (x, y) => Boolean(raster[y * bytesPerRow + (x >> 3)] & (0x80 >> (x & 7))) };
}

export function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export const RAWBT_PACKAGE = "ru.a402d.rawbtprinter";

function hasFullyRawBt() {
  return typeof window !== "undefined" && typeof window.fully?.startIntent === "function";
}

function hasDubobApp() {
  return typeof window !== "undefined" && typeof window.DubobPrinter?.print === "function";
}

export function hasTotemPrinter() {
  return hasFullyRawBt() || hasDubobApp();
}

// O RawBT não devolve se imprimiu; se o Fully aceitou o pedido, conta como ok.
function printWithRawBt(base64) {
  const url = `intent:base64,${base64}#Intent;scheme=rawbt;package=${RAWBT_PACKAGE};end;`;
  window.fully.startIntent(url);
  // O RawBT pode vir para a frente: traz o totem de volta logo depois.
  window.setTimeout(() => {
    try {
      window.fully.bringToForeground?.();
    } catch {
      // sem a função nesta versão do Fully: segue
    }
  }, 1500);
}

function printedOrders() {
  try {
    const list = JSON.parse(localStorage.getItem(PRINTED_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function markPrinted(orderId) {
  try {
    const list = printedOrders().filter((id) => id !== orderId);
    list.push(orderId);
    localStorage.setItem(PRINTED_KEY, JSON.stringify(list.slice(-50)));
  } catch {
    // sem storage: só não evita a reimpressão se a página recarregar
  }
}

export function wasPrinted(orderId) {
  return printedOrders().includes(orderId);
}

// Manda o comprovante para a impressora. Resolve { ok, error }; nunca rejeita.
export async function printTotemReceipt(order, options = {}) {
  if (!hasTotemPrinter()) {
    return { ok: false, error: "sem impressora neste aparelho" };
  }
  // Marca antes de esperar a logo: a tela não manda o mesmo pedido duas vezes.
  if (order?.id) markPrinted(order.id);
  const logo = options.logo === undefined ? await loadReceiptLogo() : options.logo;
  return sendReceipt(order, { ...options, logo });
}

function sendReceipt(order, options) {
  if (!hasDubobApp()) {
    try {
      const bytes = buildTotemReceipt(order, options);
      printWithRawBt(toBase64(bytes));
      return Promise.resolve({ ok: true, error: null });
    } catch (error) {
      return Promise.resolve({
        ok: false,
        error: error?.message || "não foi possível chamar o RawBT",
      });
    }
  }
  const jobId = `job${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve) => {
    let timer;
    const onResult = (event) => {
      if (event.detail?.jobId !== jobId) return;
      window.removeEventListener("dubob-print-result", onResult);
      window.clearTimeout(timer);
      resolve({ ok: Boolean(event.detail.ok), error: event.detail.error ?? null });
    };
    timer = window.setTimeout(() => {
      window.removeEventListener("dubob-print-result", onResult);
      resolve({ ok: false, error: "a impressora não respondeu" });
    }, PRINT_TIMEOUT_MS);
    window.addEventListener("dubob-print-result", onResult);
    try {
      const bytes = buildTotemReceipt(order, options);
      window.DubobPrinter.print(toBase64(bytes), jobId);
    } catch (error) {
      window.removeEventListener("dubob-print-result", onResult);
      window.clearTimeout(timer);
      resolve({ ok: false, error: error?.message || "erro ao montar o comprovante" });
    }
  });
}

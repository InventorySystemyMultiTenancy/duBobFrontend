import { api } from "./api.js";

// Totem sem internet: o pedido é impresso, o cliente paga no caixa com o
// papel e o pedido fica guardado aqui até a conexão voltar. Aí o totem manda
// sozinho para o sistema (POST /totem/offline-orders).

const QUEUE_KEY = "dubob_totem_offline_queue";
const FAILED_KEY = "dubob_totem_offline_failed";
const SEQ_KEY = "dubob_totem_offline_seq";
export const OFFLINE_TOKEN = "offline";
// Pedido do totem não pode ficar esperando a rede travada: passou disso,
// trata como sem internet.
export const TOTEM_ORDER_TIMEOUT_MS = 15000;
const SYNC_INTERVAL_MS = 30000;
// Acabou de falhar por falta de internet: espera menos nas próximas
// tentativas para o cliente não ficar parado olhando a tela.
const RECENT_FAIL_MS = 2 * 60 * 1000;
const QUICK_TIMEOUT_MS = 4000;
let lastNetworkFailAt = 0;

export function totemTimeout(normalMs = TOTEM_ORDER_TIMEOUT_MS) {
  return Date.now() - lastNetworkFailAt < RECENT_FAIL_MS ? QUICK_TIMEOUT_MS : normalMs;
}

// Para usar no começo de uma chamada: sem rede nenhuma, nem tenta.
export function assertOnline() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("Sem internet");
  }
}

function readList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeList(key, list) {
  localStorage.setItem(key, JSON.stringify(list));
}

export function getOfflineQueue() {
  return readList(QUEUE_KEY);
}

// Sem resposta do servidor (sem internet, DNS, tempo esgotado). Erro com
// resposta (422, 500...) não é falta de internet.
export function isNetworkError(error) {
  const offline =
    (typeof navigator !== "undefined" && navigator.onLine === false) ||
    (Boolean(error) && !error.response);
  if (offline) lastNetworkFailAt = Date.now();
  return offline;
}

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

// Senha do pedido sem internet: S-01, S-02... (totem 2 em diante: S2-01),
// recomeça todo dia. Não usa os números normais para não repetir senha.
function nextOfflineNumber(totemSlug) {
  let seq = { day: "", n: 0 };
  try {
    seq = JSON.parse(localStorage.getItem(SEQ_KEY) ?? "null") ?? seq;
  } catch {
    // começa do zero
  }
  const day = todayKey();
  const n = seq.day === day ? Number(seq.n || 0) + 1 : 1;
  localStorage.setItem(SEQ_KEY, JSON.stringify({ day, n }));
  const totemNumber = Number.parseInt(String(totemSlug ?? "").replace(/^totem/i, ""), 10);
  const prefix = totemNumber > 1 ? `S${totemNumber}` : "S";
  return `${prefix}-${String(n).padStart(2, "0")}`;
}

function newOfflineId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// Guarda o pedido e devolve o que o comprovante e a tela final precisam.
// apiItems: itens no formato do POST /orders; receiptItems: nome e preço
// para imprimir sem o servidor.
export function saveOfflineOrder({ totemSlug, customerName, apiItems, receiptItems, total }) {
  const order = {
    offlineId: newOfflineId(),
    totemSlug: String(totemSlug || "totem1").toLowerCase(),
    number: nextOfflineNumber(totemSlug),
    createdAt: new Date().toISOString(),
    customerName: String(customerName ?? "").trim(),
    items: apiItems,
  };
  writeList(QUEUE_KEY, [...getOfflineQueue(), order]);
  window.dispatchEvent(new Event("pc_totem_offline_queue"));

  return {
    id: `offline-${order.offlineId}`,
    offline: true,
    number: order.number,
    externalPayload: { offline: { number: order.number } },
    createdAt: order.createdAt,
    total,
    items: receiptItems,
  };
}

let syncing = null;

// Manda os pedidos guardados, um por vez, na ordem em que foram feitos.
// Sem internet: para e tenta de novo depois. Recusado pelo servidor (dados
// inválidos): sai da fila e fica guardado à parte para não travar os outros.
export function syncOfflineOrders() {
  if (syncing) return syncing;
  syncing = (async () => {
    let sent = 0;
    for (;;) {
      const [order] = getOfflineQueue();
      if (!order) break;
      try {
        await api.post("/totem/offline-orders", order, { timeout: TOTEM_ORDER_TIMEOUT_MS });
        sent += 1;
        lastNetworkFailAt = 0;
      } catch (error) {
        const status = error?.response?.status;
        // 404: servidor ainda sem esta rota (publicando); tenta depois.
        if (!status || status >= 500 || status === 429 || status === 404) break;
        console.warn("Pedido sem internet recusado pelo servidor:", status, error.response?.data);
        writeList(FAILED_KEY, [...readList(FAILED_KEY), { ...order, status }]);
      }
      // Tira da fila só o que foi tratado (pode ter entrado outro pedido).
      writeList(
        QUEUE_KEY,
        getOfflineQueue().filter((entry) => entry.offlineId !== order.offlineId),
      );
    }
    return sent;
  })().finally(() => {
    syncing = null;
    window.dispatchEvent(new Event("pc_totem_offline_queue"));
  });
  return syncing;
}

// Liga o envio automático: a cada 30 s e quando o aparelho avisa que voltou
// a internet. Devolve a função que desliga.
export function startOfflineSync() {
  const run = () => {
    if (getOfflineQueue().length) syncOfflineOrders().catch(() => {});
  };
  run();
  const intervalId = window.setInterval(run, SYNC_INTERVAL_MS);
  window.addEventListener("online", run);
  return () => {
    window.clearInterval(intervalId);
    window.removeEventListener("online", run);
  };
}

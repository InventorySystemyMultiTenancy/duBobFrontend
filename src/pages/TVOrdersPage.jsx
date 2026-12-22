import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.js";
import { getCustomerName, isCounterOrder, isIfoodOrder } from "../lib/orderCustomer.js";
import { orderNumber } from "../lib/orderNumber.js";
import {
  ConnectionLostBanner,
  FullscreenButton,
  LiveStatusPill,
} from "../components/LiveStatus.jsx";
import { useLiveState } from "../lib/useLiveState.js";
import { useRealtimeStatus } from "../lib/realtimeStatus.js";
import { useKioskScreen } from "../lib/useKioskScreen.js";
import { playReadyChime, unlockReadyChime } from "../lib/readyChime.js";
import { speakText } from "../lib/totemVoice.js";

// Retirada (totem/balcão) pronta pula o PRONTO e fica em SAIU_PARA_ENTREGA
// esperando o cliente: na TV ela também aparece como pronta.
function isTotemOrder(order) {
  return (
    order?.paymentMethod === "MAQUININHA_TOTEM" ||
    String(order?.notes || "").includes("Pedido feito no Totem")
  );
}

// Pedido da loja (totem, balcão, mesa, comanda) entra na cozinha como
// "Recebido", mas a cozinha já mostra em "Preparando". A TV segue a mesma
// regra: aparece em "Preparando" assim que chega na cozinha. Pagamento
// pendente (ainda no caixa) não entra, igual à cozinha.
function isReceivedInKitchen(order) {
  if (order.status !== "RECEBIDO") return false;
  const isLocal =
    Boolean(order.mesaId || order.comandaId) ||
    isTotemOrder(order) ||
    isCounterOrder(order);
  if (!isLocal) return false;
  const awaitingPayment =
    order.paymentStatus === "PENDENTE" &&
    !order.mesaId &&
    !order.comandaId &&
    order.paymentMethod !== "PAGAR_DEPOIS" &&
    !order.externalPayload?.aceite;
  return !awaitingPayment;
}

// Na TV só entram totem e retirada (site, balcão ou iFood). Entrega, mesa e
// comanda não aparecem. No iFood, isPickup também vale para "o entregador do
// iFood busca aqui", então só conta quando o cliente é quem retira.
function isTvOrder(order) {
  if (order.mesaId || order.comandaId) return false;
  if (isIfoodOrder(order)) return String(order.notes ?? "").includes("Retirada no balcão");
  return isTotemOrder(order) || isCounterOrder(order) || Boolean(order.isPickup);
}

function getTvStatus(order) {
  if (!isTvOrder(order)) return null;
  if (order.status === "PREPARANDO") return "PREPARANDO";
  if (isReceivedInKitchen(order)) return "PREPARANDO";
  if (order.status === "PRONTO") return "PRONTO";
  if (order.status === "SAIU_PARA_ENTREGA" && order.isPickup) return "PRONTO";
  return null;
}

const READY_VISIBLE_MS = 3 * 60 * 1000;

// Mais que isso não cabe nem em TV grande; o resto fica para a próxima atualização
const MAX_TILES = 40;

const STATUS_CONFIG = {
  PREPARANDO: {
    title: "Pedido em Preparo",
    subtitle: "Seu pedido está em preparo",
    panel: "border-secondary/50 bg-white",
    text: "text-primary",
  },
  PRONTO: {
    title: "Pedido Pronto",
    subtitle: "Pode retirar no balcão",
    panel: "border-secondary/35 bg-white",
    text: "text-secondary",
  },
};

function getOrderCode(order) {
  if (order.mesa?.number) return `MESA ${order.mesa.number}`;
  if (order.comanda?.number) return `COMANDA ${order.comanda.number}`;
  const customerName = getCustomerName(order);
  if (customerName) return customerName;
  return `PEDIDO ${orderNumber(order)}`;
}

function getOrderDetail(order) {
  if (isCounterOrder(order)) return "Balcão";
  if (order.isPickup) return "Cliente";
  if (order.mesaId) return "Mesa";
  if (order.comandaId) return "Comanda";
  return "Entrega";
}

// O que a TV fala quando o pedido fica pronto: "Pedido número 18, João"
function spokenReady(order) {
  if (order.mesa?.number) return `Mesa ${order.mesa.number}`;
  if (order.comanda?.number) return `Comanda ${order.comanda.number}`;
  const number = orderNumber(order).replace(/^#/, "");
  const name = getCustomerName(order);
  return `Pedido número ${number}${name ? `, ${name}` : ""}`;
}

function OrderTile({ order }) {
  const config = STATUS_CONFIG[getTvStatus(order)] ?? STATUS_CONFIG.PREPARANDO;

  return (
    <article
      className={`flex flex-col justify-center rounded-3xl border px-6 py-5 shadow-card ${config.panel}`}
    >
      {/* O status já está no título da coluna: o nome usa a largura toda */}
      <p className="text-sm font-black uppercase tracking-[0.22em] text-smoke">
        {getOrderDetail(order)}
      </p>
      <h2
        className={`mt-2 break-words font-display text-4xl font-black leading-none ${config.text}`}
      >
        {getOrderCode(order)}
      </h2>
    </article>
  );
}

function StatusColumn({ status, orders }) {
  const config = STATUS_CONFIG[status];

  return (
    <section className="flex min-h-0 flex-col">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl font-bold leading-none text-white sm:text-5xl">
            {config.title}
          </h2>
          <p className="mt-2 text-lg font-semibold text-white/70">
            {config.subtitle}
          </p>
        </div>
        <span className="rounded-full bg-gold px-5 py-1.5 font-display text-2xl font-bold text-primary shadow-lg sm:px-6 sm:py-2 sm:text-4xl">
          {orders.length}
        </span>
      </div>

      {/* TV larga: cada status vira várias colunas de pedidos */}
      <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] content-start gap-4 overflow-hidden">
        {orders.length ? (
          orders.slice(0, MAX_TILES).map((order) => (
            <OrderTile key={order.id} order={order} />
          ))
        ) : (
          <div className="col-span-full flex min-h-36 items-center justify-center rounded-3xl border-2 border-dashed border-white/20 text-xl font-semibold text-white/60">
            Nenhum pedido agora
          </div>
        )}
      </div>
    </section>
  );
}

// Preparando e Pronto ficam sempre lado a lado (grid-cols-2 sem breakpoint):
// navegador de TV costuma informar largura menor que 1024 px.
export default function TVOrdersPage() {
  const kiosk = useKioskScreen();
  const realtimeStatus = useRealtimeStatus();
  const {
    data: orders = [],
    isLoading,
    isLoadingError: isError,
    isRefetchError,
    dataUpdatedAt,
  } = useQuery({
    queryKey: ["tv-orders"],
    queryFn: async () => {
      const response = await api.get("/orders");
      return response.data?.data ?? [];
    },
    // Com tempo real a TV muda na hora; a busca é só a garantia.
    refetchInterval: realtimeStatus === "connected" ? 15_000 : 5_000,
    refetchIntervalInBackground: true,
  });
  // Uma busca que falhou não apaga a TV: os pedidos ficam e a faixa avisa.
  const live = useLiveState({
    dataUpdatedAt,
    fetchFailed: isError || isRefetchError,
  });

  // "Pronto" some da TV 3 minutos depois de ficar pronto
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const visibleOrders = useMemo(
    () =>
      orders
        .filter((order) => {
          const tvStatus = getTvStatus(order);
          if (!tvStatus) return false;
          if (tvStatus !== "PRONTO") return true;
          const readyAt = new Date(order.updatedAt ?? order.createdAt).getTime();
          return now - readyAt < READY_VISIBLE_MS;
        })
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)),
    [now, orders],
  );

  // Pedido que acabou de ficar pronto: toca o som e fala o número.
  // Na primeira carga só anota os que já estavam prontos (sem barulho).
  const announcedRef = useRef(null);
  useEffect(() => {
    if (isLoading) return;
    const readyNow = visibleOrders.filter((order) => getTvStatus(order) === "PRONTO");
    if (announcedRef.current === null) {
      announcedRef.current = new Set(readyNow.map((order) => order.id));
      return;
    }
    const fresh = readyNow.filter((order) => !announcedRef.current.has(order.id));
    if (!fresh.length) return;
    fresh.forEach((order) => announcedRef.current.add(order.id));
    const text = `${fresh.map(spokenReady).join(". ")}. ${
      fresh.length > 1 ? "Estão prontos" : "Está pronto"
    }. Pode retirar no balcão.`;
    const delay = playReadyChime();
    window.setTimeout(() => speakText(text), delay);
  }, [isLoading, visibleOrders]);

  // O navegador só libera o som depois de um toque/tecla na tela
  useEffect(() => {
    const unlock = () => unlockReadyChime();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const preparing = visibleOrders.filter(
    (order) => getTvStatus(order) === "PREPARANDO",
  );
  const ready = visibleOrders.filter(
    (order) => getTvStatus(order) === "PRONTO",
  );

  return (
    <main className="relative min-h-screen overflow-hidden bg-primary text-white">
      <ConnectionLostBanner live={live} />
      <div className="relative px-4 py-5 sm:px-8 sm:py-7">
      <div
        className="pointer-events-none absolute -left-32 -top-32 h-[30rem] w-[30rem] rounded-full bg-secondary/35 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-40 right-0 h-[30rem] w-[30rem] rounded-full bg-accent-dark/20 blur-3xl"
        aria-hidden="true"
      />
      <header className="relative mb-6 flex items-center gap-3 sm:gap-5">
        <img
          src="/LogoDuBob.png"
          alt="Dubob"
          className="h-12 w-12 rounded-2xl object-contain shadow-xl sm:h-16 sm:w-16"
        />
        <p className="text-sm font-black uppercase tracking-[0.32em] text-gold sm:text-2xl">
          Acompanhe seu pedido
        </p>
        <div className="ml-auto flex items-center gap-3">
          <LiveStatusPill live={live} size="lg" />
          {/* Some em tela cheia para não aparecer no telão */}
          {!kiosk.isFullscreen ? <FullscreenButton kiosk={kiosk} /> : null}
        </div>
      </header>

      {isLoading ? (
        <div className="rounded-3xl shadow-card ring-1 ring-primary/5 bg-white p-8 text-2xl font-semibold text-smoke">
          Carregando pedidos...
        </div>
      ) : isError ? (
        <div className="rounded-3xl border border-secondary/30 bg-white p-8 text-2xl font-semibold text-secondary shadow-card">
          Não foi possível carregar os pedidos.
        </div>
      ) : (
        <div className="relative grid h-[calc(100vh-150px)] min-h-0 grid-cols-2 gap-4 sm:gap-7">
          <StatusColumn status="PREPARANDO" orders={preparing} />
          <StatusColumn status="PRONTO" orders={ready} />
        </div>
      )}
      </div>

      {!kiosk.isFullscreen && kiosk.supported ? (
        <p className="pointer-events-none fixed inset-x-0 bottom-3 text-center text-sm font-semibold text-white/60">
          Toque na tela ou aperte qualquer tecla do controle para tela cheia
        </p>
      ) : null}
    </main>
  );
}

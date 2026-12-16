import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cloudinaryImage } from "../lib/cloudinaryImage.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import toast from "react-hot-toast";
import { api } from "../lib/api.js";
import {
  getDesktopNotificationsEnabled,
  requestDesktopNotificationPermission,
  setDesktopNotificationsEnabled,
  supportsDesktopNotifications,
} from "../lib/desktopNotifications.js";
import { compareOrdersByUrgency, getOrderEta } from "../lib/orderEta.js";
import { playKitchenAlertTone } from "../lib/playKitchenAlertTone.js";
import {
  clearStaffUnreadCount,
  getStaffUnreadCount,
  subscribeToStaffUnreadCount,
} from "../lib/staffAlertsStore.js";
import {
  clearWaiterCalls,
  dismissWaiterCall,
  getWaiterCalls,
  subscribeToWaiterCalls,
} from "../lib/waiterCallsStore.js";
import { useTranslation } from "../context/I18nContext.jsx";
import { parseItemNotes } from "../lib/itemNotes.js";
import { getCustomerName, isCounterOrder, isIfoodOrder } from "../lib/orderCustomer.js";
import IfoodOrderPanel from "../components/IfoodOrderPanel.jsx";
import StoreCancelPanel from "../components/StoreCancelPanel.jsx";
import { isAwaitingAcceptance } from "../lib/deliveryPanel.js";
import { getRoleHome } from "../lib/roleHome.js";
import {
  ConnectionLostBanner,
  FullscreenButton,
  LiveStatusPill,
} from "../components/LiveStatus.jsx";
import { useLiveState } from "../lib/useLiveState.js";
import { useRealtimeStatus } from "../lib/realtimeStatus.js";
import { useKioskScreen } from "../lib/useKioskScreen.js";
import { orderNumber } from "../lib/orderNumber.js";
import {
  EXTERNAL_MOTOBOY_ID,
  isExternalMotoboy,
} from "../lib/externalMotoboy.js";

const SOUND_STORAGE_KEY = "pc_kitchen_sound_enabled";
const COMPACT_STORAGE_KEY = "pc_kitchen_compact";
const NEW_ORDER_HIGHLIGHT_MS = 20000;

const COLUMNS = [
  {
    key: "RECEBIDO",
    label: "Recebido",
    next: "PREPARANDO",
    color: "border-blue-500/40 bg-blue-500/10",
  },
  {
    key: "PREPARANDO",
    label: "Preparando",
    next: "PRONTO",
    color: "border-yellow-500/40 bg-yellow-500/10",
  },
  {
    key: "PRONTO",
    label: "Pronto",
    next: "SAIU_PARA_ENTREGA",
    color: "border-ember/40 bg-ember/10",
  },
  {
    key: "SAIU_PARA_ENTREGA",
    label: "Saiu p/ Entrega",
    next: "ENTREGUE",
    color: "border-green-500/40 bg-green-500/10",
  },
  {
    key: "RETIRADA_PRONTA",
    label: "Retirada no Local",
    virtual: true,
    color: "border-purple-500/40 bg-purple-500/10",
  },
  {
    key: "LEVAR_PARA_MESA",
    label: "Levar para a Mesa",
    virtual: true,
    color: "border-amber-600/40 bg-amber-600/10",
  },
];

const COLUMN_DOT = {
  RECEBIDO: "bg-blue-500",
  PREPARANDO: "bg-yellow-400",
  PRONTO: "bg-secondary",
  SAIU_PARA_ENTREGA: "bg-emerald-500",
  RETIRADA_PRONTA: "bg-purple-500",
  LEVAR_PARA_MESA: "bg-orange-500",
};

const scrollToColumn = (key) =>
  document
    .getElementById(`kitchen-col-${key}`)
    ?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });

// Real order statuses (for drag/advance logic)
const STAGES = COLUMNS.filter((c) => !c.virtual);

const NEXT_LABEL = {
  RECEBIDO: "Iniciar Preparo",
  PREPARANDO: "Marcar Pronto",
  PRONTO: "Saiu para Entrega",
  SAIU_PARA_ENTREGA: "Marcar Entregue",
};

function getNextStageKey(status, order) {
  if ((order?.mesaId || order?.isPickup) && status === "PREPARANDO") {
    return "SAIU_PARA_ENTREGA";
  }

  return STAGES.find((stage) => stage.key === status)?.next ?? null;
}

function getNextColumnKey(status, order) {
  if (order?.mesaId && status === "PREPARANDO") {
    return "LEVAR_PARA_MESA";
  }

  if (order?.isPickup && status === "PREPARANDO") {
    return "RETIRADA_PRONTA";
  }

  return getNextStageKey(status, order);
}

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

const formatDayMonth = (value) =>
  new Date(value).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

// Pedido de outro dia mostra a data junto, senão "17:40" parece de hoje
const formatOrderTime = (iso, now) =>
  formatDayMonth(iso) === formatDayMonth(now)
    ? formatTime(iso)
    : `${formatDayMonth(iso)} ${formatTime(iso)}`;

function formatElapsed(minutes) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const rest = minutes % 60;
    return rest ? `${Math.floor(minutes / 60)}h ${rest}min` : `${minutes / 60}h`;
  }
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "1 dia" : `${days} dias`;
}

function getTotemLabel(order) {
  const match = String(order?.notes || "").match(/Totem\s*(\d+)/i);
  return match ? `Totem ${match[1]}` : "Totem";
}

function getKitchenOrderTitle(order, t) {
  if (order.mesa) {
    return order.mesa.name ?? `Mesa ${order.mesa.number ?? ""}`.trim();
  }

  if (order.comanda) {
    const number = order.comanda.number
      ? `Comanda ${order.comanda.number}`
      : "Comanda";
    return order.comanda.name ? `${number} - ${order.comanda.name}` : number;
  }

  if (isTotemOrder(order)) {
    return getTotemLabel(order);
  }

  if (isCounterOrder(order)) {
    return "Balcão";
  }

  if (isIfoodOrder(order)) {
    return `iFood #${order.externalDisplayId || getIfoodDisplayId(order)}`;
  }

  if (order.isPickup) {
    return t("KITCHEN_PICKUP", "Retirada");
  }

  return order.user?.name || t("CLIENT_DASHBOARD_CLIENT", "Cliente");
}

function getKitchenOrderSubtitle(order, t) {
  if (order.mesa) {
    return order.mesa.number ? `Mesa ${order.mesa.number}` : "Mesa";
  }

  if (order.comanda) {
    return order.comanda.number ? `Comanda ${order.comanda.number}` : "Comanda";
  }

  if (order.isPickup || isIfoodOrder(order)) {
    return getCustomerName(order) || t("CLIENT_DASHBOARD_CLIENT", "Cliente");
  }

  return order.deliveryAddress ?? t("KITCHEN_DELIVERY", "Entrega");
}

function getIfoodDisplayId(order) {
  const match = String(order?.notes || "").match(/^Pedido iFood #([^|]+)/);
  return match ? match[1].trim() : "";
}

// Detalhes do pedido do iFood (sem o número e o nome, que já estão no título)
function getIfoodDetails(order) {
  return String(order?.notes || "")
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part && !/^(Pedido iFood #|Cliente:)/.test(part))
    .join(" · ");
}

function getKitchenItems(order) {
  return order.items ?? [];
}

function hasKitchenItems(order) {
  return getKitchenItems(order).length > 0;
}

// Totem e balcão (caixa) são pedidos da loja: cozinha normal
function isDeliveryOrPickupOrder(order) {
  return (
    !order?.mesaId &&
    !order?.comandaId &&
    !isTotemOrder(order) &&
    !isCounterOrder(order)
  );
}

function isLocalKitchenOrder(order) {
  return (
    Boolean(order?.mesaId || order?.comandaId) ||
    isTotemOrder(order) ||
    isCounterOrder(order)
  );
}

function isTotemOrder(order) {
  return (
    order?.paymentMethod === "MAQUININHA_TOTEM" ||
    String(order?.notes || "").includes("Pedido feito no Totem")
  );
}

// Pagamento pendente vai para o caixa; a cozinha só vê depois de pago.
// Mesa, comanda e "pagar depois" acertam no fim, então já entram no preparo.
function isAwaitingPayment(order) {
  // Aceito no Painel Delivery: o pagamento já foi acertado lá
  if (order.externalPayload?.aceite) return false;
  return (
    order.paymentStatus === "PENDENTE" &&
    (order.status === "RECEBIDO" || order.status === "PREPARANDO") &&
    !order.mesaId &&
    !order.comandaId &&
    order.paymentMethod !== "PAGAR_DEPOIS" &&
    // iFood: pago lá ou cobrado na entrega; vai direto para o preparo
    !isIfoodOrder(order)
  );
}

const normalizeText = (value) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

function getFlavorCategoryNeedle(notes) {
  const linhaMatch = notes.match(/Linha:\s*([^|]+)/i);
  if (linhaMatch) {
    const linha = normalizeText(linhaMatch[1]);
    if (linha.includes("especial")) return "sabor milkshake especial";
    if (linha.includes("alcool")) return "sabor milkshake alcool";
    if (linha.includes("premium")) return "sabor milkshake premium";
    return "sabor milkshake tradicional";
  }
  if (/tamanho:/i.test(notes)) return "sabor acai";
  return null;
}

function getFlavorImage(item, products) {
  const notes = String(item?.notes || "");
  const flavorMatch = notes.match(/Sabor:\s*([^|]+)/i);
  if (!flavorMatch || !products?.length) return "";

  const flavorName = normalizeText(flavorMatch[1]).trim();
  const categoryNeedle = getFlavorCategoryNeedle(notes);
  if (!categoryNeedle) return "";

  const match = products.find(
    (p) =>
      normalizeText(p.category).includes(categoryNeedle) &&
      normalizeText(p.name).trim() === flavorName,
  );

  return match?.imageUrl || "";
}

function getProductImage(item, products = []) {
  return (
    getFlavorImage(item, products) ||
    item?.product?.imageUrl ||
    item?.product?.image ||
    item?.product?.photo ||
    item?.imageUrl ||
    item?.image ||
    ""
  );
}

function getKitchenItemTitle(item, t) {
  const notes = String(item?.notes || "");
  const flavorMatch = notes.match(/Sabor:\s*([^|]+)/i);
  const ifoodMatch = notes.match(/(?:^|\|)\s*iFood:\s*([^|]+)/);
  const fallback =
    ifoodMatch?.[1].trim() ?? item.product?.name ?? t("CLIENT_DASHBOARD_ITEM", "Item");
  if (!flavorMatch) return fallback;

  const flavor = flavorMatch[1].trim();
  const linhaMatch = notes.match(/Linha:\s*([^|]+)/i);
  const base = linhaMatch ? linhaMatch[1].trim() : fallback;
  return `${base} - ${flavor}`;
}

function toKitchenAlertText(value) {
  if (!value) return "";

  if (Array.isArray(value)) {
    return value
      .map((entry) =>
        typeof entry === "string"
          ? entry
          : (entry?.name ?? entry?.label ?? entry?.title ?? ""),
      )
      .filter(Boolean)
      .join(", ");
  }

  if (typeof value === "object") {
    return Object.values(value).filter(Boolean).join(", ");
  }

  return String(value);
}

function OrderCard({
  order,
  onAdvance,
  advancing,
  now,
  isFresh,
  dragging,
  onDragStart,
  onDragEnd,
  onCancel,
  cancelling,
  motoboys = [],
  onAssignMotoboy,
  assigningMotoboy,
  onConfirmDelivery,
  confirmingDelivery,
  largeMode = false,
  products = [],
  foldReceived = false,
}) {
  const { t } = useTranslation();
  const [deliveryCodeInput, setDeliveryCodeInput] = useState("");
  // Cozinhas sem a etapa "Recebido": o pedido nela vale como "Preparando"
  // (o botão já leva para a etapa seguinte, passando pelo preparo)
  const stage = foldReceived && order.status === "RECEBIDO" ? "PREPARANDO" : order.status;
  const needsCodeConfirm =
    order.status === "SAIU_PARA_ENTREGA" &&
    !order.isPickup &&
    !order.mesaId &&
    !isIfoodOrder(order) &&
    !isExternalMotoboy(order.assignedMotoboyId) &&
    !!onConfirmDelivery;
  const nextStatus = getNextStageKey(stage, order);
  const hasNext = !!nextStatus && !needsCodeConfirm;
  const eta = getOrderEta(order, now);
  const isPaymentPending = order.paymentStatus === "PENDENTE";
  const kitchenItems = getKitchenItems(order);

  const advanceLabel = advancing
    ? t("KITCHEN_UPDATING", "Atualizando...")
    : order.mesaId && stage === "PREPARANDO"
      ? t("KITCHEN_ADVANCE_TO_TABLE", "Levar para a Mesa")
      : order.isPickup && stage === "PREPARANDO"
        ? t("KITCHEN_READY_PICKUP", "Pronto p/ Retirada")
        : order.mesaId && order.status === "PRONTO"
          ? t("KITCHEN_ADVANCE_TO_TABLE", "Levar para a Mesa")
          : order.mesaId && order.status === "SAIU_PARA_ENTREGA"
            ? t("KITCHEN_DELIVERED_AT_TABLE", "Entregue na Mesa")
            : order.isPickup && order.status === "PRONTO"
              ? t("KITCHEN_READY_PICKUP", "Pronto p/ Retirada")
              : order.isPickup && order.status === "SAIU_PARA_ENTREGA"
                ? t("KITCHEN_MARK_PICKED_UP", "Marcar Retirado")
                : t(`KITCHEN_NEXT_${stage}`, NEXT_LABEL[stage]);

  const orderCode = orderNumber(order);
  const title = getKitchenOrderTitle(order, t);
  const subtitle = getKitchenOrderSubtitle(order, t);
  const typeChip = isTotemOrder(order)
    ? { label: `🖥️ ${getTotemLabel(order)}`, cls: "bg-indigo-100 text-indigo-800" }
    : isIfoodOrder(order)
      ? { label: "🛵 iFood", cls: "bg-red-100 text-red-700" }
    : order.mesa
      ? { label: `🪑 Mesa ${order.mesa.number}`, cls: "bg-amber-100 text-amber-800" }
      : order.comanda
        ? { label: `🎫 Comanda ${order.comanda.number}`, cls: "bg-emerald-100 text-emerald-800" }
        : order.isPickup
          ? { label: `🛍️ ${t("KITCHEN_PICKUP", "Retirada")}`, cls: "bg-purple-100 text-purple-800" }
          : { label: `🛵 ${t("KITCHEN_DELIVERY", "Entrega")}`, cls: "bg-sky-100 text-sky-800" };
  const chip = largeMode
    ? "rounded-full px-3 py-1.5 text-sm font-extrabold"
    : "rounded-full px-3 py-1 text-sm font-extrabold";

  return (
    <article
      draggable={hasNext && !advancing}
      onDragStart={() => onDragStart(order)}
      onDragEnd={onDragEnd}
      className={`rounded-3xl bg-white shadow-card transition-all duration-200 ${
        largeMode ? "p-5" : "p-5"
      } ${
        isFresh
          ? "ring-4 ring-gold"
          : eta?.isOverdue
            ? "ring-2 ring-red-400"
            : "ring-1 ring-primary/5"
      } ${dragging ? "cursor-grabbing opacity-60" : hasNext ? "cursor-grab" : "cursor-default"}`}
    >
      {/* Cabeçalho: quem é e quando chegou */}
      <div className="flex items-start justify-between gap-3">
        {/* Totem: sem "Totem 1 / Cliente"; o número do pedido fica em destaque */}
        {isTotemOrder(order) ? (
          <p
            className={`font-display font-black leading-none text-secondary ${
              largeMode ? "text-5xl" : "text-4xl"
            }`}
          >
            {orderCode}
          </p>
        ) : (
        <div className="min-w-0">
          <h3
            className={`break-words font-display font-semibold leading-tight text-primary ${
              largeMode ? "text-3xl" : "text-2xl"
            }`}
          >
            {title}
          </h3>
          {subtitle && subtitle !== title && (
            <p
              className={`mt-0.5 break-words font-semibold text-text-muted ${
                largeMode ? "text-lg" : "text-base"
              }`}
            >
              {subtitle}
            </p>
          )}
        </div>
        )}
        <div className="shrink-0 text-right">
          <p
            className={`font-display font-bold leading-none text-primary ${
              largeMode ? "text-3xl" : "text-2xl"
            }`}
          >
            {formatOrderTime(order.createdAt, now)}
          </p>
          {/* Número do pedido (loja 1–99, delivery 200–299) em destaque: é por ele que se chama o cliente */}
          {!isTotemOrder(order) && (
            <p className="mt-1 font-display text-xl font-black leading-none text-secondary">
              {orderCode}
            </p>
          )}
        </div>
      </div>

      {/* Etiquetas */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {isFresh && (
          <span className={`${chip} animate-pulse bg-gold text-primary`}>
            ✨ {t("KITCHEN_NEW_ORDER", "Novo pedido")}
          </span>
        )}
        {/* Totem sem internet: o cliente já pagou no caixa com o papel */}
        {order.externalPayload?.offline && (
          <span className={`${chip} bg-amber-100 text-amber-800`}>📵 Feito sem internet</span>
        )}
        {/* No totem o título já diz "Totem N" */}
        {!isTotemOrder(order) && !isCounterOrder(order) && (
          <span className={`${chip} ${typeChip.cls}`}>{typeChip.label}</span>
        )}
        {eta && !eta.isFinal && (
          <span
            className={`${chip} ${
              eta.isOverdue
                ? "bg-red-600 text-white"
                : eta.elapsedMinutes >= 20
                  ? "bg-amber-100 text-amber-800"
                  : "bg-accent text-primary"
            }`}
          >
            ⏱ {formatElapsed(eta.elapsedMinutes)}
          </span>
        )}
        {isPaymentPending && (
          <span className={`${chip} bg-amber-100 text-amber-800`}>
            💰 {t("KITCHEN_PAYMENT_PENDING", "Pag. pendente")}
          </span>
        )}
      </div>

      {/* Itens */}
      <ul className={`mt-4 ${largeMode ? "space-y-4" : "space-y-3"}`}>
        {kitchenItems.map((item) => {
          const { fields, complements, observation } = parseItemNotes(item.notes);
          const image = largeMode ? getProductImage(item, products) : "";
          const addons = toKitchenAlertText(item.addons);
          const removals = toKitchenAlertText(item.removedIngredients);
          return (
            <li
              key={item.id}
              className={`rounded-2xl bg-accent/60 ${largeMode ? "p-4" : "p-3"}`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`flex shrink-0 items-center justify-center rounded-full bg-secondary font-display font-bold text-white ${
                    largeMode ? "h-14 min-w-14 px-2 text-3xl" : "h-12 min-w-12 px-2 text-2xl"
                  }`}
                >
                  {item.quantity}×
                </span>
                <p
                  className={`min-w-0 flex-1 break-words font-extrabold leading-snug text-primary ${
                    largeMode ? "text-3xl" : "text-2xl"
                  }`}
                >
                  {getKitchenItemTitle(item, t)}
                </p>
                {image && (
                  <img
                    src={cloudinaryImage(image, 200)}
                    alt=""
                    className="h-20 w-20 shrink-0 rounded-xl object-cover"
                  />
                )}
              </div>

              {fields.length > 0 && (
                <dl
                  className={`mt-2.5 grid gap-x-3 gap-y-1 ${
                    largeMode ? "text-2xl" : "text-xl"
                  }`}
                >
                  {fields.map((field) => (
                    <div key={field.label} className="flex gap-1.5">
                      <dt className="text-text-muted">{field.label}:</dt>
                      <dd className="font-bold text-primary">{field.value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {complements.length > 0 && (
                <div className="mt-2.5">
                  <p
                    className={`mb-1 font-bold uppercase tracking-wide text-text-muted ${
                      largeMode ? "text-base" : "text-sm"
                    }`}
                  >
                    Complementos
                  </p>
                  <ul className="flex flex-wrap gap-1.5">
                    {complements.map((name) => (
                      <li
                        key={name}
                        className={`rounded-full bg-white font-bold text-primary ring-1 ring-primary/10 ${
                          largeMode ? "px-4 py-1.5 text-xl" : "px-3 py-1 text-lg"
                        }`}
                      >
                        {name}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {addons && (
                <p className={`mt-2 font-bold text-secondary ${largeMode ? "text-2xl" : "text-xl"}`}>
                  + {addons}
                </p>
              )}
              {removals && (
                <p className={`mt-1 font-bold text-red-600 ${largeMode ? "text-2xl" : "text-xl"}`}>
                  Sem: {removals}
                </p>
              )}
              {observation && (
                <p
                  className={`mt-2.5 rounded-xl border-2 border-amber-300 bg-amber-100 font-extrabold text-amber-900 ${
                    largeMode ? "px-3 py-2 text-2xl" : "px-3 py-2 text-xl"
                  }`}
                >
                  ⚠ {observation}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {isIfoodOrder(order) && getIfoodDetails(order) && (
        <p
          className={`mt-3 rounded-xl bg-red-50 font-bold text-red-800 ring-1 ring-red-200 ${
            largeMode ? "px-3 py-2 text-lg" : "px-3 py-2 text-base"
          }`}
        >
          {getIfoodDetails(order)}
        </p>
      )}

      {isIfoodOrder(order) && (
        <IfoodOrderPanel order={order} canCancel={!!onCancel} largeMode={largeMode} />
      )}

      {order.notes && !isTotemOrder(order) && !isCounterOrder(order) && !isIfoodOrder(order) && (
        <p
          className={`mt-3 rounded-xl border-2 border-amber-300 bg-amber-100 font-extrabold text-amber-900 ${
            largeMode ? "px-3 py-2 text-lg" : "px-3 py-2 text-base"
          }`}
        >
          ⚠ Obs. do pedido: {toKitchenAlertText(order.notes)}
        </p>
      )}

      {/* Próxima etapa */}
      {hasNext && (
        <button
          type="button"
          disabled={advancing}
          onClick={() => onAdvance(order.id, nextStatus, order.status)}
          className={`mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 font-extrabold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300 disabled:opacity-50 ${
            largeMode ? "min-h-16 px-5 py-4 text-2xl" : "min-h-14 px-4 py-3 text-lg"
          }`}
        >
          {advanceLabel}
          {!advancing && <span aria-hidden="true">→</span>}
        </button>
      )}

      {/* Código de entrega */}
      {needsCodeConfirm && (
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-text-muted">
            {t("KITCHEN_DELIVERY_CODE_SECTION", "📍 Código do cliente")}
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={deliveryCodeInput}
              onChange={(e) =>
                setDeliveryCodeInput(
                  e.target.value.replace(/\D/g, "").slice(0, 4),
                )
              }
              placeholder="0000"
              className="ui-input w-24 text-center text-lg font-bold tracking-widest"
            />
            <button
              type="button"
              disabled={deliveryCodeInput.length !== 4 || confirmingDelivery}
              onClick={() => {
                onConfirmDelivery(order.id, deliveryCodeInput);
                setDeliveryCodeInput("");
              }}
              className="ui-btn ui-btn-success flex-1"
            >
              {confirmingDelivery
                ? t("KITCHEN_CONFIRMING_DELIVERY", "Confirmando...")
                : t("KITCHEN_CONFIRM_DELIVERY_BTN", "✓ Confirmar Entrega")}
            </button>
          </div>
        </div>
      )}

      {/* Motoboy — só entregas; sem escolha, sai com motoboy de fora */}
      {!order.isPickup && !order.mesaId && onAssignMotoboy && (
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-text-muted">
            🛵 Motoboy
          </p>
          <select
            value={order.assignedMotoboyId ?? EXTERNAL_MOTOBOY_ID}
            onChange={(e) => onAssignMotoboy(order.id, e.target.value)}
            disabled={assigningMotoboy}
            className="ui-input py-2"
          >
            <option value={EXTERNAL_MOTOBOY_ID}>
              {t("KITCHEN_EXTERNAL_MOTOBOY", "Motoboy de fora")}
            </option>
            {motoboys.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {(!order.assignedMotoboyId ||
            isExternalMotoboy(order.assignedMotoboyId)) && (
            <p className="mt-1 text-[11px] font-semibold text-text-muted">
              {t(
                "KITCHEN_EXTERNAL_MOTOBOY_HINT",
                "Sem mapa e sem código: o pedido finaliza ao sair.",
              )}
            </p>
          )}
        </div>
      )}

      {/* Recusar/cancelar com motivo (o iFood tem o próprio) */}
      {onCancel && !isIfoodOrder(order) && (
        <StoreCancelPanel
          order={order}
          cancelling={cancelling}
          disabled={advancing}
          onConfirm={(motivo) => onCancel({ orderId: order.id, motivo })}
        />
      )}
    </article>
  );
}

// Modo compacto: só o essencial para caber muitos pedidos; toca para abrir
function CompactOrderCard({ order, now, isFresh, onOpen }) {
  const { t } = useTranslation();
  const eta = getOrderEta(order, now);
  const items = getKitchenItems(order);
  const hasAlert =
    items.some(
      (item) =>
        parseItemNotes(item.notes).observation ||
        toKitchenAlertText(item.removedIngredients),
    ) ||
    (order.notes && !isTotemOrder(order) && !isCounterOrder(order) && !isIfoodOrder(order));
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex w-full flex-col rounded-2xl bg-white p-3 text-left shadow-card transition hover:-translate-y-0.5 focus:outline-none focus-visible:ring-4 focus-visible:ring-gold ${
        isFresh
          ? "ring-4 ring-gold"
          : eta?.isOverdue
            ? "ring-2 ring-red-400"
            : "ring-1 ring-primary/5"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-display text-3xl font-black leading-none text-secondary">
          {orderNumber(order)}
        </span>
        {eta && !eta.isFinal && (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-extrabold ${
              eta.isOverdue
                ? "bg-red-600 text-white"
                : eta.elapsedMinutes >= 20
                  ? "bg-amber-100 text-amber-800"
                  : "bg-accent text-primary"
            }`}
          >
            ⏱ {formatElapsed(eta.elapsedMinutes)}
          </span>
        )}
      </div>
      <p className="mt-1 truncate text-sm font-bold text-primary">
        {getKitchenOrderTitle(order, t)}
      </p>
      <ul className="mt-2 space-y-0.5 text-sm font-semibold text-gray-700">
        {items.slice(0, 4).map((item) => (
          <li key={item.id} className="truncate">
            <span className="font-extrabold text-secondary">{item.quantity}×</span>{" "}
            {getKitchenItemTitle(item, t)}
          </li>
        ))}
        {items.length > 4 && (
          <li className="text-xs font-bold text-text-muted">
            + {items.length - 4} {items.length - 4 === 1 ? "item" : "itens"}
          </li>
        )}
      </ul>
      <div className="mt-2 flex flex-wrap gap-1">
        {isFresh && (
          <span className="animate-pulse rounded-full bg-gold px-2 py-0.5 text-xs font-extrabold text-primary">
            ✨ Novo
          </span>
        )}
        {hasAlert && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-extrabold text-amber-900">
            ⚠ Tem observação
          </span>
        )}
      </div>
    </button>
  );
}

// Botão do topo: cartões pequenos (ver vários) ou grandes
function CompactToggle({ compact, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="ui-btn ui-btn-sm ui-btn-on-dark"
      title={compact ? "Mostrar os pedidos grandes" : "Mostrar vários pedidos pequenos"}
    >
      {compact ? "🔍 Grande" : "▦ Compacto"}
    </button>
  );
}

function KitchenPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, logout } = useAuth();
  const isNormalKitchenUser = user?.role === "COZINHA";
  const isDeliveryKitchenUser = user?.role === "COZINHA_DELIVERY";
  const location = useLocation();
  const isKitchenUser = isNormalKitchenUser || isDeliveryKitchenUser;
  // Tablet/TV da cozinha: tela cheia no primeiro toque e tela sempre acesa.
  const kiosk = useKioskScreen({ auto: isKitchenUser });
  const realtimeStatus = useRealtimeStatus();
  // Admin abrindo a cozinha normal vê o mesmo que a cozinha: só o preparo
  const isManager = user?.role === "ADMIN" || user?.role === "FUNCIONARIO";
  const isAdminOnKitchen = isManager && location.pathname === "/cozinha";
  const isAdminOnDeliveryKitchen =
    isManager && location.pathname === "/cozinha-delivery";
  const isDeliveryBoard = isDeliveryKitchenUser || isAdminOnDeliveryKitchen;
  const isPreparationOnlyKitchen = isNormalKitchenUser || isAdminOnKitchen;
  // Cozinha normal e delivery: sem a etapa "Recebido" na tela
  const foldReceived = isPreparationOnlyKitchen || isDeliveryBoard;
  // Modo compacto: cartões pequenos, toca para abrir o pedido inteiro
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem(COMPACT_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleCompact = () =>
    setCompact((value) => {
      try {
        localStorage.setItem(COMPACT_STORAGE_KEY, value ? "0" : "1");
      } catch {
        // sem armazenamento: vale só enquanto a tela estiver aberta
      }
      return !value;
    });
  const [openOrderId, setOpenOrderId] = useState(null);
  const canLoadMotoboys = [
    "ADMIN",
    "FUNCIONARIO",
    "COZINHA_DELIVERY",
  ].includes(user?.role);
  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const res = await api.get("/products");
      return res.data?.data ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });
  const [now, setNow] = useState(() => Date.now());
  const [latestAlert, setLatestAlert] = useState(null);
  const [freshOrderIds, setFreshOrderIds] = useState([]);
  const [unreadCount, setUnreadCount] = useState(() => getStaffUnreadCount());
  const [waiterCalls, setWaiterCalls] = useState(() => getWaiterCalls());
  const [desktopEnabled, setDesktopEnabled] = useState(() =>
    getDesktopNotificationsEnabled(),
  );
  const [draggedOrder, setDraggedOrder] = useState(null);
  const [activeDropStage, setActiveDropStage] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    const cached = localStorage.getItem(SOUND_STORAGE_KEY);
    return cached === null ? true : cached === "true";
  });
  const effectiveSoundEnabled = isKitchenUser || soundEnabled;
  const previousOverdueIdsRef = useRef([]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNow(Date.now());
    }, 60_000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (isKitchenUser) {
      localStorage.setItem(SOUND_STORAGE_KEY, "true");
      setDesktopNotificationsEnabled(true);
      return;
    }

    localStorage.setItem(SOUND_STORAGE_KEY, String(soundEnabled));
  }, [isKitchenUser, soundEnabled]);

  const handleDesktopToggle = async () => {
    if (!supportsDesktopNotifications()) {
      return;
    }

    if (desktopEnabled) {
      setDesktopNotificationsEnabled(false);
      setDesktopEnabled(false);
      return;
    }

    const permission = await requestDesktopNotificationPermission();
    const granted = permission === "granted";
    setDesktopNotificationsEnabled(granted);
    setDesktopEnabled(granted);
  };

  const handleDragStart = (order) => {
    setDraggedOrder({
      id: order.id,
      status: order.status,
      nextStatus: getNextStageKey(order.status, order),
      dropColumnKey: getNextColumnKey(order.status, order),
    });
  };

  const handleDragEnd = () => {
    setDraggedOrder(null);
    setActiveDropStage(null);
  };

  const handleGoBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate(getRoleHome(user));
  };

  const handleClearAlerts = () => {
    clearStaffUnreadCount();
    clearWaiterCalls();
  };

  const handleDismissWaiterCall = (call, index) => {
    dismissWaiterCall({ ...call, index });
  };

  const formatRelativeTime = (timestamp) => {
    if (!timestamp) {
      return t("KITCHEN_JUST_NOW", "agora");
    }

    const diffMinutes = Math.max(
      0,
      Math.floor((now - new Date(timestamp).getTime()) / 60000),
    );

    if (diffMinutes < 1) {
      return t("KITCHEN_JUST_NOW", "agora");
    }

    if (diffMinutes === 1) {
      return t("KITCHEN_ONE_MINUTE_AGO", "há 1 min");
    }

    return t("KITCHEN_MINUTES_AGO", "há {{count}} min").replace(
      "{{count}}",
      String(diffMinutes),
    );
  };

  useEffect(() => subscribeToStaffUnreadCount(setUnreadCount), []);
  useEffect(() => subscribeToWaiterCalls(setWaiterCalls), []);

  useEffect(() => {
    const timeouts = new Map();

    const handleOrderCreated = (event) => {
      const payload = event.detail;

      setLatestAlert({
        orderId: payload.orderId,
        number: payload.number,
        timestamp: Date.now(),
      });

      setFreshOrderIds((current) => {
        const next = current.filter((orderId) => orderId !== payload.orderId);
        return [payload.orderId, ...next];
      });

      // O som toca quando o pedido aparece na tela (efeito abaixo): pedido
      // do totem só aparece depois de pago

      const previousTimeout = timeouts.get(payload.orderId);
      if (previousTimeout) {
        window.clearTimeout(previousTimeout);
      }

      const timeoutId = window.setTimeout(() => {
        setFreshOrderIds((current) =>
          current.filter((orderId) => orderId !== payload.orderId),
        );
        timeouts.delete(payload.orderId);
      }, NEW_ORDER_HIGHLIGHT_MS);

      timeouts.set(payload.orderId, timeoutId);
    };

    window.addEventListener("pc:order-created", handleOrderCreated);

    return () => {
      window.removeEventListener("pc:order-created", handleOrderCreated);
      for (const timeoutId of timeouts.values()) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [effectiveSoundEnabled]);

  useEffect(() => {
    const handleRealtimeReconnected = () => {
      if (effectiveSoundEnabled) {
        playKitchenAlertTone("reconnected");
      }
    };

    window.addEventListener(
      "pc:realtime-reconnected",
      handleRealtimeReconnected,
    );

    return () => {
      window.removeEventListener(
        "pc:realtime-reconnected",
        handleRealtimeReconnected,
      );
    };
  }, [effectiveSoundEnabled]);

  const {
    data: orders = [],
    isLoading,
    isLoadingError: isError,
    isRefetchError,
    dataUpdatedAt,
  } = useQuery({
    queryKey: ["kitchen-orders"],
    queryFn: async () => {
      const res = await api.get("/orders");
      return res.data?.data ?? [];
    },
    // O tempo real avisa na hora; a busca periódica é a garantia. Sem tempo
    // real ela fica bem mais frequente.
    refetchInterval: realtimeStatus === "connected" ? 30_000 : 10_000,
    refetchIntervalInBackground: true,
  });
  // Uma busca que falhou não esconde os pedidos: mostra a faixa "sem conexão".
  const live = useLiveState({
    dataUpdatedAt,
    fetchFailed: isError || isRefetchError,
  });

  const {
    mutate: advance,
    variables: advancingVars,
    isPending,
  } = useMutation({
    mutationFn: async ({ orderId, status, from }) => {
      // Sem a etapa "Recebido" na tela: passa pelo preparo antes
      if (from === "RECEBIDO" && status !== "PREPARANDO") {
        await api.patch(`/orders/${orderId}/status`, { status: "PREPARANDO" });
      }
      const res = await api.patch(`/orders/${orderId}/status`, { status });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
      toast.success(t("KITCHEN_STATUS_UPDATED", "Status atualizado"));
    },
    onError: (err) =>
      toast.error(
        err?.response?.data?.error?.message ?? err?.response?.data?.message ??
          t("KITCHEN_STATUS_ERROR", "Falha ao atualizar status"),
      ),
  });

  const { data: motoboys = [] } = useQuery({
    queryKey: ["motoboys"],
    queryFn: async () => {
      const res = await api.get("/admin/motoboys");
      return res.data?.data ?? [];
    },
    staleTime: 60_000,
    enabled: canLoadMotoboys,
  });

  const visibleOrders = useMemo(() => {
    const roleFiltered =
      user?.role === "MOTOBOY"
        ? orders.filter((o) => o.assignedMotoboyId === user.id)
        : isDeliveryKitchenUser || isAdminOnDeliveryKitchen
          ? orders.filter(isDeliveryOrPickupOrder)
          : isPreparationOnlyKitchen
            ? orders.filter(isLocalKitchenOrder)
            : orders;

    return roleFiltered
      // Site e iFood só entram depois de aceitos no Painel Delivery
      .filter((order) => !isAwaitingAcceptance(order))
      .filter((order) => !isAwaitingPayment(order))
      .map((order) => ({
        ...order,
        items: getKitchenItems(order),
      }))
      .filter(hasKitchenItems);
  }, [isAdminOnDeliveryKitchen, isDeliveryKitchenUser, isPreparationOnlyKitchen, orders, user]);

  // Toca quando entra pedido novo na tela desta cozinha: pedido criado, totem
  // que acabou de pagar, delivery aceito no painel. Funciona também sem o
  // tempo real (pela busca periódica).
  const seenOrderIdsRef = useRef(null);
  useEffect(() => {
    if (isLoading) return;
    const ids = visibleOrders.map((order) => order.id);
    if (seenOrderIdsRef.current === null) {
      seenOrderIdsRef.current = new Set(ids);
      return;
    }
    const novos = ids.filter((id) => !seenOrderIdsRef.current.has(id));
    seenOrderIdsRef.current = new Set(ids);
    if (novos.length === 0) return;
    if (effectiveSoundEnabled) playKitchenAlertTone("new-order");
    setFreshOrderIds((current) => [...novos, ...current.filter((id) => !novos.includes(id))]);
    window.setTimeout(() => {
      setFreshOrderIds((current) => current.filter((id) => !novos.includes(id)));
    }, NEW_ORDER_HIGHLIGHT_MS);
  }, [effectiveSoundEnabled, isLoading, visibleOrders]);

  const {
    mutate: assignMotoboy,
    variables: assignVars,
    isPending: isAssigning,
  } = useMutation({
    mutationFn: async ({ orderId, motoboyId }) => {
      await api.patch(`/orders/${orderId}/assign-motoboy`, { motoboyId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
      toast.success(t("KITCHEN_MOTOBOY_ASSIGNED", "Motoboy atribuído"));
    },
    onError: (err) =>
      toast.error(
        err?.response?.data?.error?.message ?? err?.response?.data?.message ??
          t("KITCHEN_MOTOBOY_ERROR", "Falha ao atribuir motoboy"),
      ),
  });

  const {
    mutate: confirmDelivery,
    variables: deliveryConfirmVars,
    isPending: isConfirmingDelivery,
  } = useMutation({
    mutationFn: async ({ orderId, code }) => {
      await api.post(`/orders/${orderId}/confirm-delivery`, { code });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
      toast.success(
        t("KITCHEN_DELIVERY_CONFIRMED_TOAST", "Entrega confirmada!"),
      );
    },
    onError: (err) => {
      const msg = err?.response?.data?.error?.message ?? err?.response?.data?.message ?? "Código inválido";
      toast.error(msg);
    },
  });

  const {
    mutate: cancelOrder,
    variables: cancelVars,
    isPending: isCancelling,
  } = useMutation({
    mutationFn: async ({ orderId, motivo }) => {
      const res = await api.patch(`/orders/${orderId}/cancel`, {
        motivo,
        avisarCliente: true,
      });
      return res.data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
      const estorno = res?.data?.estorno;
      if (estorno?.tipo === "AUTOMATICO") {
        toast.success("Pedido cancelado e valor estornado ao cliente.");
      } else if (estorno?.tipo === "MANUAL") {
        toast("Pedido cancelado. Lembre de devolver o valor ao cliente.", {
          icon: "⚠️",
          duration: 8000,
        });
      } else {
        toast.success(t("KITCHEN_ORDER_CANCELLED", "Pedido cancelado"));
      }
    },
    onError: (err) =>
      toast.error(
        err.response?.data?.error?.message ??
          err.response?.data?.message ??
          t("KITCHEN_CANCEL_ERROR", "Falha ao cancelar pedido"),
        { duration: 10000 },
      ),
  });

  const currentNow = useMemo(() => new Date(now), [now]);
  const overdueCount = useMemo(
    () =>
      visibleOrders.filter((order) => getOrderEta(order, currentNow)?.isOverdue)
        .length,
    [currentNow, visibleOrders],
  );
  const overdueIds = useMemo(
    () =>
      visibleOrders
        .filter((order) => getOrderEta(order, currentNow)?.isOverdue)
        .map((order) => order.id),
    [currentNow, visibleOrders],
  );
  const getColumnOrders = useCallback(
    (columnKey) => {
      if (columnKey === "SAIU_PARA_ENTREGA") {
        // Só entregas normais (não mesa, não retirada)
        return visibleOrders.filter(
          (o) => o.status === "SAIU_PARA_ENTREGA" && !o.isPickup && !o.mesaId,
        );
      }
      if (columnKey === "RETIRADA_PRONTA") {
        return visibleOrders.filter(
          (o) => o.status === "SAIU_PARA_ENTREGA" && o.isPickup,
        );
      }
      if (columnKey === "LEVAR_PARA_MESA") {
        return visibleOrders.filter(
          (o) => o.status === "SAIU_PARA_ENTREGA" && !!o.mesaId,
        );
      }
      // As cozinhas não têm mais "Recebido": o pedido nessa etapa aparece em
      // "Preparando" (o botão do card já leva para a etapa seguinte)
      if (columnKey === "PREPARANDO" && foldReceived) {
        return visibleOrders.filter(
          (o) => o.status === "PREPARANDO" || o.status === "RECEBIDO",
        );
      }
      return visibleOrders.filter((o) => o.status === columnKey);
    },
    [foldReceived, visibleOrders],
  );

  const stageCounts = useMemo(
    () =>
      COLUMNS.map((col) => ({
        ...col,
        count: getColumnOrders(col.key).length,
      })),
    [getColumnOrders],
  );
  const previousStageCountsRef = useRef({});
  const [changedStageKeys, setChangedStageKeys] = useState([]);

  useEffect(() => {
    const previousIds = previousOverdueIdsRef.current;
    const newOverdueIds = overdueIds.filter(
      (orderId) => !previousIds.includes(orderId),
    );

    if (newOverdueIds.length && effectiveSoundEnabled) {
      playKitchenAlertTone("overdue");
      toast.error(
        t(
          "KITCHEN_OVERDUE_ALERT",
          "{{count}} pedido(s) entraram em atraso",
        ).replace("{{count}}", String(newOverdueIds.length)),
      );
    }

    previousOverdueIdsRef.current = overdueIds;
  }, [overdueIds, effectiveSoundEnabled, t]);

  useEffect(() => {
    const changedKeys = stageCounts
      .filter(
        (stage) => previousStageCountsRef.current[stage.key] !== undefined,
      )
      .filter(
        (stage) => previousStageCountsRef.current[stage.key] !== stage.count,
      )
      .map((stage) => stage.key);

    if (changedKeys.length) {
      setChangedStageKeys(changedKeys);
      const timeoutId = window.setTimeout(() => {
        setChangedStageKeys([]);
      }, 1400);

      previousStageCountsRef.current = Object.fromEntries(
        stageCounts.map((stage) => [stage.key, stage.count]),
      );

      return () => {
        window.clearTimeout(timeoutId);
      };
    }

    previousStageCountsRef.current = Object.fromEntries(
      stageCounts.map((stage) => [stage.key, stage.count]),
    );
  }, [stageCounts]);

  const visibleColumnKeys = isPreparationOnlyKitchen
    ? ["PREPARANDO"]
    : isDeliveryKitchenUser
      ? // Só o preparo: aceite, "motoboy pegou" e "cliente retirou" são
        // no Painel Delivery
        ["PREPARANDO"]
      : isAdminOnDeliveryKitchen
        ? ["PREPARANDO", "PRONTO", "SAIU_PARA_ENTREGA", "RETIRADA_PRONTA"]
      : user?.role === "ATENDENTE"
        ? ["LEVAR_PARA_MESA"]
        : user?.role === "FUNCIONARIO"
          ? [
              "PRONTO",
              "SAIU_PARA_ENTREGA",
              "RETIRADA_PRONTA",
            ]
          : null;
  // "Levar para a Mesa" não é usado por enquanto: só o atendente vê essa coluna
  const visibleColumns = visibleColumnKeys
    ? COLUMNS.filter((column) => visibleColumnKeys.includes(column.key))
    : COLUMNS.filter((column) => column.key !== "LEVAR_PARA_MESA");
  const visibleStageCounts = stageCounts.filter((stage) =>
    visibleColumns.some((column) => column.key === stage.key),
  );
  const showStageSummary = !isPreparationOnlyKitchen;
  // Poucas colunas (ex.: cozinha delivery): cards grandes ocupando a tela toda
  const largeBoard = visibleColumns.length <= 4;
  // Só 2 colunas (cozinha do totem): em tela larga cabem 2 cards lado a lado
  const twoUpColumns = visibleColumns.length <= 2;
  const showWaiterCalls = !isKitchenUser;
  const showHeaderDetails = !isPreparationOnlyKitchen;
  const kitchenPreparationOrders = useMemo(() => {
    if (!isPreparationOnlyKitchen) return [];

    // "Preparando" já inclui os pedidos ainda em "Recebido"
    return [...getColumnOrders("PREPARANDO")].sort((a, b) =>
      compareOrdersByUrgency(a, b, currentNow),
    );
  }, [currentNow, getColumnOrders, isPreparationOnlyKitchen]);

  // Uma etapa só (cozinha delivery): sem título de coluna, os pedidos lado a lado
  const singleColumn = visibleColumns.length === 1;

  const cardProps = (order) => ({
    order,
    now: currentNow,
    products,
    foldReceived,
    isFresh: freshOrderIds.includes(order.id),
    dragging: draggedOrder?.id === order.id,
    advancing: isPending && advancingVars?.orderId === order.id,
    onDragEnd: handleDragEnd,
    onAdvance: (orderId, status, from) => advance({ orderId, status, from }),
    // A cozinha do totem só prepara; cancelar fica com o caixa
    onCancel: isPreparationOnlyKitchen ? undefined : cancelOrder,
    cancelling: isCancelling && cancelVars?.orderId === order.id,
    motoboys,
    onAssignMotoboy:
      !order.isPickup && !order.mesaId
        ? (orderId, motoboyId) => assignMotoboy({ orderId, motoboyId })
        : undefined,
    assigningMotoboy: isAssigning && assignVars?.orderId === order.id,
    onConfirmDelivery:
      !order.isPickup && !order.mesaId
        ? (orderId, code) => confirmDelivery({ orderId, code })
        : undefined,
    confirmingDelivery: isConfirmingDelivery && deliveryConfirmVars?.orderId === order.id,
  });

  // Pedido aberto no modo compacto (some sozinho quando sai da tela)
  const openOrder = openOrderId
    ? visibleOrders.find((order) => order.id === openOrderId)
    : null;
  const orderModal = openOrder ? (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-6"
      onClick={() => setOpenOrderId(null)}
    >
      <div className="w-full max-w-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={() => setOpenOrderId(null)}
            className="rounded-full bg-white px-4 py-2 text-base font-extrabold text-primary shadow-card"
          >
            ✕ Fechar
          </button>
        </div>
        <OrderCard
          {...cardProps(openOrder)}
          onDragStart={() => {}}
          onAdvance={(orderId, status, from) =>
            advance({ orderId, status, from }, { onSuccess: () => setOpenOrderId(null) })
          }
          largeMode
        />
      </div>
    </div>
  ) : null;

  // Quadro por etapa (mesmo layout da cozinha delivery e do totem)
  const board = (
    <>
    <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:scroll-px-6 sm:px-6">
      {visibleColumns.map((col) => {
        const isVirtual = col.virtual;
        const stageOrders = getColumnOrders(col.key).sort((a, b) =>
          compareOrdersByUrgency(a, b, currentNow),
        );
        const canDropHere = draggedOrder?.dropColumnKey === col.key;
        const isDropActive = activeDropStage === col.key && canDropHere;

        return (
          <section
            key={col.key}
            onDragOver={(event) => {
              if (!canDropHere) return;
              event.preventDefault();
              setActiveDropStage(col.key);
            }}
            onDragLeave={() => {
              if (activeDropStage === col.key) setActiveDropStage(null);
            }}
            onDrop={() => {
              if (!draggedOrder || draggedOrder.dropColumnKey !== col.key) {
                handleDragEnd();
                return;
              }
              advance({
                orderId: draggedOrder.id,
                status: draggedOrder.nextStatus,
              });
              handleDragEnd();
            }}
            id={`kitchen-col-${col.key}`}
            className={singleColumn ? "flex w-full flex-col" : `flex w-[88vw] max-w-[28rem] shrink-0 snap-start flex-col rounded-3xl bg-white/60 p-3 ring-1 transition-all duration-200 sm:w-auto sm:max-w-none sm:flex-1 ${
              largeBoard ? "sm:min-w-[24rem]" : "sm:min-w-[22rem]"
            } ${
              isDropActive
                ? "bg-gold/20 ring-2 ring-gold"
                : canDropHere
                  ? "ring-2 ring-dashed ring-gold/50"
                  : "ring-primary/5"
            }`}
          >
            {!singleColumn && (
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-primary">
                <span
                  className={`h-3 w-3 rounded-full ${COLUMN_DOT[col.key] ?? "bg-gray-400"}`}
                  aria-hidden="true"
                />
                {t(`KITCHEN_COLUMN_${col.key}`, col.label)}
              </h2>
              <span className="rounded-full bg-primary px-2.5 py-0.5 font-display text-sm font-bold text-white">
                {stageOrders.length}
              </span>
            </div>
            )}

            {isDropActive ? (
              <div className="mb-3 rounded-2xl border border-secondary/50 bg-gold/10 px-3 py-2 text-center text-xs font-semibold text-primary">
                {t(
                  "KITCHEN_DROP_TO_STAGE",
                  "Solte aqui para mover para {{stage}}",
                ).replace(
                  "{{stage}}",
                  t(`KITCHEN_COLUMN_${col.key}`, col.label),
                )}
              </div>
            ) : null}

            <div
              className={
                compact
                  ? singleColumn
                    ? "grid grid-cols-2 items-start gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
                    : "grid grid-cols-2 items-start gap-2"
                  : singleColumn
                  ? "grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3"
                  : twoUpColumns
                    ? "grid items-start gap-3 2xl:grid-cols-2"
                    : "space-y-3"
              }
            >
              {stageOrders.length === 0 ? (
                <div className="rounded-2xl border-2 border-dashed border-primary/10 p-6 text-center text-sm font-semibold text-text-muted">
                  {t("KITCHEN_NO_ORDER", "Nenhum pedido")}
                </div>
              ) : (
                stageOrders.map((order) =>
                  compact ? (
                    <CompactOrderCard
                      key={order.id}
                      order={order}
                      now={currentNow}
                      isFresh={freshOrderIds.includes(order.id)}
                      onOpen={() => setOpenOrderId(order.id)}
                    />
                  ) : (
                    <OrderCard
                      key={order.id}
                      {...cardProps(order)}
                      onDragStart={isVirtual ? () => {} : handleDragStart}
                      largeMode={largeBoard}
                    />
                  ),
                )
              )}
            </div>
          </section>
        );
      })}
    </div>
    {orderModal}
    </>
  );

  // Cozinha normal e cozinha delivery: só os pedidos, sem etapas
  if (isPreparationOnlyKitchen || isDeliveryKitchenUser) {
    const simpleCount = isPreparationOnlyKitchen
      ? kitchenPreparationOrders.length
      : getColumnOrders("PREPARANDO").length;
    return (
      <main className="min-h-screen text-gray-900">
        <header className="sticky top-0 z-30 bg-primary text-white shadow-lg">
          <ConnectionLostBanner live={live} />
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <img
                src="/LogoDuBob.png"
                alt="Dubob"
                className="h-10 w-10 rounded-xl object-contain"
              />
              <div>
                <h1 className="font-display text-xl font-bold leading-tight sm:text-2xl">
                  {isDeliveryKitchenUser ? "Cozinha Delivery" : t("KITCHEN_TITLE", "Cozinha")}
                </h1>
                <p className="text-xs font-bold text-gold">
                  {simpleCount}{" "}
                  {simpleCount === 1
                    ? "pedido na cozinha"
                    : "pedidos na cozinha"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <LiveStatusPill live={live} />
              <CompactToggle compact={compact} onToggle={toggleCompact} />
              <FullscreenButton kiosk={kiosk} />
              <button
                type="button"
                onClick={isAdminOnKitchen ? handleGoBack : logout}
                className="ui-btn ui-btn-sm ui-btn-on-dark"
              >
                {isAdminOnKitchen ? t("BTN_BACK", "Voltar") : "Sair"}
              </button>
            </div>
          </div>
        </header>
        <div className="p-4 sm:p-6">
        {!isLoading && !isError && (
          <>
            {simpleCount === 0 ? (
              <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center text-center">
                <div className="rounded-[2rem] border-2 border-dashed border-primary/20 bg-white/70 px-6 py-10 sm:px-10">
                  <p className="font-display text-3xl font-bold text-primary sm:text-5xl">
                    Sem pedidos no momento
                  </p>
                  <p className="mt-4 text-lg font-bold text-text-muted sm:text-2xl">
                    A cozinha está aguardando novos pedidos.
                  </p>
                </div>
              </div>
            ) : (
              board
            )}
          </>
        )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen text-gray-900">
      <header className="sticky top-0 z-30 bg-primary text-white shadow-lg">
        <ConnectionLostBanner live={live} />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/LogoDuBob.png"
              alt="Dubob"
              className="h-9 w-9 shrink-0 rounded-xl object-contain"
            />
            <h1 className="font-display text-xl font-bold leading-tight sm:text-2xl">
              {isDeliveryKitchenUser || location.pathname === "/cozinha-delivery"
                ? "Cozinha Delivery"
                : t("KITCHEN_TITLE", "Cozinha")}
            </h1>
            <LiveStatusPill live={live} />
            {showHeaderDetails && overdueCount > 0 && (
              <span className="rounded-full bg-red-500 px-2.5 py-0.5 text-xs font-bold text-white">
                {t(
                  "KITCHEN_OVERDUE_COUNT",
                  "{{count}} pedidos em atraso",
                ).replace("{{count}}", String(overdueCount))}
              </span>
            )}
            {showHeaderDetails && unreadCount > 0 && (
              <span className="rounded-full bg-gold px-2.5 py-0.5 text-xs font-bold text-primary">
                {t(
                  "KITCHEN_UNREAD_ALERTS",
                  "{{count}} novos alertas não lidos",
                ).replace("{{count}}", String(unreadCount))}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CompactToggle compact={compact} onToggle={toggleCompact} />
            <FullscreenButton kiosk={kiosk} />
            <button
              type="button"
              onClick={handleGoBack}
              className="ui-btn ui-btn-sm ui-btn-on-dark"
            >
              {t("BTN_BACK", "Voltar")}
            </button>
            <button
              type="button"
              onClick={handleClearAlerts}
              className="ui-btn ui-btn-sm ui-btn-on-dark"
            >
              {t("KITCHEN_CLEAR_ALERTS", "Limpar alertas")}
              {unreadCount ? ` (${unreadCount})` : ""}
            </button>
            <button
              type="button"
              onClick={handleDesktopToggle}
              title="Notificações na área de trabalho"
              className={`ui-btn ui-btn-sm border-2 ${
                desktopEnabled
                  ? "border-gold bg-gold text-primary"
                  : "border-white/25 text-white hover:border-white"
              }`}
            >
              {desktopEnabled ? "Desktop ligado" : "Desktop desligado"}
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((current) => !current)}
              title="Som de novo pedido"
              className={`ui-btn ui-btn-sm border-2 ${
                soundEnabled
                  ? "border-gold bg-gold text-primary"
                  : "border-white/25 text-white hover:border-white"
              }`}
            >
              {soundEnabled ? "🔔 Som ligado" : "🔕 Som desligado"}
            </button>
          </div>
        </div>
      </header>
      <div className="w-full px-4 py-5 sm:px-6">

      {showStageSummary && (
        <nav
          className="mb-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label="Etapas"
        >
          {visibleStageCounts.map((stage) => {
            const changed = changedStageKeys.includes(stage.key);
            return (
              <button
                key={stage.key}
                type="button"
                onClick={() => scrollToColumn(stage.key)}
                className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-bold shadow-card ring-1 transition ${
                  changed
                    ? "scale-105 bg-gold text-primary ring-gold"
                    : "bg-white text-primary ring-primary/5 hover:ring-secondary/40"
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${COLUMN_DOT[stage.key] ?? "bg-gray-400"}`}
                  aria-hidden="true"
                />
                {t(`KITCHEN_COLUMN_${stage.key}`, stage.label)}
                <span className="rounded-full bg-accent px-2 py-0.5 font-display text-sm">
                  {stage.count}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {showWaiterCalls &&
        (waiterCalls.length === 0 ? (
          <p className="mb-5 flex items-center gap-2 rounded-full bg-white/70 px-4 py-2 text-sm font-semibold text-text-muted ring-1 ring-primary/5">
            🛎 {t("KITCHEN_WAITER_CALLS_EMPTY", "Nenhum chamado de mesa agora.")}
          </p>
        ) : (
          <section className="mb-5 rounded-3xl bg-gold/20 p-4 ring-2 ring-gold">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-semibold text-primary">
                🛎 {t("KITCHEN_WAITER_CALLS_TITLE", "Chamadas de mesa")} (
                {waiterCalls.length})
              </h2>
              <button
                type="button"
                onClick={handleClearAlerts}
                className="ui-btn ui-btn-sm ui-btn-outline"
              >
                {t("KITCHEN_CLEAR_WAITER_CALLS", "Limpar chamadas")}
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {waiterCalls.map((call, index) => (
                <article
                  key={`${call.mesaId ?? "mesa"}-${call.timestamp ?? index}`}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white p-3 shadow-card"
                >
                  <div className="min-w-0">
                    <p className="font-display text-lg font-semibold text-primary">
                      {call?.mesaNumber
                        ? t("KITCHEN_TABLE_NUMBER", "Mesa {{number}}").replace(
                            "{{number}}",
                            String(call.mesaNumber),
                          )
                        : t("KITCHEN_GENERIC_TABLE", "Mesa")}
                    </p>
                    <p className="text-xs font-semibold text-text-muted">
                      {formatRelativeTime(call?.timestamp)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDismissWaiterCall(call, index)}
                    className="ui-btn ui-btn-sm ui-btn-success"
                  >
                    Atendido
                  </button>
                </article>
              ))}
            </div>
          </section>
        ))}

      {latestAlert ? (
        <div className="mb-4 flex items-center justify-between gap-4 rounded-2xl bg-gold px-4 py-3 text-sm text-primary shadow-card">
          <div>
            <p className="font-semibold">
              {t(
                "KITCHEN_NEW_ORDER_ARRIVED",
                "Novo pedido {{id}} chegou na fila",
              ).replace(
                "{{id}}",
                orderNumber({ id: latestAlert.orderId, number: latestAlert.number }),
              )}
            </p>
            <p className="text-xs text-primary">
              {t(
                "KITCHEN_HIGHLIGHT_SECONDS",
                "Destaque ativo por {{seconds}} segundos.",
              ).replace(
                "{{seconds}}",
                String(Math.floor(NEW_ORDER_HIGHLIGHT_MS / 1000)),
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLatestAlert(null)}
            className="rounded-full border border-primary/10 px-3 py-2 text-xs font-semibold text-primary transition hover:bg-primary/5"
          >
            {t("BTN_CLOSE", "Fechar")}
          </button>
        </div>
      ) : null}

      {isLoading && (
        <div className="grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-48 rounded-3xl bg-white/70" />
          ))}
        </div>
      )}

      {isError && (
        <p className="text-sm text-red-300">
          {t("KITCHEN_LOAD_ERROR", "Falha ao carregar pedidos.")}
        </p>
      )}

      {!isLoading && !isError && board}

      {!isLoading && !isError && orders.length === 0 && (
        <p className="mt-10 text-center text-smoke">
          {t("KITCHEN_NO_ACTIVE_ORDERS", "Sem pedidos ativos no momento.")}
        </p>
      )}
      </div>
    </main>
  );
}

export default KitchenPage;

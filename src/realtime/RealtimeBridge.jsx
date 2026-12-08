import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { io } from "socket.io-client";
import { useLocation } from "react-router-dom";
import {
  getDesktopNotificationsEnabled,
  showDesktopNotification,
} from "../lib/desktopNotifications.js";
import { useAuth } from "../hooks/useAuth.js";
import { incrementStaffUnreadCount } from "../lib/staffAlertsStore.js";
import { appendWaiterCall } from "../lib/waiterCallsStore.js";
import { getOrderStatusLabel } from "../lib/orderStatus.js";
import { orderNumber } from "../lib/orderNumber.js";
import { setRealtimeStatus, useRealtimeStatus } from "../lib/realtimeStatus.js";

// Telas fixas que mostram o próprio indicador "ao vivo / sem conexão".
const SCREENS_WITH_OWN_STATUS = ["/cozinha", "/cozinha-delivery", "/painel-delivery", "/tv"];

const STAFF_ROLES = new Set([
  "ADMIN",
  "FUNCIONARIO",
  "ATENDENTE",
  "COZINHA",
  "COZINHA_DELIVERY",
  "PAINEL_DELIVERY",
]);

function getSocketUrl() {
  if (import.meta.env.VITE_SOCKET_URL) {
    return import.meta.env.VITE_SOCKET_URL;
  }

  const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000/api";
  return apiUrl.replace(/\/api\/?$/, "");
}

function invalidateAdminQueries(queryClient) {
  for (const key of [
    "tv-orders",
    "admin-orders-preview",
    "admin-sales-analytics",
    "caixa-pending-payments",
    "admin-order-history",
    "atendente-orders",
    "atendente-mesa-orders",
    "atendente-mesa-open-totals",
    "comanda-orders",
    "comandas-open-totals",
  ]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

// Quem é avisado (som, toast, notificação) de cada pedido novo. Pedido do
// delivery só chega à cozinha delivery depois de aceito no painel.
const NEW_ORDER_ALERT = {
  ADMIN: ["LOJA", "DELIVERY"],
  FUNCIONARIO: ["LOJA", "DELIVERY"],
  ATENDENTE: ["LOJA"],
  COZINHA: ["LOJA"],
  PAINEL_DELIVERY: ["DELIVERY"],
  COZINHA_DELIVERY: [],
};
const WAITER_CALL_ROLES = new Set(["ADMIN", "FUNCIONARIO", "ATENDENTE"]);

function dispatchRealtimeEvent(eventName, payload) {
  window.dispatchEvent(
    new CustomEvent(eventName, {
      detail: payload,
    }),
  );
}

function ConnectionBadge({ status }) {
  const variants = {
    connecting: {
      dot: "bg-yellow-400",
      ring: "bg-yellow-400",
      label: "Conectando realtime",
      className: "border-yellow-500/30 bg-yellow-500/10 text-yellow-200",
    },
    connected: {
      dot: "bg-green-400",
      ring: "bg-green-400",
      label: "Realtime online",
      className: "border-green-500/30 bg-green-500/10 text-green-200",
    },
    disconnected: {
      dot: "bg-red-400",
      ring: "bg-red-400",
      label: "Realtime offline",
      className: "border-red-500/30 bg-red-500/10 text-red-200",
    },
  };

  const variant = variants[status] ?? variants.connecting;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] sm:bottom-6 sm:right-6">
      <div
        className={`flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold shadow-glow backdrop-blur ${variant.className}`}
      >
        <span className="relative flex h-2.5 w-2.5">
          {status !== "disconnected" ? (
            <span
              className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${variant.ring}`}
            />
          ) : null}
          <span
            className={`relative inline-flex h-2.5 w-2.5 rounded-full ${variant.dot}`}
          />
        </span>
        <span>{variant.label}</span>
      </div>
    </div>
  );
}

export default function RealtimeBridge() {
  const queryClient = useQueryClient();
  const { token, user, isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const connectionStatus = useRealtimeStatus();
  const hasConnectedRef = useRef(false);
  const disconnectToastShownRef = useRef(false);

  useEffect(() => {
    if (!isAuthenticated || !token || !user) {
      hasConnectedRef.current = false;
      disconnectToastShownRef.current = false;
      setRealtimeStatus("disconnected");
      return undefined;
    }

    setRealtimeStatus("connecting");

    const socket = io(getSocketUrl(), {
      auth: {
        token,
      },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    const onOrderCreated = (payload) => {
      if (user.role === "CLIENTE") {
        queryClient.invalidateQueries({ queryKey: ["my-orders"] });
        return;
      }

      if (user.role === "TV") {
        queryClient.invalidateQueries({ queryKey: ["tv-orders"] });
        return;
      }

      if (user.role === "MESA") {
        // Atualiza imediatamente quando um pedido é criado nesta mesa
        queryClient.invalidateQueries({ queryKey: ["mesa-orders"] });
        return;
      }

      if (STAFF_ROLES.has(user.role)) {
        queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
        invalidateAdminQueries(queryClient);
        // Evento antigo (sem o tipo): avisa como antes
        const alerta = NEW_ORDER_ALERT[user.role] ?? [];
        if (payload?.kind && !alerta.includes(payload.kind)) return;
        incrementStaffUnreadCount();
        dispatchRealtimeEvent("pc:order-created", payload);
        if (getDesktopNotificationsEnabled()) {
          showDesktopNotification("Novo pedido na fila", {
            body: `Pedido ${orderNumber({ id: payload.orderId, number: payload.number })} aguardando atendimento.`,
            tag: `order-created-${payload.orderId}`,
          });
        }
        toast.success(
          `Novo pedido ${orderNumber({ id: payload.orderId, number: payload.number })}`,
        );
      }
    };

    const onOrderStatusUpdated = (payload) => {
      if (user.role === "CLIENTE") {
        queryClient.invalidateQueries({ queryKey: ["my-orders"] });
        if (payload.status === "CANCELADO") {
          const msg = payload.paymentWasPending
            ? "Seu pedido foi cancelado: pagamento não recebido."
            : "Seu pedido foi cancelado.";
          toast.error(msg);
        } else {
          toast.success(
            `Seu pedido agora está: ${getOrderStatusLabel(payload)}`,
          );
        }
        return;
      }

      if (user.role === "TV") {
        queryClient.invalidateQueries({ queryKey: ["tv-orders"] });
        return;
      }

      if (STAFF_ROLES.has(user.role)) {
        queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
        invalidateAdminQueries(queryClient);
        dispatchRealtimeEvent("pc:order-status-updated", payload);
      }
    };

    const onPaymentUpdated = () => {
      if (user.role === "CLIENTE") {
        queryClient.invalidateQueries({ queryKey: ["my-orders"] });
        return;
      }

      if (user.role === "MESA") {
        queryClient.invalidateQueries({ queryKey: ["mesa-orders"] });
        return;
      }

      if (STAFF_ROLES.has(user.role)) {
        queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
        invalidateAdminQueries(queryClient);
      }
    };

    // Pedido mudou sem trocar status (ex.: cliente do iFood pediu cancelamento,
    // painel aceitou o pedido)
    const onOrderUpdated = (payload) => {
      if (!STAFF_ROLES.has(user.role)) return;
      queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
      // Aceito no painel: para a cozinha delivery é um pedido novo (som e destaque)
      if (payload?.aceito && user.role === "COZINHA_DELIVERY") {
        dispatchRealtimeEvent("pc:order-created", payload);
      }
    };

    const onMotoboyLocation = (payload) => {
      dispatchRealtimeEvent("pc:motoboy-location", payload);
    };

    const onChamarGarcom = (payload) => {
      if (!WAITER_CALL_ROLES.has(user.role)) {
        return;
      }

      appendWaiterCall(payload);
      incrementStaffUnreadCount();
      dispatchRealtimeEvent("pc:mesa-chamar-garcom", payload);

      const mesaLabel = payload?.mesaNumber
        ? `Mesa ${payload.mesaNumber}`
        : "Mesa";

      if (getDesktopNotificationsEnabled()) {
        showDesktopNotification("Chamar garçom", {
          body: `${mesaLabel} solicitou atendimento.`,
          tag: `mesa-chamar-garcom-${payload?.mesaId ?? Date.now()}`,
        });
      }

      toast.success(`${mesaLabel} solicitou atendimento`);
    };

    const onConnect = () => {
      setRealtimeStatus("connected");

      if (hasConnectedRef.current) {
        // Pode ter perdido eventos enquanto estava fora: busca tudo de novo.
        queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });
        queryClient.invalidateQueries({ queryKey: ["tv-orders"] });
      }

      if (hasConnectedRef.current && disconnectToastShownRef.current) {
        dispatchRealtimeEvent("pc:realtime-reconnected", { role: user.role });
        toast.success("Conexao em tempo real restabelecida");
      }

      hasConnectedRef.current = true;
      disconnectToastShownRef.current = false;
    };

    const onDisconnect = () => {
      setRealtimeStatus("disconnected");

      if (hasConnectedRef.current && !disconnectToastShownRef.current) {
        toast.error(
          "Conexao em tempo real perdida. Usando fallback de atualizacao.",
        );
        disconnectToastShownRef.current = true;
      }
    };

    const onConnectError = () => {
      setRealtimeStatus("disconnected");
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("order:created", onOrderCreated);
    socket.on("order:status-updated", onOrderStatusUpdated);
    socket.on("order:payment-updated", onPaymentUpdated);
    socket.on("order:updated", onOrderUpdated);
    socket.on("mesa:chamar-garcom", onChamarGarcom);
    socket.on("order:motoboy-location", onMotoboyLocation);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("order:created", onOrderCreated);
      socket.off("order:status-updated", onOrderStatusUpdated);
      socket.off("order:payment-updated", onPaymentUpdated);
      socket.off("order:updated", onOrderUpdated);
      socket.off("mesa:chamar-garcom", onChamarGarcom);
      socket.off("order:motoboy-location", onMotoboyLocation);
      socket.disconnect();
    };
  }, [isAuthenticated, queryClient, token, user]);

  if (!isAuthenticated || SCREENS_WITH_OWN_STATUS.includes(pathname)) {
    return null;
  }

  return <ConnectionBadge status={connectionStatus} />;
}

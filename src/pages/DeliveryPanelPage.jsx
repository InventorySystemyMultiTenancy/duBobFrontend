import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { api } from "../lib/api.js";
import { useAuth } from "../hooks/useAuth.js";
import { useLiveState } from "../lib/useLiveState.js";
import { useRealtimeStatus } from "../lib/realtimeStatus.js";
import { useKioskScreen } from "../lib/useKioskScreen.js";
import { playKitchenAlertTone } from "../lib/playKitchenAlertTone.js";
import { getOrderEta } from "../lib/orderEta.js";
import { isExternalMotoboy } from "../lib/externalMotoboy.js";
import { orderNumber } from "../lib/orderNumber.js";
import { getOrderStatusLabel } from "../lib/orderStatus.js";
import { getRoleHome } from "../lib/roleHome.js";
import { getCustomerName, isIfoodOrder } from "../lib/orderCustomer.js";
import {
  formatPhone,
  getCustomerPhone,
  getExtraNotes,
  getItemDetails,
  getItemName,
  getOrderKind,
  getReference,
  getSubtotal,
  isAwaitingAcceptance,
  isDeliveryPanelOrder,
  isPaid,
  isStoreDelivery,
  money,
  paymentMethodLabel,
  printDeliveryReceipt,
} from "../lib/deliveryPanel.js";
import {
  ConnectionLostBanner,
  FullscreenButton,
  LiveStatusPill,
} from "../components/LiveStatus.jsx";
import IfoodOrderPanel from "../components/IfoodOrderPanel.jsx";
import StoreCancelPanel from "../components/StoreCancelPanel.jsx";

// Painel Delivery: chegam os pedidos do site e do iFood. Quem atende vê tudo
// do pedido, aceita (acertando se o cliente já pagou) e imprime o papel da
// entrega, ou recusa com o motivo (o cliente do site recebe no WhatsApp; no
// iFood vale o cancelamento do iFood). O resto também é aqui: preparar, marcar
// pronto, despachar e confirmar a entrega (não existe mais a cozinha delivery).

const PAY_METHODS = [
  { value: "PIX", label: "Pix" },
  { value: "CREDITO", label: "Crédito" },
  { value: "DEBITO", label: "Débito" },
];

const errorMessage = (error, fallback) =>
  error?.response?.data?.error?.message ?? error?.response?.data?.message ?? fallback;

const minutesSince = (iso, now) =>
  Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

function KindChip({ order }) {
  const ifood = isIfoodOrder(order);
  const cls = ifood
    ? "bg-red-600 text-white"
    : order.isPickup
      ? "bg-sky-100 text-sky-800"
      : "bg-orange-100 text-orange-800";
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-extrabold uppercase ${cls}`}>
      {ifood ? "iFood · " : "Site · "}
      {getOrderKind(order)}
    </span>
  );
}

function PaymentBadge({ order }) {
  return isPaid(order) ? (
    <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-extrabold text-green-800">
      ✓ Pago · {paymentMethodLabel(order)}
    </span>
  ) : (
    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
      Não pago · {paymentMethodLabel(order)}
    </span>
  );
}

// Escolha de como o cliente pagou (ou "paga na entrega")
function PaymentChoice({ onPaid, onUnpaid, unpaidLabel, busy }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">O cliente já pagou?</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PAY_METHODS.map((method) => (
          <button
            key={method.value}
            type="button"
            disabled={busy}
            onClick={() => onPaid(method.value)}
            className="ui-btn ui-btn-sm ui-btn-success"
          >
            Pagou · {method.label}
          </button>
        ))}
      </div>
      {onUnpaid && (
        <button
          type="button"
          disabled={busy}
          onClick={onUnpaid}
          className="ui-btn ui-btn-accent w-full border-2 border-gold py-3 text-base hover:border-primary"
        >
          {unpaidLabel}
        </button>
      )}
    </div>
  );
}

function OrderDetails({ order }) {
  const phone = getCustomerPhone(order);
  const reference = getReference(order);
  const extras = getExtraNotes(order);
  const deliveryFee = Number(order.deliveryFee ?? 0);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-gray-50 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Cliente</p>
          <p className="text-lg font-extrabold text-gray-900">{getCustomerName(order) || "Cliente"}</p>
          {phone ? (
            <a href={`tel:${phone.replace(/\D/g, "")}`} className="text-base font-bold text-primary underline">
              {formatPhone(phone)}
            </a>
          ) : (
            <p className="text-sm text-gray-500">Sem telefone</p>
          )}
        </div>
        <div className="rounded-2xl bg-gray-50 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-gray-500">
            {isStoreDelivery(order) ? "Endereço de entrega" : "Retirada"}
          </p>
          {isStoreDelivery(order) ? (
            <>
              <p className="text-base font-bold text-gray-900">{order.deliveryAddress || "Endereço não informado"}</p>
              {reference && <p className="text-sm text-gray-700">Ref: {reference}</p>}
            </>
          ) : (
            <p className="text-base font-bold text-gray-900">{getOrderKind(order)}</p>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 p-3">
        <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Itens</p>
        <ul className="mt-1 divide-y divide-gray-100">
          {(order.items ?? []).map((item) => (
            <li key={item.id} className="py-2">
              <div className="flex justify-between gap-3">
                <p className="font-extrabold text-gray-900">
                  {Number(item.quantity ?? 1)}x {getItemName(item)}
                </p>
                <p className="whitespace-nowrap font-bold text-gray-700">{money(item.totalPrice)}</p>
              </div>
              {getItemDetails(item).map((line) => (
                <p key={line} className="pl-4 text-sm text-gray-600">
                  {line}
                </p>
              ))}
            </li>
          ))}
        </ul>
        <div className="mt-2 space-y-0.5 border-t border-gray-200 pt-2 text-sm">
          <p className="flex justify-between">
            <span>Subtotal</span>
            <span>{money(getSubtotal(order))}</span>
          </p>
          {deliveryFee > 0 && (
            <p className="flex justify-between">
              <span>Taxa de entrega</span>
              <span>{money(deliveryFee)}</span>
            </p>
          )}
          <p className="flex justify-between text-lg font-extrabold text-gray-900">
            <span>Total</span>
            <span>{money(order.total)}</span>
          </p>
        </div>
      </div>

      {extras.length > 0 && (
        <div className="rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-200">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Observações</p>
          {extras.map((part) => (
            <p key={part} className="text-sm font-semibold text-amber-900">
              {part}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function NewOrderCard({ order, now, onAccept, accepting, onRefuse, refusing }) {
  const [choosingPayment, setChoosingPayment] = useState(false);
  const ifood = isIfoodOrder(order);
  // Pedido do site sem pagamento confirmado: pergunta antes de aceitar
  const askPayment = !ifood && !isPaid(order);
  const waited = minutesSince(order.createdAt, now);

  return (
    <article className="ui-card overflow-hidden border-2 border-primary/30">
      <header className="flex flex-wrap items-center justify-between gap-2 bg-primary/5 px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="font-display text-3xl font-black text-primary">{orderNumber(order)}</span>
          <KindChip order={order} />
        </div>
        <div className="flex items-center gap-2">
          <PaymentBadge order={order} />
          <span
            className={`rounded-full px-3 py-1 text-xs font-extrabold ${
              waited >= 5 ? "bg-red-600 text-white" : "bg-gray-100 text-gray-700"
            }`}
          >
            {formatTime(order.createdAt)} · {waited < 1 ? "agora" : `há ${waited} min`}
          </span>
        </div>
      </header>

      <div className="space-y-3 p-4">
        <OrderDetails order={order} />
        {ifood && <IfoodOrderPanel order={order} canCancel />}
        {ifood && !order.externalPayload?.confirmado && (
          <p className="rounded-2xl bg-red-600 p-3 text-center text-sm font-extrabold text-white">
            ⏱ Aceite logo: o iFood cancela sozinho em poucos minutos.
          </p>
        )}

        {choosingPayment ? (
          <div className="rounded-2xl bg-green-50 p-3 ring-1 ring-green-200">
            <PaymentChoice
              busy={accepting}
              onPaid={(forma) => onAccept({ order, pagamento: "PAGO", formaPagamento: forma })}
              onUnpaid={() => onAccept({ order, pagamento: "NA_ENTREGA" })}
              unpaidLabel={
                order.isPickup ? "Ainda não pagou: paga na retirada" : "Ainda não pagou: paga na entrega"
              }
            />
            <button
              type="button"
              onClick={() => setChoosingPayment(false)}
              className="mt-2 w-full py-1 text-xs font-bold text-gray-500"
            >
              Voltar
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={accepting || refusing}
            onClick={() => (askPayment ? setChoosingPayment(true) : onAccept({ order }))}
            className="ui-btn ui-btn-lg ui-btn-success w-full text-lg"
          >
            {accepting ? "Aceitando..." : "✓ Aceitar e imprimir"}
          </button>
        )}

        {ifood ? (
          <p className="text-center text-xs text-gray-500">
            Para recusar um pedido do iFood, use “Cancelar pedido” acima: o motivo vai para o iFood.
          </p>
        ) : (
          <>
            <StoreCancelPanel
              order={order}
              recusar
              cancelling={refusing}
              disabled={accepting}
              onConfirm={(motivo) => onRefuse({ orderId: order.id, motivo })}
            />
            <p className="text-center text-xs text-gray-500">
              Ao recusar, o cliente recebe o motivo no WhatsApp.
            </p>
          </>
        )}
      </div>
    </article>
  );
}

// Pronto para sair: entrega própria no "Pronto" ou retirada pronta (o
// entregador do iFood também retira no balcão)
function isReadyToLeave(order) {
  if (order.isPickup) return order.status === "PRONTO" || order.status === "SAIU_PARA_ENTREGA";
  return order.status === "PRONTO";
}

const EXTERNAL_MOTOBOY = "EXTERNO";

function DispatchBox({ order, motoboys, onDispatch, busy }) {
  const [motoboyId, setMotoboyId] = useState(EXTERNAL_MOTOBOY);
  const ifoodCourier = isIfoodOrder(order) && getOrderKind(order) === "Entregador do iFood";

  if (order.isPickup) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => onDispatch({ order, action: "RETIROU" })}
        className="ui-btn ui-btn-success w-full"
      >
        {busy ? "Salvando..." : ifoodCourier ? "✓ Entregador do iFood pegou" : "✓ Cliente retirou"}
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={motoboyId}
        onChange={(event) => setMotoboyId(event.target.value)}
        disabled={busy}
        className="ui-input min-w-0 flex-1"
        aria-label="Motoboy"
      >
        <option value={EXTERNAL_MOTOBOY}>Motoboy de fora</option>
        {motoboys.map((motoboy) => (
          <option key={motoboy.id} value={motoboy.id}>
            {motoboy.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={busy}
        onClick={() => onDispatch({ order, action: "SAIU", motoboyId })}
        className="ui-btn ui-btn-success"
      >
        {busy ? "Salvando..." : "🛵 Motoboy pegou"}
      </button>
    </div>
  );
}

// Aceito e ainda sendo preparado
function isPreparing(order) {
  return order.status === "RECEBIDO" || order.status === "PREPARANDO";
}

// Itens bem grandes para quem prepara, já abertos
function PrepItems({ order }) {
  const extras = getExtraNotes(order);
  return (
    <div className="mt-3 space-y-2">
      <ul className="space-y-2">
        {(order.items ?? []).map((item) => (
          <li key={item.id} className="rounded-2xl bg-accent/60 p-3">
            <p className="break-words text-xl font-black text-primary sm:text-2xl">
              <span className="mr-2 inline-block rounded-full bg-secondary px-3 text-white">
                {Number(item.quantity ?? 1)}×
              </span>
              {getItemName(item)}
            </p>
            {getItemDetails(item).map((line) => (
              <p
                key={line}
                className={`mt-1 break-words text-lg font-bold ${
                  line.startsWith("Obs:")
                    ? "rounded-xl border-2 border-amber-300 bg-amber-100 px-3 py-1 text-amber-900"
                    : line.startsWith("Sem:")
                      ? "text-red-600"
                      : line.startsWith("Adicionais:")
                        ? "text-secondary"
                        : "text-primary"
                }`}
              >
                {line}
              </p>
            ))}
          </li>
        ))}
      </ul>
      {extras.length > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-base font-bold text-amber-900 ring-1 ring-amber-200">
          {extras.join(" · ")}
        </p>
      )}
    </div>
  );
}

// Entrega que já saiu: com motoboy nosso termina com o código do cliente
function FinishDeliveryBox({ order, onConfirmCode, onDispatch, busy }) {
  const [code, setCode] = useState("");
  if (isIfoodOrder(order) || isExternalMotoboy(order.assignedMotoboyId) || !order.assignedMotoboyId) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => onDispatch({ order, action: "ENTREGUE" })}
        className="ui-btn ui-btn-success w-full"
      >
        {busy ? "Salvando..." : "✓ Marcar entregue"}
      </button>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirmCode({ order, code });
        setCode("");
      }}
    >
      <input
        type="text"
        inputMode="numeric"
        maxLength={4}
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))}
        placeholder="0000"
        aria-label="Código do cliente"
        className="ui-input w-24 text-center text-lg font-bold tracking-widest"
      />
      <button type="submit" disabled={busy || code.length !== 4} className="ui-btn ui-btn-success flex-1">
        {busy ? "Confirmando..." : "✓ Confirmar entrega (código do cliente)"}
      </button>
    </form>
  );
}

function ActiveOrderCard({
  order,
  onSetPayment,
  settingPayment,
  onCancel,
  cancelling,
  motoboys,
  onDispatch,
  dispatching,
  onReady,
  markingReady,
  onConfirmCode,
  confirmingCode,
  now,
}) {
  const [open, setOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const ifood = isIfoodOrder(order);
  const ready = isReadyToLeave(order);
  const preparing = isPreparing(order);
  const onTheWay = order.status === "SAIU_PARA_ENTREGA" && !order.isPickup;
  const eta = preparing ? getOrderEta(order, new Date(now)) : null;
  const statusLabel =
    order.status === "ENTREGUE"
      ? "Entregue · aguardando pagamento"
      : preparing
      ? "Em preparo"
      : ready
        ? order.isPickup
          ? "Pronto · esperando retirar"
          : "Pronto · esperando o motoboy"
        : getOrderStatusLabel(order);

  return (
    <article
      className={`ui-card p-3 ${
        ready ? "border-2 border-green-500" : eta?.isOverdue ? "border-2 border-red-500" : ""
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex items-center gap-3 text-left">
          <span className="font-display text-2xl font-black text-primary">{orderNumber(order)}</span>
          <span>
            <span className="block font-extrabold text-gray-900">{getCustomerName(order) || "Cliente"}</span>
            <span className="block text-xs font-semibold text-gray-500">
              {getOrderKind(order)} · {statusLabel}
            </span>
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {eta && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                eta.isOverdue ? "bg-red-600 text-white" : "bg-gray-100 text-gray-700"
              }`}
            >
              ⏱ {eta.elapsedMinutes} min
            </span>
          )}
          <PaymentBadge order={order} />
          <span className="text-sm font-extrabold text-gray-900">{money(order.total)}</span>
        </div>
      </div>

      {preparing && !open && <PrepItems order={order} />}

      {preparing && (
        <button
          type="button"
          disabled={markingReady}
          onClick={() => onReady(order)}
          className="ui-btn ui-btn-lg ui-btn-success mt-3 w-full text-lg"
        >
          {markingReady ? "Salvando..." : order.isPickup ? "✓ Pronto para retirada" : "✓ Marcar pronto"}
        </button>
      )}

      <div className="mt-2 flex flex-wrap gap-2">
        {!isPaid(order) && !paying && (
          <button type="button" onClick={() => setPaying(true)} className="ui-btn ui-btn-sm ui-btn-success">
            Marcar como pago
          </button>
        )}
        <button type="button" onClick={() => printDeliveryReceipt(order)} className="ui-btn ui-btn-sm ui-btn-outline">
          🖨 Imprimir
        </button>
        <button type="button" onClick={() => setOpen((v) => !v)} className="ui-btn ui-btn-sm ui-btn-ghost">
          {open ? "Esconder" : "Ver pedido"}
        </button>
      </div>

      {ready && (
        <div className="mt-3">
          <DispatchBox order={order} motoboys={motoboys} onDispatch={onDispatch} busy={dispatching} />
        </div>
      )}

      {onTheWay && (
        <div className="mt-3">
          <FinishDeliveryBox
            order={order}
            onConfirmCode={onConfirmCode}
            onDispatch={onDispatch}
            busy={dispatching || confirmingCode}
          />
        </div>
      )}

      {paying && (
        <div className="mt-3 rounded-2xl bg-green-50 p-3 ring-1 ring-green-200">
          <PaymentChoice
            busy={settingPayment}
            onPaid={(forma) => {
              onSetPayment({ orderId: order.id, paymentStatus: "APROVADO", paymentMethod: forma });
              setPaying(false);
            }}
            onUnpaid={() => setPaying(false)}
            unpaidLabel="Voltar"
          />
        </div>
      )}

      {open && (
        <div className="mt-3 space-y-3">
          <OrderDetails order={order} />
          {ifood ? (
            <IfoodOrderPanel order={order} canCancel />
          ) : (
            <StoreCancelPanel
              order={order}
              cancelling={cancelling}
              onConfirm={(motivo) => onCancel({ orderId: order.id, motivo })}
            />
          )}
        </div>
      )}
    </article>
  );
}

export default function DeliveryPanelPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, logout } = useAuth();
  const isPanelUser = user?.role === "PAINEL_DELIVERY";
  const kiosk = useKioskScreen({ auto: isPanelUser });
  const realtimeStatus = useRealtimeStatus();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const {
    data: orders = [],
    isLoading,
    isLoadingError,
    isRefetchError,
    dataUpdatedAt,
  } = useQuery({
    // Entregue e ainda não pago continua aqui até ser pago
    queryKey: ["kitchen-orders", "painel"],
    queryFn: async () => (await api.get("/orders", { params: { naoPagos: "1" } })).data?.data ?? [],
    refetchInterval: realtimeStatus === "connected" ? 30_000 : 10_000,
    refetchIntervalInBackground: true,
  });
  const live = useLiveState({ dataUpdatedAt, fetchFailed: isLoadingError || isRefetchError });

  const panelOrders = useMemo(
    () => orders.filter((order) => order.status !== "CANCELADO" && isDeliveryPanelOrder(order)),
    [orders],
  );
  const newOrders = useMemo(() => panelOrders.filter(isAwaitingAcceptance), [panelOrders]);
  const acceptedOrders = useMemo(
    () => panelOrders.filter((order) => !isAwaitingAcceptance(order)),
    [panelOrders],
  );
  // Prontos para sair primeiro (o mais antigo em cima), depois o resto
  const readyOrders = useMemo(() => acceptedOrders.filter(isReadyToLeave), [acceptedOrders]);
  // Fila do preparo: quem chegou primeiro fica em cima
  const preparingOrders = useMemo(
    () =>
      acceptedOrders
        .filter(isPreparing)
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)),
    [acceptedOrders],
  );
  // Saiu para entrega ou entregue faltando pagar
  const activeOrders = useMemo(
    () => acceptedOrders.filter((order) => !isReadyToLeave(order) && !isPreparing(order)).reverse(),
    [acceptedOrders],
  );

  const { data: motoboys = [] } = useQuery({
    queryKey: ["admin-motoboys"],
    queryFn: async () => (await api.get("/admin/motoboys")).data?.data ?? [],
    staleTime: 60_000,
  });

  // Aviso quando um pedido fica pronto
  const readyKey = readyOrders.map((order) => order.id).join(",");
  const [seenReady, setSeenReady] = useState(readyKey);
  useEffect(() => {
    const before = new Set(seenReady.split(",").filter(Boolean));
    if (readyOrders.some((order) => !before.has(order.id))) playKitchenAlertTone("new-order");
    if (readyKey !== seenReady) setSeenReady(readyKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyKey]);

  // Toca enquanto houver pedido esperando (a cada 30 s e quando chega um novo)
  const waitingKey = newOrders.map((order) => order.id).join(",");
  useEffect(() => {
    if (!waitingKey) return undefined;
    playKitchenAlertTone("new-order");
    const id = window.setInterval(() => playKitchenAlertTone("new-order"), 30_000);
    return () => window.clearInterval(id);
  }, [waitingKey]);

  // Pedido em preparo que passou do tempo: avisa uma vez
  const overdueKey = preparingOrders
    .filter((order) => getOrderEta(order, new Date(now))?.isOverdue)
    .map((order) => order.id)
    .join(",");
  const seenOverdueRef = useRef(new Set());
  useEffect(() => {
    const ids = overdueKey.split(",").filter(Boolean);
    const isNew = ids.some((id) => !seenOverdueRef.current.has(id));
    seenOverdueRef.current = new Set(ids);
    if (isNew) playKitchenAlertTone("overdue");
  }, [overdueKey]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["kitchen-orders"] });

  const accept = useMutation({
    mutationFn: async ({ order, pagamento, formaPagamento }) =>
      (await api.post(`/orders/${order.id}/aceitar`, { pagamento, formaPagamento })).data?.data,
    onSuccess: (data, { order, pagamento, formaPagamento }) => {
      toast.success(`Pedido ${orderNumber(order)} aceito e em preparo.`);
      const paid =
        pagamento === "PAGO"
          ? { paymentStatus: "APROVADO", paymentMethod: formaPagamento }
          : {};
      printDeliveryReceipt({ ...order, ...paid, externalPayload: data?.externalPayload ?? order.externalPayload });
      refresh();
    },
    onError: (error) => {
      toast.error(errorMessage(error, "Não foi possível aceitar o pedido."), { duration: 8000 });
      refresh();
    },
  });

  const cancel = useMutation({
    mutationFn: async ({ orderId, motivo, avisarCliente }) =>
      (await api.patch(`/orders/${orderId}/cancel`, { motivo, avisarCliente })).data?.data,
    onSuccess: (data, { avisarCliente }) => {
      const whatsapp = data?.whatsapp;
      if (avisarCliente && whatsapp && !whatsapp.avisado) {
        toast(`Pedido recusado. O WhatsApp não foi enviado (${whatsapp.erro}): avise o cliente por telefone.`, {
          icon: "⚠️",
          duration: 12000,
        });
      } else if (data?.estorno?.tipo === "MANUAL") {
        toast("Pedido cancelado. Lembre de devolver o valor ao cliente.", { icon: "⚠️", duration: 10000 });
      } else {
        toast.success(avisarCliente ? "Pedido recusado e cliente avisado no WhatsApp." : "Pedido cancelado.");
      }
      refresh();
    },
    onError: (error) =>
      toast.error(errorMessage(error, "Não foi possível cancelar o pedido."), { duration: 10000 }),
  });

  // Terminou o preparo. Retirada pronta já fica esperando o cliente no balcão.
  const ready = useMutation({
    mutationFn: async (order) => {
      const setStatus = (status) => api.patch(`/orders/${order.id}/status`, { status });
      if (order.status === "RECEBIDO") await setStatus("PREPARANDO");
      await setStatus(order.isPickup ? "SAIU_PARA_ENTREGA" : "PRONTO");
    },
    onSuccess: (_data, order) => {
      toast.success(`Pedido ${orderNumber(order)} pronto.`);
      refresh();
    },
    onError: (error) => {
      toast.error(errorMessage(error, "Não foi possível marcar como pronto."), { duration: 8000 });
      refresh();
    },
  });

  const confirmCode = useMutation({
    mutationFn: async ({ order, code }) => api.post(`/orders/${order.id}/confirm-delivery`, { code }),
    onSuccess: (_data, { order }) => {
      toast.success(`Pedido ${orderNumber(order)} entregue.`);
      refresh();
    },
    onError: (error) => toast.error(errorMessage(error, "Código inválido."), { duration: 8000 }),
  });

  // Motoboy pegou (entrega) ou cliente/entregador do iFood retirou
  const dispatch = useMutation({
    mutationFn: async ({ order, action, motoboyId }) => {
      const setStatus = (status) => api.patch(`/orders/${order.id}/status`, { status });
      if (action === "RETIROU") {
        if (order.status === "PRONTO") await setStatus("SAIU_PARA_ENTREGA");
        await setStatus("ENTREGUE");
        return;
      }
      if (action === "ENTREGUE") {
        await setStatus("ENTREGUE");
        return;
      }
      if (motoboyId && motoboyId !== EXTERNAL_MOTOBOY) {
        await api.patch(`/orders/${order.id}/assign-motoboy`, { motoboyId });
      }
      await setStatus("SAIU_PARA_ENTREGA");
    },
    onSuccess: (_data, { order, action, motoboyId }) => {
      const motoboy = motoboys.find((item) => item.id === motoboyId);
      toast.success(
        action === "RETIROU" || action === "ENTREGUE"
          ? `Pedido ${orderNumber(order)} entregue.`
          : motoboy
            ? `Pedido ${orderNumber(order)} saiu com ${motoboy.name}.`
            : `Pedido ${orderNumber(order)} saiu para entrega.`,
      );
      refresh();
    },
    onError: (error) => {
      toast.error(errorMessage(error, "Não foi possível atualizar o pedido."), { duration: 8000 });
      refresh();
    },
  });

  // Pagamentos da maquininha que não deram baixa sozinhos (mais de um pedido
  // com o mesmo valor): quem está no painel confirma qual foi pago
  const { data: paymentsToConfirm = [] } = useQuery({
    queryKey: ["delivery-panel-payments"],
    queryFn: async () => (await api.get("/delivery-panel/payments")).data?.data ?? [],
    refetchInterval: 30_000,
    retry: false,
  });
  const confirmable = paymentsToConfirm.filter((payment) => payment.candidatos?.length > 0);

  const linkPayment = useMutation({
    mutationFn: async ({ paymentId, orderId }) =>
      (await api.post(`/delivery-panel/payments/${paymentId}/link`, { orderId })).data?.data,
    onSuccess: () => {
      toast.success("Pagamento confirmado e pedido marcado como pago.");
      queryClient.invalidateQueries({ queryKey: ["delivery-panel-payments"] });
      refresh();
    },
    onError: (error) =>
      toast.error(errorMessage(error, "Não foi possível confirmar o pagamento."), { duration: 8000 }),
  });

  const setPayment = useMutation({
    mutationFn: async ({ orderId, paymentStatus, paymentMethod }) =>
      (await api.patch(`/orders/${orderId}/payment-status`, { paymentStatus, paymentMethod })).data?.data,
    onSuccess: (_data, { paymentStatus }) => {
      toast.success(paymentStatus === "APROVADO" ? "Pagamento registrado." : "Pagamento atualizado.");
      refresh();
    },
    onError: (error) => toast.error(errorMessage(error, "Não foi possível mudar o pagamento.")),
  });

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900">
      <header className="sticky top-0 z-30 bg-primary text-white shadow-lg">
        <ConnectionLostBanner live={live} />
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img src="/LogoDuBob.png" alt="Dubob" className="h-10 w-10 rounded-xl object-contain" />
            <div>
              <h1 className="font-display text-xl font-bold leading-tight sm:text-2xl">Painel Delivery</h1>
              <p className="text-xs font-bold text-gold">
                {newOrders.length === 0
                  ? "Nenhum pedido esperando"
                  : newOrders.length === 1
                    ? "1 pedido esperando aceite"
                    : `${newOrders.length} pedidos esperando aceite`}
                {preparingOrders.length > 0 && ` · ${preparingOrders.length} em preparo`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <LiveStatusPill live={live} />
            <FullscreenButton kiosk={kiosk} />
            <button
              type="button"
              onClick={isPanelUser ? logout : () => navigate(getRoleHome(user))}
              className="ui-btn ui-btn-sm ui-btn-on-dark"
            >
              {isPanelUser ? "Sair" : "Voltar"}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[96rem] gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section>
          <h2 className="mb-3 font-display text-2xl font-bold text-primary">
            Novos pedidos {newOrders.length > 0 && `(${newOrders.length})`}
          </h2>
          {isLoading ? (
            <p className="text-gray-500">Carregando pedidos...</p>
          ) : newOrders.length === 0 ? (
            <div className="rounded-[2rem] border-2 border-dashed border-primary/20 bg-white/70 px-6 py-6 text-center">
              <p className="font-display text-2xl font-bold text-primary">Sem pedidos novos</p>
              <p className="mt-2 font-bold text-gray-500">
                Os pedidos do site e do iFood aparecem aqui com som.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {newOrders.map((order) => (
                <NewOrderCard
                  key={order.id}
                  order={order}
                  now={now}
                  onAccept={accept.mutate}
                  accepting={accept.isPending && accept.variables?.order?.id === order.id}
                  onRefuse={({ orderId, motivo }) => cancel.mutate({ orderId, motivo, avisarCliente: true })}
                  refusing={cancel.isPending && cancel.variables?.orderId === order.id}
                />
              ))}
            </div>
          )}

          <h2 className="mb-3 mt-8 font-display text-2xl font-bold text-primary">
            Em preparo {preparingOrders.length > 0 && `(${preparingOrders.length})`}
          </h2>
          {preparingOrders.length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-sm font-semibold text-gray-500">
              Nenhum pedido para preparar.
            </p>
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {preparingOrders.map((order) => (
                <ActiveOrderCard
                  key={order.id}
                  order={order}
                  now={now}
                  onReady={ready.mutate}
                  markingReady={ready.isPending && ready.variables?.id === order.id}
                  onSetPayment={setPayment.mutate}
                  settingPayment={setPayment.isPending && setPayment.variables?.orderId === order.id}
                  onCancel={({ orderId, motivo }) => cancel.mutate({ orderId, motivo, avisarCliente: true })}
                  cancelling={cancel.isPending && cancel.variables?.orderId === order.id}
                />
              ))}
            </div>
          )}
        </section>

        <section>
          {confirmable.length > 0 && (
            <div className="mb-6 rounded-[1.5rem] border-2 border-amber-300 bg-amber-50 p-4">
              <h2 className="font-display text-xl font-bold text-amber-800">
                Confirme o pagamento
              </h2>
              <div className="mt-3 space-y-3">
                {confirmable.map((payment) => (
                  <div key={payment.id} className="rounded-2xl bg-white p-3 shadow-sm">
                    <p className="text-sm font-bold text-gray-900">
                      Pagamento de {money(payment.amount)} na maquininha
                      {payment.date ? ` às ${formatTime(payment.date)}` : ""}.
                    </p>
                    <p className="text-xs font-semibold text-gray-500">
                      {payment.candidatos.length === 1
                        ? "Esse pedido tem esse valor. É ele?"
                        : `${payment.candidatos.length} pedidos com esse valor. Qual foi pago?`}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {payment.candidatos.map((order) => (
                        <button
                          key={order.id}
                          type="button"
                          disabled={linkPayment.isPending}
                          onClick={() => linkPayment.mutate({ paymentId: payment.id, orderId: order.id })}
                          className="ui-btn ui-btn-sm ui-btn-success"
                        >
                          {orderNumber(order)} · {getCustomerName(order) || "Cliente"}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {readyOrders.length > 0 && (
            <div className="mb-6">
              <h2 className="mb-3 font-display text-2xl font-bold text-green-700">
                Prontos para sair ({readyOrders.length})
              </h2>
              <div className="space-y-3">
                {readyOrders.map((order) => (
                  <ActiveOrderCard
                    key={order.id}
                    order={order}
                    onSetPayment={setPayment.mutate}
                    settingPayment={setPayment.isPending && setPayment.variables?.orderId === order.id}
                    onCancel={({ orderId, motivo }) => cancel.mutate({ orderId, motivo, avisarCliente: true })}
                    cancelling={cancel.isPending && cancel.variables?.orderId === order.id}
                    motoboys={motoboys}
                    onDispatch={dispatch.mutate}
                    dispatching={dispatch.isPending && dispatch.variables?.order?.id === order.id}
                  />
                ))}
              </div>
            </div>
          )}
          <h2 className="mb-3 font-display text-2xl font-bold text-primary">
            Saíram ou faltam pagar {activeOrders.length > 0 && `(${activeOrders.length})`}
          </h2>
          {activeOrders.length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-sm font-semibold text-gray-500">
              Nenhum pedido na rua.
            </p>
          ) : (
            <div className="space-y-3">
              {activeOrders.map((order) => (
                <ActiveOrderCard
                  key={order.id}
                  order={order}
                  onSetPayment={setPayment.mutate}
                  settingPayment={setPayment.isPending && setPayment.variables?.orderId === order.id}
                  onCancel={({ orderId, motivo }) => cancel.mutate({ orderId, motivo, avisarCliente: true })}
                  cancelling={cancel.isPending && cancel.variables?.orderId === order.id}
                  onDispatch={dispatch.mutate}
                  dispatching={dispatch.isPending && dispatch.variables?.order?.id === order.id}
                  onConfirmCode={confirmCode.mutate}
                  confirmingCode={confirmCode.isPending && confirmCode.variables?.order?.id === order.id}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

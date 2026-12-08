import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { api } from "../lib/api.js";
import { isIntegrated, useMpTerminals } from "../lib/mpTerminals.js";
import { orderNumber } from "../lib/orderNumber.js";
import { getCustomerName } from "../lib/orderCustomer.js";
import { getOrderStatusLabel } from "../lib/orderStatus.js";

import PageHeader from "../components/PageHeader.jsx";

const POS_KEY = ["admin-delivery-pos"];
const PAYMENTS_KEY = "admin-delivery-pos-payments";

const errorMessage = (error, fallback) =>
  error?.response?.data?.error?.message || fallback;

const money = (value) =>
  Number(value ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const dateTime = (value) =>
  value
    ? new Date(value).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

const STATUS = {
  approved: { label: "Aprovado", className: "bg-green-500/10 text-green-700" },
  authorized: { label: "Autorizado", className: "bg-green-500/10 text-green-700" },
  pending: { label: "Pendente", className: "bg-amber-500/10 text-amber-700" },
  in_process: { label: "Em análise", className: "bg-amber-500/10 text-amber-700" },
  rejected: { label: "Recusado", className: "bg-red-500/10 text-red-600" },
  cancelled: { label: "Cancelado", className: "bg-gray-200 text-gray-600" },
  refunded: { label: "Estornado", className: "bg-gray-200 text-gray-600" },
  charged_back: { label: "Contestado", className: "bg-red-500/10 text-red-600" },
};

const PAYMENT_TYPE = {
  credit_card: "Crédito",
  debit_card: "Débito",
  prepaid_card: "Pré-pago",
  bank_transfer: "Pix",
  account_money: "Saldo MP",
};

const DAY_OPTIONS = [
  { value: 1, label: "Hoje" },
  { value: 2, label: "2 dias" },
  { value: 7, label: "7 dias" },
  { value: 30, label: "30 dias" },
];

function PosCard({ pos, isLoading }) {
  const queryClient = useQueryClient();
  const { data: terminals = [] } = useMpTerminals(Boolean(pos));
  const posTerminals = pos
    ? terminals.filter(
        (terminal) =>
          (terminal.posId && terminal.posId === String(pos.posId)) ||
          (terminal.externalPosId && terminal.externalPosId === pos.posExternalId),
      )
    : [];

  const mutation = useMutation({
    mutationFn: async () =>
      (await api.post("/admin/settings/payment/mercadopago/delivery-pos")).data?.data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: POS_KEY });
      queryClient.invalidateQueries({ queryKey: [PAYMENTS_KEY] });
      toast.success("Caixa do delivery pronto.");
    },
    onError: (error) =>
      toast.error(errorMessage(error, "Erro ao preparar o caixa do delivery."), {
        duration: 10000,
      }),
  });

  return (
    <div className="ui-card p-5">
      <h2 className="font-semibold text-gray-900">Caixa do delivery</h2>
      <p className="mt-0.5 text-xs text-gray-500">
        A maquininha que o motoboy leva fica neste caixa. Quando um pagamento
        aprovado cai nele com o mesmo valor de um pedido de delivery “pagar na
        entrega”, o sistema dá baixa sozinho.
      </p>

      {isLoading ? (
        <p className="mt-4 text-sm text-gray-400">Carregando...</p>
      ) : pos ? (
        <div className="mt-4 space-y-2 rounded-2xl bg-gray-50 p-3 text-xs">
          <p>
            <span className="text-gray-500">Nome do caixa: </span>
            <span className="font-semibold text-gray-900">{pos.name}</span>
          </p>
          <p>
            <span className="text-gray-500">ID no Mercado Pago: </span>
            <span className="font-mono">{pos.posId}</span>
            {pos.posExternalId ? (
              <span className="font-mono text-gray-500"> · {pos.posExternalId}</span>
            ) : null}
          </p>
          <div>
            <span className="text-gray-500">Maquininha neste caixa: </span>
            {posTerminals.length ? (
              posTerminals.map((terminal) => (
                <span key={terminal.id} className="mr-2 font-mono">
                  {terminal.id}
                  {isIntegrated(terminal) ? (
                    <span className="ml-1 font-sans text-amber-600">
                      (em modo integrado: para o motoboy digitar o valor, ela
                      precisa estar no modo normal)
                    </span>
                  ) : null}
                </span>
              ))
            ) : (
              <span className="text-amber-600">
                nenhuma. No app do Mercado Pago, vincule a maquininha do
                motoboy ao caixa “{pos.name}”.
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-dashed border-gray-200 p-4 text-sm text-gray-500">
          Nenhum caixa do delivery ainda. Se você já criou um caixa chamado
          “Dubob Delivery” no Mercado Pago, o sistema usa ele; senão, cria.
        </div>
      )}

      <button
        type="button"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate()}
        className="mt-3 rounded-full bg-secondary px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
      >
        {mutation.isPending
          ? "Preparando..."
          : pos
            ? "Procurar o caixa de novo"
            : "Criar / vincular caixa Dubob Delivery"}
      </button>
    </div>
  );
}

// Pedidos em aberto com o mesmo valor do pagamento, para ligar à mão
function LinkCandidates({ payment, onLink, linking }) {
  const candidatos = payment.candidatos ?? [];
  if (!candidatos.length) {
    return (
      <p className="mt-2 rounded-xl bg-gray-50 px-3 py-2 text-[11px] text-gray-500">
        Nenhum pedido em aberto com esse valor.
      </p>
    );
  }
  return (
    <div className="mt-2 space-y-1.5 rounded-xl bg-amber-50/60 p-2">
      <p className="px-1 text-[10px] font-semibold uppercase text-amber-700">
        Pedidos em aberto com esse valor
      </p>
      {candidatos.map((order) => (
        <div
          key={order.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2"
        >
          <div className="min-w-0 text-[11px] text-gray-600">
            <span className="font-semibold text-gray-900">{orderNumber(order)}</span>{" "}
            {getCustomerName(order) || "Cliente"} · {dateTime(order.createdAt)} ·{" "}
            {getOrderStatusLabel(order)}
            {order.address && !order.isPickup ? (
              <span className="block truncate text-gray-400">{order.address}</span>
            ) : null}
          </div>
          <button
            type="button"
            disabled={linking}
            onClick={() => onLink(order.id)}
            className="rounded-full bg-green-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            {linking ? "Ligando..." : "Ligar"}
          </button>
        </div>
      ))}
    </div>
  );
}

function PaymentsList({ hasPos }) {
  const [days, setDays] = useState(2);
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: [PAYMENTS_KEY, days],
    queryFn: async () =>
      (
        await api.get("/admin/settings/payment/mercadopago/delivery-pos/payments", {
          params: { days },
        })
      ).data?.data ?? { payments: [] },
    enabled: hasPos,
    refetchInterval: 30_000,
    retry: false,
  });
  const queryClient = useQueryClient();
  const link = useMutation({
    mutationFn: async ({ paymentId, orderId }) =>
      (
        await api.post(
          `/admin/settings/payment/mercadopago/delivery-pos/payments/${paymentId}/link`,
          { orderId },
        )
      ).data?.data,
    onSuccess: () => {
      toast.success("Pagamento ligado ao pedido e pedido marcado como pago.");
      queryClient.invalidateQueries({ queryKey: [PAYMENTS_KEY] });
    },
    onError: (err) => toast.error(errorMessage(err, "Não foi possível ligar o pagamento.")),
  });
  const payments = data?.payments ?? [];
  const approved = payments.filter((item) => ["approved", "authorized"].includes(item.status));
  const total = approved.reduce((sum, item) => sum + item.amount, 0);
  const pending = approved.filter((item) => !item.order).length;

  return (
    <div className="ui-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-gray-900">Pagamentos do caixa</h2>
          <p className="mt-0.5 text-xs text-gray-500">
            Atualiza sozinho a cada 30 segundos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600"
          >
            {DAY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching || !hasPos}
            className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:border-gray-400 disabled:opacity-50"
          >
            {isFetching ? "Atualizando..." : "Atualizar"}
          </button>
        </div>
      </div>

      {!hasPos ? (
        <p className="mt-4 text-sm text-gray-400">Crie o caixa do delivery primeiro.</p>
      ) : null}

      {hasPos && !isLoading && !isError ? (
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-gray-50 p-3">
            <p className="text-[10px] font-semibold uppercase text-gray-400">Recebido</p>
            <p className="font-semibold text-gray-900">{money(total)}</p>
          </div>
          <div className="rounded-2xl bg-gray-50 p-3">
            <p className="text-[10px] font-semibold uppercase text-gray-400">Pagamentos</p>
            <p className="font-semibold text-gray-900">{approved.length}</p>
          </div>
          <div className={`rounded-2xl p-3 ${pending ? "bg-amber-50" : "bg-gray-50"}`}>
            <p className="text-[10px] font-semibold uppercase text-gray-400">Sem pedido</p>
            <p className={`font-semibold ${pending ? "text-amber-700" : "text-gray-900"}`}>
              {pending}
            </p>
          </div>
        </div>
      ) : null}

      {isLoading && hasPos ? (
        <p className="mt-4 text-sm text-gray-400">Consultando o Mercado Pago...</p>
      ) : null}
      {isError ? (
        <p className="mt-4 text-sm text-red-400">
          {errorMessage(error, "Falha ao buscar os pagamentos.")}
        </p>
      ) : null}
      {hasPos && !isLoading && !isError && !payments.length ? (
        <div className="mt-4 rounded-2xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">
          Nenhum pagamento neste período.
        </div>
      ) : null}

      <div className="mt-4 space-y-2">
        {payments.map((payment) => {
          const status = STATUS[payment.status] ?? {
            label: payment.status,
            className: "bg-gray-200 text-gray-600",
          };
          const isApproved = ["approved", "authorized"].includes(payment.status);
          return (
            <div key={payment.id} className="rounded-2xl border border-gray-200 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-gray-900">{money(payment.amount)}</p>
                  <p className="text-[11px] text-gray-500">
                    {dateTime(payment.date)} ·{" "}
                    {PAYMENT_TYPE[payment.paymentType] ?? payment.paymentType ?? "—"}
                    {payment.paymentMethod ? ` (${payment.paymentMethod})` : ""}
                    {payment.installments > 1 ? ` · ${payment.installments}x` : ""}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${status.className}`}
                >
                  {status.label}
                </span>
              </div>
              <p className="mt-1 text-[11px]">
                {payment.order ? (
                  <span className="text-green-700">
                    ✓ Baixa no pedido #{payment.order.number ?? payment.order.id.slice(-6)}
                    {payment.order.address ? (
                      <span className="text-gray-500"> · {payment.order.address}</span>
                    ) : null}
                  </span>
                ) : isApproved ? (
                  <span className="text-amber-600">
                    Sem pedido:{" "}
                    {payment.motivo ||
                      "o sistema confere a cada minuto. Se não ligar sozinho, ligue no pedido certo abaixo."}
                  </span>
                ) : null}
              </p>
              {!payment.order && isApproved ? (
                <LinkCandidates
                  payment={payment}
                  onLink={(orderId) => link.mutate({ paymentId: payment.id, orderId })}
                  linking={link.isPending && link.variables?.paymentId === payment.id}
                />
              ) : null}
              <p className="mt-0.5 font-mono text-[10px] text-gray-400">
                Pagamento MP {payment.id}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AdminCaixaDeliveryPage() {
  const { data: pos, isLoading } = useQuery({
    queryKey: POS_KEY,
    queryFn: async () =>
      (await api.get("/admin/settings/payment/mercadopago/delivery-pos")).data?.data ?? null,
  });

  return (
    <main className="min-h-screen text-gray-900">
      <PageHeader
        backTo="/admin"
        backLabel="Painel Admin"
        title="Caixa do delivery"
        subtitle={pos?.name ? `Caixa ${pos.name} no Mercado Pago` : "Maquininha do motoboy"}
      />
      <div className="ui-page max-w-2xl space-y-5">
        <PosCard pos={pos} isLoading={isLoading} />
        <PaymentsList hasPos={Boolean(pos)} />
      </div>
    </main>
  );
}

export default AdminCaixaDeliveryPage;

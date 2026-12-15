import { useMutation, useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { api } from "../lib/api.js";
import { useTranslation } from "../context/I18nContext.jsx";
import {
  clearTotemPendingOrder,
  getTotemPendingOrder,
  saveTotemPendingOrder,
  setTotemPaymentPending,
  TOTEM_ID_KEY,
  TOTEM_NAME_KEY,
  TOTEM_SLUG_KEY,
} from "../lib/totemMode.js";
import { spokenOrder, useTotemVoice } from "../lib/totemVoice.js";
import {
  isNetworkError,
  OFFLINE_TOKEN,
  saveOfflineOrder,
  totemTimeout,
} from "../lib/totemOffline.js";
import {
  hasTotemPrinter,
  printTotemReceipt,
  wasPrinted,
} from "../lib/totemPrinter.js";

import PageHeader from "../components/PageHeader.jsx";
import { orderNumber } from "../lib/orderNumber.js";
const POLL_INTERVAL_MS = 4000;
const TOTEM_DONE_SECONDS = 20;
// Totem sem internet: o aviso "leve o papel ao caixa" fica 7 s na tela.
const TOTEM_OFFLINE_DONE_SECONDS = 7;
// Pagar em dinheiro no caixa pelo totem: desligado por enquanto
const TOTEM_CASH_PAYMENT = false;

const currency = (v) =>
  Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatCep = (v) => {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

const isValidEntityId = (value) => String(value || "").trim().length > 0;

const mapItemToApi = (item) => {
  const payload = item.payload || {};
  const productId = payload.productId || item.id;

  if (isValidEntityId(productId)) {
    return {
      productId,
      size: payload.size || item.size || undefined,
      addonIds: (
        payload.addonIds || (item.addons || []).map((addon) => addon.id)
      ).filter(isValidEntityId),
      removedIngredients:
        payload.removedIngredients ||
        (item.removals || []).join(", ") ||
        undefined,
      quantity: item.quantity,
      notes: item.observation || item.notes || undefined,
    };
  }
};

// Pix da SumUp: QR code e copia-e-cola mostrados na tela de espera.
function PixChargeBox({ charge }) {
  const copy = async () => {
    await navigator.clipboard.writeText(charge.qrCode);
    toast.success("Código Pix copiado.");
  };

  return (
    <div className="mt-4 rounded-2xl border border-primary/10 bg-gray-50 p-4">
      <p className="text-sm text-smoke">
        Pague {currency(charge.amount)} com o Pix abaixo:
      </p>
      {charge.qrCodeImageUrl ? (
        <img
          src={charge.qrCodeImageUrl}
          alt="QR code Pix"
          className="mx-auto mt-3 h-52 w-52 rounded-xl bg-white p-2"
        />
      ) : charge.qrCode ? (
        <div className="mx-auto mt-3 w-fit rounded-xl bg-white p-3">
          <QRCodeSVG value={charge.qrCode} size={192} />
        </div>
      ) : null}
      {charge.qrCode ? (
        <button
          type="button"
          onClick={copy}
          className="mt-3 w-full rounded-full bg-secondary py-3 text-sm font-semibold text-white hover:opacity-90"
        >
          Copiar código Pix
        </button>
      ) : null}
    </div>
  );
}

function CheckoutPage() {
  const navigate = useNavigate();
  const { isAuthenticated, user, logout } = useAuth();
  const { t } = useTranslation();
  const { items, subtotal, clearCart } = useCart();
  const isTotemMode = localStorage.getItem("pc_totem_mode") === "true";
  const currentTotemId = localStorage.getItem(TOTEM_ID_KEY);
  const currentTotemSlug = localStorage.getItem(TOTEM_SLUG_KEY);
  const currentTotemName = localStorage.getItem(TOTEM_NAME_KEY);
  const currentTotemPath = currentTotemSlug ? `/${currentTotemSlug}` : "/totem";
  const [paymentMode, setPaymentMode] = useState("online");
  // No totem, retoma a espera se a página recarregou no meio do pagamento.
  const [waitingOrderId, setWaitingOrderId] = useState(() =>
    isTotemMode ? getTotemPendingOrder() : null,
  );
  const [paidTotemOrder, setPaidTotemOrder] = useState(null);
  // Número curto do pedido em espera (vem da consulta do pagamento)
  const [waitingOrderNumber, setWaitingOrderNumber] = useState(null);
  // Totem: escolheu pagar em dinheiro, o pedido espera no caixa
  const [cashTotemOrder, setCashTotemOrder] = useState(null);
  // Totem sem internet: pedido impresso e guardado, o cliente paga no caixa
  const [offlineTotemOrder, setOfflineTotemOrder] = useState(null);
  const doneTotemOrder = paidTotemOrder || cashTotemOrder || offlineTotemOrder;
  // SumUp: o valor é digitado na própria maquininha (mode "manual").
  const [manualCharge, setManualCharge] = useState(null);
  // SumUp online: Pix com QR na tela ou cartão na página da SumUp.
  const [sumupMethod, setSumupMethod] = useState("PIX");
  const [pixCharge, setPixCharge] = useState(null);
  const [onlineWindow, setOnlineWindow] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [doneSecondsLeft, setDoneSecondsLeft] = useState(TOTEM_DONE_SECONDS);
  // Comprovante impresso no totem: "printing" | "ok" | "error" | null
  const [printStatus, setPrintStatus] = useState(null);
  const pollRef = useRef(null);

  const finishedRef = useRef(false);
  const finishTotemOrder = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    logout();
    clearCart();
    navigate(currentTotemPath, { replace: true });
  }, [logout, clearCart, navigate, currentTotemPath]);

  // Pedido pago no totem: a tela de confirmação volta sozinha para o início
  useEffect(() => {
    if (!isTotemMode || !doneTotemOrder) return undefined;
    setDoneSecondsLeft(
      doneTotemOrder.offline ? TOTEM_OFFLINE_DONE_SECONDS : TOTEM_DONE_SECONDS,
    );
    const intervalId = setInterval(
      () => setDoneSecondsLeft((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => clearInterval(intervalId);
  }, [isTotemMode, doneTotemOrder]);

  useEffect(() => {
    if (doneTotemOrder && doneSecondsLeft === 0) finishTotemOrder();
  }, [doneTotemOrder, doneSecondsLeft, finishTotemOrder]);

  // Pagamento aprovado no totem: imprime o comprovante sozinho, uma vez por pedido.
  const printReceipt = useCallback(
    (order) => {
      setPrintStatus("printing");
      printTotemReceipt(order, {
        customerName: user?.name || "",
        totemName: currentTotemName || "",
        isCash: !paidTotemOrder,
      }).then(({ ok, error }) => {
        setPrintStatus(ok ? "ok" : "error");
        if (!ok) console.warn("Impressão do comprovante falhou:", error);
      });
    },
    [user?.name, currentTotemName, paidTotemOrder],
  );

  useEffect(() => {
    if (!isTotemMode || !doneTotemOrder) return;
    if (!hasTotemPrinter()) {
      setPrintStatus("unavailable");
      console.warn("Totem sem impressora: Fully sem JavaScript Interface ou sem app Dubob.");
      return;
    }
    if (doneTotemOrder.id && wasPrinted(doneTotemOrder.id)) return;
    printReceipt(doneTotemOrder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTotemMode, doneTotemOrder]);

  // Esperando a maquininha: o timeout do totem não pode voltar para o início,
  // e o pedido fica salvo até aprovar, recusar ou cancelar.
  useEffect(() => {
    if (!isTotemMode) return undefined;
    if (!waitingOrderId) {
      clearTotemPendingOrder();
      return undefined;
    }
    saveTotemPendingOrder(waitingOrderId);
    setTotemPaymentPending(true);
    return () => setTotemPaymentPending(false);
  }, [isTotemMode, waitingOrderId]);

  // Voz do totem (só fala se o admin ligou a voz deste totem).
  useTotemVoice(
    !isTotemMode
      ? ""
      : offlineTotemOrder
        ? "Estamos sem internet. Leve o papel do pedido ao caixa para pagar."
      : paidTotemOrder
        ? "Pagamento aprovado! Seu pedido foi enviado para a cozinha. Guarde o número que está na tela."
        : cashTotemOrder
          ? "Pedido registrado! Vá até o caixa, informe o número que está na tela e pague em dinheiro."
        : waitingOrderId
          ? manualCharge
            ? "Agora digite o valor na maquininha e faça o pagamento."
            : "Agora faça o pagamento na maquininha."
          : items.length
            ? `${spokenOrder(items, subtotal)} Toque em pagar na maquininha.`
            : "Seu carrinho está vazio.",
  );

  // Address
  const [cep, setCep] = useState("");
  const [numero, setNumero] = useState("");
  const [complemento, setComplemento] = useState("");
  const [referencia, setReferencia] = useState("");
  // Celular para os avisos de WhatsApp da entrega (vem do cadastro)
  const [celular, setCelular] = useState(() => user?.phone ?? "");
  const celularDigits = celular.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  const celularValido = /^\d{10,11}$/.test(celularDigits);

  // Caixinha "Quero receber promoções no WhatsApp" (salva na hora)
  const isClient = user?.role === "CLIENTE";
  const { data: promoOptIn = false, refetch: refetchPromoOptIn } = useQuery({
    queryKey: ["whatsapp-promo-optin"],
    queryFn: async () => Boolean((await api.get("/me/whatsapp-promo")).data?.data?.aceita),
    enabled: isAuthenticated && isClient && !isTotemMode,
  });
  const promoOptInMutation = useMutation({
    mutationFn: async (aceita) => api.put("/me/whatsapp-promo", { aceita }),
    onSuccess: (_res, aceita) => {
      refetchPromoOptIn();
      toast.success(
        aceita
          ? "Pronto! Você vai receber nossas promoções no WhatsApp."
          : "Você não vai mais receber promoções no WhatsApp.",
      );
    },
    onError: () => toast.error("Não foi possível salvar sua preferência."),
  });
  const [rua, setRua] = useState("");
  const [bairro, setBairro] = useState("");
  const [cidade, setCidade] = useState("");
  const [notes, setNotes] = useState("");

  // Freight
  const [freight, setFreight] = useState(null);
  const [freightLoading, setFreightLoading] = useState(false);
  const [freightError, setFreightError] = useState("");
  const [, setPollStatus] = useState("PENDENTE");
  const [deliveryType, setDeliveryType] = useState("entrega"); // "entrega" | "retirada"

  // Payment polling
  useEffect(() => {
    if (!waitingOrderId) return;
    const poll = async () => {
      try {
        const res = await api.get(`/orders/${waitingOrderId}`);
        const order = res.data?.data || res.data;
        const status = order?.paymentStatus;
        setPollStatus(status);
        setWaitingOrderNumber(order?.number ?? null);
        if (status === "APROVADO") {
          clearInterval(pollRef.current);
          clearCart();
          if (isTotemMode) {
            setPaidTotemOrder(order);
            setWaitingOrderId(null);
            return;
          }
          toast.success("Pagamento confirmado! Preparando seu pedido.");
          navigate("/dashboard");
        } else if (status === "RECUSADO") {
          clearInterval(pollRef.current);
          toast.error("Pagamento recusado. Tente novamente.");
          setWaitingOrderId(null);
        } else if (order?.status === "CANCELADO") {
          clearInterval(pollRef.current);
          toast.error("Pedido cancelado.");
          setWaitingOrderId(null);
        }
      } catch (err) {
        // Pedido sumiu ou a sessão do totem acabou: não deixa a tela presa na espera.
        if (isTotemMode && [401, 403, 404].includes(err?.response?.status)) {
          clearInterval(pollRef.current);
          clearTotemPendingOrder();
          logout();
          clearCart();
          navigate(currentTotemPath, { replace: true });
        }
        // demais erros (internet oscilando): tenta de novo no próximo ciclo
      }
    };
    pollRef.current = setInterval(poll, POLL_INTERVAL_MS);
    poll();
    return () => clearInterval(pollRef.current);
  }, [waitingOrderId, clearCart, navigate, isTotemMode, logout, currentTotemPath]);

  // ViaCEP auto-fill
  const fetchViaCep = useCallback(async (rawCep) => {
    const clean = rawCep.replace(/\D/g, "");
    if (clean.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
      const data = await res.json();
      if (data.erro) {
        setFreightError("CEP não encontrado.");
        return;
      }
      setRua(data.logradouro || "");
      setBairro(data.bairro || "");
      setCidade(data.localidade || "");
      setFreightError("");
    } catch {
      // silent
    }
  }, []);

  const handleCepChange = (e) => {
    const formatted = formatCep(e.target.value);
    setCep(formatted);
    setFreight(null);
    if (formatted.replace(/\D/g, "").length === 8) {
      fetchViaCep(formatted);
    }
  };

  const calculateFreight = async () => {
    const cleanCep = cep.replace(/\D/g, "");
    if (cleanCep.length !== 8) {
      setFreightError("Informe um CEP válido com 8 dígitos.");
      return;
    }
    if (!numero.trim()) {
      setFreightError("Informe o número do endereço.");
      return;
    }
    setFreightLoading(true);
    setFreightError("");
    setFreight(null);
    try {
      const res = await api.post("/delivery/calculate", {
        cep,
        numero: numero.trim(),
        cidade: cidade.trim() || "Cornélio Procópio",
        rua: rua.trim() || undefined,
        complemento: complemento.trim() || undefined,
      });
      setFreight(res.data?.data);
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        "Não foi possível calcular o frete. Verifique o endereço.";
      setFreightError(msg);
    } finally {
      setFreightLoading(false);
    }
  };

  const fullAddress =
    deliveryType === "retirada"
      ? "Retirada no local"
      : [rua, numero, complemento, bairro, cidade].filter(Boolean).join(", ");

  const effectiveFreight =
    deliveryType === "retirada"
      ? { valorFreteNumerico: 0, valorFrete: "R$\u00a00,00" }
      : freight;

  const totalWithFreight =
    subtotal + (effectiveFreight?.valorFreteNumerico ?? 0);

  const createOrderMutation = useMutation({
    mutationFn: async (paymentMethod) => {
      const payload = {
        deliveryAddress: fullAddress || "Endereço não informado",
        isPickup: deliveryType === "retirada",
        notes: [
          notes,
          referencia ? `Ref: ${referencia}` : "",
          paymentMethod === "PRESENCIAL" ? "Pagamento na entrega: SOMENTE CARTÃO" : "",
        ]
          .filter(Boolean)
          .join(" | "),
        paymentMethod,
        deliveryFee: effectiveFreight?.valorFreteNumerico ?? undefined,
        deliveryLat: effectiveFreight?.lat ?? undefined,
        deliveryLon: effectiveFreight?.lon ?? undefined,
        contactPhone:
          deliveryType === "entrega" && celularValido ? celularDigits : undefined,
        items: items.map(mapItemToApi).filter(Boolean),
      };

      if (isTotemMode) {
        const totemNumber = currentTotemSlug
          ? currentTotemSlug.replace(/^totem/i, "")
          : "";
        payload.deliveryAddress = "Totem - retirada no local";
        payload.isPickup = true;
        payload.notes = totemNumber
          ? `Pedido feito no Totem ${totemNumber}`
          : "Pedido feito no Totem";
        payload.deliveryFee = 0;
        delete payload.deliveryLat;
        delete payload.deliveryLon;
      }

      console.log("[CheckoutPage] create order payload", {
        paymentMethod,
        itemsCount: payload.items.length,
        firstItem: payload.items[0] ?? null,
        payload,
      });

      const response = await api.post(
        "/orders",
        payload,
        isTotemMode ? { timeout: totemTimeout() } : undefined,
      );
      return response.data?.data || response.data;
    },
  });

  // Banco do pagamento online escolhido em Admin → Pagamentos.
  const { data: onlineProvider = "MERCADO_PAGO" } = useQuery({
    queryKey: ["online-payment-provider"],
    queryFn: async () =>
      (await api.get("/payments/online-provider")).data?.data?.provider ??
      "MERCADO_PAGO",
    enabled: isAuthenticated && !isTotemMode,
    staleTime: 60 * 1000,
  });
  const usesSumUpOnline = !isTotemMode && onlineProvider === "SUMUP";

  const sumupOnlineMutation = useMutation({
    mutationFn: async ({ orderId, method }) =>
      (await api.post("/payments/sumup/online", { orderId, method })).data?.data,
  });

  const preferenceMutation = useMutation({
    mutationFn: async (orderId) => {
      const response = await api.post("/payments/preference", { orderId });
      return response.data?.data;
    },
  });

  const terminalMutation = useMutation({
    mutationFn: async (orderId) => {
      const response = await api.post(
        "/totem/payments/terminal",
        {
          orderId,
          totemId: currentTotemId || undefined,
          totemSlug: currentTotemSlug || undefined,
        },
        { timeout: 30000 },
      );
      return response.data?.data;
    },
  });

  const cancelTerminalMutation = useMutation({
    mutationFn: async (orderId) => {
      const response = await api.post("/totem/payments/cancel", { orderId });
      return response.data?.data;
    },
    onSuccess: () => {
      clearInterval(pollRef.current);
      setConfirmCancel(false);
      setWaitingOrderId(null);
      toast.success("Pagamento cancelado.");
    },
    onError: (err) => {
      setConfirmCancel(false);
      const data = err?.response?.data;
      toast.error(
        data?.error?.message ||
          data?.message ||
          "Não foi possível cancelar. Chame um atendente.",
      );
    },
  });

  const handleOnlineCheckout = async () => {
    try {
      if (usesSumUpOnline) {
        const order = await createOrderMutation.mutateAsync(
          sumupMethod === "PIX" ? "PIX" : "CREDITO",
        );
        const charge = await sumupOnlineMutation.mutateAsync({
          orderId: order.id,
          method: sumupMethod,
        });
        if (sumupMethod === "PIX") {
          setPixCharge(charge);
          setOnlineWindow(null);
        } else {
          setPixCharge(null);
          setOnlineWindow("SUMUP");
          window.open(charge.url, "_blank", "noopener,noreferrer");
        }
        setWaitingOrderId(order.id);
        return;
      }

      const order = await createOrderMutation.mutateAsync("PIX");
      const pref = await preferenceMutation.mutateAsync(order.id);
      if (isTotemMode) {
        window.location.assign(pref.initPoint);
        return;
      }
      window.open(pref.initPoint, "_blank", "noopener,noreferrer");
      setPixCharge(null);
      setOnlineWindow("MERCADO_PAGO");
      setWaitingOrderId(order.id);
    } catch (err) {
      const data = err?.response?.data;
      const details = data?.error?.details?.fieldErrors;
      const detailText = details ? JSON.stringify(details) : null;
      console.error("[CheckoutPage] create order failed", {
        status: err?.response?.status,
        data,
      });
      toast.error(
        data?.error?.message
          ? `${data.error.message}${detailText ? `: ${detailText}` : ""}`
          : "Erro ao gerar pagamento. Tente novamente.",
      );
    }
  };

  // Sem internet: imprime, guarda o pedido no totem e manda pagar no caixa.
  const finishOffline = () => {
    const apiItems = items.map(mapItemToApi).filter(Boolean);
    const receiptItems = items.map((item) => {
      const apiItem = mapItemToApi(item);
      return {
        productName: item.nome,
        quantity: item.quantity,
        // mesma conta do subtotal do carrinho: preço + adicionais
        totalPrice:
          (Number(item.price || 0) +
            (item.addons || []).reduce((sum, addon) => sum + Number(addon?.price || 0), 0)) *
          item.quantity,
        notes: apiItem?.notes,
        removedIngredients: apiItem?.removedIngredients,
      };
    });
    const order = saveOfflineOrder({
      totemSlug: currentTotemSlug,
      customerName: user?.name,
      apiItems,
      receiptItems,
      total: subtotal,
    });
    setOfflineTotemOrder(order);
    clearCart();
  };

  // Atendimento que começou sem internet e a conexão voltou: pega uma
  // sessão de verdade para o pedido entrar no sistema normalmente.
  const ensureOnlineTotemSession = async () => {
    if (localStorage.getItem("pc_token") !== OFFLINE_TOKEN) return;
    const response = await api.post(
      "/auth/totem/guest",
      { name: user?.name ?? "" },
      { timeout: totemTimeout() },
    );
    const token = response.data?.data?.accessToken;
    if (!token) throw new Error("Sessão do totem não criada.");
    localStorage.setItem("pc_token", token);
  };

  const handleTotemTerminalCheckout = async () => {
    try {
      if (navigator.onLine === false) {
        finishOffline();
        return;
      }
      await ensureOnlineTotemSession();
      const order = await createOrderMutation.mutateAsync("MAQUININHA_TOTEM");
      const charge = await terminalMutation.mutateAsync(order.id);
      setManualCharge(charge?.mode === "manual" ? charge : null);
      setWaitingOrderId(order.id);
    } catch (err) {
      if (isNetworkError(err)) {
        finishOffline();
        return;
      }
      const data = err?.response?.data;
      toast.error(
        data?.error?.message ||
          data?.message ||
          "Erro ao enviar cobranca para a maquininha.",
      );
    }
  };

  const handleTotemCashCheckout = async () => {
    try {
      const order = await createOrderMutation.mutateAsync("DINHEIRO");
      setCashTotemOrder({ ...order, total: order?.total ?? subtotal });
      clearCart();
    } catch (err) {
      const data = err?.response?.data;
      toast.error(
        data?.error?.message || data?.message || "Erro ao registrar o pedido.",
      );
    }
  };

  const handlePresencialCheckout = async () => {
    try {
      await createOrderMutation.mutateAsync("PRESENCIAL");
      toast.success("Pedido confirmado! Aguarde a cobrança presencial.");
      clearCart();
      navigate("/dashboard");
    } catch (err) {
      const data = err?.response?.data;
      const details = data?.error?.details?.fieldErrors;
      const detailText = details ? JSON.stringify(details) : null;
      console.error("[CheckoutPage] presencial order failed", {
        status: err?.response?.status,
        data,
      });
      toast.error(
        data?.error?.message
          ? `${data.error.message}${detailText ? `: ${detailText}` : ""}`
          : "Erro ao criar pedido. Tente novamente.",
      );
    }
  };

  const isLoading =
    createOrderMutation.isPending ||
    preferenceMutation.isPending ||
    sumupOnlineMutation.isPending ||
    terminalMutation.isPending;

  const canConfirm =
    isAuthenticated &&
    items.length > 0 &&
    subtotal > 0 &&
    !isLoading &&
    (isTotemMode ||
      deliveryType === "retirada" ||
      (freight !== null && celularValido));

  if (isTotemMode && offlineTotemOrder) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-accent bg-texture px-8 py-10 text-primary">
        <section className="w-full max-w-2xl rounded-2xl border-4 border-amber-400 bg-white p-10 text-center shadow-card">
          <p className="text-6xl" aria-hidden="true">📵</p>
          <p className="mt-3 text-sm font-black uppercase tracking-[0.32em] text-amber-600">
            Estamos sem internet
          </p>
          <h1 className="mt-3 text-5xl font-black leading-tight">
            Leve o papel do pedido ao caixa
          </h1>
          <p className="mt-4 text-xl font-bold text-text-muted">
            Pague{" "}
            <span className="text-secondary">{currency(offlineTotemOrder.total)}</span>{" "}
            no caixa entregando o papel impresso.
          </p>
          <div className="mt-8 rounded-2xl border border-border-soft bg-accent/70 p-6">
            <p className="text-sm font-black uppercase tracking-[0.22em] text-text-muted">
              Senha do pedido
            </p>
            <p className="mt-2 text-6xl font-black text-secondary">
              {orderNumber(offlineTotemOrder)}
            </p>
          </div>
          {printStatus === "printing" && (
            <p className="mt-4 text-lg font-bold text-text-muted">Imprimindo seu pedido...</p>
          )}
          {printStatus === "ok" && (
            <p className="mt-4 text-lg font-bold text-secondary">
              Retire o papel abaixo da tela.
            </p>
          )}
          {(printStatus === "error" || printStatus === "unavailable") && (
            <p className="mt-4 text-lg font-bold text-red-600">
              Não foi possível imprimir. Informe a senha acima no caixa.
            </p>
          )}
          <p className="mt-6 text-base font-bold text-text-muted">
            Voltando ao início em {doneSecondsLeft}s
          </p>
        </section>
      </main>
    );
  }

  if (isTotemMode && doneTotemOrder) {
    const isCash = !paidTotemOrder;
    return (
      <main className="flex min-h-screen items-center justify-center bg-accent bg-texture px-8 py-10 text-primary">
        <section className="w-full max-w-2xl rounded-2xl border border-border-soft bg-white p-10 text-center shadow-card">
          <p className="text-sm font-black uppercase tracking-[0.32em] text-secondary">
            {isCash ? "Pagamento no caixa" : "Pagamento aprovado"}
          </p>
          <h1 className="mt-3 text-5xl font-black">
            {isCash ? "Dirija-se ao caixa" : "Pedido recebido"}
          </h1>
          {isCash && (
            <p className="mt-4 text-xl font-bold text-text-muted">
              Pague{" "}
              <span className="text-secondary">
                {currency(doneTotemOrder.total)}
              </span>{" "}
              em dinheiro no caixa e informe o número abaixo.
            </p>
          )}
          <div className="mt-8 rounded-2xl border border-border-soft bg-accent/70 p-6">
            <p className="text-sm font-black uppercase tracking-[0.22em] text-text-muted">
              Numero do pedido
            </p>
            <p className="mt-2 text-6xl font-black text-secondary">
              {orderNumber(doneTotemOrder)}
            </p>
            <p className="mt-5 text-sm font-black uppercase tracking-[0.22em] text-text-muted">
              Nome
            </p>
            <p className="mt-2 text-3xl font-black text-primary">
              {user?.name || "Cliente"}
            </p>
          </div>
          <p className="mt-6 text-lg text-text-muted">
            {isCash
              ? "Seu pedido vai para a cozinha assim que o caixa receber o pagamento."
              : "Seu pedido foi enviado para a cozinha."}
          </p>
          {printStatus === "printing" && (
            <p className="mt-4 text-lg font-bold text-text-muted">
              Imprimindo seu comprovante...
            </p>
          )}
          {printStatus === "ok" && (
            <p className="mt-4 text-lg font-bold text-secondary">
              Retire seu comprovante abaixo da tela.
            </p>
          )}
          {printStatus === "unavailable" && (
            <p className="mt-4 text-base font-bold text-text-muted">
              Comprovante não impresso neste aparelho. Guarde o número da tela.
            </p>
          )}
          {printStatus === "error" && (
            <div className="mt-4">
              <p className="text-lg font-bold text-red-600">
                Não foi possível imprimir. Guarde o número da tela.
              </p>
              <button
                type="button"
                onClick={() => printReceipt(doneTotemOrder)}
                className="mt-3 rounded-full border-2 border-secondary px-8 py-3 text-lg font-black uppercase text-secondary"
              >
                Tentar imprimir de novo
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={finishTotemOrder}
            className="mt-8 rounded-full bg-secondary px-10 py-5 text-xl font-black uppercase tracking-wide text-white transition hover:bg-primary"
          >
            Novo atendimento
          </button>
          <p className="mt-4 text-base font-bold text-text-muted">
            Voltando ao início em {doneSecondsLeft}s
          </p>
        </section>
      </main>
    );
  }

  // Waiting for payment screen
  if (waitingOrderId) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-ink px-4 text-gray-900">
        <div className="w-full max-w-md rounded-3xl shadow-card ring-1 ring-primary/5 bg-white p-8 text-center shadow-xl">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gold/10">
            <svg
              className="h-8 w-8 animate-spin text-primary"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v8H4z"
              />
            </svg>
          </div>
          <h1 className="mt-5 font-display text-2xl text-primary">
            {isTotemMode
              ? "Aguardando pagamento na maquininha"
              : t("CHECKOUT_WAITING_TITLE", "Aguardando pagamento")}
          </h1>
          {isTotemMode && manualCharge ? (
            <div className="mt-4 rounded-2xl border border-secondary/30 bg-secondary/5 p-4">
              <p className="text-sm text-smoke">Digite na maquininha:</p>
              <p className="mt-1 text-4xl font-black text-secondary">
                {currency(manualCharge.amount)}
              </p>
              <p className="mt-2 text-xs text-smoke">
                Depois passe o cartão ou pague com Pix. Assim que aprovar, esta
                tela mostra o numero do pedido.
              </p>
            </div>
          ) : isTotemMode ? (
            <>
              <div className="mt-5 rounded-3xl bg-green-600 px-5 py-6 text-white shadow-lg">
                <p className="text-3xl font-black leading-tight sm:text-4xl">
                  Clique no botão verde da maquininha para realizar o pagamento
                </p>
              </div>
              <p className="mt-3 text-sm text-smoke">
                Assim que aprovar, esta tela mostra o numero do pedido.
              </p>
            </>
          ) : null}
          {!isTotemMode && pixCharge ? (
            <PixChargeBox charge={pixCharge} />
          ) : !isTotemMode ? (
            <p className="mt-2 text-sm text-smoke">
              {onlineWindow === "SUMUP"
                ? "A página de pagamento da SumUp foi aberta em outra aba. Conclua o pagamento por lá e aguarde a confirmação aqui."
                : t(
                    "CHECKOUT_WAITING_DESC",
                    "A página do Mercado Pago foi aberta em outra aba. Conclua o pagamento por lá e aguarde a confirmação aqui.",
                  )}
            </p>
          ) : null}
          <p className="mt-4 rounded-xl bg-gray-50 px-4 py-2 font-mono text-xs text-smoke">
            Pedido: {orderNumber({ id: waitingOrderId, number: waitingOrderNumber })}
          </p>
          <p className="mt-3 text-xs text-smoke">
            {t(
              "CHECKOUT_WAITING_UPDATE",
              "Esta página atualiza automaticamente a cada poucos segundos.",
            )}
          </p>
          {isTotemMode &&
            (confirmCancel ? (
              <div className="mt-6 space-y-3">
                <p className="text-lg font-black text-primary">
                  Cancelar o pagamento?
                </p>
                <div className="flex gap-3">
                  <button
                    type="button"
                    disabled={cancelTerminalMutation.isPending}
                    onClick={() => setConfirmCancel(false)}
                    className="w-1/2 rounded-2xl border-2 border-primary/15 px-4 py-4 text-lg font-black text-primary transition hover:border-secondary disabled:opacity-50"
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    disabled={cancelTerminalMutation.isPending}
                    onClick={() => cancelTerminalMutation.mutate(waitingOrderId)}
                    className="w-1/2 rounded-2xl bg-red-600 px-4 py-4 text-lg font-black text-white transition hover:bg-red-700 disabled:opacity-60"
                  >
                    {cancelTerminalMutation.isPending ? "Cancelando..." : "Sim, cancelar"}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                className="mt-6 w-full rounded-2xl border-2 border-red-200 bg-white px-6 py-4 text-lg font-black text-red-600 transition hover:border-red-500"
              >
                Cancelar pagamento
              </button>
            ))}
        </div>
      </main>
    );
  }

  if (isTotemMode) {
    return (
      <main className="min-h-screen bg-accent bg-texture px-8 py-10 text-primary">
        <section className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-5xl flex-col justify-center">
          <div className="mb-8 text-center">
            <p className="text-sm font-black uppercase tracking-[0.32em] text-secondary">
              Pagamento
            </p>
            <h1 className="mt-3 text-5xl font-black">Confira seu pedido</h1>
            <p className="mt-3 text-lg text-text-muted">
              Pague com cartão ou Pix na maquininha do{" "}
              {currentTotemName || "Totem"}
              {TOTEM_CASH_PAYMENT ? ", ou em dinheiro no caixa." : "."}
            </p>
          </div>

          {!items.length ? (
            <div className="mx-auto w-full max-w-xl rounded-3xl shadow-card ring-1 ring-primary/5 bg-white p-8 text-center">
              <p className="text-xl font-bold text-primary">
                Seu carrinho esta vazio.
              </p>
              <button
                type="button"
                onClick={() => navigate("/cardapio")}
                className="mt-6 rounded-full bg-secondary px-8 py-4 text-lg font-black text-white transition hover:bg-primary"
              >
                Voltar ao cardapio
              </button>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
              <section className="rounded-3xl shadow-card ring-1 ring-primary/5 bg-white p-6">
                <h2 className="text-3xl font-black">Itens escolhidos</h2>
                <div className="mt-5 space-y-3">
                  {items.map((item) => (
                    <div
                      key={item.key}
                      className="rounded-2xl border border-border-soft bg-accent/60 p-4"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xl font-black text-primary">
                            {item.nome || item.title || "Item"}
                          </p>
                          {(item.observation || item.description) && (
                            <p className="mt-1 text-sm text-text-muted">
                              {item.observation || item.description}
                            </p>
                          )}
                          {item.addons?.length > 0 && (
                            <p className="mt-1 text-sm font-bold text-secondary">
                              {item.addons
                                .map(
                                  (addon) =>
                                    `+ ${addon.nome || addon.name} (${currency(addon.price)})`,
                                )
                                .join("  ")}
                            </p>
                          )}
                        </div>
                        <span className="rounded-xl bg-secondary px-3 py-1 text-lg font-black text-white">
                          x{item.quantity}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <aside className="rounded-3xl shadow-card ring-1 ring-primary/5 bg-white p-6">
                <h2 className="text-3xl font-black">Resumo</h2>
                <div className="mt-5 space-y-3 text-lg">
                  <div className="flex justify-between text-text-muted">
                    <span>Subtotal</span>
                    <span>{currency(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-text-muted">
                    <span>Retirada</span>
                    <span>R$ 0,00</span>
                  </div>
                  <div className="flex justify-between border-t border-border-soft pt-4 text-2xl font-black text-primary">
                    <span>Total</span>
                    <span className="text-secondary">{currency(subtotal)}</span>
                  </div>
                </div>

                <div className="mt-6 rounded-2xl border border-border-soft bg-accent/70 p-4">
                  <p className="text-sm font-black uppercase tracking-[0.18em] text-secondary">
                    Maquininha Mercado Pago
                  </p>
                  <p className="mt-2 text-sm text-text-muted">
                    A cobranca aparece na maquininha cadastrada no painel. O
                    pedido entra na cozinha depois da aprovacao.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!canConfirm}
                  onClick={handleTotemTerminalCheckout}
                  className="mt-6 w-full rounded-full bg-secondary px-6 py-5 text-xl font-black uppercase tracking-wide text-white shadow-card transition hover:bg-primary disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isLoading ? "Enviando..." : "💳 Pagar na maquininha"}
                </button>

                {TOTEM_CASH_PAYMENT && (
                  <button
                    type="button"
                    disabled={!canConfirm}
                    onClick={handleTotemCashCheckout}
                    className="mt-3 w-full rounded-full border-2 border-secondary bg-white px-6 py-4 text-lg font-black uppercase tracking-wide text-secondary transition hover:bg-secondary hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    💵 Pagar em dinheiro no caixa
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => navigate("/cardapio")}
                  className="mt-3 w-full rounded-full border border-border-soft bg-white px-6 py-4 text-lg font-black text-primary transition hover:border-secondary"
                >
                  Voltar e alterar
                </button>
              </aside>
            </div>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen text-gray-900">
      <PageHeader
        eyebrow="Quase lá"
        title="Finalizar pedido"
        subtitle="Escolha entrega ou retirada e pague com segurança."
        actions={
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="ui-btn ui-btn-on-dark"
          >
            {t("BTN_BACK", "← Voltar")}
          </button>
        }
      />
      <div className="ui-page max-w-4xl">
      {!items.length ? (
        <div className="ui-card p-8 text-center">
          <p className="font-display text-2xl font-semibold text-primary">
            {t("CHECKOUT_EMPTY", "Seu carrinho está vazio.")}
          </p>
          <p className="mt-2 text-sm text-text-muted">
            Monte seu açaí ou milkshake e volte aqui para finalizar.
          </p>
          <button
            type="button"
            onClick={() => navigate("/cardapio")}
            className="ui-btn ui-btn-primary ui-btn-lg mt-6"
          >
            Ver cardápio
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left: Address + Freight */}
          <section className="space-y-4">
            <div className="rounded-3xl shadow-card ring-1 ring-primary/5 bg-white p-5">
              {/* Tipo de entrega */}
              <div className="mb-5 flex gap-3">
                <button
                  type="button"
                  onClick={() => setDeliveryType("entrega")}
                  className={`flex-1 rounded-full border py-3 text-sm font-bold transition ${
                    deliveryType === "entrega"
                      ? "border-secondary bg-secondary text-white"
                      : "border-gray-200 bg-white text-gray-600 hover:border-gray-400"
                  }`}
                >
                  {t("CHECKOUT_DELIVERY", "🛵 Entrega")}
                </button>
                <button
                  type="button"
                  onClick={() => setDeliveryType("retirada")}
                  className={`flex-1 rounded-full border py-3 text-sm font-bold transition ${
                    deliveryType === "retirada"
                      ? "border-green-600 bg-green-600 text-white"
                      : "border-gray-200 bg-white text-gray-600 hover:border-gray-400"
                  }`}
                >
                  {t("CHECKOUT_PICKUP", "🏠 Retirada no local")}
                </button>
              </div>

              {deliveryType === "retirada" ? (
                <div className="rounded-2xl border border-green-200 bg-green-50 px-4 py-4 text-center">
                  <p className="font-bold text-green-800">
                    {t(
                      "CHECKOUT_PICKUP_FREE",
                      "Retirada no local — Frete grátis",
                    )}
                  </p>
                  <p className="mt-1 text-xs text-green-700">
                    Av. XV de Novembro, 29 — Centro, Cornélio Procópio - PR
                  </p>
                </div>
              ) : (
                <>
                  <h2 className="font-display text-xl text-primary">
                    {t("CHECKOUT_ADDRESS_TITLE", "Endereço de Entrega")}
                  </h2>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {/* CEP */}
                    <div className="col-span-2 sm:col-span-1">
                      <label className="mb-1 block text-xs font-semibold text-gray-600">
                        {t("CHECKOUT_CEP", "CEP")} *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="00000-000"
                        value={cep}
                        onChange={handleCepChange}
                        maxLength={9}
                        className="w-full rounded-2xl border border-gray-200 px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
                      />
                    </div>

                    {/* Número */}
                    <div className="col-span-2 sm:col-span-1">
                      <label className="mb-1 block text-xs font-semibold text-gray-600">
                        {t("CHECKOUT_NUMBER", "Número")} *
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: 123"
                        value={numero}
                        onChange={(e) => {
                          setNumero(e.target.value);
                          setFreight(null);
                        }}
                        className="w-full rounded-2xl border border-gray-200 px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
                      />
                    </div>

                    {/* Rua */}
                    <div className="col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-gray-600">
                        {t("CHECKOUT_STREET", "Rua")}
                      </label>
                      <input
                        type="text"
                        placeholder="Preenchido automaticamente pelo CEP"
                        value={rua}
                        onChange={(e) => setRua(e.target.value)}
                        className="w-full rounded-2xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
                      />
                    </div>

                    {/* Complemento */}
                    <div className="col-span-2 sm:col-span-1">
                      <label className="mb-1 block text-xs font-semibold text-gray-600">
                        {t("CHECKOUT_COMPLEMENT", "Complemento")}
                      </label>
                      <input
                        type="text"
                        placeholder="Apto, bloco, casa..."
                        value={complemento}
                        onChange={(e) => setComplemento(e.target.value)}
                        className="w-full rounded-2xl border border-gray-200 px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
                      />
                    </div>

                    {/* Bairro */}
                    <div className="col-span-2 sm:col-span-1">
                      <label className="mb-1 block text-xs font-semibold text-gray-600">
                        {t("CHECKOUT_NEIGHBORHOOD", "Bairro")}
                      </label>
                      <input
                        type="text"
                        placeholder="Preenchido pelo CEP"
                        value={bairro}
                        onChange={(e) => setBairro(e.target.value)}
                        className="w-full rounded-2xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
                      />
                    </div>

                    {/* Celular para os avisos da entrega */}
                    <div className="col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-gray-600">
                        Celular (WhatsApp) *
                      </label>
                      <input
                        type="tel"
                        inputMode="tel"
                        placeholder="(11) 98765-4321"
                        value={celular}
                        onChange={(e) => setCelular(e.target.value)}
                        className={`w-full rounded-2xl border px-3 py-2.5 text-sm focus:border-secondary focus:outline-none ${
                          celular && !celularValido ? "border-red-300" : "border-gray-200"
                        }`}
                      />
                      <p className="mt-1 text-xs text-gray-500">
                        {celular && !celularValido
                          ? "Digite o DDD e o número."
                          : "Avisamos por WhatsApp quando o pedido sair para entrega."}
                      </p>
                    </div>

                    {/* Referência */}
                    <div className="col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-gray-600">
                        {t("CHECKOUT_REFERENCE", "Ponto de referência")}
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: próximo ao mercado, portão azul..."
                        value={referencia}
                        onChange={(e) => setReferencia(e.target.value)}
                        className="w-full rounded-2xl border border-gray-200 px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
                      />
                    </div>

                    {/* Obs */}
                    <div className="col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-gray-600">
                        {t("CHECKOUT_NOTES_LABEL", "Observações do pedido")}
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Ex.: sem granola, caprichar no leite condensado..."
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full resize-none rounded-2xl border border-gray-200 px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Calculate freight */}
                  <button
                    type="button"
                    disabled={freightLoading}
                    onClick={calculateFreight}
                    className="mt-4 w-full rounded-full bg-secondary py-3 text-sm font-bold text-white transition hover:bg-ember disabled:opacity-50"
                  >
                    {freightLoading
                      ? t("BTN_CALC_FREIGHT_LOADING", "Calculando frete...")
                      : t("BTN_CALC_FREIGHT", "Calcular Frete 🛵")}
                  </button>

                  {freightError && (
                    <p className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {freightError}
                    </p>
                  )}

                  {freight && (
                    <div className="mt-3 rounded-2xl border border-green-200 bg-green-50 px-4 py-3">
                      <p className="text-sm font-bold text-green-800">
                        Frete: {freight.valorFrete}
                      </p>
                      <p className="mt-0.5 text-xs text-green-700">
                        Distancia: {freight.distanciaKm} km - Tempo estimado: ~
                        {freight.tempoEstimado} min
                      </p>
                      <p
                        className="mt-0.5 text-xs text-green-600 line-clamp-1"
                        title={freight.displayName}
                      >
                        📍 {freight.displayName}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>

          {/* Right: Summary + Payment */}
          <section className="space-y-4">
            <div className="rounded-3xl shadow-card ring-1 ring-primary/5 bg-white p-5">
              <h2 className="font-display text-xl text-primary">Resumo</h2>
              <ul className="mt-4 space-y-2 text-sm">
                {items.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-start justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-gray-900">
                        {item.title || item.nome}
                      </p>
                      <p className="text-xs text-smoke">
                        {item.description || item.observation}
                      </p>
                    </div>
                    <p className="shrink-0 font-semibold text-primary">
                      x{item.quantity}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="mt-4 border-t border-gray-100 pt-4 space-y-1 text-sm">
                <div className="flex justify-between text-smoke">
                  <span>Subtotal</span>
                  <span>{currency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-smoke">
                  <span>Frete</span>
                  <span
                    className={
                      effectiveFreight ? "font-semibold text-green-700" : ""
                    }
                  >
                    {deliveryType === "retirada"
                      ? "R$ 0,00"
                      : freight
                        ? freight.valorFrete
                        : "— calcule o frete"}
                  </span>
                </div>
                <div className="flex justify-between pt-1 text-base font-bold text-primary">
                  <span>Total</span>
                  <span>{currency(totalWithFreight)}</span>
                </div>
              </div>
            </div>

            <div className="rounded-3xl shadow-card ring-1 ring-primary/5 bg-white p-5">
              <h2 className="font-display text-xl text-primary">Pagamento</h2>
              <div className="mt-3 flex rounded-2xl border border-gray-200 bg-gray-50 p-1">
                <button
                  type="button"
                  onClick={() => setPaymentMode("online")}
                  className={`flex-1 rounded-full py-3 text-sm font-semibold transition ${
                    paymentMode === "online"
                      ? "bg-secondary text-white shadow"
                      : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  💳 Pagar Online
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode("presencial")}
                  className={`flex-1 rounded-full py-3 text-sm font-semibold transition ${
                    paymentMode === "presencial"
                      ? "bg-white text-gray-900 shadow"
                      : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  💳 Na entrega (só cartão)
                </button>
              </div>

              {paymentMode === "online" && usesSumUpOnline ? (
                <div className="mt-3 rounded-2xl border border-primary/10 bg-gray-50 p-4">
                  <span className="inline-flex items-center rounded-full bg-gray-900 px-3 py-1 text-xs font-extrabold text-white">
                    SumUp
                  </span>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {[
                      ["PIX", "Pix", "QR code aqui na tela"],
                      ["CARTAO", "Cartão", "Crédito ou débito"],
                    ].map(([id, label, hint]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSumupMethod(id)}
                        className={`rounded-2xl border p-3 text-left transition ${
                          sumupMethod === id
                            ? "border-secondary bg-white ring-2 ring-secondary/30"
                            : "border-gray-200 bg-white hover:border-gray-400"
                        }`}
                      >
                        <span className="block text-sm font-bold text-primary">
                          {label}
                        </span>
                        <span className="block text-[11px] text-smoke">{hint}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-smoke">
                    ✅ Preparo inicia automaticamente após confirmação
                  </p>
                </div>
              ) : paymentMode === "online" ? (
                <div className="mt-3 rounded-2xl border border-primary/10 bg-gray-50 p-4">
                  <span className="inline-flex items-center rounded-full bg-[#009EE3] px-3 py-1 text-xs font-extrabold text-white">
                    Mercado Pago
                  </span>
                  <ul className="mt-3 space-y-1 text-xs text-smoke">
                    <li>✅ Pix, crédito, débito aceitos</li>
                    <li>✅ Preparo inicia automaticamente após confirmação</li>
                  </ul>
                </div>
              ) : (
                <div className="mt-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
                  <p className="text-base font-black text-amber-900">
                    💳 Pagamento na {deliveryType === "retirada" ? "retirada" : "entrega"}: SOMENTE CARTÃO
                  </p>
                  <p className="mt-1 text-sm font-semibold text-amber-800">
                    Débito ou crédito na maquininha{deliveryType === "retirada" ? " da loja" : " do entregador"}.{" "}
                    <strong>Não aceitamos dinheiro.</strong>
                  </p>
                  <p className="mt-2 text-xs font-bold text-amber-800">
                    ⚠️ O preparo só inicia após confirmação do pagamento pela
                    equipe.
                  </p>
                </div>
              )}
            </div>

            {isClient && (
              <label className="mb-3 flex cursor-pointer items-start gap-3 rounded-2xl bg-accent/60 px-4 py-3 text-sm text-gray-700">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-secondary"
                  checked={promoOptIn}
                  disabled={promoOptInMutation.isPending}
                  onChange={(e) => promoOptInMutation.mutate(e.target.checked)}
                />
                <span>
                  Quero receber promoções no WhatsApp. Para parar, é só responder SAIR.
                </span>
              </label>
            )}

            <button
              type="button"
              disabled={!canConfirm}
              onClick={
                paymentMode === "online"
                  ? handleOnlineCheckout
                  : handlePresencialCheckout
              }
              className="w-full rounded-full bg-secondary px-5 py-4 text-base font-bold text-white shadow-md transition hover:bg-ember disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading
                ? "Processando..."
                : paymentMode === "online" && usesSumUpOnline
                  ? sumupMethod === "PIX"
                    ? "Gerar Pix →"
                    : "Pagar com cartão →"
                  : paymentMode === "online"
                  ? "Pagar com Mercado Pago →"
                  : "Confirmar Pedido →"}
            </button>
          </section>
        </div>
      )}
      </div>
    </main>
  );
}

export default CheckoutPage;

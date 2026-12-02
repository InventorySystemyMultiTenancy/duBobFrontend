import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";

import PageHeader from "../components/PageHeader.jsx";
import { SHOW_OTHER_PROVIDERS } from "../lib/paymentProviders.js";
import { PdvButton } from "../components/MpPoint.jsx";
import { isIntegrated, terminalInTotemPos, useMpTerminals } from "../lib/mpTerminals.js";

const OTHER_TERMINAL = "__outra__";
const EMPTY_FORM = {
  name: "",
  number: "",
  terminalId: "",
  sumupOperatorId: "",
  stoneSerialNumber: "",
  voiceEnabled: false,
};

// Maquininhas SumUp criadas em Admin → Pagamentos.
function useSumUpOperators() {
  return useQuery({
    queryKey: ["admin-sumup-operators"],
    queryFn: async () =>
      (await api.get("/admin/settings/payment/sumup/operators")).data?.data ?? [],
    enabled: SHOW_OTHER_PROVIDERS,
    retry: false,
  });
}

// Escolhe a maquininha Point na lista da conta (ou digita o ID).
function TerminalPicker({ value, onChange, totem }) {
  const { data: terminals = [], isLoading, isError } = useMpTerminals();
  const known = terminals.some((terminal) => terminal.id === value);
  const [manual, setManual] = useState(false);
  const showInput = manual || (Boolean(value) && !isLoading && !known);

  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-gray-600">
        Maquininha (Mercado Pago Point)
      </label>
      <select
        value={showInput ? OTHER_TERMINAL : value}
        onChange={(event) => {
          if (event.target.value === OTHER_TERMINAL) {
            setManual(true);
            return;
          }
          setManual(false);
          onChange(event.target.value);
        }}
        className="w-full rounded-2xl border border-gray-200 bg-white px-3 py-2.5 font-mono text-xs focus:border-secondary focus:outline-none"
      >
        <option value="">Nenhuma</option>
        {terminals.map((terminal) => (
          <option key={terminal.id} value={terminal.id}>
            {terminal.id}
            {isIntegrated(terminal) ? " · integrada" : " · não integrada"}
            {terminalInTotemPos(terminal, totem) ? " · no caixa deste totem" : ""}
          </option>
        ))}
        <option value={OTHER_TERMINAL}>Digitar o ID...</option>
      </select>
      {showInput ? (
        <input
          type="text"
          maxLength={100}
          placeholder="Ex: NEWLAND_N950__N950NCB801293324"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="mt-2 w-full rounded-2xl border border-gray-200 px-3 py-2.5 font-mono text-sm focus:border-secondary focus:outline-none"
        />
      ) : null}
      <p className="mt-1 text-[10px] text-gray-400">
        {isLoading
          ? "Buscando as maquininhas da conta..."
          : isError
            ? "Não deu para listar as maquininhas da conta; digite o ID."
            : totem?.mpPosExternalId
              ? `No app do Mercado Pago, vincule a maquininha ao caixa ${totem.mpPosExternalId}.`
              : "Ao salvar, o totem ganha um caixa próprio no Mercado Pago."}
      </p>
    </div>
  );
}

function TotemModal({ totem, onClose }) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(totem);
  const [form, setForm] = useState(
    isEdit
      ? {
          name: totem.name,
          number: String(totem.number),
          terminalId: totem.terminalId ?? "",
          sumupOperatorId: totem.sumupOperatorId ?? "",
          stoneSerialNumber: totem.stoneSerialNumber ?? "",
          voiceEnabled: Boolean(totem.voiceEnabled),
        }
      : EMPTY_FORM,
  );

  const set = (field) => (event) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));
  const { data: sumupOperators = [] } = useSumUpOperators();

  const mutation = useMutation({
    mutationFn: async (payload) => {
      const response = isEdit
        ? await api.put(`/totens/${totem.id}`, payload)
        : await api.post("/totens", payload);
      return response.data;
    },
    onSuccess: (response) => {
      queryClient.invalidateQueries({ queryKey: ["admin-totens"] });
      if (!isEdit && response?.data?.mpPosError) {
        toast.error(response.message, { duration: 10000 });
      } else {
        toast.success(isEdit ? "Totem atualizado." : response?.message || "Totem criado.");
      }
      onClose();
    },
    onError: (error) => {
      toast.error(
        error?.response?.data?.error?.message || "Erro ao salvar totem.",
      );
    },
  });

  const handleSubmit = (event) => {
    event.preventDefault();
    const number = Number.parseInt(form.number, 10);
    if (!form.name.trim()) return toast.error("Informe o nome do totem.");
    if (!number || number < 1) return toast.error("Numero de totem invalido.");

    const payload = {
      name: form.name.trim(),
      number,
      voiceEnabled: form.voiceEnabled,
    };
    if (form.terminalId.trim()) payload.terminalId = form.terminalId.trim();
    else if (isEdit) payload.terminalId = null;
    if (form.sumupOperatorId) payload.sumupOperatorId = form.sumupOperatorId;
    else if (isEdit) payload.sumupOperatorId = null;
    if (form.stoneSerialNumber.trim()) payload.stoneSerialNumber = form.stoneSerialNumber.trim();
    else if (isEdit) payload.stoneSerialNumber = null;

    mutation.mutate(payload);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h2 className="mb-4 font-display text-xl text-gray-900">
          {isEdit ? "Editar Totem" : "Novo Totem"}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">
              Nome do totem *
            </label>
            <input
              type="text"
              required
              maxLength={100}
              placeholder="Ex: Totem Balcao"
              value={form.name}
              onChange={set("name")}
              className="w-full rounded-2xl border border-gray-200 px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">
              Numero do totem *
            </label>
            <input
              type="number"
              required
              min={1}
              max={999}
              placeholder="Ex: 1"
              value={form.number}
              onChange={set("number")}
              className="w-full rounded-2xl border border-gray-200 px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
            />
            <p className="mt-1 text-[10px] text-gray-400">
              O numero define a rota: numero 1 vira /totem1.
            </p>
          </div>

          <TerminalPicker
            value={form.terminalId}
            totem={totem}
            onChange={(terminalId) =>
              setForm((current) => ({ ...current, terminalId }))
            }
          />

          {SHOW_OTHER_PROVIDERS ? (
          <>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">
              Maquininha SumUp
            </label>
            <select
              value={form.sumupOperatorId}
              onChange={set("sumupOperatorId")}
              className="w-full rounded-2xl border border-gray-200 bg-white px-3 py-2.5 text-sm focus:border-secondary focus:outline-none"
            >
              <option value="">Nenhuma</option>
              {sumupOperators.map((operator) => (
                <option key={operator.id} value={operator.id}>
                  {operator.name}
                  {operator.readerId ? " · cobrança direto na maquininha" : ""}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] text-gray-400">
              Usada quando o banco da maquininha é a SumUp. As maquininhas são
              criadas em Admin → Pagamentos.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">
              Número de série da maquininha Stone
            </label>
            <input
              type="text"
              maxLength={100}
              placeholder="Ex: 6C123456"
              value={form.stoneSerialNumber}
              onChange={set("stoneSerialNumber")}
              className="w-full rounded-2xl border border-gray-200 px-3 py-2.5 font-mono text-sm focus:border-secondary focus:outline-none"
            />
            <p className="mt-1 text-[10px] text-gray-400">
              Usado quando o banco da maquininha é a Stone. Fica na etiqueta
              atrás da maquininha.
            </p>
          </div>
          </>
          ) : null}

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-gray-200 p-3">
            <input
              type="checkbox"
              checked={form.voiceEnabled}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  voiceEnabled: event.target.checked,
                }))
              }
              className="mt-0.5 h-5 w-5 accent-secondary"
            />
            <span>
              <span className="block text-sm font-semibold text-gray-800">
                Voz do totem
              </span>
              <span className="block text-[11px] text-gray-500">
                O totem fala as perguntas do pedido (ex.: "Você quer milk shake
                ou açaí?") e lê os tamanhos e preços.
              </span>
            </span>
          </label>

          <div className="flex gap-3 pt-1">
            <button
              type="submit"
              disabled={mutation.isPending}
              className="flex-1 rounded-full bg-secondary py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {mutation.isPending ? "Salvando..." : "Salvar"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-full border border-gray-200 py-2.5 text-sm font-semibold text-gray-600 hover:border-gray-400"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Caixa do totem no Mercado Pago e o estado da maquininha nele.
function TotemMpStatus({ totem }) {
  const queryClient = useQueryClient();
  const {
    data: terminals = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useMpTerminals();
  const terminal = terminals.find((item) => item.id === totem.terminalId);
  // Maquininhas que o Mercado Pago diz estarem no caixa deste totem
  const inPos = totem.mpPosId
    ? terminals.filter((item) => terminalInTotemPos(item, totem))
    : [];

  const linkMutation = useMutation({
    mutationFn: (terminalId) => api.put(`/totens/${totem.id}`, { terminalId }),
    onSuccess: (_data, terminalId) => {
      queryClient.invalidateQueries({ queryKey: ["admin-totens"] });
      toast.success(`Maquininha ${terminalId} vinculada ao ${totem.name}.`);
    },
    onError: (err) =>
      toast.error(err?.response?.data?.error?.message || "Erro ao vincular a maquininha."),
  });

  // Totem sem maquininha e exatamente uma no caixa dele: vincula sozinho.
  const autoLinked = useRef(false);
  const onlyInPos = !totem.terminalId && inPos.length === 1 ? inPos[0].id : null;
  useEffect(() => {
    if (!onlyInPos || autoLinked.current) return;
    autoLinked.current = true;
    linkMutation.mutate(onlyInPos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlyInPos]);

  const posMutation = useMutation({
    mutationFn: () => api.post(`/totens/${totem.id}/mp-caixa`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-totens"] });
      toast.success("Caixa criado no Mercado Pago.");
    },
    onError: (error) =>
      toast.error(
        error?.response?.data?.error?.message || "Erro ao criar o caixa no Mercado Pago.",
        { duration: 10000 },
      ),
  });

  return (
    <div className="mt-2 space-y-1 text-[11px]">
      {totem.mpPosId ? (
        <p className="text-gray-500">
          Caixa Mercado Pago:{" "}
          <span className="font-mono font-semibold text-gray-700">
            {totem.mpPosExternalId || totem.mpPosId}
          </span>
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-amber-600">Sem caixa no Mercado Pago.</span>
          <button
            type="button"
            disabled={posMutation.isPending}
            onClick={() => posMutation.mutate()}
            className="rounded-full bg-secondary px-3 py-1 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {posMutation.isPending ? "Criando..." : "Criar caixa"}
          </button>
        </div>
      )}

      {totem.terminalId ? (
        <>
          <p className="break-all text-gray-500">
            Maquininha: <span className="font-mono">{totem.terminalId}</span>
          </p>
          {isLoading || isError ? null : !terminal ? (
            <p className="text-amber-600">
              Esta maquininha não aparece na conta Mercado Pago. Confira o ID.
            </p>
          ) : (
            <>
              {totem.mpPosId && !terminalInTotemPos(terminal, totem) ? (
                <p className="text-amber-600">
                  Não está no caixa deste totem. No app do Mercado Pago, vincule
                  a maquininha ao caixa{" "}
                  <span className="font-mono font-semibold">
                    {totem.mpPosExternalId || totem.mpPosId}
                  </span>
                  .
                </p>
              ) : null}
              {totem.mpPosId && terminalInTotemPos(terminal, totem) ? (
                <p className="text-green-700">✓ Vinculada ao caixa deste totem</p>
              ) : null}
              {isIntegrated(terminal) ? (
                <p className="text-green-700">✓ Modo integrado</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-amber-600">Não está em modo integrado.</span>
                  <PdvButton terminalId={terminal.id} />
                </div>
              )}
            </>
          )}
        </>
      ) : linkMutation.isPending ? (
        <p className="text-gray-500">Vinculando a maquininha do caixa...</p>
      ) : inPos.length > 1 ? (
        <div className="space-y-1">
          <p className="text-amber-600">
            Há {inPos.length} maquininhas no caixa deste totem. Escolha a dele:
          </p>
          <div className="flex flex-wrap gap-2">
            {inPos.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => linkMutation.mutate(item.id)}
                className="rounded-full border border-gray-200 px-3 py-1 font-mono text-[11px] text-gray-700 hover:border-secondary"
              >
                {item.id}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <p className="text-amber-500">Sem maquininha vinculada</p>
          {isError ? (
            <p className="text-red-500">
              Não deu para consultar as maquininhas do Mercado Pago:{" "}
              {error?.response?.data?.error?.message || "erro desconhecido"}
            </p>
          ) : totem.mpPosId && !isLoading ? (
            <p className="text-gray-500">
              O Mercado Pago ainda não mostra nenhuma maquininha no caixa{" "}
              <span className="font-mono">{totem.mpPosExternalId || totem.mpPosId}</span>.
              Se você acabou de vincular, atualize; ou escolha em Editar.
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="rounded-full border border-gray-200 px-3 py-1 text-[11px] font-semibold text-gray-600 hover:border-gray-400 disabled:opacity-50"
          >
            {isFetching ? "Consultando..." : "Atualizar maquininhas"}
          </button>
        </div>
      )}
    </div>
  );
}

function TotemCard({ totem, onEdit }) {
  const queryClient = useQueryClient();
  const { data: sumupOperators = [] } = useSumUpOperators();
  const sumupOperator = sumupOperators.find(
    (operator) => operator.id === totem.sumupOperatorId,
  );
  const url = `${window.location.origin}/${totem.slug}`;

  const deleteMutation = useMutation({
    mutationFn: () => api.delete(`/totens/${totem.id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-totens"] });
      toast.success("Totem removido.");
    },
    onError: (error) => {
      toast.error(
        error?.response?.data?.error?.message || "Erro ao remover totem.",
      );
    },
  });

  const toggleMutation = useMutation({
    mutationFn: () =>
      api.put(`/totens/${totem.id}`, { isActive: !totem.isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-totens"] });
    },
    onError: (error) => {
      toast.error(
        error?.response?.data?.error?.message || "Erro ao alterar totem.",
      );
    },
  });

  const voiceMutation = useMutation({
    mutationFn: () =>
      api.put(`/totens/${totem.id}`, { voiceEnabled: !totem.voiceEnabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-totens"] });
      toast.success(totem.voiceEnabled ? "Voz desligada." : "Voz ligada.");
    },
    onError: (error) => {
      toast.error(
        error?.response?.data?.error?.message || "Erro ao alterar a voz.",
      );
    },
  });

  const handleDelete = () => {
    if (!window.confirm(`Remover "${totem.name}"?`)) return;
    deleteMutation.mutate();
  };

  const copyUrl = async () => {
    await navigator.clipboard.writeText(url);
    toast.success("Link copiado.");
  };

  return (
    <div
      className={`rounded-2xl border p-4 transition ${
        totem.isActive
          ? "border-primary/10 bg-white"
          : "border-gray-200 bg-gray-50 opacity-60"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-gray-900">
            {totem.name}
            {!totem.isActive ? (
              <span className="ml-2 text-xs font-normal text-gray-400">
                inativo
              </span>
            ) : null}
          </p>
          <p className="text-xs text-gray-500">Totem {totem.number}</p>
          <p className="mt-1 break-all font-mono text-[11px] text-gray-500">
            {url}
          </p>
          <TotemMpStatus totem={totem} />
          {SHOW_OTHER_PROVIDERS && totem.sumupOperatorId ? (
            <p className="mt-1 text-[10px] text-gray-400">
              SumUp: {sumupOperator?.name ?? "maquininha removida"}
              {sumupOperator?.readerId ? " · cobrança direto na maquininha" : ""}
            </p>
          ) : null}
          {SHOW_OTHER_PROVIDERS && totem.stoneSerialNumber ? (
            <p className="mt-1 font-mono text-[10px] text-gray-400">
              Stone: {totem.stoneSerialNumber}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={copyUrl}
          className="shrink-0 rounded-full bg-gold/10 px-3 py-2 text-xs font-semibold text-primary hover:bg-gold/20"
        >
          Copiar link
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onEdit(totem)}
          className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:border-gray-400"
        >
          Editar
        </button>
        <button
          type="button"
          onClick={() => toggleMutation.mutate()}
          disabled={toggleMutation.isPending}
          className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:border-gray-400 disabled:opacity-50"
        >
          {totem.isActive ? "Desativar" : "Ativar"}
        </button>
        <button
          type="button"
          onClick={() => voiceMutation.mutate()}
          disabled={voiceMutation.isPending}
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
            totem.voiceEnabled
              ? "border-secondary/40 bg-secondary/10 text-secondary"
              : "border-gray-200 text-gray-600 hover:border-gray-400"
          }`}
        >
          {totem.voiceEnabled ? "🔊 Voz ligada" : "🔇 Voz desligada"}
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleteMutation.isPending}
          className="rounded-full border border-red-100 px-3 py-1.5 text-xs font-semibold text-red-400 hover:border-red-300 hover:text-red-600 disabled:opacity-50"
        >
          Remover
        </button>
      </div>
    </div>
  );
}

function AdminTotensPage() {
  const [modal, setModal] = useState(null);
  const {
    data: totens = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["admin-totens"],
    queryFn: async () => {
      const response = await api.get("/totens");
      return response.data?.data ?? [];
    },
  });

  return (
    <main className="min-h-screen text-gray-900">
      <PageHeader
        backTo="/admin"
        backLabel="Painel Admin"
        title="Totens"
        subtitle="Cada totem tem seu endereço (/totem1, /totem2...) e sua maquininha."
        actions={
          <button
            type="button"
            onClick={() => setModal({ type: "create" })}
            className="ui-btn ui-btn-accent"
          >
            + Novo totem
          </button>
        }
      />
      <div className="ui-page max-w-2xl">

      <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
        <p className="font-semibold">Como ligar a maquininha ao totem</p>
        <p className="mt-1">
          1) Crie o totem: ele ganha um caixa próprio no Mercado Pago (ex:{" "}
          <code className="font-mono">DUBOBTOTEM1</code>). 2) No app do Mercado
          Pago, vincule a maquininha Point a esse caixa. 3) Edite o totem e
          escolha a maquininha. 4) Ative o modo integrado e reinicie a
          maquininha. O totem 1 usa a rota{" "}
          <code className="font-mono">/totem1</code>, o totem 2 usa{" "}
          <code className="font-mono">/totem2</code>.
        </p>
      </div>

      {isLoading ? (
        <p className="text-center text-sm text-gray-400">
          Carregando totens...
        </p>
      ) : null}
      {isError ? (
        <p className="text-center text-sm text-red-400">
          Falha ao carregar totens.
        </p>
      ) : null}

      {!isLoading && !totens.length ? (
        <div className="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">
          Nenhum totem cadastrado ainda.
        </div>
      ) : null}

      <div className="space-y-3">
        {totens.map((totem) => (
          <TotemCard
            key={totem.id}
            totem={totem}
            onEdit={(current) => setModal({ type: "edit", totem: current })}
          />
        ))}
      </div>

      {modal?.type === "create" ? (
        <TotemModal onClose={() => setModal(null)} />
      ) : null}
      {modal?.type === "edit" ? (
        <TotemModal totem={modal.totem} onClose={() => setModal(null)} />
      ) : null}
      </div>
    </main>
  );
}

export default AdminTotensPage;

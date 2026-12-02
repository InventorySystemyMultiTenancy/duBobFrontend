import { useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { api } from "../lib/api.js";
import { MP_TERMINALS_KEY } from "../lib/mpTerminals.js";

export function PdvButton({ terminalId, className = "" }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () =>
      api.post(
        `/admin/settings/payment/mercadopago/terminals/${encodeURIComponent(terminalId)}/pdv`,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MP_TERMINALS_KEY });
      toast.success("Modo integrado ativado. Reinicie a maquininha para aplicar.", {
        duration: 8000,
      });
    },
    onError: (error) =>
      toast.error(
        error?.response?.data?.error?.message || "Erro ao ativar o modo integrado.",
      ),
  });

  return (
    <button
      type="button"
      disabled={mutation.isPending}
      onClick={() => {
        if (
          window.confirm(
            `Colocar a maquininha ${terminalId} em modo integrado?\n\nDepois disso ela só cobra o que o sistema mandar. Reinicie a maquininha para aplicar.`,
          )
        ) {
          mutation.mutate();
        }
      }}
      className={`rounded-full bg-secondary px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50 ${className}`}
    >
      {mutation.isPending ? "Ativando..." : "Ativar modo integrado"}
    </button>
  );
}

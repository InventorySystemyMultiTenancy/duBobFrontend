import { useQuery } from "@tanstack/react-query";
import { api } from "./api.js";

export const MP_TERMINALS_KEY = ["admin-mp-terminals"];

// Maquininhas Point da conta Mercado Pago (id, modo e caixa em que estão).
export function useMpTerminals(enabled = true) {
  return useQuery({
    queryKey: MP_TERMINALS_KEY,
    queryFn: async () =>
      (await api.get("/admin/settings/payment/mercadopago/terminals")).data?.data ?? [],
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

export const terminalInTotemPos = (terminal, totem) =>
  Boolean(
    terminal &&
      totem &&
      ((terminal.posId && totem.mpPosId && terminal.posId === String(totem.mpPosId)) ||
        (terminal.externalPosId &&
          totem.mpPosExternalId &&
          terminal.externalPosId === totem.mpPosExternalId)),
  );

export const isIntegrated = (terminal) => terminal?.operatingMode === "PDV";

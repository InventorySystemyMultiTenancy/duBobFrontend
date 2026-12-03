import { api } from "./api.js";

// Valida no servidor o PIN de saída do totem ("totem") ou de logout da mesa
// ("mesa"). O PIN não fica mais no código do site.
export async function verifyExitPin(kind, pin) {
  try {
    await api.post("/auth/exit-pin", { kind, pin });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error.response?.data?.error?.message ||
        "Não foi possível validar o PIN.",
    };
  }
}

// Página /teste-impressora: só abre depois do PIN do totem. Vale por alguns
// minutos nesta aba (sessionStorage), para não pedir de novo a cada recarga.
const PRINTER_TEST_KEY = "pc_printer_test_unlocked_at";
const PRINTER_TEST_VALID_MS = 15 * 60 * 1000;

export function markPrinterTestUnlocked() {
  sessionStorage.setItem(PRINTER_TEST_KEY, String(Date.now()));
}

export function isPrinterTestUnlocked() {
  const unlockedAt = Number(sessionStorage.getItem(PRINTER_TEST_KEY));
  return Boolean(unlockedAt) && Date.now() - unlockedAt < PRINTER_TEST_VALID_MS;
}

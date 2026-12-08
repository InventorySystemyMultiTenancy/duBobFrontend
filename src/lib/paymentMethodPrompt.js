import Swal from "sweetalert2";

export const PAYMENT_METHOD_OPTIONS = {
  CREDITO: "Crédito",
  DEBITO: "Débito",
  PIX: "Pix",
  DINHEIRO: "Dinheiro",
};

export async function askPaymentMethod({
  title = "Forma de pagamento",
  text = "Escolha como o cliente pagou.",
  confirmButtonText = "Confirmar pagamento",
  cancelButtonText = "Cancelar",
  allowCash = true,
} = {}) {
  const inputOptions = { ...PAYMENT_METHOD_OPTIONS };
  if (!allowCash) delete inputOptions.DINHEIRO;
  const result = await Swal.fire({
    title,
    text,
    input: "radio",
    inputOptions,
    inputValidator: (value) =>
      value ? undefined : "Selecione crédito, débito ou Pix.",
    showCancelButton: true,
    confirmButtonText,
    cancelButtonText,
    confirmButtonColor: "#0f172a",
  });

  return result.isConfirmed ? result.value : null;
}

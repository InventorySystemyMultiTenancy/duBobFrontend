import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { useTranslation } from "../context/I18nContext.jsx";
import CartProductCard from "./CartProductCard.jsx";
import { useMenuProducts } from "../lib/useMenuProducts.js";
import { spokenList, spokenPrice, useTotemVoice } from "../lib/totemVoice.js";
import {
  MILKSHAKE_COMPLEMENT_CATEGORY,
  isMilkshakeCartItem,
  paidComplementOptions,
} from "../lib/paidComplements.js";

function CartDrawer() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, user } = useAuth();
  const { t } = useTranslation();
  const isTotemMode = localStorage.getItem("pc_totem_mode") === "true";
  const {
    items,
    isCartOpen,
    closeCart,
    updateItem,
    updateQuantity,
    removeItem,
    formatted,
    total,
    backAction,
  } = useCart();

  // Mesmo cache do cardápio (com promoções): complementos do milk shake
  const { data: products = [] } = useMenuProducts();
  const milkshakeComplements = paidComplementOptions(
    products,
    MILKSHAKE_COMPLEMENT_CATEGORY,
  );

  // Totem: logo depois de colocar um milk shake, pergunta se quer turbinar
  const complementPrices = new Set(milkshakeComplements.map((item) => item.price));
  const turboPrompt =
    isCartOpen && backAction?.type === "milkshake" && milkshakeComplements.length
      ? `Pronto, está no carrinho. Quer turbinar seu milk shake? Tem ${spokenList(
          milkshakeComplements.map((item) => item.name),
        )}${
          complementPrices.size === 1
            ? `, por ${spokenPrice(milkshakeComplements[0].price)} cada`
            : ""
        }. É só tocar no que quiser, ou em ir para pagamento.`
      : "";
  useTotemVoice(turboPrompt);

  // Totem: logo depois de colocar qualquer item, o carrinho mostra só ele
  // (o milk shake com o turbinar). Todos aparecem juntos na tela de pagamento.
  const justAddedItem =
    isTotemMode && backAction?.itemKey
      ? items.find((item) => item.key === backAction.itemKey)
      : null;
  const visibleItems = justAddedItem ? [justAddedItem] : items;
  const hiddenCount = items.length - visibleItems.length;

  const itemCount = items.reduce(
    (sum, item) => sum + Number(item.quantity || 1),
    0,
  );

  // Fecha com Esc e trava a rolagem da página enquanto o carrinho está aberto
  useEffect(() => {
    if (!isCartOpen) return undefined;
    const handleKey = (event) => {
      if (event.key === "Escape") closeCart();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [isCartOpen, closeCart]);

  const goToMenu = () => {
    closeCart();
    const menuPath =
      user?.role === "MESA" && user.mesaMode === "visual"
        ? "/cardapio-mesa"
        : "/cardapio";
    if (location.pathname !== menuPath) navigate(menuPath);
  };

  const goToCheckout = () => {
    closeCart();
    if (user?.role === "MESA") {
      navigate("/mesa/checkout");
    } else if (!isAuthenticated) {
      navigate("/login?redirect=/checkout");
    } else {
      navigate("/checkout");
    }
  };

  // Botões do rodapé: no totem crescem junto com a altura da tela
  const bigButton = isTotemMode
    ? "px-6 py-[clamp(1rem,2vh,2.5rem)] text-[clamp(1.35rem,2.1vh,2.6rem)] leading-tight"
    : "px-6 py-4 text-lg";

  return (
    <>
      {/* z acima da barra do topo (z-[90]) para nada ficar escondido */}
      <div
        className={`fixed inset-0 z-[95] bg-primary/40 backdrop-blur-sm transition-opacity duration-300 ${
          isCartOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        }`}
        onClick={closeCart}
        aria-hidden="true"
      />

      {/* Carrinho abre no meio da tela (janela), não mais na lateral */}
      <div className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6">
      <aside
        className={`flex w-full ${isTotemMode ? `max-h-[96dvh] max-w-[62rem] ${items.length > 0 ? "min-h-[80dvh]" : ""}` : "max-h-[94dvh] max-w-xl"} transform flex-col overflow-hidden rounded-[2rem] bg-white text-text-main shadow-2xl transition duration-300 ease-out ${
          isCartOpen
            ? "pointer-events-auto scale-100 opacity-100"
            : "pointer-events-none scale-95 opacity-0"
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={t("CART_TITLE", "Seu carrinho")}
        aria-hidden={!isCartOpen}
      >
        <header className="relative shrink-0 overflow-hidden bg-primary px-5 py-5 text-white sm:px-6">
          <div
            className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full bg-secondary/40 blur-2xl"
            aria-hidden="true"
          />
          <div className="relative flex items-center justify-between gap-4">
            {backAction && (
              <button
                type="button"
                onClick={backAction.run}
                className={`shrink-0 rounded-full bg-white font-black text-primary shadow-lg transition hover:bg-gold focus:outline-none focus-visible:ring-4 focus-visible:ring-white/30 ${
                  isTotemMode ? "px-6 py-4 text-xl" : "px-4 py-2 text-sm"
                }`}
              >
                ← Voltar
              </button>
            )}
            <div className="min-w-0 flex-1">
              <h3 className={`font-display font-bold ${isTotemMode ? "text-[clamp(1.5rem,2.4vh,3rem)]" : "text-2xl"}`}>
                {t("CART_TITLE", "Seu carrinho")}
              </h3>
              <p className={`font-semibold text-white/70 ${isTotemMode ? "text-[clamp(1rem,1.3vh,1.6rem)]" : "text-sm"}`}>
                {itemCount === 0
                  ? "Nenhum item ainda"
                  : `${itemCount} ${itemCount === 1 ? "item" : "itens"}`}
              </p>
            </div>
            <button
              type="button"
              onClick={closeCart}
              aria-label={t("CART_CLOSE", "Fechar")}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-xl text-white transition hover:bg-white/20 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
            >
              ✕
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-accent/50 px-5 py-5 sm:px-6">
          {!items.length ? (
            <div className="flex h-full flex-col items-center justify-center px-2 text-center">
              <span
                className="flex h-20 w-20 items-center justify-center rounded-full bg-white text-4xl shadow-card"
                aria-hidden="true"
              >
                🥤
              </span>
              <p className="mt-5 font-display text-2xl font-semibold text-primary">
                {t("CART_EMPTY", "Seu carrinho está vazio")}
              </p>
              <p className="mt-2 max-w-xs text-sm text-text-muted">
                Monte seu açaí ou milkshake e ele aparece aqui.
              </p>
              <button
                type="button"
                onClick={goToMenu}
                className="ui-btn ui-btn-primary ui-btn-lg mt-6"
              >
                Ver cardápio
              </button>
            </div>
          ) : (
            // Totem em pé tem altura de sobra: o item inteiro fica 25% maior
            <div className={`space-y-3 ${isTotemMode ? "[@media(min-height:1500px)]:[zoom:1.25]" : ""}`}>
              {visibleItems.map((item) => (
                <CartProductCard
                  key={item.key}
                  item={item}
                  onQuantityChange={(quantity) =>
                    updateQuantity(item.key, quantity)
                  }
                  onRemove={() => removeItem(item.key)}
                  onObservationChange={(observation) =>
                    updateItem(item.key, { observation })
                  }
                  big={isTotemMode}
                  complementOptions={
                    isMilkshakeCartItem(item) ? milkshakeComplements : []
                  }
                  onAddonsChange={(addons) =>
                    updateItem(item.key, (current) => ({
                      ...current,
                      addons,
                      payload: {
                        ...current.payload,
                        addonIds: addons.map((addon) => addon.id),
                      },
                    }))
                  }
                />
              ))}
              {hiddenCount > 0 && (
                <p className="rounded-2xl bg-white px-4 py-3 text-center text-lg font-bold text-text-muted">
                  + {hiddenCount} {hiddenCount === 1 ? "item que você já escolheu" : "itens que você já escolheu"} (aparecem no pagamento)
                </p>
              )}
              {!isTotemMode && (
                <button
                  type="button"
                  onClick={goToMenu}
                  className="ui-btn ui-btn-primary ui-btn-lg w-full"
                >
                  Continuar pedido
                </button>
              )}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <footer className="shrink-0 border-t border-primary/10 bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
            <div className={`space-y-1.5 ${isTotemMode ? "text-[clamp(1rem,1.4vh,1.75rem)]" : "text-base"}`}>
              <div className="flex justify-between text-text-muted">
                <span>{t("CART_SUBTOTAL", "Subtotal")}</span>
                <span>{formatted.subtotal}</span>
              </div>
              <div className="flex justify-between text-text-muted">
                <span>{t("CART_FREIGHT", "Frete")}</span>
                <span>{formatted.freight}</span>
              </div>
              <div className={`flex justify-between pt-1 font-display font-bold text-primary ${isTotemMode ? "text-[clamp(1.6rem,2.6vh,3.25rem)]" : "text-2xl"}`}>
                <span>{t("CART_TOTAL", "Total")}</span>
                <span className="text-secondary">{formatted.total}</span>
              </div>
            </div>

            {/* Totem deitado: lado a lado, para sobrar altura para os itens */}
            <div className={`mt-4 grid gap-3 ${isTotemMode ? "landscape:grid-cols-2" : ""}`}>
            <button
              type="button"
              onClick={goToMenu}
              className={`ui-btn ui-btn-accent w-full border-2 border-gold hover:border-primary ${bigButton}`}
            >
              + Pedir mais um item
            </button>
            <button
              type="button"
              disabled={!total}
              onClick={goToCheckout}
              className={`ui-btn ui-btn-primary w-full ${bigButton}`}
            >
              {isTotemMode
                ? "Ir para pagamento"
                : t("CART_BTN_CHECKOUT", "Finalizar pedido")}
            </button>
            </div>
          </footer>
        )}
      </aside>
      </div>
    </>
  );
}

export default CartDrawer;

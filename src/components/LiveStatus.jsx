
const PILL = {
  live: {
    dot: "bg-green-500",
    ring: "bg-green-400",
    label: "Ao vivo",
    className: "bg-green-500/15 text-green-100 ring-green-400/40",
  },
  connecting: {
    dot: "bg-yellow-400",
    ring: "bg-yellow-300",
    label: "Conectando…",
    className: "bg-yellow-400/15 text-yellow-100 ring-yellow-300/40",
  },
  polling: {
    dot: "bg-yellow-400",
    ring: "bg-yellow-300",
    label: "Reconectando",
    className: "bg-yellow-400/15 text-yellow-100 ring-yellow-300/40",
  },
  down: {
    dot: "bg-red-500",
    ring: null,
    label: "Sem conexão",
    className: "bg-red-600 text-white ring-red-300/60",
  },
};

export function LiveStatusPill({ live, size = "sm" }) {
  const variant = PILL[live.state];
  const big = size === "lg";

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full font-bold ring-1 ${variant.className} ${
        big ? "px-4 py-2 text-base sm:text-xl" : "px-2.5 py-1 text-xs"
      }`}
    >
      <span className={`relative flex ${big ? "h-3.5 w-3.5" : "h-2.5 w-2.5"}`}>
        {variant.ring ? (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${variant.ring}`}
          />
        ) : null}
        <span
          className={`relative inline-flex h-full w-full rounded-full ${variant.dot}`}
        />
      </span>
      <span>{variant.label}</span>
      {live.ago ? (
        <span className="font-semibold opacity-75">· atualizado {live.ago}</span>
      ) : null}
    </span>
  );
}

// Faixa grande, para ser vista de longe, quando a tela parou de atualizar.
export function ConnectionLostBanner({ live }) {
  if (live.state !== "down") return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-red-600 px-4 py-3 text-center text-white shadow-lg"
    >
      <span className="text-lg font-black uppercase tracking-wide sm:text-2xl">
        ⚠ {live.online ? "Sem conexão com o sistema" : "Sem internet"}
      </span>
      <span className="text-sm font-semibold sm:text-lg">
        Os pedidos podem estar desatualizados
        {live.updatedAt ? ` · última atualização às ${live.updatedAt}` : ""} ·
        tentando reconectar…
      </span>
    </div>
  );
}

export function FullscreenButton({ kiosk, className = "" }) {
  if (!kiosk.supported) return null;

  return (
    <button
      type="button"
      data-kiosk-toggle
      onClick={kiosk.toggleFullscreen}
      title={kiosk.isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
      className={`ui-btn ui-btn-sm ui-btn-on-dark ${className}`}
    >
      {kiosk.isFullscreen ? "Sair da tela cheia" : "⛶ Tela cheia"}
    </button>
  );
}

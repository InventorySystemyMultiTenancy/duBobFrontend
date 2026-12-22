// Quadrado de tamanho (P, M, G, MEGA): cada tamanho sempre com a mesma cor, no
// milk shake e no açaí. O amarelo leva letra escura para dar leitura.
const SIZE_COLORS = {
  PEQUENA: "border-[#0077A3] bg-[#0077A3] text-white",
  MEDIA: "border-[#D1006F] bg-[#D1006F] text-white",
  GRANDE: "border-[#7A1FA2] bg-[#7A1FA2] text-white",
  FAMILIA: "border-gold bg-gold text-primary",
};
const FALLBACK_COLORS = Object.values(SIZE_COLORS);

function SizeTile({ size, index = 0, price, oldPrice, selected, disabled = false, big = false, onClick }) {
  const colors = SIZE_COLORS[size.id] ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length];
  const longLabel = String(size.label).length > 2;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      className={`relative flex flex-col items-center justify-center overflow-hidden text-center font-black shadow-card transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${colors} ${
        big
          ? "gap-[0.6vh] rounded-3xl px-3 py-4 portrait:aspect-[4/5] landscape:h-full"
          : "min-h-48 gap-0.5 rounded-2xl px-2 pb-4 pt-9"
      } ${selected ? "ring-4 ring-primary ring-offset-4" : ""}`}
    >
      {oldPrice && !selected && (
        <span
          className={`absolute left-3 top-3 rounded-full bg-white uppercase text-primary shadow ${
            big ? "px-4 py-1.5 text-lg" : "px-2.5 py-0.5 text-[11px]"
          }`}
        >
          🔥 Promoção
        </span>
      )}
      {selected && (
        <span
          aria-hidden="true"
          className={`absolute right-3 top-3 flex items-center justify-center rounded-full bg-white text-primary shadow-lg ${
            big ? "h-14 w-14 text-3xl" : "h-8 w-8 text-base"
          }`}
        >
          ✓
        </span>
      )}
      <span
        className={`leading-tight ${
          big ? "text-[clamp(1.75rem,5vw,3.5rem)] landscape:text-[clamp(1.5rem,2.6vw,2.75rem)]" : "text-xl"
        }`}
      >
        Tamanho
      </span>
      <span
        className={`whitespace-nowrap leading-none ${
          big
            ? longLabel
              ? "text-[clamp(3rem,12vw,8rem)] landscape:text-[clamp(2.75rem,5.5vw,6rem)]"
              : "text-[clamp(4rem,17vw,11rem)] landscape:text-[clamp(3.5rem,8vw,8rem)]"
            : longLabel
              ? "text-4xl"
              : "text-6xl"
        }`}
      >
        {size.label}
      </span>
      {size.ml && (
        <span
          className={`whitespace-nowrap leading-tight ${
            big ? "text-[clamp(1.75rem,5vw,3.5rem)] landscape:text-[clamp(1.5rem,2.6vw,2.75rem)]" : "text-xl"
          }`}
        >
          {size.ml}
        </span>
      )}
      {oldPrice && (
        <span className={`leading-tight line-through ${big ? "text-[clamp(1.25rem,3vw,2rem)] landscape:text-2xl" : "text-base"}`}>
          {oldPrice}
        </span>
      )}
      {price && (
        <span
          className={`whitespace-nowrap leading-tight ${
            big ? "text-[clamp(2rem,6vw,4rem)] landscape:text-[clamp(1.75rem,3vw,3.25rem)]" : "text-2xl"
          }`}
        >
          {price}
        </span>
      )}
    </button>
  );
}

export default SizeTile;

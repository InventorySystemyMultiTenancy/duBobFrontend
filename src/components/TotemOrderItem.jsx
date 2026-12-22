import { useState } from "react";
import { parseItemNotes } from "../lib/itemNotes.js";

const currency = (value) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Quantas sugestões aparecem antes de tocar em "Ver todos"
const VISIBLE_SUGGESTIONS = 4;

// Item na conferência do totem: preço de cada coisa, complementos sugeridos
// e botão de remover. Letras grandes para quem tem pouca prática.
function TotemOrderItem({
  item,
  suggestions = [],
  canRemoveAddon = () => true,
  onToggleAddon,
  onRemove,
  disabled = false,
}) {
  const [showAll, setShowAll] = useState(false);
  const notes = item.observation ?? item.notes ?? "";
  const { complements } = parseItemNotes(notes);
  const readyCup = String(notes).match(/(?:^|\|)\s*Leva:\s*([^|]+)/i)?.[1]?.trim();
  const addons = item.addons ?? [];
  const addonNames = new Set(addons.map((addon) => addon.nome || addon.name));
  // No açaí puro os complementos são cobrados: já aparecem com preço nos adicionais
  const included = complements.filter((name) => !addonNames.has(name));
  const unit =
    Number(item.price || 0) +
    addons.reduce((sum, addon) => sum + Number(addon?.price || 0), 0);
  const visible = showAll ? suggestions : suggestions.slice(0, VISIBLE_SUGGESTIONS);
  const rowText = "text-[clamp(1.25rem,2.4vh,2rem)] font-bold";

  return (
    <li className="rounded-2xl bg-accent/60 p-[1.4vh]">
      <div className="flex items-start justify-between gap-4">
        <p className="min-w-0 text-[clamp(1.75rem,3.4vh,3rem)] font-black leading-tight">
          {item.nome || item.title || "Item"}
        </p>
        <span className="shrink-0 rounded-2xl bg-secondary px-4 py-1 text-[clamp(1.75rem,3.4vh,3rem)] font-black text-white">
          {item.quantity}x
        </span>
      </div>

      <ul className={`mt-[1vh] space-y-[0.8vh] ${rowText}`}>
        <li className="flex items-center justify-between gap-4">
          <span>Preço do copo</span>
          <span className="shrink-0">{currency(item.price)}</span>
        </li>
        {readyCup && <li className="text-text-muted">Leva: {readyCup}</li>}
        {included.length > 0 && (
          <li className="flex items-start justify-between gap-4 text-text-muted">
            <span className="min-w-0">{included.join(", ")}</span>
            <span className="shrink-0 text-emerald-700">
              {included.length > 1 ? "Inclusos" : "Incluso"}
            </span>
          </li>
        )}
        {addons.map((addon) => {
          const name = addon.nome || addon.name;
          return (
            <li
              key={addon.id || name}
              className="flex items-center justify-between gap-4 text-secondary"
            >
              <span className="min-w-0">+ {name}</span>
              <span className="flex shrink-0 items-center gap-3">
                {currency(addon.price)}
                {canRemoveAddon(addon) && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onToggleAddon(addon)}
                    aria-label={`Tirar ${name}`}
                    className="flex h-[clamp(2.75rem,4.5vh,4rem)] w-[clamp(2.75rem,4.5vh,4rem)] items-center justify-center rounded-full border-2 border-red-300 bg-white font-black text-red-600 active:scale-95 disabled:opacity-50"
                  >
                    ✕
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      {suggestions.length > 0 && (
        <div className="mt-[1vh] rounded-2xl bg-white p-[1vh]">
          <p className="text-[clamp(1.1rem,1.9vh,1.7rem)] font-black text-secondary">
            Que tal adicionar?
          </p>
          <div className="mt-[0.6vh] grid grid-cols-2 gap-2">
            {visible.map((option) => {
              const selected = addons.some((addon) => addon.id === option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  onClick={() => onToggleAddon(option)}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 px-2 py-[0.6vh] text-center font-black active:scale-[0.97] disabled:opacity-60 ${
                    selected
                      ? "border-secondary bg-secondary text-white"
                      : "border-secondary/30 bg-white text-primary"
                  }`}
                >
                  <span className="text-[clamp(1.05rem,1.8vh,1.6rem)] leading-tight">
                    {selected ? "✓ " : "+ "}
                    {option.name}
                  </span>
                  <span
                    className={`text-[clamp(0.95rem,1.5vh,1.35rem)] leading-tight ${selected ? "text-white" : "text-secondary"}`}
                  >
                    {selected ? "Adicionado" : `+ ${currency(option.price)}`}
                  </span>
                </button>
              );
            })}
          </div>
          {suggestions.length > VISIBLE_SUGGESTIONS && (
            <button
              type="button"
              onClick={() => setShowAll((current) => !current)}
              className="mt-[0.5vh] w-full rounded-2xl py-[0.8vh] text-[clamp(1.05rem,1.7vh,1.5rem)] font-black text-secondary underline"
            >
              {showAll ? "Ver menos" : `Ver todos (${suggestions.length})`}
            </button>
          )}
        </div>
      )}

      <div className="mt-[1.5vh] flex items-center justify-between gap-4">
        <button
          type="button"
          disabled={disabled}
          onClick={onRemove}
          className="min-h-11 rounded-xl border-2 border-red-200 bg-white px-4 py-[0.6vh] text-[clamp(1rem,1.7vh,1.5rem)] font-black text-red-600 active:scale-[0.97] disabled:opacity-50"
        >
          🗑️ Remover
        </button>
        <p className="text-right text-[clamp(1.6rem,3.1vh,2.6rem)] font-black text-secondary">
          {item.quantity > 1 && (
            <span className="block text-[clamp(1.1rem,2vh,1.6rem)] text-text-muted">
              {item.quantity} x {currency(unit)}
            </span>
          )}
          {currency(unit * item.quantity)}
        </p>
      </div>
    </li>
  );
}

export default TotemOrderItem;

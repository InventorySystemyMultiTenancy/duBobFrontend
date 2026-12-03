import { useState } from "react";
import {
  buildTotemReceipt,
  buildTotemReceiptText,
  RAWBT_PACKAGE,
  toBase64,
} from "../lib/totemPrinter.js";

// Tela de teste da impressora do totem: abra /teste-impressora no Fully Kiosk.
// Mostra o que o site enxerga e testa cada forma de chamar o RawBT.

const sampleOrder = () => ({
  id: `teste-${Date.now()}`,
  number: 0,
  total: 21,
  paymentMethod: "CREDITO",
  createdAt: new Date().toISOString(),
  items: [
    {
      quantity: 1,
      totalPrice: 21,
      product: { name: "Açaí teste da impressora" },
      notes: "Tamanho: M 400 ml | Complementos: Granola, Leite em pó | Obs: teste",
    },
  ],
});

function fullyInfo() {
  const fully = window.fully;
  if (!fully) return null;
  const read = (fn) => {
    try {
      return typeof fully[fn] === "function" ? String(fully[fn]()) : "—";
    } catch (error) {
      return `erro: ${error?.message ?? error}`;
    }
  };
  return {
    versao: read("getFullyVersion"),
    android: read("getAndroidVersion"),
    startIntent: typeof fully.startIntent === "function",
    startApplication: typeof fully.startApplication === "function",
  };
}

const SAMPLE_OPTIONS = { customerName: "Teste", totemName: "Teste da impressora" };

function receiptBase64() {
  return toBase64(buildTotemReceipt(sampleOrder(), SAMPLE_OPTIONS));
}

function receiptText() {
  return buildTotemReceiptText(sampleOrder(), SAMPLE_OPTIONS);
}

const RAWBT_INTENT_END = `#Intent;scheme=rawbt;package=${RAWBT_PACKAGE};end;`;

const METHODS = [
  {
    id: "intent",
    label: "1. fully.startIntent (intent:base64)",
    run: (b64) =>
      window.fully.startIntent(
        `intent:base64,${b64}#Intent;scheme=rawbt;package=${RAWBT_PACKAGE};end;`,
      ),
  },
  {
    id: "scheme",
    label: "2. fully.startIntent (rawbt:base64)",
    run: (b64) => window.fully.startIntent(`rawbt:base64,${b64}`),
  },
  {
    id: "location",
    label: "3. Abrir link intent: na página",
    run: (b64) => {
      window.location.href = `intent:base64,${b64}#Intent;scheme=rawbt;package=${RAWBT_PACKAGE};end;`;
    },
  },
  // Texto simples: o RawBT grátis aceita (comandos de impressora são pagos).
  {
    id: "text-intent",
    label: "4. Texto simples (intent)",
    run: () =>
      window.fully.startIntent(`intent:${encodeURIComponent(receiptText())}${RAWBT_INTENT_END}`),
  },
  {
    id: "text-scheme",
    label: "5. Texto simples (rawbt:)",
    run: () => window.fully.startIntent(`rawbt:${encodeURIComponent(receiptText())}`),
  },
  {
    id: "intent-encoded",
    label: "6. Comandos ESC/POS (base64 codificado)",
    run: (b64) =>
      window.fully.startIntent(`intent:base64,${encodeURIComponent(b64)}${RAWBT_INTENT_END}`),
  },
];

export default function PrinterTestPage() {
  const [info] = useState(fullyInfo);
  const [log, setLog] = useState([]);
  const add = (text) =>
    setLog((current) => [`${new Date().toLocaleTimeString("pt-BR")} — ${text}`, ...current]);

  const run = (method) => {
    try {
      method.run(receiptBase64());
      add(`${method.label}: chamado sem erro. Saiu papel?`);
    } catch (error) {
      add(`${method.label}: ERRO ${error?.message ?? error}`);
    }
  };

  const openRawBt = () => {
    try {
      window.fully.startApplication(RAWBT_PACKAGE);
      add("Abrir RawBT: chamado. Se o RawBT abriu, ele está instalado.");
    } catch (error) {
      add(`Abrir RawBT: ERRO ${error?.message ?? error}`);
    }
  };

  const row = (label, ok, detail) => (
    <li className="flex justify-between gap-4 border-b border-border-soft py-2">
      <span>{label}</span>
      <span className={ok ? "font-black text-emerald-700" : "font-black text-red-600"}>
        {detail ?? (ok ? "OK" : "NÃO")}
      </span>
    </li>
  );

  return (
    <main className="min-h-screen bg-accent px-6 py-8 text-primary">
      <section className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow-card">
        <h1 className="text-3xl font-black">Teste da impressora</h1>
        <p className="mt-2 text-text-muted">
          Abra esta página no Fully Kiosk do totem. O RawBT precisa estar instalado e com a
          impressora USB escolhida.
        </p>

        <ul className="mt-6 text-lg">
          {row("Fully Kiosk com JavaScript Interface", Boolean(info))}
          {info && row("Versão do Fully", true, info.versao)}
          {info && row("Android", true, info.android)}
          {info && row("fully.startIntent", info.startIntent)}
          {info && row("fully.startApplication", info.startApplication)}
          {row("App Dubob (window.DubobPrinter)", Boolean(window.DubobPrinter))}
        </ul>

        {!info && (
          <p className="mt-4 rounded-xl bg-red-50 p-4 font-bold text-red-700">
            O site não está vendo o Fully. No Fully: Settings → Advanced Web Settings → ligue
            “Enable JavaScript Interface” (precisa do Fully PLUS) e recarregue esta página.
          </p>
        )}

        {info && (
          <div className="mt-6 grid gap-3">
            <button
              type="button"
              onClick={openRawBt}
              className="rounded-xl border-2 border-secondary px-5 py-4 text-lg font-black text-secondary"
            >
              Abrir o app RawBT (confere se está instalado)
            </button>
            {METHODS.map((method) => (
              <button
                key={method.id}
                type="button"
                onClick={() => run(method)}
                className="rounded-xl bg-secondary px-5 py-4 text-lg font-black text-white"
              >
                Imprimir cupom de teste — {method.label}
              </button>
            ))}
          </div>
        )}

        {log.length > 0 && (
          <ol className="mt-6 space-y-1 rounded-xl bg-accent/70 p-4 font-mono text-sm">
            {log.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}

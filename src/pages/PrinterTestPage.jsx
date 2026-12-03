import { useEffect, useRef, useState } from "react";
import {
  buildTotemReceipt,
  buildTotemReceiptText,
  printTotemReceipt,
  RAWBT_PACKAGE,
  receiptLogoPreview,
  toBase64,
} from "../lib/totemPrinter.js";
import {
  isPrinterTestUnlocked,
  markPrinterTestUnlocked,
  verifyExitPin,
} from "../lib/exitPin.js";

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
      notes:
        "Tamanho: M 400 ml | Complementos: Granola, Leite em pó | Obs: teste",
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

const SAMPLE_OPTIONS = {
  customerName: "Teste",
  totemName: "Teste da impressora",
};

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
      window.fully.startIntent(
        `intent:${encodeURIComponent(receiptText())}${RAWBT_INTENT_END}`,
      ),
  },
  {
    id: "text-scheme",
    label: "5. Texto simples (rawbt:)",
    run: () =>
      window.fully.startIntent(`rawbt:${encodeURIComponent(receiptText())}`),
  },
  {
    id: "intent-encoded",
    label: "6. Comandos ESC/POS (base64 codificado)",
    run: (b64) =>
      window.fully.startIntent(
        `intent:base64,${encodeURIComponent(b64)}${RAWBT_INTENT_END}`,
      ),
  },
];

// Mostra a logo exatamente como vai para o papel (preto = tinta).
function LogoPreview() {
  const canvasRef = useRef(null);
  const [status, setStatus] = useState("carregando");

  useEffect(() => {
    let cancelled = false;
    receiptLogoPreview()
      .then(({ width, height, isInk }) => {
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        const image = ctx.createImageData(width, height);
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            const value = isInk(x, y) ? 0 : 255;
            const index = (y * width + x) * 4;
            image.data[index] = value;
            image.data[index + 1] = value;
            image.data[index + 2] = value;
            image.data[index + 3] = 255;
          }
        }
        ctx.putImageData(image, 0, 0);
        setStatus("ok");
      })
      .catch(
        (error) => !cancelled && setStatus(`erro: ${error?.message ?? error}`),
      );
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mt-6 rounded-xl border border-border-soft p-4 text-center">
      <p className="text-sm font-bold text-text-muted">
        Logo no cupom (prévia do papel)
      </p>
      <div className="mx-auto mt-3 w-fit bg-white p-3 shadow-inner ring-1 ring-border-soft">
        <canvas ref={canvasRef} className="block max-w-full" />
      </div>
      {status !== "ok" && (
        <p className="mt-2 text-sm text-text-muted">{status}</p>
      )}
    </div>
  );
}

function readAppVersion() {
  try {
    return JSON.parse(window.DubobUpdater?.appVersion?.() ?? "null");
  } catch {
    return null;
  }
}

function readUsbDevices() {
  try {
    return JSON.parse(window.DubobPrinter?.describeUsb?.() ?? "null");
  } catch {
    return null;
  }
}

// Pede o PIN do totem antes de mostrar a página (quem abre o endereço direto).
function PinGate({ onUnlock }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setChecking(true);
    const result = await verifyExitPin("totem", pin.replace(/\D/g, ""));
    setChecking(false);
    if (!result.ok) {
      setError(result.message);
      setPin("");
      return;
    }
    markPrinterTestUnlocked();
    onUnlock();
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-accent px-6 text-primary">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-card"
      >
        <h1 className="text-2xl font-black">Teste da impressora</h1>
        <p className="mt-2 text-text-muted">Digite o PIN do totem.</p>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          value={pin}
          onChange={(event) => setPin(event.target.value)}
          className="mt-4 w-full rounded-xl border-2 border-border-soft px-4 py-3 text-center text-2xl tracking-widest"
          aria-label="PIN do totem"
        />
        {error && (
          <p className="mt-2 text-sm font-bold text-red-600">{error}</p>
        )}
        <button
          type="submit"
          disabled={checking || !pin}
          className="mt-4 w-full rounded-xl bg-secondary px-5 py-4 text-lg font-black text-white disabled:opacity-50"
        >
          {checking ? "Conferindo..." : "Entrar"}
        </button>
      </form>
    </main>
  );
}

export default function PrinterTestPage() {
  const [unlocked, setUnlocked] = useState(isPrinterTestUnlocked);
  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />;
  return <PrinterTestContent />;
}

function PrinterTestContent() {
  const [info] = useState(fullyInfo);
  const hasApp = typeof window.DubobPrinter?.print === "function";
  const [usbDevices, setUsbDevices] = useState(readUsbDevices);
  const [appVersion] = useState(readAppVersion);
  const hasUpdater = typeof window.DubobUpdater?.checkNow === "function";
  const [log, setLog] = useState([]);
  const add = (text) =>
    setLog((current) => [
      `${new Date().toLocaleTimeString("pt-BR")} — ${text}`,
      ...current,
    ]);

  useEffect(() => {
    const onStatus = (event) => {
      const message = event.detail?.message;
      if (message) {
        setLog((current) => [
          `${new Date().toLocaleTimeString("pt-BR")} — Atualização: ${message}`,
          ...current,
        ]);
      }
    };
    window.addEventListener("dubob-update-status", onStatus);
    return () => window.removeEventListener("dubob-update-status", onStatus);
  }, []);

  const checkUpdate = () => {
    add("Atualização: procurando versão nova...");
    window.DubobUpdater.checkNow();
  };

  const run = (method) => {
    try {
      method.run(receiptBase64());
      add(`${method.label}: chamado sem erro. Saiu papel?`);
    } catch (error) {
      add(`${method.label}: ERRO ${error?.message ?? error}`);
    }
  };

  const appPrint = async () => {
    add("App Dubob: enviando cupom de teste...");
    const { ok, error } = await printTotemReceipt(
      sampleOrder(),
      SAMPLE_OPTIONS,
    );
    add(ok ? "App Dubob: impresso." : `App Dubob: ERRO ${error}`);
    setUsbDevices(readUsbDevices());
  };

  const choosePrinter = (device) => {
    try {
      window.DubobPrinter.selectPrinter?.(device.vendorId, device.productId);
      add(
        `App Dubob: impressora usb_${device.vendorId}_${device.productId} escolhida. Aceite a permissão se aparecer.`,
      );
    } catch (error) {
      add(`App Dubob: ERRO ${error?.message ?? error}`);
    }
    setUsbDevices(readUsbDevices());
    window.setTimeout(() => setUsbDevices(readUsbDevices()), 4000);
  };

  const appPermission = () => {
    try {
      window.DubobPrinter.requestPermission?.();
      add(
        "App Dubob: permissão USB pedida. Aceite na tela e marque 'usar por padrão'.",
      );
    } catch (error) {
      add(`App Dubob: ERRO ${error?.message ?? error}`);
    }
    window.setTimeout(() => setUsbDevices(readUsbDevices()), 4000);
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
      <span
        className={
          ok ? "font-black text-emerald-700" : "font-black text-red-600"
        }
      >
        {detail ?? (ok ? "OK" : "NÃO")}
      </span>
    </li>
  );

  return (
    <main className="min-h-screen bg-accent px-6 py-8 text-primary">
      <section className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow-card">
        <h1 className="text-3xl font-black">Teste da impressora</h1>
        <p className="mt-2 text-text-muted">
          Abra esta página no Fully Kiosk do totem. O RawBT precisa estar
          instalado e com a impressora USB escolhida.
        </p>

        <ul className="mt-6 text-lg">
          {row("Fully Kiosk com JavaScript Interface", Boolean(info))}
          {info && row("Versão do Fully", true, info.versao)}
          {info && row("Android", true, info.android)}
          {info && row("fully.startIntent", info.startIntent)}
          {info && row("fully.startApplication", info.startApplication)}
          {row("App Dubob (window.DubobPrinter)", hasApp)}
          {hasApp &&
            row(
              "Versão do app",
              Boolean(appVersion),
              appVersion
                ? `${appVersion.versionName} (${appVersion.versionCode})`
                : "1.0 (sem atualização automática)",
            )}
        </ul>

        <LogoPreview />

        {hasApp && (
          <div className="mt-6 rounded-xl border border-border-soft p-4">
            <h2 className="text-xl font-black">App Dubob Totem</h2>
            <p className="mt-1 text-sm text-text-muted">
              Aparelhos na USB (a impressora escolhida aparece marcada):
            </p>
            <ul className="mt-2 space-y-2 font-mono text-sm">
              {(usbDevices ?? []).length === 0 && (
                <li>Nenhum aparelho USB encontrado.</li>
              )}
              {(usbDevices ?? []).map((device) => (
                <li
                  key={device.name}
                  className={
                    device.chosen
                      ? "rounded bg-emerald-50 p-2"
                      : "rounded bg-accent/60 p-2"
                  }
                >
                  {device.chosen ? "★ " : ""}usb_{device.vendorId}_
                  {device.productId} · classes{" "}
                  {device.interfaces
                    .map((item) => `${item.class}${item.bulkOut ? "↑" : ""}`)
                    .join(", ")}{" "}
                  · permissão {device.permission ? "SIM" : "NÃO"}
                  {!device.chosen &&
                    typeof window.DubobPrinter?.selectPrinter === "function" &&
                    device.interfaces.some((item) => item.bulkOut) && (
                      <button
                        type="button"
                        onClick={() => choosePrinter(device)}
                        className="ml-2 rounded-lg bg-secondary px-3 py-1 font-sans text-xs font-black text-white"
                      >
                        Usar esta
                      </button>
                    )}
                </li>
              ))}
            </ul>
            <div className="mt-4 grid gap-3">
              <button
                type="button"
                onClick={appPermission}
                className="rounded-xl border-2 border-secondary px-5 py-4 text-lg font-black text-secondary"
              >
                Pedir permissão da impressora USB
              </button>
              {hasUpdater && (
                <button
                  type="button"
                  onClick={checkUpdate}
                  className="rounded-xl border-2 border-secondary px-5 py-4 text-lg font-black text-secondary"
                >
                  Procurar atualização do app
                </button>
              )}
              <button
                type="button"
                onClick={appPrint}
                className="rounded-xl bg-secondary px-5 py-4 text-lg font-black text-white"
              >
                Imprimir cupom de teste pelo app
              </button>
            </div>
          </div>
        )}

        {!info && !hasApp && (
          <p className="mt-4 rounded-xl bg-red-50 p-4 font-bold text-red-700">
            O site não está vendo o Fully. No Fully: Settings → Advanced Web
            Settings → ligue “Enable JavaScript Interface” (precisa do Fully
            PLUS) e recarregue esta página.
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

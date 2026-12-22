import { useEffect, useState } from "react";

const STORAGE_KEY = "pc_install_prompt_dismissed";

function isStandaloneMode() {
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.navigator.standalone === true
  );
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

// Dica de "Adicionar à Tela de Início", só no iPhone. No Android não há aviso
// de instalar: o do próprio Chrome é bloqueado em main.jsx.
function InstallPrompt() {
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem(STORAGE_KEY) === "true",
  );
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia("(max-width: 768px)").matches,
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 768px)");
    const sync = () => setIsMobile(mediaQuery.matches);
    mediaQuery.addEventListener("change", sync);
    return () => mediaQuery.removeEventListener("change", sync);
  }, []);

  const visible =
    isIosDevice() &&
    isMobile &&
    !dismissed &&
    !isStandaloneMode() &&
    localStorage.getItem("pc_totem_mode") !== "true";

  useEffect(() => {
    document.body.classList.toggle("install-prompt-open", visible);
    return () => document.body.classList.remove("install-prompt-open");
  }, [visible]);

  if (!visible) return null;

  const handleDismiss = () => {
    localStorage.setItem(STORAGE_KEY, "true");
    setDismissed(true);
  };

  return (
    <aside className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-3xl border border-primary/10 bg-white/95 p-4 shadow-2xl backdrop-blur">
      <p className="text-sm font-bold text-gray-900">
        Instale o app da Dubob
      </p>
      <p className="mt-1 text-xs leading-relaxed text-gray-600">
        No iPhone, toque em Compartilhar e depois em Adicionar a Tela de
        Inicio.
      </p>
      <div className="mt-4 flex gap-2">
        <div className="flex-1 rounded-2xl bg-amber-50 px-4 py-3 text-center text-xs font-semibold text-amber-800">
          Safari iPhone
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="rounded-2xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-500 transition hover:border-gray-300 hover:text-gray-800"
        >
          Agora nao
        </button>
      </div>
    </aside>
  );
}

export default InstallPrompt;

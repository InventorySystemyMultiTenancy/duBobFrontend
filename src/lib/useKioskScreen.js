import { useCallback, useEffect, useState } from "react";

// Telas fixas (cozinha, TV): tela cheia e tela sempre acesa.
//
// O navegador só deixa entrar em tela cheia depois de um toque, clique ou
// tecla. Com `auto`, o primeiro toque/tecla na página já entra em tela cheia
// (e entra de novo se alguém sair com Esc).

function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function canFullscreen() {
  const el = document.documentElement;
  return (
    document.fullscreenEnabled !== false &&
    (typeof el.requestFullscreen === "function" ||
      typeof el.webkitRequestFullscreen === "function")
  );
}

function requestFullscreen() {
  const el = document.documentElement;
  try {
    const request = el.requestFullscreen
      ? el.requestFullscreen({ navigationUI: "hide" })
      : el.webkitRequestFullscreen?.();
    return Promise.resolve(request).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

function exitFullscreen() {
  try {
    const exit = document.exitFullscreen
      ? document.exitFullscreen()
      : document.webkitExitFullscreen?.();
    return Promise.resolve(exit).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

export function useKioskScreen({ auto = true } = {}) {
  const [isFullscreen, setIsFullscreen] = useState(() =>
    Boolean(getFullscreenElement()),
  );
  const supported = canFullscreen();

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(getFullscreenElement()));
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  useEffect(() => {
    if (!auto || !supported) return undefined;

    const onGesture = (event) => {
      // O botão de tela cheia cuida de si mesmo (senão entraria e sairia).
      if (event.target?.closest?.("[data-kiosk-toggle]")) return;
      if (!getFullscreenElement()) requestFullscreen();
    };
    // Captura para funcionar mesmo quando o clique cai num botão.
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    return () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
    };
  }, [auto, supported]);

  // Mantém a tela acesa (o sistema solta o bloqueio quando a aba some,
  // então pede de novo ao voltar).
  useEffect(() => {
    if (!("wakeLock" in navigator)) return undefined;
    let lock = null;
    let cancelled = false;

    const acquire = async () => {
      if (document.visibilityState !== "visible" || lock) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (cancelled) {
          lock.release().catch(() => {});
          return;
        }
        lock.addEventListener("release", () => {
          lock = null;
        });
      } catch {
        lock = null;
      }
    };

    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      lock?.release().catch(() => {});
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (getFullscreenElement()) exitFullscreen();
    else requestFullscreen();
  }, []);

  return { isFullscreen, supported, toggleFullscreen };
}

import { useEffect, useState } from "react";
import { useBrowserOnline, useRealtimeStatus } from "./realtimeStatus.js";

// Sem tempo real e sem conseguir buscar há esse tempo = caiu.
const STALE_WITHOUT_SOCKET_MS = 45_000;

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function formatTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatAgo(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 5) return "agora";
  if (seconds < 60) return `há ${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  return `há ${Math.floor(minutes / 60)} h`;
}

/**
 * Estado da tela: "live" (tempo real ok), "polling" (tempo real caiu mas a
 * busca automática ainda funciona), "connecting" ou "down" (sem conexão:
 * os pedidos na tela podem estar desatualizados).
 */
export function useLiveState({ dataUpdatedAt, fetchFailed }) {
  const socket = useRealtimeStatus();
  const online = useBrowserOnline();
  const now = useNow();
  const age = dataUpdatedAt ? now - dataUpdatedAt : null;

  let state;
  if (!online || fetchFailed) state = "down";
  else if (socket === "connected") state = "live";
  else if (age !== null && age > STALE_WITHOUT_SOCKET_MS) state = "down";
  else if (socket === "disconnected" && dataUpdatedAt) state = "polling";
  else state = "connecting";

  return {
    state,
    online,
    updatedAt: dataUpdatedAt ? formatTime(dataUpdatedAt) : null,
    ago: age !== null ? formatAgo(age) : null,
  };
}

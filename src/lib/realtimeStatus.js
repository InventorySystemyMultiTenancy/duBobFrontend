import { useSyncExternalStore } from "react";

// Estado da conexão em tempo real (socket), compartilhado entre o
// RealtimeBridge (que conecta) e as telas que mostram "ao vivo / caiu".
let status = "connecting";
const listeners = new Set();

export function setRealtimeStatus(next) {
  if (next === status) return;
  status = next;
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useRealtimeStatus() {
  return useSyncExternalStore(subscribe, () => status);
}

function getOnline() {
  return navigator.onLine !== false;
}

function subscribeOnline(listener) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function useBrowserOnline() {
  return useSyncExternalStore(subscribeOnline, getOnline);
}

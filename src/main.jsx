import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { CartProvider } from "./context/CartContext.jsx";
import { I18nProvider } from "./context/I18nContext.jsx";
import "./index.css";
import { installClickGuard } from "./lib/clickGuard.js";
import { clearTotemMode, shouldForceExitTotem } from "./lib/totemMode.js";
import RealtimeBridge from "./realtime/RealtimeBridge.jsx";

const queryClient = new QueryClient();

installClickGuard();

if (shouldForceExitTotem()) {
  clearTotemMode();
}

// Sem aviso de "instalar app" no Android: o Chrome mostraria o dele sozinho.
if (/android/i.test(navigator.userAgent)) {
  window.addEventListener("beforeinstallprompt", (event) => event.preventDefault());
}

// Service worker antigo do site: sempre removido. O do totem (guarda o site
// para funcionar sem internet) só fica no aparelho em modo totem; fora dele
// sai junto com as cópias guardadas.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const totem = localStorage.getItem("pc_totem_mode") === "true";
    const isTotemWorker = (registration) =>
      [registration.active, registration.waiting, registration.installing].some((worker) =>
        String(worker?.scriptURL ?? "").endsWith("/totem-sw.js"),
      );
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(
          registrations
            .filter((registration) => !totem || !isTotemWorker(registration))
            .map((registration) => registration.unregister()),
        ),
      )
      .then(() => {
        if ("caches" in window) {
          return caches
            .keys()
            .then((keys) =>
              Promise.all(
                keys
                  .filter((key) => !totem || !key.startsWith("dubob-totem-"))
                  .map((key) => caches.delete(key)),
              ),
            );
        }
        return null;
      })
      .catch(() => {});
  });
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AuthProvider>
          <CartProvider>
            <BrowserRouter>
              <RealtimeBridge />
              <App />
              <Toaster
                position="top-right"
                toastOptions={{
                  style: {
                    background: "#17171e",
                    color: "#f3f3f3",
                    border: "1px solid rgba(212,169,77,0.4)",
                  },
                }}
              />
            </BrowserRouter>
          </CartProvider>
        </AuthProvider>
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);

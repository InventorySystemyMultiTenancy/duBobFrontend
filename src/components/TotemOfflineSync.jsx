import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { cloudinaryImage } from "../lib/cloudinaryImage.js";
import { startOfflineSync } from "../lib/totemOffline.js";
import { TOTEM_MODE_KEY } from "../lib/totemMode.js";
import { saveMenu } from "../lib/useMenuProducts.js";

export const TOTEM_SW_URL = "/totem-sw.js";
const WARM_DELAY_MS = 20000;

const isTotemMode = () => localStorage.getItem(TOTEM_MODE_KEY) === "true";

// Fotos do cardápio (os campos de imagem dos produtos, adicionais etc.).
function collectImages(value, found = new Set()) {
  if (Array.isArray(value)) {
    value.forEach((entry) => collectImages(entry, found));
  } else if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === "string" && /image|foto|img/i.test(key) && /^(https?:)?\//.test(entry)) {
        found.add(cloudinaryImage(entry));
      } else if (entry && typeof entry === "object") {
        collectImages(entry, found);
      }
    }
  }
  return found;
}

// Baixa as fotos uma por vez: o service worker guarda cada uma.
async function warmImages(urls) {
  for (const url of urls) {
    await new Promise((resolve) => {
      const image = new Image();
      image.onload = resolve;
      image.onerror = resolve;
      image.src = url;
    });
  }
}

// Totem: guarda o site no aparelho (service worker) e manda sozinho os
// pedidos feitos sem internet quando a conexão volta.
function TotemOfflineSync() {
  const [totem, setTotem] = useState(isTotemMode);

  useEffect(() => {
    const update = () => setTotem(isTotemMode());
    window.addEventListener("pc_totem_mode_change", update);
    window.addEventListener("storage", update);
    // A tela do totem pode ter ligado o modo antes deste efeito rodar.
    update();
    return () => {
      window.removeEventListener("pc_totem_mode_change", update);
      window.removeEventListener("storage", update);
    };
  }, []);

  useEffect(() => {
    if (!totem) return undefined;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(TOTEM_SW_URL).catch((error) => {
        console.warn("Totem: service worker não registrou:", error?.message);
      });
    }
    const stopSync = startOfflineSync();
    const warmId = window.setTimeout(async () => {
      try {
        const [products, promotions] = await Promise.all([
          api.get("/products"),
          api.get("/promotions/active").catch(() => null),
        ]);
        saveMenu("products", products.data?.data ?? []);
        if (promotions) saveMenu("promotions", promotions.data?.data ?? []);
        await warmImages(collectImages([products.data?.data, promotions?.data?.data]));
      } catch {
        // sem internet agora: na próxima abertura tenta de novo
      }
    }, WARM_DELAY_MS);
    return () => {
      stopSync();
      window.clearTimeout(warmId);
    };
  }, [totem]);

  return null;
}

export default TotemOfflineSync;

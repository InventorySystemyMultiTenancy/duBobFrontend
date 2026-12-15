// Service worker só do totem: guarda o site, o cardápio e as fotos no
// aparelho para o totem continuar funcionando quando a internet cair.
// Com internet tudo vem da rede (versão nova chega normal); a cópia guardada
// só é usada quando a rede falha. Fora do modo totem ele é removido.
const PREFIX = "dubob-totem-";
const SHELL = `${PREFIX}shell-v1`;
const ASSETS = `${PREFIX}assets-v1`;
const API = `${PREFIX}api-v1`;
const MEDIA = `${PREFIX}media-v1`;
const KEEP = [SHELL, ASSETS, API, MEDIA];
const SHELL_KEY = "/index.html";
const VIDEO = "/totem.mp4";
const NETWORK_WAIT_MS = 6000;
// Consultas que nunca podem vir de cópia antiga (pedido, pagamento, login).
const API_NO_CACHE = /\/api\/(orders|payments|totem\/payments|auth|me|admin|mesa|comandas)\b/;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      await refreshShell().catch(() => {});
      const media = await caches.open(MEDIA);
      await Promise.all(
        ["/LogoDuBob.png", VIDEO].map((url) =>
          fetch(url).then((res) => res.ok && media.put(url, res)).catch(() => {}),
        ),
      );
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(PREFIX) && !KEEP.includes(key))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

// Arquivos /assets/... que a página usa: os do index e os que o código
// principal carrega depois (telas abertas sob demanda).
async function assetsOf(html) {
  const found = new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) ?? []);
  for (const url of [...found]) {
    if (!url.endsWith(".js")) continue;
    try {
      const res = await fetch(url);
      const code = await res.clone().text();
      (await caches.open(ASSETS)).put(url, res);
      for (const name of code.match(/assets\/[\w.-]+\.(?:js|css)/g) ?? []) {
        found.add(`/${name}`);
      }
    } catch {
      // sem rede: fica com o que já tinha
    }
  }
  return found;
}

// Guarda o index novo e todos os arquivos dele; apaga os de versões antigas.
async function refreshShell(response) {
  const res = response ?? (await fetch("/", { cache: "no-store" }));
  if (!res.ok) return;
  const html = await res.clone().text();
  const shell = await caches.open(SHELL);
  const old = await shell.match(SHELL_KEY);
  if (old && (await old.text()) === html) return;
  await shell.put(SHELL_KEY, res);

  const wanted = await assetsOf(html);
  const assets = await caches.open(ASSETS);
  await Promise.all(
    [...wanted].map(async (url) => {
      if (await assets.match(url)) return;
      const file = await fetch(url).catch(() => null);
      if (file?.ok) await assets.put(url, file);
    }),
  );
  for (const request of await assets.keys()) {
    if (!wanted.has(new URL(request.url).pathname)) await assets.delete(request);
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Rede primeiro; se falhar (ou demorar demais e houver cópia), usa a cópia.
async function networkFirst(request, cacheName, key = request, onFresh = null) {
  const cache = await caches.open(cacheName);
  const network = fetch(request).then((res) => {
    if (res.ok) {
      if (onFresh) onFresh(res.clone());
      else cache.put(key, res.clone());
    }
    return res;
  });
  network.catch(() => {});

  const first = await Promise.race([
    network.then((res) => ({ res }), () => ({ failed: true })),
    wait(NETWORK_WAIT_MS).then(() => ({ slow: true })),
  ]);
  if (first.res) return first.res;

  const cached = await cache.match(key, { ignoreVary: true });
  if (cached) return cached;
  return network;
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque") cache.put(request, res.clone());
  return res;
}

// Vídeo da tela inicial: o navegador pede em pedaços (Range). Com rede vai
// direto; sem rede corta o pedaço da cópia guardada.
async function video(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const cached = await (await caches.open(MEDIA)).match(VIDEO);
    if (!cached) throw error;
    const range = request.headers.get("range");
    if (!range) return cached;
    const blob = await cached.blob();
    const [, startText, endText] = /bytes=(\d*)-(\d*)/.exec(range) ?? [];
    const start = Number(startText || 0);
    const end = endText ? Number(endText) : blob.size - 1;
    return new Response(blob.slice(start, end + 1), {
      status: 206,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Range": `bytes ${start}-${end}/${blob.size}`,
        "Content-Length": String(end - start + 1),
        "Accept-Ranges": "bytes",
      },
    });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (request.mode === "navigate") {
      event.respondWith(
        networkFirst(request, SHELL, SHELL_KEY, (res) =>
          event.waitUntil(refreshShell(res).catch(() => {})),
        ),
      );
      return;
    }
    if (url.pathname.startsWith("/assets/")) {
      event.respondWith(cacheFirst(request, ASSETS));
      return;
    }
    if (url.pathname === VIDEO) {
      event.respondWith(video(request));
      return;
    }
    if (url.pathname.endsWith(".json") || url.pathname.startsWith("/totem-app/")) return;
    event.respondWith(networkFirst(request, MEDIA));
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    if (API_NO_CACHE.test(url.pathname)) return;
    event.respondWith(networkFirst(request, API));
    return;
  }

  if (
    request.destination === "image" ||
    request.destination === "font" ||
    request.destination === "style"
  ) {
    event.respondWith(cacheFirst(request, MEDIA));
  }
});

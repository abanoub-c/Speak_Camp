/* SpeakCamp Service Worker — Web Push + Offline App Shell */
const CACHE_NAME = "speakcamp-shell-v1";
const STATIC_ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/badge-72.png",
  "/icons/icon.svg",
];

const OFFLINE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Offline · SpeakCamp</title>
  <style>
    body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0f1a;color:#f3f5fb;font-family:system-ui,-apple-system,sans-serif;padding:24px;}
    .card{max-width:420px;width:100%;background:#151b2e;border:1px solid #26304f;border-radius:18px;padding:28px;text-align:center;}
    .badge{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(255,122,69,.14);color:#ff7a45;font-size:12px;font-weight:600;margin-bottom:12px;}
    h1{margin:0 0 8px;font-size:22px;}
    p{margin:0 0 20px;color:#9aa3bf;font-size:14px;line-height:1.5;}
    button{background:#ff7a45;color:#1a0e08;border:0;border-radius:12px;padding:11px 18px;font-weight:600;font-size:14px;cursor:pointer;}
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">SpeakCamp Offline</div>
    <h1>You're offline right now</h1>
    <p>Any unsent recordings are safely queued on this device and will upload automatically when your connection returns.</p>
    <button onclick="window.location.reload()">Try again</button>
  </div>
</body>
</html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API routes or auth callbacks
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) {
    return;
  }

  // Static assets: cache-first with background refresh
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      }),
    );
    return;
  }

  // Page navigations: network-first, graceful offline shell fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(OFFLINE_HTML, {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }),
      ),
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "SpeakCamp",
    body: "Time for your daily speaking practice!",
    link: "/today",
    tag: "speakcamp-notification",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        ...payload,
        ...(parsed && typeof parsed === "object" ? parsed : {}),
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || "/icons/icon-192.png",
      badge: payload.badge || "/icons/badge-72.png",
      tag: payload.tag || "speakcamp-notification",
      data: {
        link: payload.link || "/today",
        notificationId: payload.notificationId || null,
      },
      renotify: false,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawLink = event.notification.data?.link;
  const targetPath =
    typeof rawLink === "string" && rawLink.startsWith("/") ? rawLink : "/today";
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            return client.focus().then((focused) => {
              if (focused && "navigate" in focused) {
                return focused.navigate(targetUrl).catch(() => focused);
              }
              return focused;
            });
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});

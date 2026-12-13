// Service worker: mở app khi mất mạng (dữ liệu nằm trong IndexedDB) và hiện thông báo nhắc lịch hẹn.
const VERSION = "v2";
const SHELL = `calendr-shell-${VERSION}`;

// Tải trước trang chính và mọi file JS/CSS nó dùng, để lần mở offline đầu tiên vẫn chạy.
async function precache() {
  const cache = await caches.open(SHELL);
  const res = await fetch("/", { cache: "no-store" });
  const html = await res.clone().text();
  await cache.put("/", res);
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  await cache.addAll([...new Set(assets), "/manifest.webmanifest", "/icons/icon-192.png", "/favicon.svg"]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirstShell() {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch("/");
    if (res.ok) cache.put("/", res.clone());
    return res;
  } catch {
    return (await cache.match("/")) ?? Response.error();
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) (await caches.open(SHELL)).put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstShell());
  } else if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    // File trong /assets có hash trong tên nên cache vĩnh viễn được.
    event.respondWith(cacheFirst(request));
  }
});

// ---------- Thông báo ----------

self.addEventListener("push", (event) => {
  let data = { title: "Lịch hẹn", body: "Bạn có lịch hẹn sắp tới", id: "" };
  try {
    data = { ...data, ...event.data.json() };
  } catch {
    // Nội dung không đọc được: vẫn phải hiện thông báo (bắt buộc trên iPhone).
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: data.id || undefined,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { id: data.id },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data?.id;
  const target = id ? `/#/a/${id}` : "/#/appt";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const win = wins.find((w) => new URL(w.url).origin === location.origin);
      if (win) {
        win.navigate(target).catch(() => undefined);
        return win.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});

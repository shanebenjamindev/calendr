// Thông báo nhắc lịch hẹn: Web Push (server gửi khi có mạng) + nhắc ngay trong app (chạy cả khi offline).
import { useEffect } from "react";
import type { Appointment } from "../../shared/types.ts";
import { api } from "../api.ts";

export type PushStatus = "unsupported" | "needs-install" | "default" | "granted" | "denied";

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent);
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export function pushStatus(): PushStatus {
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    // iPhone chỉ có Web Push khi app được mở từ màn hình chính.
    return isIOS() && !isStandalone() ? "needs-install" : "unsupported";
  }
  return Notification.permission;
}

function keyToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  // Service worker chỉ đăng ký ở bản production (xem main.tsx).
  return navigator.serviceWorker.getRegistration();
}

/** Phải gọi từ thao tác của người dùng (bấm nút), nhất là trên iPhone. */
export async function enablePush(): Promise<PushStatus> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm;
  await subscribe();
  return "granted";
}

async function subscribe() {
  const reg = await registration();
  if (!reg) throw new Error("Chưa có service worker (chỉ có ở bản đã deploy)");
  const { publicKey } = await api.pushKey();
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }));
  await api.pushSubscribe(sub.toJSON());
}

/** Gửi lại đăng ký mỗi lần mở app (phòng khi server cấp tài khoản thiết bị mới). */
export async function refreshPushSubscription() {
  if (pushStatus() !== "granted") return;
  const reg = await registration();
  if (reg && (await reg.pushManager.getSubscription())) await subscribe();
}

// ---------- Nhắc trong app ----------

const SHOWN_KEY = "calendr:shown";
const WINDOW_MS = 10 * 60_000;

function shownSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SHOWN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function markShown(set: Set<string>) {
  try {
    localStorage.setItem(SHOWN_KEY, JSON.stringify([...set].slice(-200)));
  } catch {
    // Không lưu được thì có thể nhắc lặp lại; chấp nhận.
  }
}

export function reminderBody(a: Appointment): string {
  const [, m, d] = a.date.split("-");
  const when = `${a.time ?? "Cả ngày"} · ${Number(d)}/${Number(m)}`;
  return a.location ? `${when} · ${a.location}` : when;
}

/** Mỗi 30 giây kiểm tra lịch hẹn đến giờ nhắc; hiện thông báo hệ thống nếu được phép, nếu không thì toast. */
export function useInAppReminders(appointments: Appointment[], onToast: (msg: string) => void) {
  useEffect(() => {
    const check = async () => {
      const now = Date.now();
      const shown = shownSet();
      const due = appointments.filter(
        (a) => a.remindAt !== null && a.remindAt <= now && a.remindAt > now - WINDOW_MS && !shown.has(`${a.id}:${a.remindAt}`),
      );
      if (!due.length) return;
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
      for (const a of due) {
        shown.add(`${a.id}:${a.remindAt}`);
        const title = a.title || "Lịch hẹn";
        if (reg && "Notification" in window && Notification.permission === "granted") {
          // Cùng tag với push từ server nên hệ điều hành chỉ hiện một thông báo.
          await reg.showNotification(title, { body: reminderBody(a), tag: a.id, data: { id: a.id } });
        } else {
          onToast(`🔔 ${title} — ${reminderBody(a)}`);
        }
      }
      markShown(shown);
    };
    void check();
    const timer = window.setInterval(() => void check(), 30_000);
    return () => window.clearInterval(timer);
  }, [appointments, onToast]);
}

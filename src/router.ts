import { useEffect, useState } from "react";

// Router dựa trên hash: #/, #/f/<folder>, #/n/<note>, #/cal/<YYYY-MM-DD>, #/appt, #/a/<id>, #/a/new/<YYYY-MM-DD>,
// #/a/from/<noteId>/<blockId> (tạo lịch hẹn từ một dòng ghi chú)
export type Route =
  | { name: "folders" }
  | { name: "notes"; folder: string }
  | { name: "note"; id: string }
  | { name: "calendar"; date: string | null }
  | { name: "appointments" }
  | { name: "appointment"; id: string | null; date: string | null; from?: { noteId: string; blockId: string } };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "f" && parts[1]) return { name: "notes", folder: parts[1] };
  if (parts[0] === "n" && parts[1]) return { name: "note", id: parts[1] };
  if (parts[0] === "cal") return { name: "calendar", date: parts[1] ?? null };
  if (parts[0] === "appt") return { name: "appointments" };
  if (parts[0] === "a" && parts[1] === "new") return { name: "appointment", id: null, date: parts[2] ?? null };
  if (parts[0] === "a" && parts[1] === "from" && parts[2] && parts[3]) {
    return { name: "appointment", id: null, date: null, from: { noteId: parts[2], blockId: parts[3] } };
  }
  if (parts[0] === "a" && parts[1]) return { name: "appointment", id: parts[1], date: null };
  return { name: "folders" };
}

// Đếm số lần đã đi sâu trong app để nút "quay lại" biết dùng history.back() hay không.
let depth = 0;

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  const hash = `#${path}`;
  if (location.hash === hash) return;
  if (opts.replace) {
    history.replaceState(null, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    depth++;
    location.hash = hash;
  }
}

export function goBack(fallback: string) {
  if (depth > 0) {
    depth--;
    history.back();
  } else {
    navigate(fallback, { replace: true });
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

import { solarToLunar, WEEKDAYS } from "./lunar.ts";

export const pad = (n: number) => String(n).padStart(2, "0");

export const toISO = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function todayISO(): string {
  const t = new Date();
  return toISO(t.getFullYear(), t.getMonth() + 1, t.getDate());
}

export function parseISO(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function lunarMonthName(m: number, leap = false): string {
  const name = m === 1 ? "Giêng" : m === 12 ? "Chạp" : String(m);
  return leap ? `${name} nhuận` : name;
}

/** "6/12 · 27/10 ÂL" */
export function formatDateChip(iso: string): string {
  const p = parseISO(iso);
  if (!p) return iso;
  const l = solarToLunar(p.d, p.m, p.y);
  return `${p.d}/${p.m}/${p.y} · ${l.day}/${l.month}${l.leap ? "N" : ""} ÂL`;
}

export function formatUpdated(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Hôm qua";
  return d.getFullYear() === now.getFullYear()
    ? `${d.getDate()}/${d.getMonth() + 1}`
    : `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

/** "6 tháng 12, 2026 lúc 17:42" */
export function formatDateTime(ts: number): string {
  const d = new Date(ts);
  return `${d.getDate()} tháng ${d.getMonth() + 1}, ${d.getFullYear()} lúc ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "Hôm nay", "Ngày mai", "Thứ sáu, 11/12" */
export function dayLabel(iso: string, today = todayISO()): string {
  const p = parseISO(iso);
  if (!p) return iso;
  const t = parseISO(today)!;
  const diff = Math.round((new Date(p.y, p.m - 1, p.d).getTime() - new Date(t.y, t.m - 1, t.d).getTime()) / 86_400_000);
  if (diff === 0) return "Hôm nay";
  if (diff === 1) return "Ngày mai";
  if (diff === -1) return "Hôm qua";
  const wd = WEEKDAYS[new Date(p.y, p.m - 1, p.d).getDay()];
  return p.y === t.y ? `${wd}, ${p.d}/${p.m}` : `${wd}, ${p.d}/${p.m}/${p.y}`;
}

/** "4/11 ÂL" */
export function lunarShort(iso: string): string {
  const p = parseISO(iso);
  if (!p) return "";
  const l = solarToLunar(p.d, p.m, p.y);
  return `${l.day}/${l.month}${l.leap ? "N" : ""} ÂL`;
}

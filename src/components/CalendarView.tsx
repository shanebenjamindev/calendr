import { useMemo, useRef } from "react";
import type { TouchEvent } from "react";
import { canChiYear, getDayInfo, solarToLunar } from "../lib/lunar.ts";
import type { DayInfo } from "../lib/lunar.ts";
import { lunarMonthName, parseISO, toISO, todayISO } from "../lib/date.ts";
import { navigate } from "../router.ts";
import { useStore } from "../store.tsx";
import { ChevronLeft, ChevronRight } from "./Icons.tsx";
import { DayDetail } from "./DayDetail.tsx";

const WEEK_HEAD = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

interface Cell {
  iso: string;
  info: DayInfo;
  inMonth: boolean;
}

function buildMonth(y: number, m: number): Cell[] {
  const first = new Date(y, m - 1, 1);
  const offset = (first.getDay() + 6) % 7; // tuần bắt đầu thứ hai
  const daysInMonth = new Date(y, m, 0).getDate();
  const weeks = Math.ceil((offset + daysInMonth) / 7);
  const cells: Cell[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(y, m - 1, 1 - offset + i);
    const dd = d.getDate();
    const mm = d.getMonth() + 1;
    const yy = d.getFullYear();
    cells.push({ iso: toISO(yy, mm, dd), info: getDayInfo(dd, mm, yy), inMonth: mm === m });
  }
  return cells;
}

function lunarSubtitle(y: number, m: number): string {
  const a = solarToLunar(1, m, y);
  const b = solarToLunar(new Date(y, m, 0).getDate(), m, y);
  const months = a.month === b.month && a.leap === b.leap
    ? `Tháng ${lunarMonthName(a.month, a.leap)}`
    : `Tháng ${lunarMonthName(a.month, a.leap)} – ${lunarMonthName(b.month, b.leap)}`;
  const years = a.year === b.year ? canChiYear(a.year) : `${canChiYear(a.year)} – ${canChiYear(b.year)}`;
  return `${months} âm lịch · ${years}`;
}

export function CalendarView({ date }: { date: string | null }) {
  const { notes, appointments } = useStore();
  const today = todayISO();
  const selected = date && parseISO(date) ? date : today;
  const sel = parseISO(selected)!;

  const cells = useMemo(() => buildMonth(sel.y, sel.m), [sel.y, sel.m]);
  const noteDates = useMemo(() => new Set(notes.map((n) => n.date).filter(Boolean)), [notes]);
  const apptDates = useMemo(() => new Set(appointments.map((a) => a.date)), [appointments]);

  const select = (iso: string) => navigate(`/cal/${iso}`, { replace: true });

  const shiftMonth = (delta: number) => {
    const d = new Date(sel.y, sel.m - 1 + delta, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const day = Math.min(sel.d, new Date(y, m, 0).getDate());
    select(toISO(y, m, day));
  };

  // Vuốt trái/phải để đổi tháng.
  const touchX = useRef<number | null>(null);
  const onTouchStart = (e: TouchEvent) => (touchX.current = e.touches[0].clientX);
  const onTouchEnd = (e: TouchEvent) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 60) shiftMonth(dx < 0 ? 1 : -1);
  };

  const selectedInfo = cells.find((c) => c.iso === selected)?.info ?? getDayInfo(sel.d, sel.m, sel.y);

  return (
    <div className="page calendar-page">
      <header className="cal-header">
        <div>
          <h1 className="cal-title">Tháng {sel.m}, {sel.y}</h1>
          <p className="cal-sub">{lunarSubtitle(sel.y, sel.m)}</p>
        </div>
        <div className="cal-nav">
          {selected !== today && (
            <button className="glass-pill" onClick={() => select(today)}>Hôm nay</button>
          )}
          <button className="round-btn" onClick={() => shiftMonth(-1)} aria-label="Tháng trước">
            <ChevronLeft />
          </button>
          <button className="round-btn" onClick={() => shiftMonth(1)} aria-label="Tháng sau">
            <ChevronRight />
          </button>
        </div>
      </header>

      <div className="cal-grid" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} role="grid">
        {WEEK_HEAD.map((w, i) => (
          <div key={w} className={i === 6 ? "cal-head sunday" : "cal-head"} role="columnheader">{w}</div>
        ))}
        {cells.map(({ iso, info, inMonth }) => {
          const { solar, lunar, than, holidays } = info;
          const cls = [
            "cal-cell",
            !inMonth && "out",
            iso === today && "today",
            iso === selected && "selected",
            solar.weekday === 0 && "sunday",
            holidays.length > 0 && "holiday",
            than.good ? "good" : "bad",
          ].filter(Boolean).join(" ");
          const lunarLabel = lunar.day === 1 ? `${lunar.day}/${lunar.month}${lunar.leap ? "N" : ""}` : String(lunar.day);
          return (
            <button
              key={iso}
              className={cls}
              onClick={() => select(iso)}
              role="gridcell"
              aria-selected={iso === selected}
              aria-label={`${solar.day}/${solar.month}, âm lịch ${lunar.day}/${lunar.month}${than.good ? ", hoàng đạo" : ""}${apptDates.has(iso) ? ", có lịch hẹn" : ""}`}
            >
              <span className="solar">{solar.day}</span>
              <span className={lunar.day === 1 || lunar.day === 15 ? "lunar strong" : "lunar"}>{lunarLabel}</span>
              {(noteDates.has(iso) || apptDates.has(iso)) && (
                <span className="dots" aria-hidden>
                  {apptDates.has(iso) && <i className="appt-dot" />}
                  {noteDates.has(iso) && <i className="note-dot" />}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <DayDetail iso={selected} info={selectedInfo} />
    </div>
  );
}

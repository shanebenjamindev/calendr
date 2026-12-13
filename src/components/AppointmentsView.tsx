import { useMemo, useState } from "react";
import type { Appointment } from "../../shared/types.ts";
import { REMIND_OPTIONS } from "../../shared/types.ts";
import { dayLabel, lunarShort, todayISO } from "../lib/date.ts";
import { parseAppointment } from "../lib/parseVi.ts";
import { enablePush, pushStatus } from "../lib/notify.ts";
import type { PushStatus } from "../lib/notify.ts";
import { navigate } from "../router.ts";
import { useStore } from "../store.tsx";
import { Bell, CalendarIcon, Clock, MapPin, NoteIcon, Plus } from "./Icons.tsx";
import { VoiceInput } from "./VoiceInput.tsx";

const byTime = (a: Appointment, b: Appointment) =>
  a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "");

function groupByDate(list: Appointment[]): [string, Appointment[]][] {
  const map = new Map<string, Appointment[]>();
  for (const a of list) map.set(a.date, [...(map.get(a.date) ?? []), a]);
  return [...map.entries()];
}

export function AppointmentRow({ appt }: { appt: Appointment }) {
  return (
    <button className="appt-row" onClick={() => navigate(`/a/${appt.id}`)}>
      <span className="appt-time">{appt.time ?? "Cả ngày"}</span>
      <span className="appt-main">
        <span className="appt-title">{appt.title || "Lịch hẹn"}</span>
        {appt.location && (
          <span className="appt-loc">
            <MapPin width={13} height={13} /> {appt.location}
          </span>
        )}
      </span>
      {appt.noteId && <NoteIcon className="appt-bell" width={16} height={16} aria-label="Có ghi chú" />}
      {appt.remindMin !== null && <Bell className="appt-bell" width={16} height={16} aria-label="Có nhắc" />}
    </button>
  );
}

function NotifyCard() {
  const { showToast } = useStore();
  const [status, setStatus] = useState<PushStatus>(pushStatus);
  if (status === "granted" || status === "unsupported") return null;

  const enable = async () => {
    try {
      setStatus(await enablePush());
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  return (
    <div className="notify-card">
      <Bell />
      <div>
        {status === "default" && (
          <>
            <strong>Thông báo nhắc lịch hẹn</strong>
            <button className="btn accent-btn" onClick={enable}>Bật</button>
          </>
        )}
        {status === "needs-install" && (
          <>
            <strong>Thêm vào MH chính để bật thông báo</strong>
          </>
        )}
        {status === "denied" && (
          <>
            <strong>Thông báo đang bị tắt trong Cài đặt</strong>
          </>
        )}
      </div>
    </div>
  );
}

export function AppointmentsView() {
  const { appointments, createAppointment, showToast } = useStore();
  const [sentence, setSentence] = useState("");
  const [showPast, setShowPast] = useState(false);
  const today = todayISO();

  const parsed = sentence.trim() ? parseAppointment(sentence) : null;

  const upcoming = useMemo(() => appointments.filter((a) => a.date >= today).sort(byTime), [appointments, today]);
  const past = useMemo(
    () => appointments.filter((a) => a.date < today).sort(byTime).reverse().slice(0, 50),
    [appointments, today],
  );

  const quickAdd = () => {
    if (!parsed) return;
    const appt = createAppointment({
      title: parsed.title || "Lịch hẹn",
      date: parsed.date ?? today,
      time: parsed.time,
      location: parsed.location,
      remindMin: parsed.remindMin === undefined ? 15 : parsed.remindMin,
    });
    setSentence("");
    showToast(`Đã thêm: ${appt.title} · ${dayLabel(appt.date)}${appt.time ? ` ${appt.time}` : ""}`);
  };

  const remindLabel = (m: number | null | undefined) =>
    REMIND_OPTIONS.find((o) => o.value === (m === undefined ? 15 : m))?.label ?? "";

  return (
    <div className="page">
      <header className="topbar">
        <span className="topbar-side" />
        <span className="topbar-side right">
          <button className="round-btn accent" onClick={() => navigate("/a/new")} aria-label="Thêm lịch hẹn">
            <Plus />
          </button>
        </span>
      </header>
      <h1 className="large-title">Lịch hẹn</h1>

      <section className="quick-add" aria-label="Thêm nhanh">
        <VoiceInput
          value={sentence}
          onChange={setSentence}
          onSubmit={quickAdd}
          placeholder="Nói hoặc gõ lịch hẹn"
        />
        {parsed && (
          <div className="parsed">
            <div className="parsed-chips">
              <span className="chip active">
                <CalendarIcon width={14} height={14} /> {dayLabel(parsed.date ?? today)} · {lunarShort(parsed.date ?? today)}
              </span>
              <span className="chip active">
                <Clock width={14} height={14} /> {parsed.time ?? "Cả ngày"}
              </span>
              <span className="chip">
                <Bell width={14} height={14} /> {remindLabel(parsed.remindMin)}
              </span>
              {parsed.location && (
                <span className="chip">
                  <MapPin width={14} height={14} /> {parsed.location}
                </span>
              )}
            </div>
            <div className="parsed-actions">
              <span className="parsed-title">{parsed.title || "Lịch hẹn"}</span>
              <button className="btn accent-btn" onClick={quickAdd}>Thêm</button>
            </div>
          </div>
        )}
      </section>

      <NotifyCard />

      {upcoming.length === 0 && (
        <p className="empty">Chưa có lịch hẹn</p>
      )}

      {groupByDate(upcoming).map(([date, list]) => (
        <section key={date}>
          <h2 className="section-title day-head">
            {dayLabel(date, today)} <small>{lunarShort(date)}</small>
          </h2>
          <ul className="group">
            {list.map((a) => <li key={a.id}><AppointmentRow appt={a} /></li>)}
          </ul>
        </section>
      ))}

      {past.length > 0 && (
        <button className="text-btn past-toggle" onClick={() => setShowPast(!showPast)}>
          {showPast ? "Ẩn lịch hẹn đã qua" : `Xem lịch hẹn đã qua (${past.length})`}
        </button>
      )}
      {showPast &&
        groupByDate(past).map(([date, list]) => (
          <section key={date} className="past">
            <h2 className="section-title day-head">
              {dayLabel(date, today)} <small>{lunarShort(date)}</small>
            </h2>
            <ul className="group">
              {list.map((a) => <li key={a.id}><AppointmentRow appt={a} /></li>)}
            </ul>
          </section>
        ))}
    </div>
  );
}

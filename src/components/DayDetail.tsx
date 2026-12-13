import type { DayInfo } from "../lib/lunar.ts";
import { WEEKDAYS } from "../lib/lunar.ts";
import { lunarMonthName } from "../lib/date.ts";
import { primeKeyboard } from "../lib/keyboard.ts";
import { navigate } from "../router.ts";
import { useStore } from "../store.tsx";
import { NoteRow } from "./NotesList.tsx";
import { AppointmentRow } from "./AppointmentsView.tsx";
import { Plus } from "./Icons.tsx";

export function DayDetail({ iso, info }: { iso: string; info: DayInfo }) {
  const { notes, appointments, createNote } = useStore();
  const { solar, lunar, canChi, than, gioHoangDao, tietKhi, ngayKy, tuoiXung, holidays } = info;
  const dayNotes = notes.filter((n) => n.date === iso);
  const dayAppts = appointments
    .filter((a) => a.date === iso)
    .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));

  const addNote = () => {
    primeKeyboard();
    const note = createNote({ date: iso });
    navigate(`/n/${note.id}`);
  };

  return (
    <section className="day-detail" aria-label="Chi tiết ngày">
      <div className="day-hero">
        <div className="day-solar">
          <span className="day-weekday">{WEEKDAYS[solar.weekday]}</span>
          <span className="day-num">{solar.day}</span>
          <span className="day-month">Tháng {solar.month}, {solar.year}</span>
        </div>
        <div className="day-lunar">
          <span className="day-weekday">Âm lịch</span>
          <span className="day-num">{lunar.day}</span>
          <span className="day-month">Tháng {lunarMonthName(lunar.month, lunar.leap)}, {canChi.year}</span>
        </div>
      </div>

      <div className={than.good ? "verdict good" : "verdict bad"}>
        <strong>{than.good ? "Ngày hoàng đạo" : "Ngày hắc đạo"}</strong>
        <span>{than.name}</span>
      </div>

      {(holidays.length > 0 || ngayKy.length > 0 || tietKhi.isStart) && (
        <div className="tags">
          {holidays.map((h) => <span key={h} className="tag holiday">{h}</span>)}
          {tietKhi.isStart && <span className="tag">Bắt đầu tiết {tietKhi.name}</span>}
          {ngayKy.map((k) => <span key={k} className="tag warn">{k}</span>)}
        </div>
      )}

      <dl className="facts">
        <div><dt>Ngày</dt><dd>{canChi.day}</dd></div>
        <div><dt>Tháng</dt><dd>{canChi.month}</dd></div>
        <div><dt>Năm</dt><dd>{canChi.year}</dd></div>
        <div><dt>Tiết khí</dt><dd>{tietKhi.name}</dd></div>
        <div><dt>Tuổi xung</dt><dd>Tuổi {tuoiXung}</dd></div>
      </dl>

      <h2 className="section-title">Giờ hoàng đạo</h2>
      <ul className="hours">
        {gioHoangDao.map((g) => (
          <li key={g.chi}>
            <strong>{g.chi}</strong>
            <span>{g.range}</span>
          </li>
        ))}
      </ul>

      <div className="day-notes-head">
        <h2 className="section-title">Lịch hẹn</h2>
        <button className="text-btn" onClick={() => navigate(`/a/new/${iso}`)}>
          <Plus width={18} height={18} /> Thêm
        </button>
      </div>
      {dayAppts.length > 0 && (
        <ul className="group">
          {dayAppts.map((a) => <li key={a.id}><AppointmentRow appt={a} /></li>)}
        </ul>
      )}

      <div className="day-notes-head">
        <h2 className="section-title">Ghi chú ngày này</h2>
        <button className="text-btn" onClick={addNote}>
          <Plus width={18} height={18} /> Thêm
        </button>
      </div>
      {dayNotes.length > 0 && (
        <ul className="group">
          {dayNotes.map((n) => <li key={n.id}><NoteRow note={n} /></li>)}
        </ul>
      )}
    </section>
  );
}

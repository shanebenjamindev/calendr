import { useState } from "react";
import type { Block } from "../../shared/types.ts";
import { REMIND_OPTIONS } from "../../shared/types.ts";
import { lunarShort, todayISO } from "../lib/date.ts";
import { parseAppointment } from "../lib/parseVi.ts";
import { goBack, navigate } from "../router.ts";
import { useStore } from "../store.tsx";
import { Check, ChevronLeft, ChevronRight, Close, NoteIcon, Trash } from "./Icons.tsx";
import { noteSnippet } from "./NotesList.tsx";
import { VoiceInput } from "./VoiceInput.tsx";

interface Form {
  title: string;
  date: string;
  time: string;
  location: string;
  remindMin: number | null;
}

type Field = keyof Form;

interface Props {
  id: string | null;
  date: string | null;
  /** Tạo từ một dòng trong ghi chú: lịch hẹn mới được gắn với ghi chú đó. */
  from?: { noteId: string; blockId: string };
}

export function AppointmentEditor({ id, date, from }: Props) {
  const { appointments, notes, createAppointment, saveAppointment, deleteAppointment, createNote, showToast } =
    useStore();
  const existing = id ? appointments.find((a) => a.id === id) : undefined;
  const sourceText = from ? notes.find((n) => n.id === from.noteId)?.blocks.find((b) => b.id === from.blockId)?.text ?? "" : "";

  const [form, setForm] = useState<Form>(() => {
    if (existing) {
      return {
        title: existing.title,
        date: existing.date,
        time: existing.time ?? "",
        location: existing.location,
        remindMin: existing.remindMin,
      };
    }
    const base: Form = { title: "", date: date ?? todayISO(), time: "", location: "", remindMin: 15 };
    if (!sourceText) return base;
    const p = parseAppointment(sourceText);
    return {
      title: p.title,
      date: p.date ?? base.date,
      time: p.time ?? "",
      location: p.location,
      remindMin: p.remindMin === undefined ? base.remindMin : p.remindMin,
    };
  });
  const [noteId, setNoteId] = useState<string | null>(existing?.noteId ?? from?.noteId ?? null);
  const [sentence, setSentence] = useState(sourceText);
  // Trường người dùng đã tự sửa thì câu nói không ghi đè nữa.
  const [touched, setTouched] = useState<Set<Field>>(new Set());

  if (id && !existing) {
    return (
      <div className="page">
        <header className="topbar">
          <button className="round-btn" onClick={() => goBack("/appt")} aria-label="Lịch hẹn">
            <ChevronLeft />
          </button>
        </header>
        <p className="empty">Không tìm thấy lịch hẹn</p>
      </div>
    );
  }

  const linkedNote = noteId ? notes.find((n) => n.id === noteId) : undefined;

  const set = <K extends Field>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setTouched((t) => new Set(t).add(k));
  };

  const onSentence = (text: string) => {
    setSentence(text);
    const p = parseAppointment(text);
    setForm((f) => ({
      ...f,
      title: touched.has("title") ? f.title : p.title,
      // Mở từ một ngày trên lịch mà câu không nói ngày thì giữ ngày đó.
      date: touched.has("date") || !p.date || (date && !p.dateFromText) ? f.date : p.date,
      time: touched.has("time") ? f.time : (p.time ?? ""),
      location: touched.has("location") ? f.location : p.location,
      remindMin: touched.has("remindMin") || p.remindMin === undefined ? f.remindMin : p.remindMin,
    }));
  };

  const formData = (link: string | null) => ({
    title: form.title.trim() || "Lịch hẹn",
    date: form.date,
    time: form.time || null,
    location: form.location.trim(),
    noteId: link,
  });

  /** Lưu lịch hẹn, trả về id (tạo mới nếu chưa có). */
  const persist = (link: string | null): string => {
    const data = { ...formData(link), remindMin: form.remindMin };
    if (existing) {
      saveAppointment(existing.id, data);
      return existing.id;
    }
    return createAppointment(data).id;
  };

  const submit = () => {
    if (!form.date) return showToast("Chọn ngày cho lịch hẹn");
    // Ghi chú liên kết đã bị xoá thì bỏ liên kết.
    persist(linkedNote ? noteId : null);
    goBack("/appt");
  };

  /** Mở ghi chú của lịch hẹn; chưa có thì tạo, dòng đầu là tiêu đề lịch hẹn. */
  const openNote = () => {
    if (!form.date) return showToast("Chọn ngày cho lịch hẹn");
    let link = linkedNote?.id ?? null;
    if (!link) {
      const lines = [form.title.trim() || "Lịch hẹn", ...(existing?.note ? existing.note.split("\n") : []), ""];
      const blocks: Block[] = lines.map((text) => ({ id: crypto.randomUUID(), type: "text", text }));
      link = createNote({ date: form.date, blocks }).id;
      setNoteId(link);
    }
    const apptId = persist(link);
    // Quay lại từ ghi chú sẽ về đúng lịch hẹn này.
    if (!existing) navigate(`/a/${apptId}`, { replace: true });
    navigate(`/n/${link}`);
  };

  const remove = () => {
    if (!existing || !window.confirm("Xoá lịch hẹn này? Ghi chú đi kèm vẫn được giữ lại.")) return;
    deleteAppointment(existing.id);
    goBack("/appt");
  };

  return (
    <div className="page editor-page">
      <header className="topbar">
        <button className="round-btn" onClick={() => goBack("/appt")} aria-label="Huỷ">
          <Close />
        </button>
        <span className="topbar-title">{existing ? "Sửa lịch hẹn" : "Lịch hẹn mới"}</span>
        <button className="round-btn done-btn" onClick={submit} aria-label="Lưu">
          <Check />
        </button>
      </header>

      {!existing && (
        <>
          <VoiceInput
            value={sentence}
            onChange={onSentence}
              placeholder="Nói hoặc gõ lịch hẹn"
            autoFocus={!from}
          />
        </>
      )}

      <div className="form-group">
        <label className="form-row">
          <span>Tiêu đề</span>
          <input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Lịch hẹn" />
        </label>
        <label className="form-row">
          <span>Địa điểm</span>
          <input value={form.location} onChange={(e) => set("location", e.target.value)} />
        </label>
      </div>

      <div className="form-group">
        <label className="form-row">
          <span>Ngày</span>
          <span className="form-value">
            <small className="muted">{form.date && lunarShort(form.date)}</small>
            <input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} required />
          </span>
        </label>
        <label className="form-row">
          <span>Giờ</span>
          <span className="form-value">
            {!form.time && <small className="muted">Cả ngày</small>}
            <input type="time" value={form.time} onChange={(e) => set("time", e.target.value)} />
            {form.time && (
              <button type="button" className="text-btn small-btn" onClick={() => set("time", "")}>
                Cả ngày
              </button>
            )}
          </span>
        </label>
        <label className="form-row">
          <span>Nhắc</span>
          <select
            value={form.remindMin === null ? "" : String(form.remindMin)}
            onChange={(e) => set("remindMin", e.target.value === "" ? null : Number(e.target.value))}
          >
            {REMIND_OPTIONS.map((o) => (
              <option key={String(o.value)} value={o.value === null ? "" : String(o.value)}>{o.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="form-group">
        <button className="linked-note" onClick={openNote}>
          <NoteIcon className="row-icon" />
          <span className="linked-note-main">
            <span className="linked-note-title">{linkedNote ? linkedNote.title || "Ghi chú" : "Thêm ghi chú"}</span>
            {linkedNote && <span className="linked-note-sub">{noteSnippet(linkedNote)}</span>}
          </span>
          <ChevronRight className="row-chevron" />
        </button>
      </div>

      {existing && (
        <button className="danger-btn" onClick={remove}>
          <Trash width={18} height={18} /> Xoá lịch hẹn
        </button>
      )}
    </div>
  );
}

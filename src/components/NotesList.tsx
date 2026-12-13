import { useMemo, useState } from "react";
import type { Note } from "../../shared/types.ts";
import { formatUpdated } from "../lib/date.ts";
import { primeKeyboard } from "../lib/keyboard.ts";
import { goBack, navigate } from "../router.ts";
import { useStore } from "../store.tsx";
import { CalendarIcon, ChevronLeft, Compose, Search } from "./Icons.tsx";

/** Dòng phụ dưới tiêu đề: tiến độ checklist hoặc dòng chữ thứ hai. */
export function noteSnippet(note: Note): string {
  const checks = note.blocks.filter((b) => b.type === "check");
  if (checks.length > 0) {
    return `${checks.filter((b) => b.done).length}/${checks.length} đã xong`;
  }
  const lines = note.blocks.map((b) => b.text.trim()).filter(Boolean);
  return lines[1] ?? "Không có nội dung bổ sung";
}

export function NoteRow({ note }: { note: Note }) {
  return (
    <button className="note-row" onClick={() => navigate(`/n/${note.id}`)}>
      <span className="note-title">{note.title || "Ghi chú mới"}</span>
      <span className="note-meta">
        <span className="note-time">{formatUpdated(note.updatedAt)}</span>
        <span className="note-snippet">{noteSnippet(note)}</span>
      </span>
      {note.date && (
        <span className="note-date">
          <CalendarIcon width={12} height={12} /> {note.date.split("-").reverse().join("/")}
        </span>
      )}
    </button>
  );
}

/** Nhóm theo thời gian sửa như app Notes: Hôm nay, Hôm qua, 7 ngày trước, 30 ngày trước, Tháng…, Năm… */
function sections(notes: Note[]): [string, Note[]][] {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const groups = new Map<string, Note[]>();
  for (const n of notes) {
    const d = new Date(n.updatedAt);
    const days = Math.floor((today - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
    const label =
      days <= 0 ? "Hôm nay"
      : days === 1 ? "Hôm qua"
      : days < 7 ? "7 ngày trước"
      : days < 30 ? "30 ngày trước"
      : d.getFullYear() === now.getFullYear() ? `Tháng ${d.getMonth() + 1}`
      : String(d.getFullYear());
    groups.set(label, [...(groups.get(label) ?? []), n]);
  }
  return [...groups.entries()];
}

export function NotesList({ folder }: { folder: string }) {
  const { notes, folders, loading, createNote } = useStore();
  const [query, setQuery] = useState("");

  const folderId = folder === "all" || folder === "none" ? null : folder;
  const title =
    folder === "all" ? "Tất cả ghi chú" : folder === "none" ? "Ghi chú" : folders.find((f) => f.id === folder)?.name ?? "Thư mục";

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => (folder === "all" ? true : n.folderId === folderId))
      .filter((n) => !q || n.blocks.some((b) => b.text.toLowerCase().includes(q)))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [notes, folder, folderId, query]);

  const pinned = visible.filter((n) => n.pinned);
  const others = visible.filter((n) => !n.pinned);

  const compose = () => {
    primeKeyboard();
    const note = createNote({ folderId });
    navigate(`/n/${note.id}`);
  };

  return (
    <div className="page">
      <header className="topbar">
        <button className="round-btn" onClick={() => goBack("/")} aria-label="Thư mục">
          <ChevronLeft />
        </button>
      </header>

      <h1 className="large-title">{title}</h1>

      <label className="search">
        <Search width={18} height={18} />
        <input
          type="search"
          placeholder="Tìm kiếm"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm ghi chú"
        />
      </label>

      {pinned.length > 0 && (
        <>
          <h2 className="section-title">Đã ghim</h2>
          <ul className="group">
            {pinned.map((n) => <li key={n.id}><NoteRow note={n} /></li>)}
          </ul>
        </>
      )}

      {sections(others).map(([label, list]) => (
        <section key={label}>
          <h2 className="section-title">{label}</h2>
          <ul className="group">
            {list.map((n) => <li key={n.id}><NoteRow note={n} /></li>)}
          </ul>
        </section>
      ))}

      {!loading && visible.length === 0 && (
        <p className="empty">{query ? "Không có kết quả" : "Chưa có ghi chú"}</p>
      )}

      <button className="fab" onClick={compose} aria-label="Ghi chú mới">
        <Compose />
      </button>
    </div>
  );
}

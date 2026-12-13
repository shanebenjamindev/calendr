import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import type { Block, BlockType, Note } from "../../shared/types.ts";
import { dayLabel, formatDateChip, formatDateTime } from "../lib/date.ts";
import { goBack, navigate } from "../router.ts";
import { useStore } from "../store.tsx";
import {
  Bell, CalendarIcon, CalendarPlus, Check, Checklist, ChevronLeft, Close, FolderIcon, More, Pin, Share, Trash,
} from "./Icons.tsx";

const newBlock = (type: BlockType, text = ""): Block =>
  type === "check" ? { id: crypto.randomUUID(), type, text, done: false } : { id: crypto.randomUUID(), type, text };

const isEmpty = (blocks: Block[]) => blocks.every((b) => b.text.trim() === "");

// Ghi chú trống bị xoá khi rời trình soạn (giống app Notes). Dùng bộ đếm để
// StrictMode (mount → unmount → mount) không xoá nhầm.
const mounted = new Map<string, number>();

export function NoteEditor({ id }: { id: string }) {
  const { notes, loading } = useStore();
  const note = notes.find((n) => n.id === id);
  if (!note) {
    return (
      <div className="page">
        <header className="topbar">
          <button className="round-btn" onClick={() => goBack("/f/all")} aria-label="Ghi chú">
            <ChevronLeft />
          </button>
        </header>
        <p className="empty">{loading ? "Đang tải…" : "Không tìm thấy ghi chú"}</p>
      </div>
    );
  }
  return <EditorBody note={note} />;
}

function EditorBody({ note }: { note: Note }) {
  const { folders, appointments, saveNote, deleteNote, showToast } = useStore();
  const keyboard = useKeyboardHeight();
  const [menuOpen, setMenuOpen] = useState(false);
  const linkedAppts = appointments.filter((a) => a.noteId === note.id);
  const [blocks, setBlocks] = useState<Block[]>(() => (note.blocks.length ? note.blocks : [newBlock("text")]));
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLTextAreaElement>());
  const focusReq = useRef<{ id: string; pos: number } | null>(note.blocks.length ? null : { id: "", pos: 0 });
  const latest = useRef(blocks);
  latest.current = blocks;

  // Ghi chú mới: tự focus dòng đầu.
  useLayoutEffect(() => {
    const req = focusReq.current;
    if (!req) return;
    focusReq.current = null;
    const el = req.id ? refs.current.get(req.id) : refs.current.get(blocks[0]?.id ?? "");
    if (el) {
      el.focus();
      el.setSelectionRange(req.pos, req.pos);
    }
  }, [blocks]);

  useEffect(() => {
    const id = note.id;
    mounted.set(id, (mounted.get(id) ?? 0) + 1);
    return () => {
      mounted.set(id, (mounted.get(id) ?? 1) - 1);
      setTimeout(() => {
        if ((mounted.get(id) ?? 0) > 0) return;
        mounted.delete(id);
        if (isEmpty(latest.current)) deleteNote(id);
      }, 0);
    };
  }, [note.id, deleteNote]);

  const commit = (next: Block[]) => {
    setBlocks(next);
    saveNote(note.id, { blocks: next });
  };

  const change = (i: number, patch: Partial<Block>) => {
    const next = [...blocks];
    const merged = { ...next[i], ...patch };
    next[i] = merged.type === "text" ? { id: merged.id, type: "text", text: merged.text } : merged;
    commit(next);
  };

  const focusAt = (blockId: string, pos: number) => {
    focusReq.current = { id: blockId, pos };
  };

  const backspaceAtStart = (i: number): boolean => {
    const b = blocks[i];
    if (b.type === "check") {
      change(i, { type: "text" });
      focusAt(b.id, 0);
      return true;
    }
    if (i === 0) return false;
    const prev = blocks[i - 1];
    const next = blocks.filter((_, j) => j !== i);
    next[i - 1] = { ...prev, text: prev.text + b.text };
    focusAt(prev.id, prev.text.length);
    commit(next);
    return true;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>, i: number) => {
    const b = blocks[i];
    const ta = e.currentTarget;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (b.type === "check" && b.text === "") {
        change(i, { type: "text" });
        focusAt(b.id, 0);
        return;
      }
      const before = b.text.slice(0, ta.selectionStart);
      const after = b.text.slice(ta.selectionEnd);
      const nb = newBlock(b.type, after);
      const next = [...blocks];
      next[i] = { ...b, text: before };
      next.splice(i + 1, 0, nb);
      focusAt(nb.id, 0);
      commit(next);
    } else if (e.key === "Backspace" && ta.selectionStart === 0 && ta.selectionEnd === 0) {
      if (backspaceAtStart(i)) e.preventDefault();
    }
  };

  const toggleChecklist = () => {
    const i = blocks.findIndex((b) => b.id === focusedId);
    if (i >= 0) {
      const el = refs.current.get(blocks[i].id);
      focusAt(blocks[i].id, el?.selectionStart ?? 0);
      change(i, { type: blocks[i].type === "check" ? "text" : "check", done: false });
      return;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.text === "") {
      focusAt(last.id, 0);
      change(blocks.length - 1, { type: "check", done: false });
    } else {
      const nb = newBlock("check");
      focusAt(nb.id, 0);
      commit([...blocks, nb]);
    }
  };

  /**
   * Chạm vào chỗ trống trong vùng soạn: đưa con trỏ về cuối dòng gần nhất (cạnh dòng nào thì dòng đó,
   * phía dưới thì dòng cuối), giống app Notes. Gọi focus() ngay trong sự kiện chạm để iPhone bật bàn phím.
   */
  const focusFromTap = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("textarea, button, input, select, a")) return;
    const blockId = target.closest<HTMLElement>(".block")?.dataset.id ?? blocks[blocks.length - 1]?.id;
    const el = blockId ? refs.current.get(blockId) : undefined;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  };

  /** Tạo lịch hẹn từ dòng đang soạn (hoặc dòng đầu tiên có chữ), gắn với ghi chú này. */
  const makeAppointment = () => {
    const b = blocks.find((x) => x.id === focusedId && x.text.trim()) ?? blocks.find((x) => x.text.trim());
    if (!b) return showToast("Viết hoặc nói nội dung lịch hẹn vào một dòng trước, ví dụ “mai 9h họp nhóm”");
    navigate(`/a/from/${note.id}/${b.id}`);
  };

  const remove = () => {
    if (!window.confirm("Xoá ghi chú này?")) return;
    deleteNote(note.id);
    goBack("/f/all");
  };

  const share = async () => {
    const text = latest.current
      .map((b) => (b.type === "check" ? `${b.done ? "☑" : "☐"} ${b.text}` : b.text))
      .join("\n")
      .trim();
    if (!text) return;
    try {
      if (navigator.share) await navigator.share({ title: note.title || "Ghi chú", text });
      else {
        await navigator.clipboard.writeText(text);
        showToast("Đã sao chép ghi chú");
      }
    } catch {
      // Người dùng huỷ chia sẻ.
    }
  };

  const folderName = note.folderId ? folders.find((f) => f.id === note.folderId)?.name ?? "Ghi chú" : "Ghi chú";

  return (
    <div className="page editor-page">
      <header className="note-top">
        <button
          className="round-btn"
          onClick={() => goBack(note.folderId ? `/f/${note.folderId}` : "/f/all")}
          aria-label={`Quay lại ${folderName}`}
        >
          <ChevronLeft />
        </button>
        <span className="note-top-right">
          <span className="pill-group">
            <button className="pill-btn" onClick={share} aria-label="Chia sẻ">
              <Share />
            </button>
            <button className="pill-btn" onClick={() => setMenuOpen(true)} aria-label="Tuỳ chọn">
              <More />
            </button>
          </span>
          {focusedId && (
            <button
              className="round-btn done-btn"
              onClick={() => (document.activeElement as HTMLElement)?.blur()}
              aria-label="Xong"
            >
              <Check />
            </button>
          )}
        </span>
      </header>

      <div className="editor" onClick={focusFromTap}>
        {linkedAppts.length > 0 && (
          <div className="chips">
            {linkedAppts.map((a) => (
              <button key={a.id} className="chip appt-chip" onClick={() => navigate(`/a/${a.id}`)}>
                <Bell width={15} height={15} />
                <span>{a.title || "Lịch hẹn"} · {dayLabel(a.date)}{a.time ? ` ${a.time}` : ""}</span>
              </button>
            ))}
          </div>
        )}

        <div className="blocks">
          {blocks.map((b, i) => (
            <div
              key={b.id}
              data-id={b.id}
              className={`block ${b.type}${b.done ? " done" : ""}${i === 0 ? " first" : ""}`}
            >
              {b.type === "check" && (
                <button
                  className="checkbox"
                  role="checkbox"
                  aria-checked={!!b.done}
                  aria-label={b.text || "Mục checklist"}
                  onClick={() => change(i, { done: !b.done })}
                >
                  {b.done && <Check width={14} height={14} strokeWidth={3} />}
                </button>
              )}
              <BlockInput
                value={b.text}
                placeholder={i === 0 && blocks.length === 1 && b.type === "text" ? "Tiêu đề" : undefined}
                inputRef={(el) => (el ? refs.current.set(b.id, el) : refs.current.delete(b.id))}
                onChange={(text) => change(i, { text })}
                onKeyDown={(e) => onKeyDown(e, i)}
                onBackspaceAtStart={() => backspaceAtStart(i)}
                onFocus={() => setFocusedId(b.id)}
                onBlur={() => setFocusedId((cur) => (cur === b.id ? null : cur))}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Thanh công cụ nổi, luôn nằm ngay trên bàn phím */}
      <div
        className="kb-toolbar"
        role="toolbar"
        aria-label="Công cụ soạn"
        style={{ bottom: keyboard > 0 ? keyboard + 8 : undefined }}
      >
        <KbButton onTap={toggleChecklist} label="Checklist">
          <Checklist />
        </KbButton>
        <KbButton onTap={makeAppointment} label="Tạo lịch hẹn từ dòng này">
          <CalendarPlus />
        </KbButton>
      </div>

      {menuOpen && (
        <div className="sheet-backdrop" onClick={() => setMenuOpen(false)}>
          <div className="sheet" role="dialog" aria-label="Tuỳ chọn ghi chú" onClick={(e) => e.stopPropagation()}>
            <p className="sheet-meta">Sửa lúc {formatDateTime(note.updatedAt)}</p>
            <div className="sheet-group">
              <button
                className="sheet-row"
                onClick={() => {
                  saveNote(note.id, { pinned: !note.pinned });
                  setMenuOpen(false);
                }}
              >
                <Pin /> <span>{note.pinned ? "Bỏ ghim" : "Ghim ghi chú"}</span>
              </button>
              <label className="sheet-row">
                <CalendarIcon /> <span>Gắn ngày</span>
                <span className="sheet-value">
                  {note.date ? formatDateChip(note.date) : "Không"}
                  <input
                    type="date"
                    className="chip-overlay"
                    value={note.date ?? ""}
                    onChange={(e) => saveNote(note.id, { date: e.target.value || null })}
                    onClick={(e) => e.currentTarget.showPicker?.()}
                    aria-label="Gắn ghi chú với ngày"
                  />
                </span>
              </label>
              {note.date && (
                <button className="sheet-row" onClick={() => saveNote(note.id, { date: null })}>
                  <Close /> <span>Bỏ gắn ngày</span>
                </button>
              )}
              <label className="sheet-row">
                <FolderIcon /> <span>Thư mục</span>
                <span className="sheet-value">
                  {folderName}
                  <select
                    className="chip-overlay"
                    value={note.folderId ?? ""}
                    onChange={(e) => saveNote(note.id, { folderId: e.target.value || null })}
                    aria-label="Chuyển thư mục"
                  >
                    <option value="">Ghi chú</option>
                    {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </span>
              </label>
            </div>
            <div className="sheet-group">
              <button className="sheet-row danger" onClick={remove}>
                <Trash /> <span>Xoá ghi chú</span>
              </button>
            </div>
            <button className="sheet-cancel" onClick={() => setMenuOpen(false)}>Đóng</button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Nút trên thanh công cụ bàn phím. Trên iPhone, chạm nút làm ô đang soạn mất focus: bàn phím đóng,
 * thanh công cụ tụt xuống trước khi click tới nên click bị mất. Chặn ngay ở touchstart (listener không
 * passive) để giữ focus và bàn phím, rồi chạy lệnh ở touchend — vẫn tính là thao tác người dùng nên
 * xin quyền micro được. Chuột/bàn phím máy tính vẫn dùng click.
 */
function KbButton({
  onTap, label, pressed, className, children,
}: { onTap: () => void; label: string; pressed?: boolean; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const tap = useRef(onTap);
  useEffect(() => {
    tap.current = onTap;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const start = (e: TouchEvent) => e.preventDefault();
    const end = (e: TouchEvent) => {
      e.preventDefault();
      tap.current();
    };
    el.addEventListener("touchstart", start, { passive: false });
    el.addEventListener("touchend", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchend", end);
    };
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      className={`kb-btn${className ? ` ${className}` : ""}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => tap.current()}
      aria-pressed={pressed}
      aria-label={label}
    >
      {children}
    </button>
  );
}

/** Chiều cao bàn phím ảo (px), dựa vào visualViewport. 0 khi bàn phím đóng. */
function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const h = window.innerHeight - vv.height - vv.offsetTop;
      // Bỏ qua chênh lệch nhỏ do thanh địa chỉ co giãn.
      setHeight(h > 80 ? h : 0);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return height;
}

interface BlockInputProps {
  value: string;
  placeholder?: string;
  inputRef: (el: HTMLTextAreaElement | null) => void;
  onChange: (text: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onBackspaceAtStart: () => boolean;
  onFocus: () => void;
  onBlur: () => void;
}

function BlockInput({ value, placeholder, inputRef, onChange, onKeyDown, onBackspaceAtStart, onFocus, onBlur }: BlockInputProps) {
  const el = useRef<HTMLTextAreaElement | null>(null);
  const backspace = useRef(onBackspaceAtStart);
  backspace.current = onBackspaceAtStart;

  // Tự giãn chiều cao theo nội dung.
  useLayoutEffect(() => {
    const ta = el.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight}px`;
  }, [value]);

  // Bàn phím ảo Android thường không gửi keydown "Backspace"; bắt qua beforeinput.
  useEffect(() => {
    const ta = el.current;
    if (!ta) return;
    const handler = (e: InputEvent) => {
      if (e.inputType === "deleteContentBackward" && ta.selectionStart === 0 && ta.selectionEnd === 0) {
        if (backspace.current()) e.preventDefault();
      }
    };
    ta.addEventListener("beforeinput", handler);
    return () => ta.removeEventListener("beforeinput", handler);
  }, []);

  return (
    <textarea
      ref={(node) => {
        el.current = node;
        inputRef(node);
      }}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      spellCheck
    />
  );
}

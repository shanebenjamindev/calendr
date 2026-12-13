export type BlockType = "text" | "check";

export interface Block {
  id: string;
  type: BlockType;
  text: string;
  done?: boolean;
}

export interface Folder {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

export interface Note {
  id: string;
  folderId: string | null;
  title: string;
  blocks: Block[];
  /** Ngày gắn với lịch, dạng YYYY-MM-DD */
  date: string | null;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

export interface Appointment {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, null = cả ngày */
  time: string | null;
  location: string;
  /** Ghi chú dạng chữ (bản cũ); ghi chú mới dùng noteId */
  note: string;
  /** Ghi chú gắn với lịch hẹn */
  noteId: string | null;
  /** Nhắc trước bao nhiêu phút; null = không nhắc */
  remindMin: number | null;
  /** Thời điểm nhắc (epoch ms), máy tính theo múi giờ của thiết bị */
  remindAt: number | null;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

export const REMIND_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "Không nhắc" },
  { value: 0, label: "Đúng giờ" },
  { value: 5, label: "Trước 5 phút" },
  { value: 15, label: "Trước 15 phút" },
  { value: 30, label: "Trước 30 phút" },
  { value: 60, label: "Trước 1 giờ" },
  { value: 120, label: "Trước 2 giờ" },
  { value: 1440, label: "Trước 1 ngày" },
];

/** Lịch hẹn cả ngày được nhắc tính từ 8:00 sáng hôm đó. */
export function computeRemindAt(date: string, time: string | null, remindMin: number | null): number | null {
  if (remindMin === null) return null;
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = (time ?? "08:00").split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime() - remindMin * 60_000;
}

export interface SyncChanges {
  folders: Folder[];
  notes: Note[];
  appointments: Appointment[];
}

export interface SyncResponse extends SyncChanges {
  now: number;
}

export interface User {
  id: string;
}

export const LIMITS = {
  maxBlocks: 2000,
  maxBlockText: 10_000,
  maxFolderName: 100,
  maxTitle: 200,
  maxApptNote: 5000,
  maxSyncBatch: 500,
} as const;

/** Tiêu đề = dòng đầu tiên có chữ, giống app Notes. */
export function deriveTitle(blocks: Block[]): string {
  const first = blocks.find((b) => b.text.trim() !== "");
  return first ? first.text.trim().slice(0, 200) : "";
}

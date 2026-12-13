import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Appointment, Folder, Note } from "../shared/types.ts";
import { computeRemindAt, deriveTitle } from "../shared/types.ts";
import { ApiError } from "./api.ts";
import type { AppointmentPatch, NotePatch } from "./api.ts";
import { getAll, save } from "./lib/db.ts";
import type { AnyEntity, Kind } from "./lib/db.ts";
import { ensureSession, syncNow } from "./lib/sync.ts";

const SYNC_DELAY = 1500;
const SYNC_INTERVAL = 60_000;

export type SyncState = "idle" | "syncing" | "offline" | "error";

interface Data {
  folders: Folder[];
  notes: Note[];
  appointments: Appointment[];
}

interface Store extends Data {
  loading: boolean;
  syncState: SyncState;
  createNote: (data: NotePatch) => Note;
  saveNote: (id: string, patch: NotePatch) => void;
  deleteNote: (id: string) => void;
  createFolder: (name: string) => Folder;
  renameFolder: (id: string, name: string) => void;
  deleteFolder: (id: string) => void;
  createAppointment: (data: AppointmentPatch & Pick<Appointment, "date">) => Appointment;
  saveAppointment: (id: string, patch: AppointmentPatch) => void;
  deleteAppointment: (id: string) => void;
  toast: string | null;
  showToast: (msg: string) => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore ngoài StoreProvider");
  return s;
}

const alive = <T extends AnyEntity>(list: T[]) => list.filter((e) => !e.deleted);

/** Gộp theo updatedAt: bản nào mới hơn thắng. */
function merge<T extends AnyEntity>(mem: T[], db: T[]): T[] {
  const map = new Map(mem.map((e) => [e.id, e]));
  for (const e of db) {
    const cur = map.get(e.id);
    if (!cur || e.updatedAt > cur.updatedAt) map.set(e.id, e);
  }
  return alive([...map.values()]);
}

export function StoreProvider({ children }: { children: ReactNode }) {
  // Dữ liệu giữ trong ref để các thao tác liên tiếp luôn thấy bản mới nhất; tick để render lại.
  const data = useRef<Data>({ folders: [], notes: [], appointments: [] });
  const [, setTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [syncState, setSyncState] = useState<SyncState>("idle");
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const syncTimer = useRef<number | undefined>(undefined);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const sessionReady = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  const commit = (next: Partial<Data>) => {
    data.current = { ...data.current, ...next };
    setTick((t) => t + 1);
  };

  const loadFromDb = useCallback(async () => {
    const [folders, notes, appointments] = await Promise.all([getAll("folders"), getAll("notes"), getAll("appointments")]);
    commit({
      folders: merge(data.current.folders, folders),
      notes: merge(data.current.notes, notes),
      appointments: merge(data.current.appointments, appointments),
    });
  }, []);

  const doSync = useCallback(async () => {
    window.clearTimeout(syncTimer.current);
    if (!navigator.onLine) {
      setSyncState("offline");
      return;
    }
    setSyncState("syncing");
    try {
      await writes.current;
      if (!sessionReady.current) {
        await ensureSession();
        sessionReady.current = true;
      }
      let changed: boolean;
      try {
        changed = await syncNow();
      } catch (e) {
        // Cookie thiết bị mất hoặc hết hạn: xin phiên mới rồi thử lại.
        if (!(e instanceof ApiError) || e.status !== 401) throw e;
        await ensureSession();
        changed = await syncNow();
      }
      if (changed) await loadFromDb();
      setSyncState("idle");
    } catch (e) {
      setSyncState(e instanceof ApiError && e.status === 0 ? "offline" : "error");
    }
  }, [loadFromDb]);

  const scheduleSync = useCallback(() => {
    window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => void doSync(), SYNC_DELAY);
  }, [doSync]);

  const persist = useCallback(
    (items: { kind: Kind; entity: AnyEntity }[]) => {
      writes.current = writes.current
        .then(() => save(items))
        .catch((e: unknown) => showToast(`Không lưu được trên máy: ${(e as Error).message}`));
      scheduleSync();
    },
    [scheduleSync, showToast],
  );

  useEffect(() => {
    loadFromDb()
      .catch((e: unknown) => showToast((e as Error).message))
      .finally(() => setLoading(false))
      .then(() => doSync());
    const onVisible = () => document.visibilityState === "visible" && void doSync();
    const onOnline = () => void doSync();
    const onOffline = () => setSyncState("offline");
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const timer = window.setInterval(() => void doSync(), SYNC_INTERVAL);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(timer);
    };
  }, [loadFromDb, doSync, showToast]);

  // ---------- Thao tác chung ----------

  const upsert = useCallback(
    <K extends Kind>(kind: K, entity: Data[K][number]) => {
      const list = data.current[kind] as AnyEntity[];
      const exists = list.some((e) => e.id === entity.id);
      const next = entity.deleted
        ? list.filter((e) => e.id !== entity.id)
        : exists
          ? list.map((e) => (e.id === entity.id ? entity : e))
          : [entity, ...list];
      commit({ [kind]: next } as Partial<Data>);
      persist([{ kind, entity }]);
    },
    [persist],
  );

  const find = <K extends Kind>(kind: K, id: string) =>
    (data.current[kind] as AnyEntity[]).find((e) => e.id === id) as Data[K][number] | undefined;

  // ---------- Ghi chú ----------

  const createNote = useCallback(
    (d: NotePatch): Note => {
      const now = Date.now();
      const blocks = d.blocks ?? [];
      const note: Note = {
        id: crypto.randomUUID(),
        folderId: d.folderId ?? null,
        title: deriveTitle(blocks),
        blocks,
        date: d.date ?? null,
        pinned: d.pinned ?? false,
        createdAt: now,
        updatedAt: now,
      };
      upsert("notes", note);
      return note;
    },
    [upsert],
  );

  const saveNote = useCallback(
    (id: string, patch: NotePatch) => {
      const cur = find("notes", id);
      if (!cur) return;
      upsert("notes", {
        ...cur,
        ...patch,
        title: patch.blocks ? deriveTitle(patch.blocks) : cur.title,
        updatedAt: Date.now(),
      });
    },
    [upsert],
  );

  const deleteNote = useCallback(
    (id: string) => {
      const cur = find("notes", id);
      if (cur) upsert("notes", { ...cur, deleted: true, updatedAt: Date.now() });
    },
    [upsert],
  );

  // ---------- Thư mục ----------

  const createFolder = useCallback(
    (name: string): Folder => {
      const now = Date.now();
      const folder: Folder = { id: crypto.randomUUID(), name, createdAt: now, updatedAt: now };
      // Thư mục mới nằm cuối danh sách.
      commit({ folders: [...data.current.folders, folder] });
      persist([{ kind: "folders", entity: folder }]);
      return folder;
    },
    [persist],
  );

  const renameFolder = useCallback(
    (id: string, name: string) => {
      const cur = find("folders", id);
      if (cur) upsert("folders", { ...cur, name, updatedAt: Date.now() });
    },
    [upsert],
  );

  const deleteFolder = useCallback(
    (id: string) => {
      const cur = find("folders", id);
      if (!cur) return;
      const now = Date.now();
      // Ghi chú trong thư mục bị xoá chuyển về "Ghi chú".
      const moved = data.current.notes.filter((n) => n.folderId === id).map((n) => ({ ...n, folderId: null, updatedAt: now }));
      const movedIds = new Set(moved.map((n) => n.id));
      commit({
        folders: data.current.folders.filter((f) => f.id !== id),
        notes: data.current.notes.map((n) => (movedIds.has(n.id) ? moved.find((m) => m.id === n.id)! : n)),
      });
      persist([
        { kind: "folders", entity: { ...cur, deleted: true, updatedAt: now } },
        ...moved.map((entity) => ({ kind: "notes" as const, entity })),
      ]);
    },
    [persist],
  );

  // ---------- Lịch hẹn ----------

  const createAppointment = useCallback(
    (d: AppointmentPatch & Pick<Appointment, "date">): Appointment => {
      const now = Date.now();
      const base = {
        title: d.title ?? "",
        date: d.date,
        time: d.time ?? null,
        location: d.location ?? "",
        note: d.note ?? "",
        noteId: d.noteId ?? null,
        remindMin: d.remindMin === undefined ? null : d.remindMin,
      };
      const appt: Appointment = {
        id: crypto.randomUUID(),
        ...base,
        remindAt: computeRemindAt(base.date, base.time, base.remindMin),
        createdAt: now,
        updatedAt: now,
      };
      upsert("appointments", appt);
      return appt;
    },
    [upsert],
  );

  const saveAppointment = useCallback(
    (id: string, patch: AppointmentPatch) => {
      const cur = find("appointments", id);
      if (!cur) return;
      const next = { ...cur, ...patch, updatedAt: Date.now() };
      next.remindAt = computeRemindAt(next.date, next.time, next.remindMin);
      upsert("appointments", next);
    },
    [upsert],
  );

  const deleteAppointment = useCallback(
    (id: string) => {
      const cur = find("appointments", id);
      if (cur) upsert("appointments", { ...cur, deleted: true, updatedAt: Date.now() });
    },
    [upsert],
  );

  const { folders, notes, appointments } = data.current;
  const value = useMemo<Store>(
    () => ({
      folders, notes, appointments, loading, syncState,
      createNote, saveNote, deleteNote, createFolder, renameFolder, deleteFolder,
      createAppointment, saveAppointment, deleteAppointment, toast, showToast,
    }),
    [folders, notes, appointments, loading, syncState, createNote, saveNote, deleteNote, createFolder,
      renameFolder, deleteFolder, createAppointment, saveAppointment, deleteAppointment, toast, showToast],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

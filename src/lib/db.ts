// Lưu dữ liệu trên máy bằng IndexedDB để app chạy được khi mất mạng.
import type { Appointment, Folder, Note } from "../../shared/types.ts";

export type Kind = "folders" | "notes" | "appointments";
export type EntityOf<K extends Kind> = K extends "folders" ? Folder : K extends "notes" ? Note : Appointment;
export type AnyEntity = Folder | Note | Appointment;

/** Bản ghi đang chờ gửi lên server. */
export interface OutboxEntry {
  key: string;
  kind: Kind;
  id: string;
  updatedAt: number;
}

export const KINDS: Kind[] = ["folders", "notes", "appointments"];

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("calendr", 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const k of KINDS) db.createObjectStore(k, { keyPath: "id" });
      db.createObjectStore("outbox", { keyPath: "key" });
      db.createObjectStore("meta");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

const result = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export async function getAll<K extends Kind>(kind: K): Promise<EntityOf<K>[]> {
  const db = await open();
  return result(db.transaction(kind).objectStore(kind).getAll()) as Promise<EntityOf<K>[]>;
}

export async function get<K extends Kind>(kind: K, id: string): Promise<EntityOf<K> | undefined> {
  const db = await open();
  return result(db.transaction(kind).objectStore(kind).get(id)) as Promise<EntityOf<K> | undefined>;
}

/** Ghi bản ghi và đánh dấu cần đồng bộ, trong cùng một transaction. */
export async function save(items: { kind: Kind; entity: AnyEntity }[]): Promise<void> {
  if (!items.length) return;
  const db = await open();
  const tx = db.transaction([...KINDS, "outbox"], "readwrite");
  for (const { kind, entity } of items) {
    tx.objectStore(kind).put(entity);
    const entry: OutboxEntry = { key: `${kind}:${entity.id}`, kind, id: entity.id, updatedAt: entity.updatedAt };
    tx.objectStore("outbox").put(entry);
  }
  await done(tx);
}

/** Ghi bản ghi nhận từ server (không đưa vào outbox). */
export async function putFromServer(items: { kind: Kind; entity: AnyEntity }[]): Promise<void> {
  if (!items.length) return;
  const db = await open();
  const tx = db.transaction(KINDS, "readwrite");
  for (const { kind, entity } of items) tx.objectStore(kind).put(entity);
  await done(tx);
}

export async function getOutbox(): Promise<OutboxEntry[]> {
  const db = await open();
  return result(db.transaction("outbox").objectStore("outbox").getAll());
}

/** Xoá khỏi outbox các bản ghi đã gửi, trừ khi người dùng đã sửa tiếp sau khi gửi. */
export async function ackOutbox(sent: OutboxEntry[]): Promise<void> {
  if (!sent.length) return;
  const db = await open();
  const tx = db.transaction("outbox", "readwrite");
  const store = tx.objectStore("outbox");
  for (const s of sent) {
    const req = store.get(s.key);
    req.onsuccess = () => {
      const cur = req.result as OutboxEntry | undefined;
      if (cur && cur.updatedAt === s.updatedAt) store.delete(s.key);
    };
  }
  await done(tx);
}

/** Đưa toàn bộ dữ liệu vào outbox (khi server cấp tài khoản thiết bị mới). */
export async function queueEverything(): Promise<void> {
  const db = await open();
  const tx = db.transaction([...KINDS, "outbox"], "readwrite");
  for (const kind of KINDS) {
    const req = tx.objectStore(kind).getAll();
    req.onsuccess = () => {
      for (const e of req.result as AnyEntity[]) {
        tx.objectStore("outbox").put({ key: `${kind}:${e.id}`, kind, id: e.id, updatedAt: e.updatedAt });
      }
    };
  }
  await done(tx);
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return result(db.transaction("meta").objectStore("meta").get(key)) as Promise<T | undefined>;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await open();
  const tx = db.transaction("meta", "readwrite");
  tx.objectStore("meta").put(value, key);
  await done(tx);
}

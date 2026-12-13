// Đồng bộ dữ liệu trên máy với server: gửi outbox, nhận thay đổi mới, "ghi sau thắng" theo updatedAt.
import type { SyncChanges } from "../../shared/types.ts";
import { LIMITS } from "../../shared/types.ts";
import { api } from "../api.ts";
import { ackOutbox, get, getMeta, getOutbox, KINDS, putFromServer, queueEverything, setMeta } from "./db.ts";
import type { AnyEntity, Kind, OutboxEntry } from "./db.ts";

/** Lấy (hoặc tạo) tài khoản thiết bị. Nếu server cấp tài khoản khác lần trước thì gửi lại toàn bộ dữ liệu. */
export async function ensureSession(): Promise<void> {
  const { user } = await api.device();
  if ((await getMeta<string>("userId")) !== user.id) {
    await queueEverything();
    await setMeta("lastSync", 0);
    await setMeta("userId", user.id);
  }
}

let inflight: Promise<boolean> | null = null;

/** Trả về true nếu có dữ liệu mới từ server được ghi vào máy. */
export function syncNow(): Promise<boolean> {
  inflight ??= run().finally(() => (inflight = null));
  return inflight;
}

async function run(): Promise<boolean> {
  let changed = false;
  // Mỗi vòng gửi tối đa maxSyncBatch bản ghi mỗi loại; lặp đến khi outbox hết (giới hạn số vòng cho an toàn).
  for (let round = 0; round < 20; round++) {
    const outbox = await getOutbox();
    const changes: SyncChanges = { folders: [], notes: [], appointments: [] };
    const sending: OutboxEntry[] = [];
    for (const entry of outbox) {
      const bucket = changes[entry.kind] as AnyEntity[];
      if (bucket.length >= LIMITS.maxSyncBatch) continue;
      const entity = await get(entry.kind, entry.id);
      if (entity) {
        bucket.push(entity);
        sending.push({ ...entry, updatedAt: entity.updatedAt });
      } else {
        sending.push(entry);
      }
    }

    const since = (await getMeta<number>("lastSync")) ?? 0;
    const res = await api.sync(since, changes);

    // Người dùng có thể đã sửa tiếp trong lúc chờ server: bản trên máy mới hơn thì giữ.
    const pending = new Map((await getOutbox()).map((e) => [e.key, e.updatedAt]));
    const incoming: { kind: Kind; entity: AnyEntity }[] = [];
    for (const kind of KINDS) {
      for (const entity of res[kind] as AnyEntity[]) {
        const local = await get(kind, entity.id);
        const pendingAt = pending.get(`${kind}:${entity.id}`);
        if (pendingAt !== undefined && pendingAt > entity.updatedAt) continue;
        if (!local || entity.updatedAt > local.updatedAt) incoming.push({ kind, entity });
      }
    }
    await putFromServer(incoming);
    await ackOutbox(sending);
    await setMeta("lastSync", res.now);
    changed ||= incoming.length > 0;

    if (sending.length === outbox.length) break;
  }
  return changed;
}

import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { Appointment, Block, Folder, Note, SyncResponse } from "../shared/types.ts";
import { LIMITS, REMIND_OPTIONS, deriveTitle } from "../shared/types.ts";
import { createSession, getSessionUser, refreshSession } from "./auth.ts";
import { sendPush } from "./push.ts";
import type { Vapid } from "./push.ts";

type AppEnv = {
  Bindings: Env;
  Variables: { user: { id: string } };
};

const COOKIE = "sid";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const REMIND_VALUES = new Set(REMIND_OPTIONS.map((o) => o.value));

const app = new Hono<AppEnv>().basePath("/api");

class HttpError extends Error {
  constructor(public status: 400 | 401 | 403 | 404, message: string) {
    super(message);
  }
}

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: "Lỗi máy chủ" }, 500);
});

// Chặn CSRF: request thay đổi dữ liệu phải đến từ cùng origin.
app.use("*", async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("Origin");
    if (origin && new URL(origin).host !== new URL(c.req.url).host) {
      throw new HttpError(403, "Origin không hợp lệ");
    }
  }
  await next();
});

async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "JSON không hợp lệ");
  }
}

function setSessionCookie(c: Parameters<typeof setCookie>[0], token: string, maxAge: number) {
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge,
  });
}

// ---------- Tài khoản ẩn theo thiết bị ----------

app.get("/auth/me", async (c) => {
  const token = getCookie(c, COOKIE);
  const user = token ? await getSessionUser(c.env.DB, token) : null;
  return c.json({ user });
});

/**
 * Không có đăng nhập: mỗi thiết bị tự nhận một tài khoản ẩn qua cookie.
 * Gọi mỗi lần mở app để gia hạn cookie; nếu chưa có thì tạo tài khoản mới.
 */
app.post("/auth/device", async (c) => {
  const token = getCookie(c, COOKIE);
  const existing = token ? await getSessionUser(c.env.DB, token) : null;
  if (token && existing) {
    const { maxAge } = await refreshSession(c.env.DB, token);
    setSessionCookie(c, token, maxAge);
    return c.json({ user: existing });
  }
  const id = crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO users (id, created_at) VALUES (?, ?)").bind(id, Date.now()).run();
  const session = await createSession(c.env.DB, id);
  setSessionCookie(c, session.token, session.maxAge);
  return c.json({ user: { id } });
});

app.get("/push/key", (c) => c.json({ publicKey: c.env.VAPID_PUBLIC_KEY }));

// ---------- Các route cần cookie thiết bị ----------

app.use("*", async (c, next) => {
  const token = getCookie(c, COOKIE);
  const user = token ? await getSessionUser(c.env.DB, token) : null;
  if (!user) throw new HttpError(401, "Phiên thiết bị không hợp lệ");
  c.set("user", user);
  await next();
});

// ---------- Kiểm tra dữ liệu gửi lên ----------

const bad = (what: string): never => {
  throw new HttpError(400, `${what} không hợp lệ`);
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const str = (v: unknown, max: number, what: string): string =>
  typeof v === "string" && v.length <= max ? v : bad(what);
const id = (v: unknown): string => (typeof v === "string" && v.length > 0 && v.length <= 64 ? v : bad("id"));
const ts = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : bad("thời gian"));
const nullableDate = (v: unknown): string | null =>
  v === null || v === undefined || v === "" ? null : typeof v === "string" && DATE_RE.test(v) ? v : bad("Ngày");

function validateBlocks(input: unknown): Block[] {
  if (!Array.isArray(input) || input.length > LIMITS.maxBlocks) bad("Nội dung");
  return (input as unknown[]).map((b): Block => {
    if (!isObj(b) || (b.type !== "text" && b.type !== "check")) bad("Nội dung");
    const blk = b as Record<string, unknown>;
    const base = { id: id(blk.id), text: str(blk.text, LIMITS.maxBlockText, "Nội dung") };
    return blk.type === "check" ? { ...base, type: "check", done: blk.done === true } : { ...base, type: "text" };
  });
}

function parseFolder(v: unknown): Folder {
  if (!isObj(v)) bad("Thư mục");
  const f = v as Record<string, unknown>;
  const name = str(f.name, LIMITS.maxFolderName, "Tên thư mục").trim();
  return { id: id(f.id), name, createdAt: ts(f.createdAt), updatedAt: ts(f.updatedAt), deleted: f.deleted === true };
}

function parseNote(v: unknown): Note {
  if (!isObj(v)) bad("Ghi chú");
  const n = v as Record<string, unknown>;
  const blocks = validateBlocks(n.blocks);
  return {
    id: id(n.id),
    folderId: n.folderId === null || n.folderId === undefined ? null : id(n.folderId),
    title: deriveTitle(blocks),
    blocks,
    date: nullableDate(n.date),
    pinned: n.pinned === true,
    createdAt: ts(n.createdAt),
    updatedAt: ts(n.updatedAt),
    deleted: n.deleted === true,
  };
}

function parseAppointment(v: unknown): Appointment {
  if (!isObj(v)) bad("Lịch hẹn");
  const a = v as Record<string, unknown>;
  const date = nullableDate(a.date);
  if (!date) bad("Ngày");
  const time = a.time === null || a.time === undefined ? null : typeof a.time === "string" && TIME_RE.test(a.time) ? a.time : bad("Giờ");
  const remindMin = a.remindMin === undefined ? null : (a.remindMin as number | null);
  if (!REMIND_VALUES.has(remindMin)) bad("Nhắc");
  return {
    id: id(a.id),
    title: str(a.title, LIMITS.maxTitle, "Tiêu đề"),
    date: date as string,
    time,
    location: str(a.location ?? "", LIMITS.maxTitle, "Địa điểm"),
    note: str(a.note ?? "", LIMITS.maxApptNote, "Ghi chú"),
    noteId: a.noteId === null || a.noteId === undefined ? null : id(a.noteId),
    remindMin,
    remindAt: remindMin === null || a.remindAt === null || a.remindAt === undefined ? null : ts(a.remindAt),
    createdAt: ts(a.createdAt),
    updatedAt: ts(a.updatedAt),
    deleted: a.deleted === true,
  };
}

function list<T>(v: unknown, parse: (x: unknown) => T): T[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > LIMITS.maxSyncBatch) bad("Dữ liệu đồng bộ");
  return (v as unknown[]).map(parse);
}

// ---------- Đồng bộ ----------

type FolderRow = { id: string; name: string; created_at: number; updated_at: number; deleted: number };
type NoteRow = {
  id: string; folder_id: string | null; title: string; blocks: string; date: string | null;
  pinned: number; created_at: number; updated_at: number; deleted: number;
};
type ApptRow = {
  id: string; title: string; date: string; time: string | null; location: string; note: string; note_id: string | null;
  remind_min: number | null; remind_at: number | null; created_at: number; updated_at: number; deleted: number;
};

/**
 * Máy gửi các bản ghi đã thay đổi kể từ lần trước, server trả lại mọi thứ thay đổi sau `since`.
 * Xung đột giải quyết theo "ghi sau thắng" dựa trên updatedAt.
 */
app.post("/sync", async (c) => {
  const body = await readJson<Record<string, unknown>>(c.req.raw);
  const since = body.since === undefined ? 0 : ts(body.since);
  const changes = isObj(body.changes) ? body.changes : {};
  const folders = list(changes.folders, parseFolder);
  const notes = list(changes.notes, parseNote);
  const appts = list(changes.appointments, parseAppointment);
  const uid = c.var.user.id;
  const db = c.env.DB;
  const now = Date.now();

  // Mệnh đề WHERE trong ON CONFLICT: chỉ ghi đè bản ghi của chính user và khi bản gửi lên mới hơn.
  const stmts: D1PreparedStatement[] = [
    ...folders.map((f) =>
      db.prepare(
        `INSERT INTO folders (id, user_id, name, created_at, updated_at, deleted, synced_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at,
           deleted = excluded.deleted, synced_at = excluded.synced_at
         WHERE folders.user_id = excluded.user_id AND excluded.updated_at >= folders.updated_at`,
      ).bind(f.id, uid, f.name, f.createdAt, f.updatedAt, f.deleted ? 1 : 0, now),
    ),
    // folder_id lấy qua truy vấn con: thư mục không thuộc user (hoặc chưa có) thành NULL.
    ...notes.map((n) =>
      db.prepare(
        `INSERT INTO notes (id, user_id, folder_id, title, blocks, date, pinned, created_at, updated_at, deleted, synced_at)
         VALUES (?1, ?2, (SELECT id FROM folders WHERE id = ?3 AND user_id = ?2), ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT(id) DO UPDATE SET folder_id = excluded.folder_id, title = excluded.title, blocks = excluded.blocks,
           date = excluded.date, pinned = excluded.pinned, updated_at = excluded.updated_at,
           deleted = excluded.deleted, synced_at = excluded.synced_at
         WHERE notes.user_id = excluded.user_id AND excluded.updated_at >= notes.updated_at`,
      ).bind(
        n.id, uid, n.folderId, n.title, JSON.stringify(n.blocks), n.date, n.pinned ? 1 : 0,
        n.createdAt, n.updatedAt, n.deleted ? 1 : 0, now,
      ),
    ),
    // Đổi giờ nhắc thì cho phép gửi push lại.
    ...appts.map((a) =>
      db.prepare(
        `INSERT INTO appointments (id, user_id, title, date, time, location, note, remind_min, remind_at,
           created_at, updated_at, deleted, synced_at, note_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, date = excluded.date, time = excluded.time,
           location = excluded.location, note = excluded.note, note_id = excluded.note_id, remind_min = excluded.remind_min,
           push_sent_at = CASE WHEN excluded.remind_at IS appointments.remind_at THEN appointments.push_sent_at ELSE NULL END,
           remind_at = excluded.remind_at, updated_at = excluded.updated_at,
           deleted = excluded.deleted, synced_at = excluded.synced_at
         WHERE appointments.user_id = excluded.user_id AND excluded.updated_at >= appointments.updated_at`,
      ).bind(
        a.id, uid, a.title, a.date, a.time, a.location, a.note, a.remindMin, a.remindAt,
        a.createdAt, a.updatedAt, a.deleted ? 1 : 0, now, a.noteId,
      ),
    ),
  ];
  if (stmts.length) await db.batch(stmts);

  const [f, n, a] = await db.batch([
    db.prepare("SELECT id, name, created_at, updated_at, deleted FROM folders WHERE user_id = ? AND synced_at > ?").bind(uid, since),
    db.prepare(
      `SELECT id, folder_id, title, blocks, date, pinned, created_at, updated_at, deleted
       FROM notes WHERE user_id = ? AND synced_at > ?`,
    ).bind(uid, since),
    db.prepare(
      `SELECT id, title, date, time, location, note, note_id, remind_min, remind_at, created_at, updated_at, deleted
       FROM appointments WHERE user_id = ? AND synced_at > ?`,
    ).bind(uid, since),
  ]);

  const res: SyncResponse = {
    now,
    folders: (f.results as FolderRow[]).map((r) => ({
      id: r.id, name: r.name, createdAt: r.created_at, updatedAt: r.updated_at, deleted: r.deleted === 1,
    })),
    notes: (n.results as NoteRow[]).map((r) => ({
      id: r.id, folderId: r.folder_id, title: r.title, blocks: JSON.parse(r.blocks) as Block[], date: r.date,
      pinned: r.pinned === 1, createdAt: r.created_at, updatedAt: r.updated_at, deleted: r.deleted === 1,
    })),
    appointments: (a.results as ApptRow[]).map((r) => ({
      id: r.id, title: r.title, date: r.date, time: r.time, location: r.location, note: r.note, noteId: r.note_id,
      remindMin: r.remind_min, remindAt: r.remind_at, createdAt: r.created_at, updatedAt: r.updated_at,
      deleted: r.deleted === 1,
    })),
  };
  return c.json(res);
});

// ---------- Đăng ký thông báo ----------

app.post("/push/subscribe", async (c) => {
  const body = await readJson<Record<string, unknown>>(c.req.raw);
  const endpoint = str(body.endpoint, 1000, "endpoint");
  if (!endpoint.startsWith("https://")) bad("endpoint");
  const keys = isObj(body.keys) ? body.keys : {};
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
  )
    .bind(endpoint, c.var.user.id, str(keys.p256dh, 200, "p256dh"), str(keys.auth, 100, "auth"), Date.now())
    .run();
  return c.json({ ok: true });
});

app.post("/push/unsubscribe", async (c) => {
  const body = await readJson<Record<string, unknown>>(c.req.raw);
  await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?")
    .bind(str(body.endpoint, 1000, "endpoint"), c.var.user.id)
    .run();
  return c.json({ ok: true });
});

app.all("*", (c) => c.json({ error: "Không tìm thấy" }, 404));

// ---------- Cron: gửi nhắc lịch hẹn mỗi phút ----------

type DueRow = { id: string; user_id: string; title: string; date: string; time: string | null; location: string };
type SubRow = { endpoint: string; p256dh: string; auth: string };

async function sendDueReminders(env: Env) {
  const now = Date.now();
  // Bỏ qua nhắc đã trễ quá 6 giờ (ví dụ khi tạo lịch hẹn trong quá khứ).
  const { results: due } = await env.DB.prepare(
    `SELECT id, user_id, title, date, time, location FROM appointments
     WHERE push_sent_at IS NULL AND deleted = 0 AND remind_at IS NOT NULL AND remind_at <= ? AND remind_at > ?
     LIMIT 200`,
  )
    .bind(now, now - 6 * 3600_000)
    .all<DueRow>();
  if (!due.length) return;

  const vapid: Vapid = {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateJwk: JSON.parse(env.VAPID_PRIVATE_JWK) as JsonWebKey,
    subject: env.VAPID_SUBJECT,
  };

  for (const a of due) {
    // Đánh dấu trước khi gửi để lần cron sau không gửi trùng.
    await env.DB.prepare("UPDATE appointments SET push_sent_at = ? WHERE id = ?").bind(now, a.id).run();
    const { results: subs } = await env.DB.prepare(
      "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?",
    )
      .bind(a.user_id)
      .all<SubRow>();
    const [, m, d] = a.date.split("-");
    const when = `${a.time ?? "Cả ngày"} · ${Number(d)}/${Number(m)}`;
    const payload = { id: a.id, title: a.title || "Lịch hẹn", body: a.location ? `${when} · ${a.location}` : when };
    for (const sub of subs) {
      try {
        const status = await sendPush(sub, payload, vapid);
        if (status === 404 || status === 410) {
          await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(sub.endpoint).run();
        } else if (status >= 400) {
          console.warn("push lỗi", status, new URL(sub.endpoint).host);
        }
      } catch (e) {
        console.error("push lỗi", e);
      }
    }
  }
}

export default {
  fetch: app.fetch,
  scheduled: (_event, env, ctx) => {
    ctx.waitUntil(sendDueReminders(env));
  },
} satisfies ExportedHandler<Env>;

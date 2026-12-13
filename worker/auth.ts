// Phiên thiết bị: token ngẫu nhiên trong cookie HttpOnly, DB chỉ lưu hash SHA-256 của token.
// Trình duyệt giới hạn cookie tối đa 400 ngày; mỗi lần mở app phiên được gia hạn.
const SESSION_TTL_MS = 400 * 24 * 60 * 60 * 1000;

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(input: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", enc.encode(input)));
}

export async function createSession(db: D1Database, userId: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await db
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256Hex(token), userId, Date.now() + SESSION_TTL_MS)
    .run();
  return { token, maxAge: Math.floor(SESSION_TTL_MS / 1000) };
}

export async function refreshSession(db: D1Database, token: string) {
  await db
    .prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?")
    .bind(Date.now() + SESSION_TTL_MS, await sha256Hex(token))
    .run();
  return { maxAge: Math.floor(SESSION_TTL_MS / 1000) };
}

export async function getSessionUser(db: D1Database, token: string) {
  const row = await db
    .prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash = ?")
    .bind(await sha256Hex(token))
    .first<{ user_id: string; expires_at: number }>();
  if (!row || row.expires_at < Date.now()) return null;
  return { id: row.user_id };
}

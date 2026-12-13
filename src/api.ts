import type { Appointment, Note, SyncChanges, SyncResponse, User } from "../shared/types.ts";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Mất kết nối mạng");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new ApiError(res.status, data.error ?? `Lỗi ${res.status}`);
  }
  return data as T;
}

export type NotePatch = Partial<Pick<Note, "blocks" | "folderId" | "date" | "pinned">>;
export type AppointmentPatch = Partial<Omit<Appointment, "id" | "createdAt" | "updatedAt" | "deleted">>;

export const api = {
  device: () => request<{ user: User }>("POST", "/auth/device", {}),
  sync: (since: number, changes: SyncChanges) => request<SyncResponse>("POST", "/sync", { since, changes }),
  pushKey: () => request<{ publicKey: string }>("GET", "/push/key"),
  pushSubscribe: (sub: PushSubscriptionJSON) => request<{ ok: true }>("POST", "/push/subscribe", sub),
  pushUnsubscribe: (endpoint: string) => request<{ ok: true }>("POST", "/push/unsubscribe", { endpoint }),
};

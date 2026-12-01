// 서버 부르기. 쓰기에는 우리 화면이라는 머리글을 붙인다.

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { "content-type": "application/json", "x-dungji": "1" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "offline", "인터넷에 연결되지 않았어요.");
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (!res.ok) throw new ApiError(res.status, json?.error ?? "server", json?.message ?? "잠깐 문제가 생겼어요. 다시 해 주세요.");
  return json as T;
}

/** 여러 부분 양식(사진 올리기)으로 보낸다. 나눔 경계는 브라우저가 붙이게 content-type 을 쓰지 않는다. */
export async function sendForm<T>(path: string, form: FormData): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method: "POST", headers: { "x-dungji": "1" }, body: form, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "offline", "인터넷에 연결되지 않았어요.");
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (!res.ok) throw new ApiError(res.status, json?.error ?? "server", json?.message ?? "잠깐 문제가 생겼어요. 다시 해 주세요.");
  return json as T;
}

export const get = <T>(path: string) => api<T>("GET", path);
export const post = <T>(path: string, body: unknown = {}) => api<T>("POST", path, body);
export const put = <T>(path: string, body: unknown = {}) => api<T>("PUT", path, body);
export const patch = <T>(path: string, body: unknown = {}) => api<T>("PATCH", path, body);
export const del = <T>(path: string) => api<T>("DELETE", path);

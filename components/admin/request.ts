// 관리자 화면이 부르는 /api/admin/*. 실패하면 오류 코드를 화면 문구로 바꾼다(코드 원문·별칭을 콘솔에 찍지 않는다).
import { ADMIN_ERROR_TEXT, ADMIN_FALLBACK_ERROR } from "@/lib/admin/view";

export type AdminResult<T> = { ok: true; data: T } | { ok: false; message: string };

export async function adminRequest<T>(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<AdminResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.ok) return { ok: true, data: json as T };
    return { ok: false, message: ADMIN_ERROR_TEXT[json.error ?? ""] ?? ADMIN_FALLBACK_ERROR };
  } catch {
    return { ok: false, message: ADMIN_FALLBACK_ERROR };
  }
}

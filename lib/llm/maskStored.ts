// 저장된 리포트를 서버 밖으로 내보내기 전에 비밀번호를 한 번 더 가린다(v3.3 이중 안전장치).
// 예전에 저장한 리포트에는 가리기 전 글이 있을 수 있다. 모든 글(문자열)에 maskPasswords를 적용한 복사본을 돌려준다
import { maskPasswords } from "@/lib/payload/mask";
import type { StoredReport } from "./schema";

function deepMask<T>(value: T): T {
  if (typeof value === "string") return maskPasswords(value) as T;
  if (Array.isArray(value)) return value.map(deepMask) as T;
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepMask(v)])) as T;
  }
  return value;
}

export const maskStoredReport = (report: StoredReport | null): StoredReport | null => (report === null ? null : deepMask(report));

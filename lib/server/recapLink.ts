// 결산만 보이는 링크(v4.5). AI 결산 장면에는 대화에서 나온 말이 들어 있어서, 공유할 때 그 장면을 뺄 수 있어야 한다.
// 같은 토큰에 표시만 붙이면 받은 사람이 주소를 고쳐 리포트 전체를 볼 수 있다. 그래서 원래 토큰을 서버 비밀값으로 잠근 다른 토큰을 준다:
// 받은 사람은 원래 토큰을 알 수 없고, 서버만 풀어서 이름·숫자만 담은 결산을 보여 준다. DB에 새로 저장하는 것이 없고,
// 원래 링크를 폐기하면(토큰 해시가 사라지면) 이 링크도 같이 열리지 않는다
import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const NONCE = 12;
const TAG = 16;
const TOKEN = 16;
/** nonce + 토큰 + 태그 44바이트의 base64url은 59글자다. 원래 토큰은 22글자라 길이만으로 갈린다 */
const SEALED_SHAPE = /^[A-Za-z0-9_-]{59}$/;

const keyOf = (secret: string) => Buffer.from(hkdfSync("sha256", secret, "", "analytalk recap-only link v1", 32));

/** 공유 토큰(base64url 22글자)을 잠근다. 비밀값이 없으면(설정 안 된 배포) null */
export function sealRecapToken(token: string, secret: string): string | null {
  if (!secret) return null;
  const nonce = randomBytes(NONCE);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), nonce, { authTagLength: TAG });
  const body = Buffer.concat([cipher.update(Buffer.from(token, "base64url")), cipher.final()]);
  return Buffer.concat([nonce, body, cipher.getAuthTag()]).toString("base64url");
}

/** 잠근 토큰을 푼다. 모양이 다르거나 고친 것, 다른 비밀값으로 잠근 것이면 null */
export function openRecapToken(sealed: string, secret: string): string | null {
  if (!secret || !SEALED_SHAPE.test(sealed)) return null;
  const raw = Buffer.from(sealed, "base64url");
  try {
    const open = createDecipheriv("aes-256-gcm", keyOf(secret), raw.subarray(0, NONCE), { authTagLength: TAG });
    open.setAuthTag(raw.subarray(NONCE + TOKEN));
    return Buffer.concat([open.update(raw.subarray(NONCE, NONCE + TOKEN)), open.final()]).toString("base64url");
  } catch {
    return null;
  }
}

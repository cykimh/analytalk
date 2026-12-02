// 초대 링크(v3.6, 2026-12-02 사용자: "코드를 넣어서 공유할 수 있는 링크"). 관리자 화면이 새 코드로 만들고, 처음 화면의 초대 코드 칸이 읽는다.
// 코드는 주소의 조각(#code=…)에 둔다: 조각은 서버로 가지 않아 요청 로그·Referer에 남지 않는다. 처음 화면은 읽은 뒤 주소창에서 지운다.

const KEY = "code";
/** 받아 줄 코드 모양(초대 코드 칸의 maxLength와 같은 64자까지). 그 밖의 글자가 든 조각은 무시한다 */
const CODE = /^[0-9A-Za-z-]{1,64}$/;

/** 처음 화면 주소 + #code=<코드> */
export function inviteLink(origin: string, code: string): string {
  return `${origin}/#${KEY}=${encodeURIComponent(code)}`;
}

/** location.hash("#code=…")에서 코드를 읽는다. 없거나 모양이 틀리면 null */
export function inviteCodeFromHash(hash: string): string | null {
  const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const code = params.get(KEY)?.trim() ?? "";
  return CODE.test(code) ? code : null;
}

// 개인정보 가리기: 이메일·주민번호·전화번호·계좌·비밀번호(v3.3)를 [가림:…] 표시로, 링크를 [링크:사이트]로 바꾼다(경로·쿼리는 버린다). DOM 없이 브라우저·node 공용.
// 결과를 다시 넣어도 바뀌지 않는다(validatePayload가 이것으로 가리기 누락을 검사한다).

export type MaskKind = "phone" | "email" | "account" | "rrn" | "url" | "password";
export type MaskCounts = Record<MaskKind, number>;

const digitCount = (s: string) => s.replace(/\D/g, "").length;
/** 숫자 묶음 중 가장 긴 것의 자리 수("10 20 30 40 50"처럼 두 자리씩 늘어놓은 것은 계좌로 보지 않는다) */
const longestGroup = (s: string) => Math.max(...s.split(/\D+/).map((g) => g.length));

/**
 * 머리(https://·www.) 없이 쓰는 링크의 끝(도메인). 이름 하나만 붙어도 링크로 본다:
 * instagram.com/x, open.kakao.com/o/x, minji.kr, minji.io, t.co/x, bit.ly/x, goo.gl/x, op.gg, is.gd/x, amazon.co.jp/x.
 * 영어 낱말과 겹치는 2글자 끝(it·is·in·my·no …)과 파일 확장자로 흔한 끝(md·py·sh·ai …)은 넣지 않는다
 */
const BARE_TLD = "com|net|org|app|link|page|kr|io|co|ly|gl|tv|gg|jp|cn|tw|hk|uk|de|fr|gd";
/**
 * 영어 낱말이기도 한 2글자 끝(naver.me/x, youtu.be/x, notion.so/x, kko.to/x, me2.do/x, shorturl.at/x, vo.la/x).
 * 경로(/…)가 붙거나 하위 도메인이 있을 때만 링크로 본다("I love you.So much"처럼 마침표 뒤에 이어 쓴 말은 둔다)
 */
const WORD_TLD = "so|to|be|me|do|at|la";
/** 링크의 호스트: min개 이상의 이름 + 끝(뒤에 글자·숫자·@·-가 이어지면 아니다) */
const host = (tld: string, min: number) => String.raw`(?:[a-z0-9-]+\.){${min},}(?:${tld})(?![a-z0-9@-])`;
/** BARE_TLD 뒤에 붙는 2글자 나라 끝(abc.co.nz, abc.com.au, abc.co.in). 목록에 없는 끝이라도 링크에 넣는다 */
const CC_SUFFIX = String.raw`(?:\.[a-z]{2}(?![a-z0-9@-]))?`;
const URL_PATH = String.raw`\/[^\s<>"'＜＞]*`;
/**
 * 빈칸·하이픈으로 나눈 날짜·시각: 4자리 연도 + 월(1~12) [+ 일(1~31) [+ 시(0~23) [+ 분(0~59) [+ 초(0~59)]]]]
 * ("2026 10 01 12 30"). 계좌로 보지 않는다. 범위를 벗어난 묶음("2012-34-56-78-90")은 날짜가 아니다
 */
const MONTH = String.raw`(?:0?[1-9]|1[0-2])`;
const DAY = String.raw`(?:0?[1-9]|[12]\d|3[01])`;
const HOUR = String.raw`(?:[01]?\d|2[0-3])`;
const MINUTE = String.raw`[0-5]?\d`;
const DATE_TIME = new RegExp(
  String.raw`^(?:19|20)\d{2}[- ]${MONTH}(?:[- ]${DAY}(?:[- ]${HOUR}(?:[- ]${MINUTE}(?:[- ]${MINUTE})?)?)?)?$`,
);

/** 숫자가 10~16자리이고, 빈칸으로 나뉘었으면 세 자리 이상인 묶음이 있고, 날짜·시각이 아니면 계좌로 본다 */
const isAccount = (s: string) =>
  digitCount(s) >= 10 && digitCount(s) <= 16 && (!s.includes(" ") || longestGroup(s) >= 3) && !DATE_TIME.test(s);

/**
 * 계좌로 가릴 앞부분의 길이(없으면 0). 통째로 계좌가 아니면 뒤 묶음을 하나씩 떼어 본다:
 * "1234 5678 9012 3456 3개월"은 뒤의 "3"까지 17자리라 계좌가 아니지만 앞의 카드 번호는 계좌다.
 * 숫자가 모자라거나 두 자리 묶음뿐이거나 날짜·시각인 것은 앞부분도 마찬가지라 그대로 둔다
 */
const accountHead = (hit: string) => {
  for (let end = hit.length; end > 0; end = hit.slice(0, end).search(/[- ]\d+$/)) {
    if (isAccount(hit.slice(0, end))) return end;
  }
  return 0;
};

/** 이미 바꾼 링크 표시. maskPII는 이 조각 안을 다시 가리지 않는다 */
const LINK_MARK = /\[링크:(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}\]/;
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * 링크에서 사이트(호스트)만 남긴 표시: `[링크:naver.com]`. 호스트를 안전하게 뽑지 못하면 `[가림:링크]`.
 * URL 생성자는 쓰지 않는다(던지지 않게). 호스트가 ASCII 도메인이 아니거나(IP·한글 도메인),
 * 호스트 자체가 이메일·주민번호·전화·계좌로 가려지면(010-1234-5678.com) 사이트 이름도 남기지 않는다
 */
export function linkMark(hit: string): string {
  let h = hit.replace(/^https?:\/\//i, "");
  h = h.split(/[/?#]/, 1)[0];
  h = h.slice(h.lastIndexOf("@") + 1);
  h = h.replace(/:\d*$/, "").toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  if (!HOST.test(h) || maskRest(h) !== h) return "[가림:링크]";
  return `[링크:${h}]`;
}

/** url을 뺀 나머지 규칙으로 가린 본문(호스트 검사용) */
const maskRest = (text: string) => maskWith(text, RULES.filter((r) => r.kind !== "url")).text;

/**
 * 비밀번호(v3.3). 키워드 바로 뒤(이음말 12자 안)에 나오는 값만 [비번]으로 바꾼다(키워드와 이음말은 둔다). 값은 셋 중 하나:
 *  (A) 숫자·*·# 3자 이상 덩어리("비번 1234", "4521#")
 *  (B) 영문·숫자가 섞인 4자 이상 한 덩어리("비번 abcd1234", 숫자가 하나 이상 있어야 한다)
 *  (C) 빈칸·하이픈 하나로 띄어 쓴 숫자 3자리 이상("비번 1 2 3 4", "12-34-56")
 * 이음말은 빈칸·구분 기호·조사·존댓말 요·화살표(→ ⇒)·"번호"·"입니다"류와 다른 키워드("공동현관 비번 1234")뿐이라 "비번 바꿨어 2024년"처럼 말이 끼면 가리지 않는다.
 * 숫자 덩어리 뒤에 숫자·원·년·월·일·시·분·개·명·%·동·호·층이 이어지면("비번 12000원", "공동현관 101동") 값이 아니라 보고,
 * 앞 메시지의 키워드에 이어진 숫자만 있는 메시지는 다루지 않는다(과탐 위험)
 */
const PW_KEYWORD = String.raw`비밀번호|비번|패스워드|패쓰워드|password|passwd|pwd|(?<![a-z])pw|도어락|공동현관|현관|출입\s?번호|출입문|문\s?번호|문비번`;
const PW_GAP = String.raw`(?:[\s:：=\-–>~.,"'()\[\]→⇒]|[은는이가]|요|이요|은요|는요|번호|번|입니다|이에요|예요|이야|이다|임|${PW_KEYWORD})`;
const PW_VALUE = [
  // (B) 영문·숫자 섞인 4자 이상(글자와 숫자가 둘 다 있어야 한다. 숫자뿐인 것은 (A)·(C)가 맡는다)
  String.raw`(?=[a-z0-9]*[a-z])(?=[a-z0-9]*\d)[a-z0-9]{4,}(?![a-z0-9])`,
  // (A) 숫자·*·# 3자 이상
  String.raw`[\d*#]{3,}(?![\d원년월일시분개명%동호층])`,
  // (C) 띄어 쓴 숫자 3자리 이상
  String.raw`(?=\d[ -]?\d[ -]?\d)\d+(?:[ -]\d+)*(?![\d원년월일시분개명%동호층])`,
].join("|");
const PASSWORD_RULE = {
  kind: "password" as const,
  re: new RegExp(String.raw`(?<=(?:${PW_KEYWORD})${PW_GAP}{0,12})(?:${PW_VALUE})`, "gi"),
  mark: "[비번]",
};
/**
 * 값이 키워드보다 앞에 오는 꼴(v3.3 배포 후 발견: 모델이 `"1234*" 비번까지 알려 주는`처럼 쓴다).
 * 값 앞은 숫자·영문이 아니어야 하고, 값과 키워드 사이에는 따옴표·괄호·빈칸과 짧은 조사(라는·이라는·란·가·이·는·은·도·로·으로)만 온다
 */
const PW_GAP_BEFORE = String.raw`(?:[\s"'“”‘’「」『』()\[\]]|라는|이라는|이란|란|으로|로|가|이|는|은|도)`;
const PW_VALUE_BEFORE = [
  String.raw`(?=[a-z0-9]*[a-z])(?=[a-z0-9]*\d)[a-z0-9]{4,}(?![a-z0-9])`,
  String.raw`[\d*#]{3,}(?![\d원년월일시분개명%동호층\-])`,
].join("|");
const PASSWORD_BEFORE_RULE = {
  kind: "password" as const,
  // 띄어 쓰거나 하이픈으로 나눈 숫자(C)는 계좌·전화와 헷갈려 앞 꼴에서는 받지 않는다
  re: new RegExp(String.raw`(?<![a-z0-9*#\-])(?:${PW_VALUE_BEFORE})(?=${PW_GAP_BEFORE}{0,6}(?:${PW_KEYWORD}))`, "gi"),
  mark: "[비번]",
};

/**
 * 낱말 없이 온 도어락 번호(v4.0.1, 2026-12-22 실측: 집들이 안내 "123456* 누르면 키패드가 …"가 그대로 리포트에 실렸다).
 * 숫자 4~10자리 바로 뒤에 *·#가 붙은 덩어리는 비밀번호로 본다. 앞에 *·#가 더 있어도 같이 가린다.
 * 바로 뒤에 숫자가 오면 곱셈("1000*3")이라 두고, "#2026"처럼 앞에만 붙은 것(해시태그)도 둔다
 */
const DOOR_CODE_RULE = {
  kind: "password" as const,
  re: /(?<![a-z0-9*#.,\-])[*#]?\d{4,10}[*#]+(?!\d)/gi,
  mark: "[비번]",
};

/**
 * 앞의 규칙이 먼저 가린다: 링크 속 이메일·숫자, 주민번호 속 전화번호 모양을 먼저 처리하려는 순서다.
 * head가 있으면 찾은 것의 앞 head(hit)글자만 가리고(0이면 그대로 둔다), 남은 뒷부분부터 다시 찾는다
 */
const RULES: { kind: MaskKind; re: RegExp; mark: string | ((hit: string) => string); head?: (hit: string) => number }[] = [
  { kind: "url", re: /https?:\/\/[^\s<>"'＜＞]+|www\.[^\s<>"'＜＞]+/gi, mark: linkMark },
  { kind: "email", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, mark: "[가림:이메일]" },
  // 머리 없는 링크. 이메일은 바로 앞 규칙이 먼저 가린다
  {
    kind: "url",
    re: new RegExp(
      String.raw`(?<![\w@.\/-])(?:${host(BARE_TLD, 1)}${CC_SUFFIX}(?:${URL_PATH})?|${host(WORD_TLD, 2)}(?:${URL_PATH})?|${host(WORD_TLD, 1)}${URL_PATH})`,
      "gi",
    ),
    mark: linkMark,
  },
  // 생년월일 6자리 + 성별 자리(1~8) + 6자리
  {
    kind: "rrn",
    re: /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[- ]?[1-8]\d{6}(?!\d)/g,
    mark: "[가림:주민번호]",
  },
  // 휴대전화·지역번호·070, +82
  {
    kind: "phone",
    re: /(?<!\d)(?:\+82[- ]?|0)(?:1[016789]|2|[3-6][1-5]|70)[- .)]?\d{3,4}[- .]?\d{4}(?!\d)/g,
    mark: "[가림:전화]",
  },
  PASSWORD_RULE,
  PASSWORD_BEFORE_RULE,
  DOOR_CODE_RULE,
  // 하이픈·빈칸으로 나뉜 숫자 묶음이나 이어진 숫자 중 숫자가 10~16자리인 것(정산 메시지의 "110 123 456789", 카드 번호).
  // 마지막 묶음은 한 자리여도 된다(새마을금고 "9002-1234-5678-9", 3-4-4-2-1). 전화번호는 앞 규칙이 먼저 가린다.
  // 빈칸으로 나뉜 것은 세 자리 이상인 묶음이 하나는 있어야 한다. 연도로 시작하는 날짜·시각(DATE_TIME)은 둔다.
  // 뒤에 숫자가 더 붙어 16자리를 넘으면 계좌인 앞부분만 가린다(accountHead)
  {
    kind: "account",
    re: /(?<![\d-])\d{2,6}(?:-\d{2,8}){0,3}-\d{1,8}(?![\d-])|(?<![\d-])\d{2,6}(?: \d{2,8}){0,3} \d{1,8}(?![\d-])|(?<!\d)\d{10,16}(?!\d)/g,
    mark: "[가림:계좌]",
    head: accountHead,
  },
];

// 규칙마다 LINK_MARK 조각을 앞에 붙여 한 번에 찾는다: 조각이 먼저 잡히면 건너뛰어 다시 가리지 않는다.
// 앞뒤를 잘라 나눠 적용하는 방식은 lookbehind를 깨뜨리고, 사용자가 친 [링크:instagram.com/minji]의 경로도 놓친다
const SKIP = RULES.map((r) => ({ ...r, re: new RegExp(`(${LINK_MARK.source})|(?:${r.re.source})`, r.re.flags) }));
const SKIP_EXACT = new RegExp(`^${LINK_MARK.source}$`);

/** 가릴 개인정보가 남아 있다(모델 출력 재검사용. 이미 바꾼 [가림:…]·[링크:사이트] 표시는 다시 걸리지 않는다) */
export const hasPII = (text: string) => maskPII(text).text !== text;

/**
 * 비밀번호만 가린 글(v3.3). 이미 저장된 리포트를 화면에 그릴 때 쓴다: 다른 규칙은 통계 값·시각을 건드릴 수 있어 쓰지 않는다.
 * 서버·클라이언트 공용 순수 함수
 */
export const maskPasswords = (text: string): string => maskWith(text, SKIP.filter((r) => r.kind === "password")).text;

/** 개인정보를 가린 본문과 종류별 개수. 더 가릴 것이 없을 때까지 되풀이한다 */
export function maskPII(text: string): { text: string; counts: MaskCounts } {
  return maskWith(text, SKIP);
}

function maskWith(text: string, rules: typeof SKIP): { text: string; counts: MaskCounts } {
  const counts: MaskCounts = { phone: 0, email: 0, account: 0, rrn: 0, url: 0, password: 0 };
  let out = text;
  // 가릴 때마다 숫자·@·링크 머리가 줄어들어 반드시 끝난다
  for (let changed = true; changed; ) {
    changed = false;
    for (const { kind, re, mark, head } of rules) {
      let next = "";
      let last = 0;
      re.lastIndex = 0;
      for (let m = re.exec(out); m; m = re.exec(out)) {
        // 소문자가 아닌 조각([링크:YouTube.com])은 표시로 보지 않고 한 글자 뒤부터 다시 찾는다
        if (m[1] !== undefined) {
          if (!SKIP_EXACT.test(m[0])) re.lastIndex = m.index + 1;
          continue;
        }
        const len = head ? head(m[0]) : m[0].length;
        if (len === 0) continue;
        next += out.slice(last, m.index) + (typeof mark === "string" ? mark : mark(m[0].slice(0, len)));
        last = re.lastIndex = m.index + len;
        counts[kind]++;
        changed = true;
      }
      out = next + out.slice(last);
    }
  }
  return { text: out, counts };
}

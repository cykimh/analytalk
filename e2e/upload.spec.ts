import { expect, type Page, test } from "@playwright/test";
import { E2E_INVITE_CODE } from "@/lib/config";
import {
  androidChat,
  expectNoHorizontalScroll,
  fakeTurnstile,
  login,
  recapChat,
  recordOutgoing,
  textUpload,
  UNIQUE_SENTENCE,
  zipUpload,
} from "./helpers";

const next = (page: Page) => page.getByRole("button", { name: "다음", exact: true });

async function upload(page: Page, file: Parameters<ReturnType<Page["getByLabel"]>["setInputFiles"]>[0]) {
  await page.goto("/new");
  await page.getByLabel("대화 파일").setInputFiles(file);
}

/** 읽은 내용·이름 정리(한 화면, 기본 이름) → 방 종류·말투 → 보낼 내용 확인까지 */
async function toReview(page: Page) {
  await expect(page.getByRole("heading", { name: "이름 정리" })).toBeVisible();
  // v4.3: 결산 철 대화면 [다음] 자리가 [연말결산만 만들기]·[AI 리포트 만들기]다
  await page.getByRole("button", { name: /^(다음|AI 리포트 만들기)$/ }).click();
  await expect(page.getByRole("heading", { name: "방 종류와 말투" })).toBeVisible();
  await next(page).click();
  await expect(page.getByRole("heading", { name: "보낼 내용 확인" })).toBeVisible({ timeout: 15_000 });
}

/**
 * [리포트 만들기]가 보내는 페이로드를 가로채 돌려준다(서버에는 닿지 않는다 — 503 으로 돌려 화면은 그 자리). 2026-12-01 에 화면의
 * "미리보기 20줄"을 뺐으므로, 보내는 내용(가림·이름·뺀 메시지)은 실제 요청 본문으로 본다
 */
async function sentPayload(page: Page): Promise<{ transcript: string; members: string[]; json: string }> {
  let body: Record<string, unknown> | null = null;
  await page.route("**/api/conversations", (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ status: 503, json: { error: { code: "test", message: "테스트" } } });
  });
  const told = page.getByRole("checkbox", { name: "방 사람들에게 말했어요" });
  if (await told.isVisible()) await told.check();
  await page.getByRole("button", { name: "리포트 만들기" }).click();
  await expect.poll(() => body).not.toBeNull();
  const b = body as unknown as Record<string, unknown>;
  return { transcript: String(b.transcript), members: b.members as string[], json: JSON.stringify(b) };
}

test.describe("업로드 흐름", () => {
  test.beforeEach(async ({ page }) => {
    await fakeTurnstile(page);
    await login(page);
  });

  test("android-ko를 올리면 읽은 내용과 이름 정리가 한 화면에 보이고, 고유 문장은 나간 요청 어디에도 없다", async ({ page }) => {
    const sent = recordOutgoing(page);
    await upload(page, textUpload("KakaoTalkChats.txt", androidChat()));
    // 2026-12-01 — 읽은 내용 요약과 이름 입력이 같은 화면
    await expect(page.getByRole("heading", { name: "읽은 내용 · 이름 정리" })).toBeVisible();
    await expect(page.getByLabel("민지의 표시 이름", { exact: true })).toBeVisible();
    await expect(page.getByText("메시지 11개")).toBeVisible();
    await expect(page.getByText("인식률 100%")).toBeVisible();
    await expect(page.getByText(/인식하지 못한 줄이 있어요/)).toHaveCount(0);

    await toReview(page);
    await expect(page.getByText(/미국 Anthropic으로 가요/)).toBeVisible();
    await expect(page.getByText("전체 기간에서 11개")).toBeVisible();
    // 위험 신호가 없으면 안내 줄도 없다
    await expect(page.getByText(/위험할 수 있는 메시지/)).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: "방 사람들에게 말했어요" })).toBeVisible();
    await expect(page.getByRole("button", { name: "리포트 만들기" })).toBeDisabled();
    // 미리보기는 없다(2026-12-01)
    await expect(page.getByText("미리보기 20줄")).toHaveCount(0);

    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((s) => s.includes(UNIQUE_SENTENCE))).toEqual([]);
    expect(sent.filter((s) => s.includes(encodeURIComponent(UNIQUE_SENTENCE)))).toEqual([]);
  });

  test("대화가 5년보다 길면 묻지 않고 최근 5년(60개월)만 읽고, 기간 줄에 뺀 메시지 수를 알린다", async ({ page }) => {
    // 2020-11-01 ~ 2026-11-30, 하루에 한 줄(민지·철수 번갈아). 최근 60개월은 2021-11-30부터
    const rows: string[] = [];
    let before = 0;
    let days = 0;
    for (let d = new Date(Date.UTC(2020, 10, 1)); d <= new Date(Date.UTC(2026, 10, 30)); d = new Date(d.getTime() + 86_400_000)) {
      if (d < new Date(Date.UTC(2021, 10, 30))) before++;
      rows.push(`${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 오후 3:10, ${days % 2 ? "철수" : "민지"} : ${days}번째 이야기`);
      days++;
    }
    const text = ["테스트방 님과 카카오톡 대화", "저장한 날짜 : 2026년 12월 1일 오전 11:29", "", ...rows, ""].join("\n");
    await upload(page, textUpload("KakaoTalkChats.txt", text));
    await toReview(page);

    // 고르는 화면은 없다
    await expect(page.getByRole("group", { name: "분석 기간" })).toHaveCount(0);
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(page.getByText("2021-11-30 ~ 2026-11-30")).toBeVisible();
    await expect(page.getByText(`${(days - before).toLocaleString("en-US")}개`, { exact: true })).toBeVisible();
    await expect(page.getByText(`최근 5년(그 앞 ${before.toLocaleString("en-US")}개 메시지는 빼요)`)).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("최근 5년에 두 사람이 안 남으면 전체 기간으로 만들고 안내 한 줄을 보인다(리뷰 M7)", async ({ page }) => {
    // 2020-11 ~ 2021-03은 민지·철수, 그 뒤 2026-11까지는 민지 혼자
    const rows: string[] = [];
    for (let d = new Date(Date.UTC(2020, 10, 1)), n = 0; d <= new Date(Date.UTC(2026, 10, 30)); d = new Date(d.getTime() + 7 * 86_400_000), n++) {
      const who = d < new Date(Date.UTC(2021, 3, 1)) && n % 2 ? "철수" : "민지";
      rows.push(`${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 오후 3:10, ${who} : ${n}번째 이야기`);
    }
    const text = ["테스트방 님과 카카오톡 대화", "저장한 날짜 : 2026년 12월 1일 오전 11:29", "", ...rows, ""].join("\n");
    await upload(page, textUpload("KakaoTalkChats.txt", text));
    await toReview(page);
    const line = page.getByText("최근 5년에는 두 사람 이상 말하지 않아서 대화 전체로 만들어요.");
    await expect(line).toBeVisible();
    expect(await line.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    await expect(page.getByText(/최근 5년\(그 앞/)).toHaveCount(0);
    await expect(page.getByText("2020-11-01 ~ 2026-11-29")).toBeVisible();
  });

  test("대화가 5년 이하면 전체를 읽고 기간 안내 줄이 없다", async ({ page }) => {
    await upload(page, textUpload("KakaoTalkChats.txt", androidChat()));
    await toReview(page);
    await expect(page.getByText(/최근 5년\(/)).toHaveCount(0);
    await expect(page.getByText(/두 사람 이상 말하지 않아서/)).toHaveCount(0);
    await expect(page.getByText("전체 기간에서 11개")).toBeVisible();
  });

  test("인식률이 98%보다 낮으면 경고한다", async ({ page }) => {
    await upload(page, textUpload("KakaoTalkChats.txt", androidChat({ badLines: 1 })));
    await expect(page.getByText(/인식하지 못한 줄이 있어요/)).toBeVisible();
    await expect(page.getByText(/^인식률 9\d%$/)).toBeVisible();
  });

  test("이름 정리에서 같은 이름·빈 이름·금지 문자면 [다음]을 막고 이유를 보여 준다", async ({ page }) => {
    await upload(page, textUpload("KakaoTalkChats.txt", androidChat()));
    await expect(page.getByRole("heading", { name: "이름 정리" })).toBeVisible();
    const minji = page.getByLabel("민지의 표시 이름", { exact: true });
    const cheolsu = page.getByLabel("철수의 표시 이름", { exact: true });
    await expect(next(page)).toBeEnabled();

    await cheolsu.fill(await minji.inputValue());
    await expect(next(page)).toBeDisabled();
    await expect(page.getByText(/두 사람에게 같은 이름/)).toBeVisible();

    await cheolsu.fill("");
    await expect(next(page)).toBeDisabled();
    await expect(page.getByText(/비어 있는 이름/)).toBeVisible();

    await cheolsu.fill("a|b");
    await expect(next(page)).toBeDisabled();
    await expect(page.getByText(/쓸 수 없는 글자/)).toBeVisible();

    await cheolsu.fill("점심왕");
    await expect(next(page)).toBeEnabled();

    // 같은 이름이어도 [같은 사람]으로 합치면 통과한다
    await cheolsu.fill(await minji.inputValue());
    await expect(next(page)).toBeDisabled();
    await page.getByLabel("철수을(를) 합칠 사람").selectOption("민지");
    await expect(page.getByText("같은 사람: 민지")).toBeVisible();
    await expect(next(page)).toBeEnabled();
  });

  test("본문은 그대로 보내고 링크는 사이트 이름만 남긴다", async ({ page }) => {
    await upload(page, textUpload("KakaoTalkChats.txt", androidChat({ bodies: ["https://www.youtube.com/watch?v=abc 봐", "민지수 왔어"] })));
    await toReview(page);
    const p = await sentPayload(page);
    expect(p.transcript).toContain("[링크:youtube.com]");
    expect(p.json).not.toContain("watch?v=abc");
    // 본문 속 이름은 바꾸지 않는다
    expect(p.transcript).toContain("민지수 왔어");
    expect(p.members).toContain("민지");
  });

  test("업로더 본인을 고르지 않고, 봇·알 수 없음은 이름 목록과 보낼 내용 어디에도 없다. 기본 이름은 성을 뺀 이름", async ({ page }) => {
    const sent = recordOutgoing(page);
    const extra = [
      "2024년 3월 15일 오전 9:10, (알 수 없음) : 탈퇴한 사람 말 3c9e",
      "2024년 3월 15일 오전 9:11, 오픈채팅봇 : 봇 공지 3c9e",
      "2024년 3월 15일 오전 9:12, 김수아 : 성 빼기 확인",
    ];
    await upload(page, textUpload("KakaoTalkChats.txt", `${androidChat().trimEnd()}\n${extra.join("\n")}\n`));
    await expect(page.getByRole("heading", { name: "이름 정리" })).toBeVisible();
    await expect(page.getByText("(나)")).toHaveCount(0);
    await expect(page.getByLabel("김수아의 표시 이름", { exact: true })).toHaveValue("수아");
    await expect(page.getByLabel("(알 수 없음)의 표시 이름", { exact: true })).toHaveCount(0);
    await expect(page.getByLabel("오픈채팅봇의 표시 이름", { exact: true })).toHaveCount(0);
    await next(page).click();
    await next(page).click();
    await expect(page.getByRole("heading", { name: "보낼 내용 확인" })).toBeVisible({ timeout: 15_000 });
    const p = await sentPayload(page);
    expect(p.members).toContain("수아");
    expect(p.transcript).toContain("성 빼기 확인");
    expect(p.json).not.toContain("3c9e");
    expect(p.json).not.toContain("오픈채팅봇");
    expect(sent.filter((s) => s.includes("3c9e"))).toEqual([]);
  });

  test("위험 신호 메시지는 빼고 보낸다고 알리고, 만들기는 막지 않는다", async ({ page }) => {
    await upload(page, textUpload("KakaoTalkChats.txt", androidChat({ bodies: ["어제 자해 했어", "괜찮아 이제"] })));
    await toReview(page);
    await expect(page.getByText("위험할 수 있는 메시지 1개는 빼고 보내요")).toBeVisible();
    await expect(page.getByText(/109\(자살예방상담전화\)/)).toHaveCount(0);
    await page.getByRole("checkbox", { name: "방 사람들에게 말했어요" }).check();
    await expect(page.getByRole("button", { name: "리포트 만들기" })).toBeEnabled();
    const p = await sentPayload(page);
    expect(p.json).not.toContain("자해");
    expect(p.transcript).toContain("괜찮아 이제");
  });

  test("v3.10 방 종류·말투 단계: 개인톡·단톡 둘(직장·팀 없음), 말투 7단계(v3.13 주책)가 한 줄씩 애정 → 쌍욕, 기본 잔소리, 설명 대신 샘플 링크", async ({ page }) => {
    await upload(page, textUpload("KakaoTalkChats.txt", androidChat()));
    await next(page).click();
    await expect(page.getByRole("heading", { name: "방 종류와 말투" })).toBeVisible();
    const kinds = page.getByRole("group", { name: "방 종류" }).getByRole("radio");
    expect(await kinds.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(["pair", "group"]);
    await expect(page.getByRole("radio", { name: "개인톡" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /직장·팀/ })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /1:1/ })).toHaveCount(0);
    // 선택지 아래 설명은 없다(2026-12-01 이름만)
    await expect(page.getByText(/연애·썸 컨셉/)).toHaveCount(0);
    await expect(page.getByText(/행동을 꼬집는 잔소리/)).toHaveCount(0);
    const sample = page.getByRole("link", { name: /샘플 리포트 보기/ });
    await expect(sample).toHaveAttribute("href", "/demo");
    await expect(sample).toHaveAttribute("target", "_blank");
    const ladder = page.getByRole("group", { name: "말투" });
    const steps = ladder.getByRole("radio");
    await expect(steps).toHaveCount(7);
    expect(await steps.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(["love", "warm", "show", "nosy", "fact", "spicy", "roast"]);
    // 줄 = 이모지 + 단계 이름 · 짧은 인물(이모지는 읽지 않는다). 맛 이름(순한맛·보통맛)과 '맵기'는 없다
    const names = ["애정 · 팬클럽 회장", "위로 · 담임 선생님", "중계 · 예능 MC", "주책 · 옆집 아줌마", "잔소리 · 오랜 친구", "매운맛 · 팩폭하는 친구", "쌍욕 · 감독"];
    for (const name of names) await expect(ladder.getByRole("radio", { name, exact: true })).toBeVisible();
    await expect(ladder).toContainText("💕애정 · 팬클럽 회장");
    await expect(ladder).toContainText("🫢주책 · 옆집 아줌마");
    await expect(ladder).toContainText("🌶️매운맛 · 팩폭하는 친구");
    await expect(ladder.getByRole("radio", { name: "잔소리 · 오랜 친구" })).toBeChecked();
    for (const gone of ["순한맛", "보통맛", "맵기"]) await expect(page.getByText(gone)).toHaveCount(0);
    // 다큐·탐정은 고르기 화면에서 빠졌다(서버는 계속 받는다)
    for (const gone of ["자연 다큐 내레이터", "탐정 사건 보고서", "상담 선생님", "생활기록부"]) await expect(page.getByRole("radio", { name: new RegExp(gone) })).toHaveCount(0);
    // 한 열: 일곱 줄의 왼쪽 끝이 같고 위에서 아래로 내려간다
    const boxes = await steps.evaluateAll((els) => els.map((e) => e.closest("label")!.getBoundingClientRect()).map((r) => ({ x: Math.round(r.left), y: r.top })));
    expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].y).toBeGreaterThan(boxes[i - 1].y);
    await ladder.getByRole("radio", { name: "애정 · 팬클럽 회장" }).check();
    await expect(ladder.getByRole("radio", { name: "애정 · 팬클럽 회장" })).toBeChecked();
    // v3.12: 개인톡을 고르면 애정 줄의 인물이 연애 상담사로 바뀐다(고른 말투는 그대로). 다른 줄은 그대로다
    await page.getByRole("radio", { name: "개인톡" }).check();
    await expect(ladder.getByRole("radio", { name: "애정 · 연애 상담사", exact: true })).toBeChecked();
    await expect(ladder.getByRole("radio", { name: "애정 · 팬클럽 회장" })).toHaveCount(0);
    await expect(ladder.getByRole("radio", { name: "잔소리 · 오랜 친구", exact: true })).toBeVisible();
    await next(page).click();
    await expect(page.getByRole("heading", { name: "보낼 내용 확인" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("방", { exact: true }).locator("..")).toContainText("애정 · 연애 상담사");
  });

  test("v4.0 결산 철 대화면 [2026년만 · 연말결산]을 고를 수 있고(기본은 전체), 고르면 그해 대화만 보낸다", async ({ page }) => {
    await upload(page, textUpload("KakaoTalkChats.txt", recapChat()));
    // v4.3: 결산 철이면 [다음] 자리에서 무엇을 만들지 고른다
    await page.getByRole("button", { name: "AI 리포트 만들기" }).click();
    const range = page.getByRole("group", { name: "분석 기간" });
    await expect(range.getByRole("radio", { name: "전체 · 최근 5년까지" })).toBeChecked();
    await range.getByRole("radio", { name: "2026년만 · 연말결산" }).check();
    await next(page).click();
    await expect(page.getByRole("heading", { name: "보낼 내용 확인" })).toBeVisible({ timeout: 15_000 });
    const period = page.getByText("기간", { exact: true }).locator("..");
    await expect(period).toContainText("2026-02-03 ~ 2026-12-20");
    await expect(period).toContainText("2026년 연말결산(다른 해 66개 메시지는 빼요)");
    const p = await sentPayload(page);
    const sent = JSON.parse(p.json) as { recapYear?: number; chatStart?: string; msgTotal: number };
    expect([sent.recapYear, sent.chatStart, sent.msgTotal]).toEqual([2026, "2024-12-30", 113]);
    expect(p.transcript).not.toMatch(/# 202[45]-/);
  });

  test("v4.0 결산 철이 아닌 대화에는 분석 기간 칸이 없고 페이로드에 recapYear도 없다", async ({ page }) => {
    await upload(page, textUpload("KakaoTalkChats.txt", androidChat()));
    await next(page).click();
    await expect(page.getByRole("heading", { name: "방 종류와 말투" })).toBeVisible();
    await expect(page.getByRole("group", { name: "분석 기간" })).toHaveCount(0);
    await next(page).click();
    await expect(page.getByRole("heading", { name: "보낼 내용 확인" })).toBeVisible({ timeout: 15_000 });
    expect((await sentPayload(page)).json).not.toContain("recapYear");
  });

  test.describe("카카오톡 인앱 브라우저", () => {
    test.use({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.5",
    });

    test("외부 브라우저로 열라는 배너를 보여 준다", async ({ page }) => {
      await page.goto("/new");
      const open = page.getByRole("link", { name: "외부 브라우저로 열기" });
      await expect(open).toBeVisible();
      await expect(open).toHaveAttribute("href", `kakaotalk://web/openExternal?url=${encodeURIComponent(page.url())}`);
    });
  });

  test("v3.6 [← 처음 화면]은 파일 고르기 단계에만 있고 처음 화면으로 간다. 뒤 단계는 카드의 [← 이전]만", async ({ page }) => {
    await page.goto("/new");
    const home = page.getByRole("navigation").getByRole("link", { name: "← 처음 화면" });
    await expect(home).toBeVisible();
    await expect(page.getByRole("button", { name: "이전" })).toHaveCount(0);
    await upload(page, textUpload("KakaoTalkChats.txt", androidChat()));
    await expect(page.getByRole("heading", { name: "읽은 내용 · 이름 정리" })).toBeVisible();
    await expect(page.getByRole("button", { name: "이전" })).toBeVisible();
    await expect(page.getByRole("link", { name: "← 처음 화면" })).toHaveCount(0);
    await page.getByRole("button", { name: "이전" }).click();
    await expect(home).toBeVisible();
    // 링크와 아래 카드 사이 여백은 링크 터치 높이(44px) 안쪽 여백을 빼면 좁다
    const gap = await page.evaluate(() => {
      const nav = document.querySelector("main > nav")!.getBoundingClientRect();
      const card = document.querySelector("main > section")!.getBoundingClientRect();
      return card.top - nav.bottom;
    });
    expect(gap).toBeLessThanOrEqual(8);
    await home.click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("zip 업로드도 파싱된다", async ({ page }) => {
    const zip = await zipUpload("Kakaotalk_Chat_테스트방.zip", [
      ["Kakaotalk_Chat_테스트방/KakaoTalkChats.txt", androidChat()],
      ["Kakaotalk_Chat_테스트방/photo.jpg", "not an image"],
    ]);
    await upload(page, zip);
    await expect(page.getByText("메시지 11개")).toBeVisible();
  });

  test.describe("375px", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("단계마다 가로 스크롤이 없다", async ({ page }) => {
      await page.goto("/new");
      await expectNoHorizontalScroll(page);
      await page.getByLabel("대화 파일").setInputFiles(textUpload("KakaoTalkChats.txt", androidChat({ bodies: ["민지수 왔어"] })));
      await expect(page.getByText("메시지 12개")).toBeVisible();
      await expect(page.getByRole("heading", { name: "이름 정리" })).toBeVisible();
      await expectNoHorizontalScroll(page);
      await next(page).click();
      await expect(page.getByRole("heading", { name: "방 종류와 말투" })).toBeVisible();
      await expectNoHorizontalScroll(page);
      await next(page).click();
      await expect(page.getByRole("heading", { name: "보낼 내용 확인" })).toBeVisible({ timeout: 15_000 });
      await expectNoHorizontalScroll(page);
    });
  });
});

test("v3.9 처음 화면: 큰 후원 카드 대신 작은 [☕ 후원하기], PC(마우스)는 펼치면 QR 카드", async ({ page }) => {
  await page.goto("/");
  const tip = page.getByRole("region", { name: /2천 원만 후원해 주세요/ });
  await expect(tip).toBeHidden();
  await expect(page.getByRole("link", { name: "후원하기" })).toBeHidden();
  await page.locator("summary", { hasText: "후원하기" }).click();
  await expect(tip).toContainText("리포트 한 편을 만들 때마다 AI 비용이 1~3달러씩 나가요.");
  await expect(tip.getByRole("img", { name: "카카오페이 송금 QR 코드" })).toBeVisible();
  await expect(tip.getByRole("link", { name: "카카오페이로 2천 원 보내기" })).toBeHidden();
  for (const gone of ["커피", "감사하겠습니다", "서버가 덜 울어요"]) await expect(tip).not.toContainText(gone);
});

test.describe("v3.9 휴대폰(손가락) 처음 화면", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

  test("[☕ 후원하기]는 누르면 바로 카카오페이 송금 링크(새 창), 펼치는 카드는 없다", async ({ page }) => {
    await page.goto("/");
    const link = page.getByRole("link", { name: "후원하기" });
    await expect(link).toHaveAttribute("href", "https://pay.example.test/analytalk");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(page.locator("summary", { hasText: "후원하기" })).toBeHidden();
    await expect(page.getByRole("region", { name: /2천 원만 후원해 주세요/ })).toBeHidden();
  });
});

test.describe("초대 코드", () => {
  test.beforeEach(async ({ page }) => {
    await fakeTurnstile(page);
  });

  test("쿠키가 없으면 코드를 받고, 맞으면 [대화 올리기]로 간다", async ({ page }) => {
    await page.goto("/");
    const submit = page.getByRole("button", { name: "들어가기" });
    await page.getByLabel("초대 코드").fill("WRONGCODE1");
    await page.getByRole("button", { name: "가짜 확인" }).click();
    await submit.click();
    await expect(page.getByText("코드가 맞지 않아요")).toBeVisible();

    // 토큰은 한 번만 쓸 수 있어 실패하면 다시 확인해야 보낼 수 있다
    await page.getByLabel("초대 코드").fill(E2E_INVITE_CODE.toLowerCase());
    await expect(submit).toBeDisabled();
    await page.getByRole("button", { name: "가짜 확인" }).click();
    await submit.click();
    await expect(page).toHaveURL(/\/new$/);
    await expect(page.getByLabel("대화 파일")).toBeAttached();

    await page.goto("/");
    await expect(page.getByRole("link", { name: "대화 올리기" })).toBeVisible();
  });

  test("v3.6 초대 링크(/#code=…)로 오면 코드 칸이 채워지고 주소창의 조각은 지워진다. [들어가기]로 들어간다", async ({ page }) => {
    await page.goto(`/#code=${E2E_INVITE_CODE}`);
    await expect(page.getByLabel("초대 코드")).toHaveValue(E2E_INVITE_CODE);
    await expect.poll(() => new URL(page.url()).hash).toBe("");
    // 처음 화면을 연 채로 링크를 다시 열면(조각만 바뀜) 그 코드로 다시 채운다
    await page.getByLabel("초대 코드").fill("");
    await page.goto(`/#code=${E2E_INVITE_CODE}`);
    await expect(page.getByLabel("초대 코드")).toHaveValue(E2E_INVITE_CODE);
    await page.getByRole("button", { name: "가짜 확인" }).click();
    await page.getByRole("button", { name: "들어가기" }).click();
    await expect(page).toHaveURL(/\/new$/);
  });

  test("쿠키 없이 /new에 오면 /로 돌려보낸다", async ({ page }) => {
    await page.goto("/new");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByLabel("초대 코드")).toBeVisible();
  });
});

// v3.19 안드로이드 공유 받기(Web Share Target): 카톡 '텍스트만 보내기' → 공유 목록의 analytalk → POST /share-target.
// 서비스 워커(public/sw.js)가 브라우저 안에서 받아 /new로 넘기고, 서버에는 닿지 않는다. 서비스 워커는 안드로이드에서만 등록한다
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

/** 공유 시트가 하는 일: multipart POST로 /share-target에 파일을 보낸다(문서에 폼을 만들어 제출) */
async function shareFromKakao(page: Page, file: Parameters<Page["setInputFiles"]>[1]) {
  await page.evaluate(() => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/share-target";
    form.enctype = "multipart/form-data";
    const input = document.createElement("input");
    input.type = "file";
    input.name = "files";
    input.id = "kakao-share";
    form.append(input);
    document.body.append(form);
  });
  await page.setInputFiles("#kakao-share", file);
  await page.evaluate(() => document.querySelector<HTMLFormElement>("form[action='/share-target']")!.submit());
}

test.describe("v3.19 안드로이드 공유 받기", () => {
  test.use({ userAgent: ANDROID_UA });

  test.beforeEach(async ({ page }) => {
    await fakeTurnstile(page);
    await login(page);
  });

  test("카톡에서 공유한 파일을 서비스 워커가 브라우저 안에서 받아 /new에서 바로 읽고(서버에 닿지 않는다), 받아 둔 파일은 지운다", async ({ page, context }) => {
    let reachedServer = false;
    await context.route("**/share-target", (route) => {
      reachedServer = true;
      return route.abort();
    });
    await page.goto("/new");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await shareFromKakao(page, textUpload("KakaoTalkChats.txt", androidChat()));
    await expect(page.getByRole("heading", { name: "읽은 내용 · 이름 정리" })).toBeVisible();
    await expect(page.getByText("메시지 11개")).toBeVisible();
    // 주소의 ?shared는 지운다(새로 고침에 다시 뜨지 않게)
    await expect(page).toHaveURL(/\/new$/);
    expect(reachedServer).toBe(false);
    expect(await page.evaluate(() => caches.has("analytalk-share"))).toBe(false);
  });

  test("공유한 zip(사진 포함)도 안의 txt만 읽는다", async ({ page }) => {
    await page.goto("/new");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await shareFromKakao(page, await zipUpload("KakaoTalk_Chat.zip", [["KakaoTalkChats.txt", androidChat()], ["photo/IMG_0001.jpg", "not really a jpeg"]]));
    await expect(page.getByRole("heading", { name: "읽은 내용 · 이름 정리" })).toBeVisible();
    await expect(page.getByText("메시지 11개")).toBeVisible();
  });

  test("내보내기 안내는 안드로이드 탭부터: '모든 메시지 내부저장소에 저장' → zip, 홈 화면에 추가하고 공유로 보내는 길", async ({ page }) => {
    await page.goto("/new");
    await expect(page.getByRole("button", { name: "Android" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("'대화 내용 내보내기' → '모든 메시지 내부저장소에 저장'")).toBeVisible();
    await expect(page.getByRole("heading", { name: "더 빠르게: 홈 화면에 추가하고 공유로 보내기" })).toBeVisible();
  });
});

test.describe("v3.19 공유 받기(서비스 워커 없음)", () => {
  test.beforeEach(async ({ page }) => {
    await fakeTurnstile(page);
    await login(page);
  });

  test("서비스 워커 없이 서버로 온 공유는 본문을 읽지 않고 /new?shared=missing으로 돌려보내고, 화면은 직접 고르라고 한다", async ({ page }) => {
    const res = await page.request.post("/share-target", {
      multipart: { files: { name: "KakaoTalkChats.txt", mimeType: "text/plain", buffer: Buffer.from(androidChat()) } },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(303);
    expect(new URL(res.headers().location).pathname + new URL(res.headers().location).search).toBe("/new?shared=missing");
    await page.goto("/new?shared=missing");
    await expect(page.getByRole("alert").filter({ hasText: "공유한 파일을 이 브라우저가 받지 못했어요" })).toBeVisible();
    await expect(page).toHaveURL(/\/new$/);
  });

  test("데스크톱·아이폰에는 서비스 워커를 등록하지 않고, 아이폰은 iPhone 안내부터 보인다(공유로 보내는 길 없음)", async ({ page, browser }) => {
    await page.goto("/new");
    // 안내 탭이 기기에 맞춰 바뀌었으면(그린 뒤의 effect가 돌았으면) 등록 effect도 돌았다
    await expect(page.getByRole("button", { name: "Windows" })).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(0);

    const context = await browser.newContext({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
    const phone = await context.newPage();
    await login(phone);
    await phone.goto("/new");
    await expect(phone.getByRole("button", { name: "iPhone" })).toHaveAttribute("aria-pressed", "true");
    await expect(phone.getByRole("heading", { name: /홈 화면에 추가하고 공유로/ })).toHaveCount(0);
    await context.close();
  });

  test("매니페스트: 공유 대상(POST /share-target, 파일 txt·csv·zip)과 아이콘 PNG, 서비스 워커는 캐시하지 않는다", async ({ request, page }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(href).toBeTruthy();
    const manifest = await (await request.get(href!)).json();
    expect(manifest.share_target).toMatchObject({ action: "/share-target", method: "POST", enctype: "multipart/form-data" });
    expect(manifest.share_target.params.files[0].accept).toEqual(expect.arrayContaining([".txt", ".csv", ".zip"]));
    for (const icon of manifest.icons as { src: string }[]) {
      const res = await request.get(icon.src);
      expect(res.status(), icon.src).toBe(200);
      expect(res.headers()["content-type"]).toBe("image/png");
    }
    const sw = await request.get("/sw.js");
    expect(sw.status()).toBe(200);
    expect(sw.headers()["cache-control"]).toContain("no-store");
  });
});

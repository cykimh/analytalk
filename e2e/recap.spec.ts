import { expect, type Page, test } from "@playwright/test";
import { androidChat, excludeMember, expectNoHorizontalScroll, login, recapChat, recordOutgoing, textUpload, UNIQUE_SENTENCE } from "./helpers";

// v4.0 연말결산(/demo/recap, 공유 링크의 /recap)과 초대 없이 통계 체험(/try). 내용이 든 공유 결산은 lib/recap/build.test와 데모가 같은 화면을 본다

const next = (page: Page) => page.getByRole("button", { name: "다음", exact: true });
const card = (page: Page, name: string) => page.getByRole("region", { name });

async function tryChat(page: Page, text: string) {
  await page.goto("/try");
  await page.getByLabel("대화 파일").setInputFiles(textUpload("KakaoTalkChats.txt", text));
  await expect(page.getByRole("heading", { name: "읽은 내용 · 이름 정리" })).toBeVisible();
}

test.describe("데모 결산", () => {
  test("데모 리포트에서 [결산 보기]로 열고, 카드 값이 서로 맞고, 서버 API를 부르지 않는다", async ({ page }) => {
    const sent = recordOutgoing(page);
    await page.goto("/demo");
    await page.getByRole("complementary", { name: "연말결산" }).getByRole("link", { name: "결산 보기" }).click();
    await expect(page).toHaveURL(/\/demo\/recap$/);
    await expect(page.getByRole("heading", { level: 1, name: "2025 우리 방 결산" })).toBeVisible();
    await expect(card(page, "올해의 수다왕").getByRole("listitem")).toHaveCount(5);
    await expect(card(page, "이달의 수다왕").getByRole("listitem")).toHaveCount(6);
    await expect(page.getByRole("region", { name: "2025 우리 방 결산 한 장 요약" }).getByRole("definition")).toHaveCount(6);
    await expect(page.locator(".tape")).toHaveCount(1);
    expect(sent.filter((u) => /\/api\//.test(u))).toEqual([]);
  });

  test("미리보기: 제목·숫자만 있고 이름이 없다. 그림은 1200x630 PNG", async ({ request }) => {
    const html = await (await request.get("/demo/recap")).text();
    const meta = (key: string) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1];
    expect(meta("og:title")).toBe("데모 · 2025 우리 방 결산");
    expect(meta("og:description")).toMatch(/^메시지 [\d,]+개 · 대화한 날 \d+일 · 최장 연속 \d+일$/);
    expect(meta("og:image")).toMatch(/\/demo\/recap\/opengraph-image/);
    expect(meta("robots")).toContain("noindex");
    const res = await request.get("/demo/recap/opengraph-image");
    expect(res.status()).toBe(200);
    const png = await res.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });

  test("[한 장 요약 이미지]를 누르면 PNG를 내려받는다(PC)", async ({ page }) => {
    await page.goto("/demo/recap");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "한 장 요약 이미지" }).click();
    expect((await download).suggestedFilename()).toBe("analytalk-한 장 요약.png");
    await expect(page.getByRole("status")).toHaveText("한 장 요약 카드를 저장했어요.");
  });

  test("모르는 토큰의 결산과 그 미리보기 그림은 404", async ({ page, request }) => {
    const res = await page.goto("/s/AAAAAAAAAAAAAAAAAAAAAA/recap");
    expect(res!.status()).toBe(404);
    expect(res!.headers()["x-robots-tag"]).toBe("noindex");
    expect((await request.get("/s/AAAAAAAAAAAAAAAAAAAAAA/recap/opengraph-image")).status()).toBe(404);
  });
});

test.describe("초대 없이 통계 체험", () => {
  test("처음 화면 [코드 없이 통계 보기] → 파일 → 이름 → 올해 결산과 전체 통계. 대화는 어디로도 나가지 않는다", async ({ page }) => {
    const sent = recordOutgoing(page);
    await page.goto("/");
    await page.getByRole("link", { name: "코드 없이 통계 보기" }).click();
    await expect(page).toHaveURL(/\/try$/);
    await page.getByLabel("대화 파일").setInputFiles(textUpload("KakaoTalkChats.txt", recapChat()));
    await next(page).click();

    await expect(page.getByRole("heading", { level: 1, name: "2026 우리 방 결산" })).toBeVisible();
    await expect(card(page, "가장 뜨거웠던 날")).toContainText("7월 19일 일요일");
    await expect(card(page, "가장 뜨거웠던 날")).toContainText("55개");
    await expect(card(page, "월별 수다")).toContainText("7월이 가장 시끄러웠다");
    await expect(card(page, "올해의 수다왕").getByRole("listitem").first()).toContainText("민지");
    await expect(card(page, "최장 연속")).toContainText("2일 연속");
    // 작년 1월 1일 앞 기록이 있어 견준다: 56 → 113
    await expect(card(page, "작년과 비교")).toContainText("102% 늘었다");
    await expect(page.getByRole("heading", { level: 2, name: "전체 기간 통계" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "AI 리포트 안내" }).getByRole("link", { name: "초대 코드 넣기" })).toHaveAttribute("href", "/");

    expect(sent.filter((s) => /\/api\//.test(s))).toEqual([]);
    // 단계가 바뀌면 결과 제목으로 포커스가 온다
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    expect(sent.filter((s) => s.includes(UNIQUE_SENTENCE) || s.includes("말 1"))).toEqual([]);
  });

  test("결산 철이 아닌 대화는 통계만 보이고, 뺀 사람은 화면 어디에도 없다", async ({ page }) => {
    await tryChat(page, androidChat());
    await excludeMember(page, "영희");
    await next(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "숫자로 본 우리 방" })).toBeVisible();
    await expect(page.getByRole("button", { name: /한 장 요약/ })).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("영희");
    await page.getByRole("button", { name: "← 다른 대화 올리기" }).click();
    await expect(page.getByRole("heading", { name: "우리 방 통계 보기" })).toBeVisible();
  });

  test("카톡 파일이 아니면 까닭을 알리고, 초대 코드가 있으면 [AI 리포트 만들기]로 잇는다", async ({ page }) => {
    await login(page);
    await page.goto("/try");
    await page.getByLabel("대화 파일").setInputFiles(textUpload("memo.txt", "장보기 목록\n우유\n계란"));
    await expect(page.getByRole("alert").filter({ hasText: "내보내기 파일이 아닌 것 같아요" })).toBeVisible();
    await page.getByLabel("대화 파일").setInputFiles(textUpload("KakaoTalkChats.txt", recapChat()));
    await next(page).click();
    await expect(page.getByRole("link", { name: "AI 리포트 만들기" })).toHaveAttribute("href", "/new");
  });

  test("공유로 왔는데 받은 파일이 없으면 초대 없이도 /try에서 까닭을 알린다", async ({ page }) => {
    await page.goto("/new?shared=missing");
    await expect(page).toHaveURL(/\/try$/);
    await expect(page.getByText("공유한 파일을 이 브라우저가 받지 못했어요.", { exact: false })).toBeVisible();
  });
});

test.describe("375px", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("데모 결산과 체험 결과에 가로 스크롤·잘림이 없다", async ({ page }) => {
    await page.goto("/demo/recap");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await tryChat(page, recapChat());
    await expectNoHorizontalScroll(page);
    await next(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "2026 우리 방 결산" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});

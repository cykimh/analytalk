import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { androidChat, excludeMember, expectNoHorizontalScroll, login, recapChat, recordOutgoing, textUpload, UNIQUE_SENTENCE } from "./helpers";

// v4.1 넘겨 보는 결산(RecapDeck)이 먼저 화면을 덮고, [카드로 보기]를 누르면 v4.0 카드 줄(RecapView)이 나온다.
// v4.0 연말결산(/demo/recap, 공유 링크의 /recap)과 초대 없이 통계 체험(/try). 내용이 든 공유 결산은 lib/recap/build.test와 데모가 같은 화면을 본다

const next = (page: Page) => page.getByRole("button", { name: "다음", exact: true });
const card = (page: Page, name: string) => page.getByRole("region", { name });
/** 넘겨 보는 결산과 지금 장면 번호 */
const deck = (page: Page, title = "2025 우리 방 결산") => page.getByRole("region", { name: title, exact: true });
const progress = (page: Page) => page.getByRole("progressbar", { name: "장면" });
const scene = (page: Page, key: string) => page.locator(`[data-scene="${key}"]`);
const toCards = async (page: Page) => {
  await page.getByRole("button", { name: "카드로 보기 ✕" }).click();
  await expect(progress(page)).toHaveCount(0);
};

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
    await expect(deck(page)).toBeVisible();
    await toCards(page);
    await expect(page.getByRole("heading", { level: 1, name: "2025 우리 방 결산" })).toBeFocused();
    await expect(card(page, "올해의 수다왕").getByRole("listitem")).toHaveCount(5);
    await expect(card(page, "이달의 수다왕").getByRole("listitem")).toHaveCount(6);
    // v4.2 재미 순위: 넘겨 보는 결산에서 줄인 것까지 카드에 다 있다
    await expect(card(page, "올해의 베스트 커플")).toContainText("민지 ♥ 영희");
    await expect(card(page, "올해의 베스트 커플").getByRole("listitem")).toHaveCount(6);
    await expect(card(page, "사랑의 작대기").getByRole("listitem")).toHaveCount(5);
    await expect(card(page, "최장 티키타카")).toContainText("31번 연속");
    // v4.4 방 유형·떡상과 잠수·사람 가리는 칼답
    await expect(card(page, "떡상과 잠수")).toContainText("지훈");
    await expect(card(page, "떡상과 잠수").getByRole("listitem")).toHaveCount(5);
    await expect(card(page, "사람 가리는 칼답")).toContainText("철수");
    await expect(card(page, "우리 방 유형")).toContainText("새벽 개근형 수다방");
    await expect(card(page, "웃음 타율").getByRole("listitem")).toHaveCount(5);
    await expect(card(page, "말 영수증").getByRole("listitem")).toHaveCount(8);
    await expect(card(page, "이색 시상식")).toContainText("갑분싸상");
    // v4.5 AI가 쓴 카드 넷. 표지가 무엇을 AI가 썼는지 밝힌다
    await expect(page.getByText("숫자는 코드가 세고, 사건·한마디·상·예언은 AI가 썼어요")).toBeVisible();
    await expect(card(page, "올해의 사건 TOP 5").getByRole("listitem")).toHaveCount(5);
    await expect(card(page, "올해의 한마디")).toContainText("새벽 두 시에 라면 끓이는 사람 나야 나");
    await expect(card(page, "AI가 주는 상").getByRole("listitem")).toHaveCount(5);
    await expect(card(page, "2026년 예언").getByRole("definition")).toHaveCount(5);
    await expect(page.getByRole("region", { name: "2025 우리 방 결산 한 장 요약" }).getByRole("definition")).toHaveCount(7);
    await expect(page.locator(".tape")).toHaveCount(1);
    expect(sent.filter((u) => /\/api\//.test(u))).toEqual([]);
  });

  test("사람 가리는 칼답: 답장이 뜨면 '쓰는 중' 점 셋이 사라진다", async ({ page }) => {
    await page.goto("/demo/recap");
    await expect(deck(page)).toBeFocused();
    await scene(page, "pace").evaluate((el) => el.parentElement!.scrollTo({ top: (el as HTMLElement).offsetTop, behavior: "instant" }));
    const replies = scene(page, "pace").getByRole("list").first().getByRole("listitem");
    await expect(replies).toHaveCount(2);
    for (const k of [0, 1]) await expect(replies.nth(k).locator("span > i").first()).toBeHidden({ timeout: 8000 });
  });

  test("v4.5 AI 장면: 사건·한마디·상(모두에게)·예언이 나오고, 한마디가 뜨면 '쓰는 중' 점이 사라진다", async ({ page }) => {
    await page.goto("/demo/recap");
    await expect(deck(page)).toBeFocused();
    const show = (key: string) => scene(page, key).evaluate((el) => el.parentElement!.scrollTo({ top: (el as HTMLElement).offsetTop, behavior: "instant" }));
    await show("events");
    await expect(scene(page, "events")).toContainText("AI가 고른 올해의 사건 TOP 5");
    await expect(scene(page, "events").getByRole("listitem")).toHaveCount(4);
    await show("quote");
    await expect(scene(page, "quote").getByRole("blockquote")).toHaveCount(3);
    await expect(scene(page, "quote").locator("[aria-hidden]:has(> i)")).toBeHidden({ timeout: 8000 });
    await expect(scene(page, "prizes").getByRole("listitem")).toHaveCount(3);
    await expect(scene(page, "prizes2").getByRole("listitem")).toHaveCount(2);
    await expect(scene(page, "awards")).toHaveCount(0);
    await expect(scene(page, "prophecy")).toContainText("AI가 내다본 2026년");
  });

  test("넘겨 보기: 스물다섯 장면을 단추·방향키로 넘기고, 화면에 든 장면만 켜진다. Esc로 닫고 다시 재생한다", async ({ page }) => {
    const sent = recordOutgoing(page);
    await page.goto("/demo/recap");
    await expect(deck(page)).toBeFocused();
    await expect(deck(page).getByRole("heading", { level: 1 })).toHaveText(/^2025 우리 방 결산/);
    await expect(progress(page)).toHaveAttribute("aria-valuemax", "25");
    await expect(scene(page, "cover")).toHaveAttribute("data-on", "true");
    await expect(page.getByRole("button", { name: "이전 장면" })).toBeDisabled();

    await page.getByRole("button", { name: "다음 장면" }).click();
    await expect(progress(page)).toHaveAttribute("aria-valuenow", "2");
    await expect(scene(page, "total")).toContainText("7,058개");
    await expect(scene(page, "cover")).not.toHaveAttribute("data-on");
    await page.keyboard.press("ArrowDown");
    await expect(progress(page)).toHaveAttribute("aria-valuenow", "3");
    await page.keyboard.press("ArrowUp");
    await expect(progress(page)).toHaveAttribute("aria-valuenow", "2");

    await page.keyboard.press("End");
    await expect(scene(page, "final")).toHaveAttribute("data-on", "true");
    await expect(scene(page, "final").getByRole("definition")).toHaveCount(6);
    await expect(scene(page, "final")).toContainText("민지 ♥ 영희");
    await expect(page.getByRole("button", { name: "다음 장면" })).toBeHidden();
    await expect(page.getByRole("link", { name: "우리 방도 결산해 보기" }).first()).toHaveAttribute("href", "/try");

    await page.keyboard.press("Escape");
    await expect(progress(page)).toHaveCount(0);
    await page.getByRole("button", { name: "▶ 결산 다시 재생" }).click();
    await expect(progress(page)).toHaveAttribute("aria-valuenow", "1");
    expect(sent.filter((u) => /\/api\//.test(u))).toEqual([]);
  });

  test("[결산 시작]은 저절로 넘기고, 일시 정지하면 멈춘다", async ({ page }) => {
    await page.clock.install();
    await page.goto("/demo/recap");
    await page.getByRole("button", { name: "결산 시작" }).click();
    // 장면은 스크롤로 넘어가고(실제 화면), 머무는 시간만 시계로 앞당긴다
    const settle = async (n: string) => {
      await expect(async () => {
        await page.clock.runFor(100);
        expect(await progress(page).getAttribute("aria-valuenow")).toBe(n);
      }).toPass({ timeout: 10_000 });
    };
    await settle("2");
    await page.clock.runFor(6600);
    await settle("3");
    await page.getByRole("button", { name: "일시 정지" }).click();
    await page.clock.runFor(20_000);
    await expect(progress(page)).toHaveAttribute("aria-valuenow", "3");
    await expect(page.getByRole("button", { name: "자동 재생" })).toBeVisible();
  });

  test("마지막 장면 [이미지로 저장]은 세로 1080x1920 PNG 한 장", async ({ page }) => {
    await page.goto("/demo/recap");
    await expect(deck(page)).toBeFocused();
    await page.keyboard.press("End");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "이미지로 저장" }).click();
    const file = await download;
    expect(file.suggestedFilename().normalize("NFC")).toBe("analytalk-결산.png");
    const png = await readFile(await file.path());
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
    await expect(scene(page, "final").getByRole("status")).toHaveText("결산 카드를 저장했어요.");
  });

  test("동작 줄이기를 켠 기기에서는 움직임 없이 보이고, 표지에서 효과를 켤 수 있다", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/demo/recap");
    await expect(deck(page)).toHaveAttribute("data-calm", "true");
    await page.getByRole("button", { name: "효과 켜기" }).click();
    await expect(deck(page)).not.toHaveAttribute("data-calm");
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
    await toCards(page);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "한 장 요약 이미지" }).click();
    expect((await download).suggestedFilename().normalize("NFC")).toBe("analytalk-한 장 요약.png");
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

    // 넘겨 보는 결산이 먼저 열리고 포커스를 가져간다. 여러 해 대화라도 체험은 그해만 센 통계가 있어 시간대가 나온다
    await expect(deck(page, "2026 우리 방 결산")).toBeFocused();
    await expect(scene(page, "busiest")).toContainText("7월 19일");
    await expect(scene(page, "lastYear")).toContainText("102% 늘었다");
    await expect(scene(page, "hours")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "결산 링크 보내기" })).toHaveCount(0);
    await toCards(page);
    // 닫으면 결과 제목으로 포커스가 온다
    await expect(page.getByRole("heading", { level: 1, name: "2026 우리 방 결산" })).toBeFocused();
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
    await toCards(page);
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

  test("넘겨 보는 결산의 모든 장면이 화면 안에 다 보인다(휴대폰·낮은 앱 속 화면·PC)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const size of [{ width: 375, height: 812 }, { width: 360, height: 560 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(size);
      await page.goto("/demo/recap");
      await expect(deck(page)).toBeFocused();
      const count = Number(await progress(page).getAttribute("aria-valuemax"));
      for (let k = 0; k < count; k++) {
        await expect(progress(page)).toHaveAttribute("aria-valuenow", String(k + 1));
        // 도장처럼 크게 시작하는 글자는 장면이 켜진 뒤 제 크기가 된다. 켜진 다음의 마지막 모습을 잰다
        await expect(page.locator("[data-scene]").nth(k)).toHaveAttribute("data-on", "true");
        const cut = () => page.evaluate((i) => {
          const box = document.querySelectorAll("[data-scene]")[i];
          const area = box.getBoundingClientRect();
          return [...box.querySelectorAll("h1, h2, p, li, dd, a, button, svg")].flatMap((el) => {
            const r = el.getBoundingClientRect();
            const out = r.left < area.left - 1 || r.right > area.right + 1 || r.top < area.top || r.bottom > area.bottom + 1;
            return out && !el.closest("[aria-hidden]") ? [`${box.getAttribute("data-scene")}: ${el.tagName} ${el.textContent?.slice(0, 20)}`] : [];
          });
        }, k);
        await expect.poll(cut, { message: `${size.width}x${size.height} ${k + 1}번째`, timeout: 3000 }).toEqual([]);
        if (k < count - 1) await page.keyboard.press("ArrowDown");
      }
    }
  });

  test("데모 결산과 체험 결과에 가로 스크롤·잘림이 없다", async ({ page }) => {
    await page.goto("/demo/recap");
    await toCards(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await tryChat(page, recapChat());
    await expectNoHorizontalScroll(page);
    await next(page).click();
    await toCards(page);
    await expect(page.getByRole("heading", { level: 1, name: "2026 우리 방 결산" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});

// v4.3 AI를 부르지 않아 테스트 모드 서버에서도 진짜로 저장하고 공유할 수 있다
test.describe("연말결산만 만들기(초대 코드)", () => {
  const MAKE = "2026 연말결산만 만들기";
  /** 파일마다 다른 대화가 되게 줄을 하나 더한다(같은 결산이면 있던 것을 돌려준다) */
  const chatOf = (tag: number) => `${recapChat()}${Array.from({ length: tag }, (_, i) => `2026년 12월 20일 오후 9:${10 + i}, 철수 : 덧붙인 말`).join("\n")}\n`;

  async function toNames(page: Page, text: string) {
    await login(page);
    await page.goto("/new");
    await page.getByLabel("대화 파일").setInputFiles(textUpload("KakaoTalkChats.txt", text));
    await expect(page.getByRole("heading", { name: "읽은 내용 · 이름 정리" })).toBeVisible();
  }

  test("방 종류·말투 없이 만들고, 링크를 받은 사람은 코드 없이 결산을 본다. 폐기하면 404, 대화 내용과 뺀 사람은 나가지 않는다", async ({ page, browser, baseURL }) => {
    await toNames(page, chatOf(1));
    const sent = recordOutgoing(page);
    await expect(next(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "AI 리포트 만들기" })).toBeVisible();
    await excludeMember(page, "영희");
    await page.getByRole("button", { name: MAKE }).click();

    await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: /2026\s*우리 둘 결산/ })).toBeVisible();
    for (const gone of ["AI 리포트", "잔소리", "인용된 대화 원문"]) await expect(page.getByText(gone)).toHaveCount(0);
    expect(sent.some((s) => s.endsWith("/api/recaps"))).toBe(true);
    expect(sent.filter((s) => s.endsWith("/api/conversations"))).toEqual([]);
    for (const secret of [UNIQUE_SENTENCE, "덧붙인 말", "영희", "topWords"]) expect(sent.filter((s) => s.includes(secret)), secret).toEqual([]);

    const panel = page.getByRole("region", { name: "공유" });
    await expect(panel).toContainText("대화 내용은 없어요");
    await panel.getByRole("button", { name: "링크 만들기" }).click();
    const link = panel.getByText(/\/s\/[A-Za-z0-9_-]{22}\/recap$/);
    await expect(link).toBeVisible();
    await expect(panel.getByRole("button", { name: "연말결산 보내기" })).toHaveCount(0);
    const path = new URL((await link.textContent())!).pathname;

    // 받은 사람: 쿠키 없는 새 브라우저
    const guest = await browser.newContext({ baseURL });
    const friend = await guest.newPage();
    await friend.goto(path.replace(/\/recap$/, ""));
    await expect(friend).toHaveURL(new RegExp(`${path}$`));
    await expect(deck(friend, "2026 우리 둘 결산")).toBeFocused();
    await expect(scene(friend, "hours")).toHaveCount(1);
    await toCards(friend);
    await expect(friend.getByRole("link", { name: "← 리포트 보기" })).toHaveCount(0);
    const html = await (await guest.request.get(path)).text();
    const meta = (key: string) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1] ?? "";
    expect(meta("og:title")).toBe("2026 우리 둘 결산");
    expect(meta("og:description")).not.toMatch(/민지|철수|영희/);
    for (const image of [`${path}/opengraph-image`, `${path.replace(/\/recap$/, "")}/opengraph-image`]) expect((await guest.request.get(image)).status()).toBe(200);

    // v4.5 결산만 보이는 링크: 만든 사람만 만들고, 원래 토큰이 들어 있지 않고, 토큰 주소만 열어도 결산이다
    const token = path.split("/")[2];
    const ask = { data: { id: page.url().split("/c/")[1], token } };
    expect((await guest.request.post("/api/shares/recap", ask)).status()).toBe(401);
    const made = await page.request.post("/api/shares/recap", ask);
    expect(made.status()).toBe(200);
    const sealed = new URL(((await made.json()) as { url: string }).url).pathname;
    expect(sealed).toMatch(/^\/s\/[A-Za-z0-9_-]{59}\/recap$/);
    expect(sealed).not.toContain(token);
    await friend.goto(sealed.replace(/\/recap$/, ""));
    await expect(friend).toHaveURL(new RegExp(`${sealed}$`));
    await expect(deck(friend, "2026 우리 둘 결산")).toBeFocused();

    await panel.getByRole("button", { name: "링크 폐기" }).click();
    await panel.getByRole("button", { name: "정말 폐기" }).click();
    await expect(panel.getByRole("button", { name: "링크 만들기" })).toBeVisible();
    for (const gone of [path, sealed]) expect((await guest.request.get(gone)).status()).toBe(404);
    await guest.close();
  });

  test("[결산 보기]에서도 공유할 수 있고, 처음 화면 목록에 결산 제목으로 남고, 지우면 사라진다", async ({ page }) => {
    await toNames(page, chatOf(2));
    await page.getByRole("button", { name: MAKE }).click();
    await page.getByRole("link", { name: "결산 보기" }).click();
    await expect(deck(page, "2026 우리 방 결산")).toBeFocused();
    await toCards(page);
    await page.getByRole("button", { name: "공유", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "공유" });
    await dialog.getByRole("button", { name: "링크 만들기" }).click();
    await expect(dialog.getByText(/\/s\/[A-Za-z0-9_-]{22}\/recap$/)).toBeVisible();
    await dialog.getByRole("button", { name: "닫기" }).click();
    // 리포트 주소를 직접 열어도 멈춘 화면이 아니라 까닭을 보여 준다
    const home = page.url().replace(/\/recap$/, "");
    await page.goto(`${home}/report`);
    await expect(page.getByText("AI 리포트 없이 연말결산만 만든 대화예요")).toBeVisible();

    await page.goto("/");
    await expect(page.getByRole("link", { name: /2026 우리 방 결산/ })).toHaveAttribute("href", new URL(home).pathname);
    await page.goto(home);
    await page.getByRole("button", { name: "지금 삭제" }).click();
    await expect(page.getByText("결산과 공유 링크가 모두 지워지고 되돌릴 수 없어요", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "정말 지우기" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("link", { name: /2026 우리 방 결산/ })).toHaveCount(0);
  });

  test("이름에 문제가 있으면 두 버튼을 막고, 서버가 거절하면 그 자리에서 알린다. 결산 철이 아니면 [다음]만 있다", async ({ page }) => {
    await toNames(page, chatOf(3));
    await expectNoHorizontalScroll(page);
    const cheolsu = page.getByLabel("철수의 표시 이름", { exact: true });
    await cheolsu.fill("");
    for (const name of [MAKE, "AI 리포트 만들기"]) await expect(page.getByRole("button", { name })).toBeDisabled();
    await expect(page.getByText(/비어 있는 이름/)).toBeVisible();
    await cheolsu.fill("철수");
    await page.route("**/api/recaps", (r) => r.fulfill({ status: 429, json: { reason: "recap_limit" } }));
    await page.getByRole("button", { name: MAKE }).click();
    await expect(page.getByRole("alert").filter({ hasText: "하루에 20개까지" })).toBeVisible();
    await expect(page.getByRole("button", { name: MAKE })).toBeEnabled();

    await toNames(page, androidChat());
    await expect(next(page)).toBeVisible();
    await expect(page.getByRole("button", { name: /연말결산만 만들기/ })).toHaveCount(0);
  });
});

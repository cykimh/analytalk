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
    await expect(card(page, "웃음 타율").getByRole("listitem")).toHaveCount(5);
    await expect(card(page, "말 영수증").getByRole("listitem")).toHaveCount(8);
    await expect(card(page, "이색 시상식")).toContainText("갑분싸상");
    await expect(page.getByRole("region", { name: "2025 우리 방 결산 한 장 요약" }).getByRole("definition")).toHaveCount(7);
    await expect(page.locator(".tape")).toHaveCount(1);
    expect(sent.filter((u) => /\/api\//.test(u))).toEqual([]);
  });

  test("넘겨 보기: 열여덟 장면을 단추·방향키로 넘기고, 화면에 든 장면만 켜진다. Esc로 닫고 다시 재생한다", async ({ page }) => {
    const sent = recordOutgoing(page);
    await page.goto("/demo/recap");
    await expect(deck(page)).toBeFocused();
    await expect(deck(page).getByRole("heading", { level: 1 })).toHaveText(/^2025 우리 방 결산/);
    await expect(progress(page)).toHaveAttribute("aria-valuemax", "18");
    await expect(scene(page, "cover")).toHaveAttribute("data-on", "true");
    await expect(page.getByRole("button", { name: "이전 장면" })).toBeDisabled();

    await page.getByRole("button", { name: "다음 장면" }).click();
    await expect(progress(page)).toHaveAttribute("aria-valuenow", "2");
    await expect(scene(page, "total")).toContainText("7,061개");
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

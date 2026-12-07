import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll } from "./helpers";

// v2.8 /demo: 초대 코드 없이(쿠키 없음) 보는 데모 리포트. 가짜 단톡방으로 만든 정적 리포트라 API를 부르지 않는다

test("안내 페이지의 [데모 리포트 보기]와 처음 화면의 작은 [샘플 리포트 보기](v3.11)로 초대 코드 없이 /demo를 연다. 처음 화면에 큰 데모 버튼은 없다(v3.6)", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("초대 코드")).toBeVisible();
  await expect(page.getByRole("link", { name: "데모 리포트 보기" })).toHaveCount(0);
  // v3.11: 소개 아래 안심 한 줄(/about의 요약)
  await expect(page.getByText("🔒 대화 파일은 브라우저 밖으로 나가지 않아요. 리포트를 만들 때 보내는 본문은 전화번호·계좌 같은 걸 가리고, 서버에 저장하지 않아요.")).toBeVisible();
  const sample = page.getByRole("link", { name: "샘플 리포트 보기" });
  await expect(sample).not.toHaveClass(/bg-primary/);
  await sample.click();
  await expect(page).toHaveURL("/demo");
  await page.goto("/about");
  await page.getByRole("link", { name: "데모 리포트 보기" }).click();
  await expect(page).toHaveURL("/demo");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("저녁 메뉴로 시작해 새벽 라면으로 끝나는 방에 하는 잔소리");
  await page.goto("/about");
  await page.getByRole("link", { name: "데모 리포트 보기" }).click();
  await expect(page).toHaveURL("/demo");
});

test("/demo: noindex(메타·헤더), 데모 안내, 하이라이트 6장(케미 온도부터)·칭호 8개·ㅋ 유형·🏆 별명 칩·페르소나·관계 카드·숫자 부록, 테이프 1개·h1 1개, [나도 해보기]는 바깥", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  const res = await page.goto("/demo");
  expect(res!.status()).toBe(200);
  expect(res!.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await expect(page.getByRole("note")).toContainText("가짜 단톡방");

  const highlights = page.getByRole("region", { name: "한 줄 하이라이트" });
  await expect(highlights.locator("dt")).toHaveCount(6);
  await expect(highlights.locator("dt").first()).toHaveText(/케미 온도$/);
  await expect(highlights.locator("dd").first()).toHaveText("87°");
  await expect(highlights).toContainText("라면 물 끓기 전에 온다");
  // v2.9 칭호 여섯 + v3.3 인기쟁이·베프 페어(사람을 견주는 카드는 하이라이트가 아니라 여기)
  const titles = page.getByRole("region", { name: "누가 더 ___?" });
  await expect(titles.locator("dt")).toHaveText([/집착왕/, /광속답장러/, /읽씹 마스터/, /ㅋ 폭격기/, /장문 장인/, /새벽요정/, /인기쟁이/, /베프 페어/]);
  await expect(titles).toContainText("영희 · 글 하나에 ㅋ");
  await expect(titles).toContainText("↔");
  await expect(page.getByText("단편집 한 권은 나올 분량")).toBeVisible();

  // v3.3: ㅋ 유형 옆에 🏆 별명 칩(페르소나 title)
  for (const [name, laugh, nick] of [
    ["민지", "ㅋ 폭발형", "질문 반장"],
    ["영희", "ㅋ 광기형", "효과음 담당"],
    ["철수", "ㅋ 절제형", "야간 특파원"],
    ["지훈", "ㅋ 정석형", "약속 발의 담당"],
    ["수아", "ㅋ 무표정형", "무표정 해결사"],
  ]) {
    await expect(page.getByRole("list", { name: `${name}의 유형` }).getByRole("listitem")).toHaveText([laugh, `🏆 ${nick}`]);
  }
  await expect(page.getByText(/^MBTI /)).toHaveCount(0);
  // v2.9 페르소나 다섯(명대사 말풍선 포함), 마무리 앞의 관계 카드, 끝의 숫자 부록
  await expect(page.getByRole("region", { name: /프로필$/ })).toHaveCount(5);
  await expect(page.getByRole("region", { name: "민지 프로필" }).getByRole("figure")).toHaveCount(3);
  const relation = page.getByRole("heading", { level: 2, name: /이 방의 관계$/ });
  await expect(relation).toBeVisible();
  const appendix = page.getByRole("region", { name: "부록 · 숫자로 본 이 방" });
  await expect(appendix.getByRole("heading", { level: 3 })).toHaveText(["대화 지분", "읽씹 리포트", "대화 버릇", "단짝 지도"]);
  await expect(appendix.getByRole("table")).toBeVisible();
  // 대화 버릇 표는 줄 = 사람(다섯 모두). v3.4.5: 호칭 지도·월별 키워드·자주 쓰는 단어 카드는 없다
  await expect(appendix.getByRole("table").getByRole("rowheader")).toHaveCount(5);
  const groups = page.getByRole("group");
  await expect(groups).toHaveCount(3);
  // 관계 카드는 마무리 부분 바로 앞
  const order = await page.evaluate(() => {
    const h = [...document.querySelectorAll("h2")].find((x) => x.textContent?.endsWith("이 방의 관계"))!;
    const outro = document.querySelector('[aria-labelledby="report-stage-outro"]')!;
    return h.compareDocumentPosition(outro) & Node.DOCUMENT_POSITION_FOLLOWING;
  });
  expect(order).toBeTruthy();
  await expect(page.locator(".tape")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  // 버튼·링크는 #report-capture 바깥. v3.4 예외: 표지 이름 칩은 같은 페이지의 그 사람 분석 카드로 가는 링크(#report-section-N)뿐
  await expect(page.locator("#report-capture").getByRole("button")).toHaveCount(0);
  await expect(page.locator("#report-capture").getByRole("link")).toHaveCount(5);
  for (const href of await page.locator("#report-capture").getByRole("link").evaluateAll((els) => els.map((e) => e.getAttribute("href")))) {
    expect(href).toMatch(/^#report-section-\d+$/);
  }
  await expect(page.getByRole("link", { name: "나도 해보기" })).toBeVisible();
  // 서버 API를 부르지 않는다
  expect(requests.filter((u) => new URL(u).pathname.startsWith("/api/"))).toEqual([]);
});

test.describe("375px", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("v3.4 표지 이름 칩을 누르면 그 사람 분석 카드로 바로 간다(누르는 영역 44px, 그래프 카드도 보인다)", async ({ page }) => {
    await page.goto("/demo");
    const chip = page.getByRole("link", { name: "수아 분석으로 이동" });
    await expect(chip).toBeVisible();
    expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const href = await chip.getAttribute("href");
    await chip.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    const target = page.locator(href!);
    await expect(target).toBeInViewport();
    await expect(target.getByRole("heading", { level: 2 })).toBeVisible();
    // 그 섹션이 수아의 섹션이다(칩 줄 이름표)
    await expect(target.getByRole("list", { name: "수아의 유형" })).toBeVisible();
    // v3.4 그래프: 케미 온도 온도계, 1:1이 아니라 칭호 막대는 없음, 부록 대화 지분 막대 다섯
    const appendix = page.getByRole("region", { name: "부록 · 숫자로 본 이 방" });
    const share = appendix.locator("section", { has: page.getByRole("heading", { level: 3, name: "대화 지분" }) });
    await expect(share.locator(".crayon")).toHaveCount(5);
    await expect(page.getByRole("region", { name: "한 줄 하이라이트" }).locator(".crayon")).toHaveCount(1);
    await expect(page.getByRole("region", { name: "누가 더 ___?" }).locator(".crayon")).toHaveCount(0);
    // 버릇 표의 1위 칸은 가장 진한 칸 색
    await expect(appendix.getByRole("table").locator("td.font-bold").first()).toHaveAttribute("style", /background-color/);
    await expectNoHorizontalScroll(page);
  });

  test("/demo에 가로 스크롤이 없고 글이 잘리지 않는다", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});

// v3.2: PC에서는 1120px 틀에 두 칸(왼쪽 본문, 오른쪽 하이라이트·칭호). 태블릿은 680px 한 줄
test.describe("PC 1280px", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("/demo가 넓은 두 칸으로 보이고, 옆 칸은 표지 아래에서 시작해 스크롤해도 화면 안에 남는다", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
    const capture = await box("#report-capture");
    expect(capture.width).toBeGreaterThan(1000);
    const cover = await box("#report-capture header");
    const intro = await box('[aria-labelledby="report-stage-intro"]');
    const side = await box("#report-highlights");
    // 표지는 두 칸을 가로지르고, 옆 칸은 본문 오른쪽·표지 아래
    expect(cover.width).toBeGreaterThan(1000);
    expect(side.x).toBeGreaterThan(intro.x + intro.width);
    expect(side.y).toBeGreaterThan(cover.y + cover.height);
    // 본문 중간까지 내려도 칭호 카드(옆 칸 바닥)가 화면 안에 보인다(sticky bottom)
    await page.locator('[aria-labelledby="report-stage-people"]').scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 600);
    await expect(page.locator("#report-titles")).toBeInViewport();
  });

  test("처음 화면이 두 칸(소개 · 카드)이다", async ({ page }) => {
    await page.goto("/");
    const title = (await page.getByRole("heading", { level: 1, name: "analytalk" }).boundingBox())!;
    const card = (await page.getByLabel("초대 코드").boundingBox())!;
    expect(card.x).toBeGreaterThan(title.x + title.width);
    await expectNoHorizontalScroll(page);
  });
});

test.describe("768px", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test("/demo가 한 줄로 넓어지고 가로 스크롤이 없다", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    const capture = (await page.locator("#report-capture").boundingBox())!;
    expect(capture.width).toBeGreaterThan(600);
    const intro = (await page.locator('[aria-labelledby="report-stage-intro"]').boundingBox())!;
    const side = (await page.locator("#report-highlights").boundingBox())!;
    // 한 줄: 하이라이트가 본문 위(폴라로이드 다음)
    expect(side.y).toBeLessThan(intro.y);
  });
});

test("/demo: [이미지로 저장]은 리포트 바깥, 표지·사람마다 버튼, 누르면 PNG 다운로드, 외부 요청 없음", async ({ page, baseURL }) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("data:") && !r.url().startsWith("blob:") && new URL(r.url()).origin !== new URL(baseURL!).origin) external.push(r.url());
  });
  await page.goto("/demo");
  const save = page.getByRole("region", { name: "이미지로 저장" });
  await expect(save.getByRole("button")).toHaveText(["표지", "민지", "영희", "철수", "지훈", "수아"]);
  // 캡처 영역 안에는 버튼이 없고(링크는 표지 이름 칩의 같은 페이지 이동뿐), 저장 영역은 그 바깥이다
  const capture = page.locator("#report-capture");
  await expect(capture.getByRole("button")).toHaveCount(0);
  await expect(capture.getByRole("link").filter({ hasNotText: "↓" })).toHaveCount(0);
  await expect(capture.locator("#image-save-title")).toHaveCount(0);
  for (const name of ["표지", "영희"]) {
    const button = save.getByRole("button", { name, exact: true });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
    expect(download.suggestedFilename()).toBe(`analytalk-${name}.png`);
    const path = await download.path();
    const png = (await import("node:fs")).readFileSync(path);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBeGreaterThan(400);
    await expect(save.getByRole("status")).toContainText("저장했어요");
  }
  expect(external).toEqual([]);
});

test("/demo HTML(RSC 페이로드 포함)에 화면에 없는 리포트 필드가 실리지 않는다(reading_notes·declined_topics·checks)", async ({ request }) => {
  const res = await request.get("/demo");
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).not.toContain("새벽 라면 사진이 늘어난 초여름");
  expect(html).not.toContain("reading_notes");
  expect(html).not.toContain("declined_topics");
  expect(html).not.toContain("checks");
  expect(html).not.toContain("safety");
});

// v3.17 '누가 한 말일까?' 퀴즈: 리포트 위 바깥의 안내 → /demo/quiz. 문제는 리포트 속 인용(v3.18: + 방 기록 4개)으로 서버가 만들고, 점수는 어디에도 보내지 않는다
test("v3.17 /demo 맨 위 [퀴즈 풀기] → /demo/quiz: 한 문제씩 답하면 바로 정답을 알리고, 10문제 뒤 맞힌 수·칭호, [리포트 보기]로 돌아간다", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/demo");
  const invite = page.getByRole("complementary", { name: "퀴즈" });
  await expect(invite).toContainText("10문제");
  // 리포트를 읽으면 답이 보이므로 안내는 리포트(#report-capture)보다 앞, 그 바깥이다
  const before = await page.evaluate(() => {
    const a = document.querySelector('aside[aria-label="퀴즈"]')!;
    const capture = document.getElementById("report-capture")!;
    return !capture.contains(a) && Boolean(a.compareDocumentPosition(capture) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(before).toBe(true);

  await invite.getByRole("link", { name: "퀴즈 풀기" }).click();
  await expect(page).toHaveURL("/demo/quiz");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("누가 한 말일까?");
  await expect(page.locator(".tape")).toHaveCount(1);

  let right = 0;
  let statQuestions = 0;
  for (let i = 1; i <= 10; i++) {
    const question = page.getByRole("region", { name: new RegExp(`^${i}번\\. `) });
    await expect(question).toBeVisible();
    const name = await question.getByRole("heading", { level: 2 }).textContent();
    if (name === `${i}번. 누가 한 말일까요?`) {
      // 인용 문제: 보낸 사람 자리는 '?'이고 시각은 보인다
      await expect(question.getByRole("figure").locator("figcaption")).toHaveText("?");
      await expect(question.locator("time")).toHaveCount(1);
    } else {
      // v3.18 기록 문제: 말풍선 대신 기록 카드(칭호·버릇 이름 + 기준 한 줄)
      statQuestions++;
      await expect(question.getByRole("figure")).toHaveCount(0);
    }
    const options = question.getByRole("list", { name: "보기" }).getByRole("button");
    await expect(options).toHaveCount(4);
    await expect(question.getByRole("button", { name: /다음 문제|결과 보기/ })).toHaveCount(0);
    await options.first().click();
    const status = question.getByRole("status");
    await expect(status).toHaveText(/^(⭕ 맞혔어요!|❌ 아쉬워요\. 정답: .+)/);
    if ((await status.textContent())!.includes("맞혔어요")) right++;
    // 정답 보기에는 글자로 '정답'이 붙는다(색만으로 알리지 않는다). 고른 뒤에는 보기가 모두 aria-disabled라 답이 바뀌지 않는다
    await expect(question.getByRole("list", { name: "보기" })).toContainText("정답");
    for (const option of await options.all()) await expect(option).toBeDisabled();
    await question.getByRole("button", { name: i === 10 ? "결과 보기" : "다음 문제" }).click();
  }

  expect(statQuestions).toBe(4);
  const result = page.getByRole("region", { name: "결과" });
  await expect(result).toContainText(`${right} / 10`);
  await expect(result.getByRole("heading", { level: 2 })).toBeFocused();
  await expect(result.getByRole("button", { name: "결과 공유" })).toBeVisible();
  await result.getByRole("button", { name: "다시 풀기" }).click();
  await expect(page.getByRole("region", { name: "1번. 누가 한 말일까요?" })).toBeVisible();
  await expect(page.getByText("1 / 10 · 맞힌 문제 0개")).toBeVisible();
  await page.getByRole("link", { name: "← 리포트 보기" }).click();
  await expect(page).toHaveURL("/demo");
  // 서버 API를 부르지 않는다(점수를 보내지 않는다)
  expect(requests.filter((u) => new URL(u).pathname.startsWith("/api/"))).toEqual([]);
});

test("v3.17 /demo/quiz: noindex 헤더, 미리보기 메타에 이름이 없다", async ({ request }) => {
  const res = await request.get("/demo/quiz");
  expect(res.status()).toBe(200);
  expect(res.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  const html = await res.text();
  const meta = (key: string) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1];
  expect(meta("og:title")).toContain("누가 한 말일까?");
  expect(meta("og:description")).toBe("리포트에 나온 말과 기록, 누구인지 맞혀 보세요");
  expect(meta("og:image")).toMatch(/\/demo\/quiz\/opengraph-image/);
  for (const key of ["og:title", "og:description", "twitter:title", "twitter:description"]) {
    expect(meta(key) ?? "").not.toMatch(/민지|철수|영희|지훈|수아/);
  }
  const img = await request.get("/demo/quiz/opengraph-image");
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toBe("image/png");
});

test.describe("375px 퀴즈", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("/demo/quiz에 가로 스크롤이 없고 보기 버튼은 44px 이상이다", async ({ page }) => {
    await page.goto("/demo/quiz");
    const options = page.getByRole("list", { name: "보기" }).getByRole("button");
    await expect(options).toHaveCount(4);
    for (const box of await options.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalScroll(page);
    await options.first().click();
    await expectNoHorizontalScroll(page);
  });
});

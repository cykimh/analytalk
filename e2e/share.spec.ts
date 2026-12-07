import { expect, test } from "@playwright/test";
import { login } from "./helpers";

// 테스트 모드 서버에는 Claude가 없어 대화를 만들 수 없다(내용이 든 공유 화면과 폐기 반영은 shares.test.ts가 저장소까지 시험한다).
// 여기서는 대화 없이 확인할 수 있는 공개 경계를 본다: 모르는 토큰, 응답 헤더, 고정 OG 이미지, 공유 API의 인증.

const UNKNOWN_TOKEN = "AAAAAAAAAAAAAAAAAAAAAA";
const ID = "0b6c3f1e-2a4d-4c5b-9e8f-7a6b5c4d3e2f";

test("모르는 토큰은 초대 코드 없이도 404이고, noindex·no-referrer 헤더가 붙는다", async ({ page }) => {
  const res = await page.goto(`/s/${UNKNOWN_TOKEN}`);
  expect(res!.status()).toBe(404);
  expect(res!.headers()["x-robots-tag"]).toBe("noindex");
  expect(res!.headers()["referrer-policy"]).toBe("no-referrer");
  expect(res!.headers()["cache-control"] ?? "").not.toMatch(/s-maxage|public/);
});

test("v3.17 모르는 토큰의 퀴즈(/s/<토큰>/quiz)와 그 미리보기 그림도 404", async ({ page, request }) => {
  const res = await page.goto(`/s/${UNKNOWN_TOKEN}/quiz`);
  expect(res!.status()).toBe(404);
  expect(res!.headers()["x-robots-tag"]).toBe("noindex");
  expect((await request.get(`/s/${UNKNOWN_TOKEN}/quiz/opengraph-image`)).status()).toBe(404);
});

test("모양이 틀린 토큰도 404", async ({ page }) => {
  const res = await page.goto("/s/short");
  expect(res!.status()).toBe(404);
});

test("공유 미리보기 그림: 모르는 토큰은 404, 데모는 쿠키 없이 1200x630 PNG(짧은 캐시)", async ({ request }) => {
  const missing = await request.get(`/s/${UNKNOWN_TOKEN}/opengraph-image`);
  expect(missing.status()).toBe(404);
  expect(missing.headers()["cache-control"]).toBe("no-store");

  const res = await request.get("/demo/opengraph-image");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
  expect(res.headers()["cache-control"]).toMatch(/max-age=300/);
  const png = await res.body();
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("/demo의 Open Graph 메타: 이름 없이 연재 제목·말투·숫자만", async ({ request }) => {
  const html = await (await request.get("/demo")).text();
  const meta = (key: string) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1];
  expect(meta("og:title")).toContain("단톡방 연재 · 잔소리하는 친구");
  expect(meta("og:description")).toMatch(/^메시지 [\d,]+개 · 함께한 날 \d+일 · 케미 온도 \d+°$/);
  expect(meta("og:image")).toMatch(/\/demo\/opengraph-image/);
  expect(meta("twitter:card")).toBe("summary_large_image");
  for (const key of ["og:title", "og:description", "twitter:title", "twitter:description"]) {
    expect(meta(key) ?? "").not.toMatch(/민지|철수|영희|지훈|수아/);
  }
});

test("공유 API는 세션이 없으면 401, 없는 대화는 404", async ({ page, request }) => {
  expect((await request.post("/api/shares", { data: { id: ID } })).status()).toBe(401);
  expect((await request.delete("/api/shares", { data: { id: ID } })).status()).toBe(401);
  await login(page);
  expect((await page.request.post("/api/shares", { data: { id: ID } })).status()).toBe(404);
  expect((await page.request.delete("/api/shares", { data: { id: ID } })).status()).toBe(404);
});

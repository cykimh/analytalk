import { expect, type Page, test } from "@playwright/test";
import { E2E_ADMIN_CODE } from "@/lib/config";
import { expectNoHorizontalScroll, login } from "./helpers";

// 관리자 화면(v3.5). 테스트 모드 서버의 고정 관리자 코드(E2E_ADMIN_CODE)로 들어온다. 저장소는 서버 하나의 memoryRepo라
// 다른 테스트와 같이 쓴다: 만든 코드는 별칭에 브라우저·시각을 넣어 구분하고, 전역 정지·한도는 chromium 한 곳에서만 바꾸고 되돌린다.

/** 관리자 코드로 세션 쿠키를 받는다(page.request는 브라우저 컨텍스트와 쿠키를 같이 쓴다) */
async function loginAdmin(page: Page): Promise<void> {
  const res = await page.request.post("/api/invite", { data: { code: E2E_ADMIN_CODE, turnstileToken: "x" } });
  expect(res.status()).toBe(200);
}

test.describe("관리자 화면", () => {
  test("쿠키 없음·일반 코드는 /admin에서 처음 화면으로 돌아가고 관리자 링크가 없다. 관리자 API는 401·403", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/$/);
    expect((await page.request.post("/api/admin/invites", { data: { label: "몰래" } })).status()).toBe(401);

    await login(page);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("link", { name: "대화 올리기" })).toBeVisible();
    await expect(page.getByRole("link", { name: "관리자 화면" })).toHaveCount(0);
    await page.goto("/new");
    await expect(page.getByLabel("대화 파일")).toBeAttached();
    await expect(page.getByRole("link", { name: "관리자 화면" })).toHaveCount(0);

    expect((await page.request.post("/api/admin/invites", { data: { label: "몰래" } })).status()).toBe(403);
    expect((await page.request.patch("/api/admin/settings", { data: { paused: true } })).status()).toBe(403);
    expect((await page.request.delete("/api/admin/invites/0b6c3f1e-2a4d-4c5b-9e8f-7a6b5c4d3e2f")).status()).toBe(403);
  });

  test("관리자 코드로 들어와 코드를 만들고(한 번만 보임) 목록에서 폐기한다. 지금 쓰는 코드는 폐기 버튼이 없다", async ({
    page,
    request,
    browserName,
  }) => {
    await loginAdmin(page);
    await page.goto("/new");
    await page.getByRole("link", { name: "관리자 화면" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { level: 1, name: "관리자" })).toBeVisible();
    await page.goto("/");
    await page.getByRole("link", { name: "관리자 화면" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    const list = page.getByRole("region", { name: "초대 코드 목록" });
    const self = list.getByRole("listitem").filter({ hasText: "지금 쓰는 코드" });
    await expect(self).toContainText("E2E 관리자");
    await expect(self.getByText("관리자", { exact: true })).toBeVisible();
    await expect(self.getByRole("button")).toHaveCount(0);

    const label = `e2e ${browserName} ${Date.now()}`;
    const create = page.getByRole("region", { name: "초대 코드 만들기" });
    await create.getByLabel("별칭").fill(label);
    await create.getByLabel("월 한도(건)").fill("5");
    await create.getByRole("button", { name: "코드 만들기" }).click();
    const shown = create.getByTestId("new-invite-code");
    await expect(shown).toBeVisible();
    const code = (await shown.textContent())!.trim();
    expect(code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/);
    await expect(create.getByLabel("별칭")).toHaveValue("");
    await create.getByRole("button", { name: "복사", exact: true }).click();
    await expect(create.getByText(/복사했어요|복사하지 못했어요/)).toBeVisible();
    // v3.6: 코드가 조각(#code=)에 든 초대 링크도 한 번 보인다
    const link = create.getByTestId("new-invite-link");
    await expect(link).toHaveText(new RegExp(`/#code=${code}$`));
    await create.getByRole("button", { name: "링크 복사" }).click();
    await expect(create.getByText(/링크를 복사했어요|복사하지 못했어요/)).toBeVisible();

    const row = list.getByRole("listitem").filter({ hasText: label });
    await expect(row).toContainText("이번 주기 0 / 5건");
    await expect(row).not.toContainText(code);

    // 새로 고치면 코드 원문은 다시 보이지 않고, 목록에는 남는다
    await page.reload();
    await expect(page.getByTestId("new-invite-code")).toHaveCount(0);
    await expect(page.getByText(code)).toHaveCount(0);
    await expect(row).toBeVisible();

    // 만든 코드로 들어갈 수 있다(관리자 세션과 섞이지 않게 따로 된 request로)
    expect((await request.post("/api/invite", { data: { code, turnstileToken: "x" } })).status()).toBe(200);

    await row.getByRole("button", { name: `${label} 폐기` }).click();
    await row.getByRole("button", { name: "취소" }).click();
    await expect(row).not.toContainText("폐기됨");
    await row.getByRole("button", { name: `${label} 폐기` }).click();
    await row.getByRole("button", { name: "정말 폐기" }).click();
    await expect(row).toContainText("폐기됨");
    // v3.6: 폐기한 줄에는 [삭제] 하나만
    await expect(row.getByRole("button")).toHaveCount(1);
    await expect(row.getByRole("button", { name: `${label} 삭제` })).toBeVisible();

    // 폐기한 코드는 다시 못 들어오고, 그 코드로 받은 세션도 끊긴다
    expect((await request.post("/api/invite", { data: { code, turnstileToken: "x" } })).status()).toBe(401);
    expect((await request.get("/api/conversations/0b6c3f1e-2a4d-4c5b-9e8f-7a6b5c4d3e2f")).status()).toBe(401);
    // 관리자 세션은 그대로다
    await page.reload();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(row).toContainText("폐기됨");

    // v3.6: 폐기한 코드는 [삭제] → 한 번 더 묻고 목록에서 지운다(새로 고쳐도 없다)
    await row.getByRole("button", { name: `${label} 삭제` }).click();
    await expect(row).toContainText("목록에서 지워요. 되돌릴 수 없어요.");
    await row.getByRole("button", { name: "취소" }).click();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: `${label} 삭제` }).click();
    await row.getByRole("button", { name: "정말 삭제" }).click();
    await expect(row).toHaveCount(0);
    await page.reload();
    await expect(list.getByRole("listitem").filter({ hasText: label })).toHaveCount(0);
    expect((await request.post("/api/invite", { data: { code, turnstileToken: "x" } })).status()).toBe(401);
  });

  test("서비스 설정: 전체 정지 토글과 주간 상한", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "정지·한도는 서버 전체 상태라 브라우저 하나에서만 바꾼다");
    await loginAdmin(page);
    await page.goto("/admin");
    const service = page.getByRole("region", { name: "서비스 설정" });
    await expect(service.getByText(/운영 중이에요/)).toBeVisible();
    await expect(service.getByTestId("week-cost")).toContainText("주간 상한 $22.50");
    await expect(service.getByTestId("cycle-cost")).toContainText("월 예산 $90.00");

    try {
      await service.getByRole("button", { name: "지금 멈추기" }).click();
      await service.getByRole("button", { name: "정말 멈추기" }).click();
      await expect(service.getByText(/멈춰 있어요/)).toBeVisible();
      await page.reload();
      await expect(service.getByText(/멈춰 있어요/)).toBeVisible();
      await service.getByRole("button", { name: "다시 열기" }).click();
      await expect(service.getByText(/운영 중이에요/)).toBeVisible();

      await service.getByLabel("주간 상한(달러)").fill("30.5");
      await service.getByRole("button", { name: "한도 저장" }).click();
      await expect(service.getByText("저장했어요.")).toBeVisible();
      await expect(service.getByTestId("week-cost")).toContainText("주간 상한 $30.50");
      await page.reload();
      await expect(service.getByLabel("주간 상한(달러)")).toHaveValue("30.5");
    } finally {
      // 실패해도 서버 전체 상태를 되돌린다
      const res = await page.request.patch("/api/admin/settings", { data: { paused: false, weeklyCapUsd: 22.5, monthlyBudgetUsd: 90 } });
      expect(res.status()).toBe(200);
    }
  });

  test("v3.6 AI 키: 키 2로 바꾸고 새로 고쳐도 남으며, 다시 1로 돌린다. 키 값은 화면에 없다", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "키 자리는 서버 전체 상태라 브라우저 하나에서만 바꾼다");
    await loginAdmin(page);
    await page.goto("/admin");
    const keys = page.getByRole("region", { name: "AI 키" });
    const slot = (n: number) => keys.getByRole("listitem").filter({ hasText: `키 ${n}` }).filter({ hasText: "ANTHROPIC" });
    await expect(slot(1)).toContainText("지금 쓰는 키");
    await expect(slot(2)).toContainText("들어 있음");
    try {
      await keys.getByRole("button", { name: "키 2로 바꾸기" }).click();
      await expect(keys.getByText("키 2로 바꿨어요")).toBeVisible();
      await page.reload();
      await expect(slot(2)).toContainText("지금 쓰는 키");
      await expect(slot(1)).not.toContainText("지금 쓰는 키");
      await expect(page.locator("body")).not.toContainText("e2e-fake-key");
      await keys.getByRole("button", { name: "키 1로 바꾸기" }).click();
      await expect(keys.getByText("키 1로 바꿨어요")).toBeVisible();
    } finally {
      const res = await page.request.patch("/api/admin/settings", { data: { apiKeySlot: 1 } });
      expect(res.status()).toBe(200);
    }
  });

  test.describe("375px", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("가로 스크롤이 없다(긴 별칭 포함)", async ({ page, browserName }) => {
      await loginAdmin(page);
      await page.goto("/admin");
      const create = page.getByRole("region", { name: "초대 코드 만들기" });
      await create.getByLabel("별칭").fill(`${browserName}${"긴별칭".repeat(12)}`.slice(0, 40));
      await create.getByRole("button", { name: "코드 만들기" }).click();
      await expect(create.getByTestId("new-invite-code")).toBeVisible();
      await expectNoHorizontalScroll(page);
    });
  });
});

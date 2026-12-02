import { describe, expect, it } from "vitest";
import { inviteCodeFromHash, inviteLink } from "./invite";

describe("초대 링크(v3.6)", () => {
  it("처음 화면 주소의 조각(#code=)에 코드를 둔다", () => {
    expect(inviteLink("https://example.test", "AB23CD45")).toBe("https://example.test/#code=AB23CD45");
  });

  it("만든 링크의 조각을 그대로 읽는다", () => {
    const url = new URL(inviteLink("https://example.test", "AB23-CD45"));
    expect(url.search).toBe("");
    expect(inviteCodeFromHash(url.hash)).toBe("AB23-CD45");
  });

  it("#가 없어도, 다른 값과 함께여도 읽는다", () => {
    expect(inviteCodeFromHash("code=XY9")).toBe("XY9");
    expect(inviteCodeFromHash("#from=admin&code=XY9")).toBe("XY9");
  });

  it("없거나 비었거나 모양이 틀리면 null", () => {
    for (const hash of ["", "#", "#code=", "#code=%20", "#other=1", "#code=<script>", "#code=가나다", `#code=${"A".repeat(65)}`]) {
      expect(inviteCodeFromHash(hash)).toBeNull();
    }
  });
});

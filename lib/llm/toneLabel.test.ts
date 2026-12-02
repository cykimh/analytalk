import { describe, expect, it } from "vitest";
import { toneLabel } from "./toneLabel";

describe("toneLabel(v3.6)", () => {
  it("아는 말투는 화면 이름, 예전 record도 담임 선생님", () => {
    expect(toneLabel("fact")).toBe("잔소리하는 친구");
    expect(toneLabel("roast")).toBe("쌍욕하는 감독");
    expect(toneLabel("record")).toBe("담임 선생님");
  });

  it("모르는 키(새 말투를 넣고 앱만 되돌린 경우)·객체 기본 속성 이름은 'AI 리포트'", () => {
    for (const t of ["someday_new", "", "toString", "__proto__", "constructor"]) expect(toneLabel(t)).toBe("AI 리포트");
  });
});

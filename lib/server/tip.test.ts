import { describe, expect, it } from "vitest";
import { TIP_URL_MAX, tipQr, tipSettings } from "./tip";

describe("후원 카드 설정(v3.6)", () => {
  it("없거나 비면 null(카드 없음). 예전 계좌 값(TIP_ACCOUNT)은 쓰지 않는다", () => {
    expect(tipSettings({})).toBeNull();
    expect(tipSettings({ TIP_URL: " " })).toBeNull();
    expect(tipSettings({ TIP_ACCOUNT: "예시은행 000-0000" })).toBeNull();
  });

  it("https 송금 링크는 그대로(앞뒤 빈칸만 뗀다), PC에서 찍을 QR도 같은 링크로 만든다(v3.9)", () => {
    const tip = tipSettings({ TIP_URL: " https://pay.example.test/abc123 " });
    expect(tip?.url).toBe("https://pay.example.test/abc123");
    expect(tip?.qr).toEqual(tipQr("https://pay.example.test/abc123"));
  });

  it("https가 아니거나 계정 정보가 든 링크, 너무 긴 링크는 버린다", () => {
    for (const TIP_URL of ["http://pay.example.test", "javascript:alert(1)", "pay.example.test", "https://u:p@pay.example.test", `https://pay.example.test/${"a".repeat(TIP_URL_MAX)}`]) {
      expect(tipSettings({ TIP_URL })).toBeNull();
    }
  });
});

describe("후원 QR(v3.9, PC에서는 카카오페이 송금 링크가 '모바일에서 이용 가능' 안내만 보여서 휴대폰으로 찍게 한다)", () => {
  const url = "https://pay.example.test/Ab12Cd34";
  const qr = tipQr(url);
  const cells = (path: string) => [...path.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)];

  it("크기는 QR 규격(21 + 4의 배수)이고, 칠한 칸은 가로로 이어 붙인 사각형만 쓴다", () => {
    expect(qr.size).toBeGreaterThanOrEqual(21);
    expect((qr.size - 21) % 4).toBe(0);
    expect(qr.path).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
    for (const [, x, y, run, back] of cells(qr.path)) {
      expect(run).toBe(back);
      expect(Number(x) + Number(run)).toBeLessThanOrEqual(qr.size);
      expect(Number(y)).toBeLessThan(qr.size);
    }
  });

  it("세 모서리에 위치 찾기 무늬(7칸 테두리)가 있다", () => {
    const n = qr.size;
    for (const [x0, y0] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      expect(qr.path).toContain(`M${x0} ${y0}h7v1h-7z`);
      expect(qr.path).toContain(`M${x0} ${y0 + 6}h7v1h-7z`);
      expect(qr.path).toContain(`M${x0} ${y0 + 1}h1v1h-1z`);
    }
  });

  it("같은 링크는 같은 QR, 다른 링크는 다른 QR", () => {
    expect(tipQr(url)).toEqual(qr);
    expect(tipQr("https://pay.example.test/Zz99Yy88").path).not.toBe(qr.path);
  });
});

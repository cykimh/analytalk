import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** 리뷰 M8: ValidationChecks(repeats는 모델 글의 구)는 로그·원장으로 옮기지 않는다 */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "node_modules" ? [] : sources(p);
    return /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
  });
}

describe("checks는 로그·원장에 남기지 않는다", () => {
  it("lib·app 안의 console.* 호출에 checks·repeats가 없다", () => {
    const hits: string[] = [];
    for (const dir of ["lib", "app"]) {
      for (const file of sources(join(process.cwd(), dir))) {
        const text = readFileSync(file, "utf8");
        for (const m of text.matchAll(/console\.\w+\([^;]*?\)\s*;/gs)) if (/\b(checks|repeats)\b/.test(m[0])) hits.push(`${file}: ${m[0].slice(0, 80)}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("usage_events·claims를 쓰는 서버 코드는 checks를 넘기지 않는다", () => {
    const hits: string[] = [];
    for (const file of sources(join(process.cwd(), "lib/server"))) {
      const text = readFileSync(file, "utf8");
      if (/\bchecks\b/.test(text) && /usage_events|recordUsage|record_script_usage/.test(text)) hits.push(file);
    }
    expect(hits).toEqual([]);
  });
});

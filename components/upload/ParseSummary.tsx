"use client";

// 읽은 내용 요약(이름 정리 화면 맨 위): 기간·메시지 수·참여자 수(봇·알 수 없음 제외)·줄 인식률(98% 미만이면 경고).
// 예전에는 따로 한 단계(읽은 내용 확인)였는데 파일을 올리면 바로 이름 정리와 한 화면에 보인다(2026-12-01 사용자)
import { formatCount, kstDate } from "@/components/stats/format";
import { RECOGNITION_WARN } from "@/lib/config";
import type { ParseResult } from "@/lib/parse/parse";
import { nameTargets, recognitionPercent } from "./flow";

export function ParseSummary({ parse }: { parse: ParseResult }) {
  const count = parse.messages.filter((m) => m.sender !== null && m.kind !== "system").length;
  const pct = recognitionPercent(parse.recognizedRatio);
  return (
    <section aria-label="읽은 내용" className="grid gap-2">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl bg-muted p-4 text-base tabular-nums">
        <li className="col-span-2">
          기간 {parse.firstTs === null ? "-" : kstDate(parse.firstTs)} ~ {parse.lastTs === null ? "-" : kstDate(parse.lastTs)}
        </li>
        <li>메시지 {formatCount(count)}개</li>
        <li>참여자 {formatCount(nameTargets(parse).length)}명</li>
        <li>인식률 {pct}%</li>
      </ul>
      {parse.recognizedRatio < RECOGNITION_WARN && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-base text-destructive">
          인식하지 못한 줄이 있어요. 내보낸 파일을 고치지 않고 그대로 올렸는지 확인해 주세요. 이대로 계속하면 읽지 못한 줄은
          앞 메시지에 붙어요.
        </p>
      )}
    </section>
  );
}

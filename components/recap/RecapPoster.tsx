// 단톡방·인스타 스토리에 올리는 결산 한 장(v4.1, 세로 9:16). 화면 밖에 두었다가 [이미지로 저장]이 PNG(1080×1920)로 그린다(captureImage.renderRecapPoster).
// 다른 장면을 안 봐도 읽히게 값과 순위를 한 장에 담는다. 사람이 많으면 다섯 명과 '그 밖 N명'
import { formatPercent } from "@/components/stats/format";
import { type Recap, shortDay } from "@/lib/recap/build";
import { deckRanking, textUnits } from "@/lib/recap/deck";
import { roomName } from "@/lib/recap/room";
import s from "./deck.module.css";
import { facts, personHex } from "./scenes";

export function RecapPoster({ recap: r, people, pair }: { recap: Recap; people: string[]; pair: boolean }) {
  const color = personHex(people);
  const rows = deckRanking(r);
  // 여섯 줄이면 글자와 간격을 줄여 긴 이름이 있어도 카드 안에 다 든다
  const tight = rows.length > 5;
  const [total, ...rest] = facts(r).slice(0, 5);
  return (
    <div aria-hidden className={s.posterHost}>
      <div data-recap-poster className={s.poster}>
        <div className={s.posterYear}>{r.year}</div>
        <div style={{ fontSize: 38, fontWeight: 900, lineHeight: 1.2, letterSpacing: "-0.02em" }}>{pair ? "우리 둘 결산" : "우리 방 결산"}</div>
        <div style={{ marginTop: 4, fontSize: 22, fontWeight: 900, lineHeight: 1.25 }}>{roomName(r.room, pair)}</div>
        <dl className={s.posterCard}>
          <dt>{total[0]}</dt>
          <dd style={{ fontSize: 46, letterSpacing: "-0.02em" }}>{total[1]}</dd>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 14px", marginTop: 10 }}>
            {rest.map(([k, value]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd style={textUnits(value) > 9 ? { fontSize: 16, lineHeight: 1.25 } : undefined}>{value}</dd>
              </div>
            ))}
          </div>
        </dl>
        <div className={s.posterCard} style={{ marginTop: 12, ...(tight && { paddingBlock: 12 }), display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: tight ? 5 : 7, alignContent: "center", flex: "1 1 0", minHeight: 0, overflow: "hidden" }}>
          {rows.map((x, i) => (
            <div key={x.name}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: i === 0 ? (tight ? 22 : 24) : tight ? 15 : 16, fontWeight: 900, lineHeight: tight ? 1.2 : 1.25 }}>
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {i === 0 && "👑 "}
                  {x.name}
                </span>
                <span style={{ flexShrink: 0 }}>{formatPercent(x.share)}</span>
              </div>
              {!x.rest && (
              <div style={{ height: (i === 0 ? 12 : 8) - (tight ? 1 : 0), marginTop: 2, borderRadius: 6, background: "rgb(11 16 32 / 0.1)", overflow: "hidden" }}>
                <div style={{ width: `${(x.count / rows[0].count) * 100}%`, height: "100%", borderRadius: 6, background: color(x.name) }} />
              </div>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: 15, fontWeight: 700 }}>
          <span>
            {shortDay(r.from)} ~ {shortDay(r.to)}
          </span>
          <span>analytalk</span>
        </div>
      </div>
    </div>
  );
}

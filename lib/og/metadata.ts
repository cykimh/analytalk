// 공유 화면·데모의 <head> 메타(Open Graph, Twitter). 이미지는 같은 경로의 opengraph-image 파일 규칙이 붙인다.
// 그 주소를 절대 주소로 만들 metadataBase는 요청 헤더에서 읽는다(프록시 뒤라 x-forwarded-*). 이름은 넣지 않는다(OgFacts)
import "server-only";
import type { Metadata } from "next";
import { headers } from "next/headers";
import type { OgFacts } from "./facts";

/** 요청의 바깥 주소(없으면 null: 상대 주소로 둔다) */
export async function requestOrigin(): Promise<URL | null> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  try {
    return new URL(`${proto}://${host}`);
  } catch {
    return null;
  }
}

export function ogMetadata(facts: Pick<OgFacts, "title" | "description">, origin: URL | null, opts: { titlePrefix?: string } = {}): Metadata {
  const title = `${opts.titlePrefix ?? ""}${facts.title}`;
  return {
    ...(origin ? { metadataBase: origin } : {}),
    title: `${title} · analytalk`,
    description: facts.description,
    robots: { index: false, follow: false },
    openGraph: { type: "website", siteName: "analytalk", title, description: facts.description },
    twitter: { card: "summary_large_image", title, description: facts.description },
  };
}

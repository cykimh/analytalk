# analytalk

공통 인프라(sideinfra) 위의 앱. 인프라 구성·규칙은 [sideinfra/CLAUDE.md](../sideinfra/CLAUDE.md) 가 원본이다.

- 스택: Next.js 16 (App Router) + Supabase (`@supabase/supabase-js`, 서버 전용) + Tailwind CSS v4 + shadcn/ui (base-nova), Vercel 배포 (함수 리전 icn1)
- UI 컴포넌트 추가: `pnpm dlx shadcn@latest add <컴포넌트>` → `components/ui/` 에 코드로 들어온다 (직접 수정 가능)
- Supabase 스키마: `analytalk` (`lib/app.ts`의 `APP_SCHEMA`). 브라우저는 DB에 붙지 않고 API만 부른다
  - 서버 DB 접근은 `lib/server/privileged.ts`(service_role secret 키 클라이언트, `server-only`)와 `lib/server/repo.ts`(`AppRepo`)를 거친다. 라우트 본체 `lib/server/handlers/*`는 `lib/server/route.ts`가 `getRepo()`로 넘긴 `deps.repo`만 쓰고, 서버 페이지는 `getRepo()`를 직접 부른다
  - `getRepo()`: E2E 테스트 모드 → 고정 초대 코드(일반 `E2E_INVITE_CODE` + 관리자 `E2E_ADMIN_CODE`) `memoryRepo`, secret 키 있음 → Supabase, 개발에서 키 없음 → `memoryRepo`(재시작하면 사라짐), 프로덕션에서 키 없음 → 503
  - `memoryRepo`(E2E·키 없는 개발·테스트용)는 `sideinfra/supabase/migrations/*_analytalk_core.sql`의 함수 규칙을 재현한다. 규칙을 바꾸면 SQL·pgTAP·`repo.ts`·`repo.test.ts`를 함께 고친다
- **DB 변경은 이 저장소가 아니라 `sideinfra/supabase/migrations` 에 마이그레이션으로 추가한다.**
  모든 테이블은 RLS 를 켠다. analytalk 테이블은 정책이 0개라 service_role(secret 키)만 읽고 쓴다
- 로컬: `cp .env.example .env.local` 후 sideinfra 에서 `supabase status -o env` 값(API_URL·SECRET_KEY) 입력 → `pnpm dev`
  - 로컬 DB: sideinfra 에서 `supabase stop && supabase start`를 한 번 해야 로컬 PostgREST가 `analytalk` 스키마를 노출한다(config.toml 변경 반영)
- 확인: `/api/health` 가 `{"db":"ok"}` 를 돌려줘야 한다

## analytalk 규칙

- UI 작업 전에 [DESIGN.md](DESIGN.md)를 읽고 따른다
- 명령: `pnpm test`(vitest), `pnpm typecheck`, `pnpm test:e2e`(Playwright, dev 3100 / prod 3200), `pnpm check:fixtures`, `pnpm invite:add|revoke`(`--prod`는 `.env.production.local` 사용)
- 실측·평가(리포트 한 번 기준): `pnpm measure <파일> [--concept] [--tone] [--model] [--budget] [--runs] [--year] [--count-only | --check-limits] [--dry-run] [--prod] [--yes]`, `pnpm eval --dir <폴더> [--model id]… [--compare] [--tone t]… [--limit n] [--dry-run] [--prod] [--yes]`. `--dry-run`은 API·DB를 부르지 않고, `--count-only`는 무료 countTokens만
- e2e: 처음 한 번 `pnpm exec playwright install chromium webkit`. 기본은 dev 서버(3100), prod 프로젝트(CSP·헤더, `security.spec.ts`)는 `PW_PROD=1 pnpm test:e2e --project=prod-chromium --project=prod-webkit`
- 저장·전송: 원본 대화 파일과 전체 파싱 결과는 브라우저 밖으로 나가지 않는다. 페이로드의 `transcript`·`anchors`는 서버 메모리에서만 다루고 DB·Storage·로그(`console.*` 포함)에 남기지 않는다
- 업로더가 정한 표시 이름(실명일 수 있음)은 Anthropic API로 가고 DB에 30일, 공유 링크에 보인다. 그 밖의 곳(로그·`usage_events`·`claims`)에는 이름을 남기지 않는다
- 뺀 멤버의 메시지·이름·통계 키는 페이로드 어디에도 없다. 목록도 보내지 않는다
- 본문은 고치지 않는다(이름 치환 없음, 민감 주제 가림 없음). 전화·이메일·계좌·카드·주민번호·비밀번호(`[비번]`)는 가리고, 링크는 `[링크:host]`만 남긴다
- 유료 실행(`pnpm measure`의 기본·`--check-limits`, `pnpm eval`)은 실행마다 사용자 승인이고, 스크립트도 추정 원가·남은 주간 한도·DB 호스트를 찍고 y/N을 받는다(남은 한도가 모자라면 `--yes`여도 막는다). 쓴 돈은 케이스마다 원장(`record_script_usage`)에 바로 남는다. 결과 파일은 `~/Developer/analytalk-samples/`에만
- 연말결산(v4.0)은 통계만으로 `lib/recap/build.ts`가 센다. 통계 전체가 여러 해면 날짜·달로 나뉜 값만 쓰고, 시간대·칭호는 그해만 센 통계가 있을 때만 싣는다(v4.2부터 여러 해 대화의 페이로드 `stats.yearOnly`가 그 통계다). AI 리포트의 "올해만"은 페이로드 `recapYear`
- 넘겨 보는 결산(v4.1): 결산 주소를 열면 `RecapStage`가 전체 화면 `RecapDeck`(장면 `components/recap/scenes.tsx`, 차례 `lib/recap/deck.ts`)을 먼저 띄우고 뒤에 카드 화면 `RecapView`가 있다. 결산에 값을 더하면 두 화면을 함께 고친다
- 재미 순위(v4.2): 셈은 `lib/stats/fun.ts`(`stats.fun`, 이름·횟수·날짜만), 고르기·문구는 `lib/recap/fun.ts`. `fun`·`yearOnly`는 화면 전용이라 모델에게 보이지 않는다(`ScreenOnlyStats`). 예전 대화는 방 전체 기간으로 세고 `whole`로 밝힌다. `validate.ts`의 칸 순서는 `computeStats`가 넣는 순서와 같아야 한다(페이로드 해시)
- 방 유형·떡상 잠수·칼답(v4.4): 방 유형 `lib/recap/room.ts`와 상·하반기 견주기 `lib/recap/swing.ts`는 이미 저장된 통계로 화면에서 세므로 예전 결산에도 나온다. 사람 가리는 칼답은 `stats.fun.pace`(v4.4부터 만든 대화에만, 선택 칸)라서 다시 올려야 나온다. 카톡 파일의 시각은 분 단위라 답장 간격은 중앙값이 아니라 평균으로 초를 어림한다
- 연말결산만 만들기(v4.3): `POST /api/recaps`(`lib/server/handlers/recaps.ts`)가 이름·횟수·날짜 통계(`lib/recap/only.ts`의 `recapStats`)만 받아 `conversations` 1행을 만든다. AI·원가·월 한도·전역 정지와 상관없고 코드마다 하루 20개. 리포트 행(`episodes`)이 없고 `prompt_version`이 `recap-1`인 행이며 화면에서는 `report.status === "none"`(`NO_REPORT`)이다. 대화에서 나온 말이 든 통계 칸(`topWords`·`nicknames`·`monthKeywords`·`habits`·`unanswered`·`addressTerms`)은 보내지도 받지도 않는다(`validateRecapStats`)
- AI 결산 장면(v4.5): 리포트 호출 하나(`CALL_PARTS`의 `recap`, 지시 `lib/llm/recapGuide.ts`)가 사건·한마디·상·예언을 더 쓰고 `report.recap`에 저장한다(DB 변경 없음). 앞부분 캐시를 읽어 리포트마다 약 $0.15가 더 든다. 결산 철이고 그해 메시지 300개 이상일 때만 부르고, 실패해도 리포트는 `done`이다. 화면은 `lib/recap/ai.ts`의 `withAi`로 붙이고 결산만 만들기·`/try`에는 없다
- 결산만 보이는 링크(v4.5, `lib/server/recapLink.ts`·`POST /api/shares/recap`): 공유 토큰을 `SESSION_SECRET`에서 뽑은 키로 잠근 59글자 토큰이다. `loadSharedView`가 풀어 리포트 없이 이름·숫자 통계(`numbersOnly`)만 준다. DB에 남는 것이 없고 원래 링크를 폐기하면 같이 닫힌다. `SESSION_SECRET`을 바꾸면 이 링크들은 열리지 않는다
- `/try`(v4.0)는 초대 코드 없이 열리고 서버로 아무것도 보내지 않는다. API·DB·AI 호출을 붙이지 않는다
- 기본 모델은 Sonnet 5.6(v4.5, `DEFAULT_MODEL`). 5.5로 되돌리려면 `ANTHROPIC_MODEL=claude-sonnet-5-5`
- 되돌리기: Vercel env `ANTHROPIC_MODEL`·`INPUT_TOKEN_BUDGET`·`REPORT_MAX_TOKENS`·`ANTHROPIC_EFFORT`(Config 타입, 재배포 필요). 비우면 기본값(`lib/llm/settings.ts`)
- 실제 대화 파일은 커밋하지 않는다(공개 저장소). 테스트 파일은 줄 모양만 남긴 가짜 대화다
- 테스트 모드(E2E)는 `ANALYTALK_E2E === "1" && !process.env.VERCEL` 일 때만 켜진다. Vercel에서는 절대 켜지지 않는다
- 비밀값은 Vercel Sensitive 변수로 둔다. 에이전트는 `.env*`를 읽거나 쓰지 않는다(`.env.example`만 수정)
- 관리자(v3.5)는 초대 코드의 속성(`invites.admin`)이다. 세션의 코드가 `admin && !revoked`일 때만 `/admin`·`/api/admin/*`(`lib/server/handlers/admin.ts`의 `requireAdmin`). 관리자 코드는 운영 DB에서 직접 켜고, 코드 원문·해시·별칭은 저장소에 적지 않는다. 화면에서 만드는 코드는 관리자가 아니다(코드 원문은 만든 응답에 한 번만)

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

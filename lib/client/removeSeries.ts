// 연재(대화) 지우기: DELETE /api/conversations/[id] → 이 브라우저의 재시도용 페이로드와 '내 연재' 항목도 지운다.
// 대화 홈의 [지금 삭제]와 처음 화면 '내 연재'의 휴지통(v3.6, 2026-12-02 사용자)이 같이 쓴다.
// 404는 서버에서 지우지 못했다는 뜻이다: 이미 지워졌거나 만료됐거나, 지금 세션의 코드로 만든 대화가 아니다(다른 코드·지운 코드).
// 그래도 이 브라우저에서는 열 수 없으니 목록에서 빼되, 지웠다고 하지 않도록 "gone"으로 따로 알린다.
import { deletePayload } from "./idb";
import { forgetSeries } from "./recent";

type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

/** deleted = 서버에서 지웠다(204), gone = 서버에 이 세션의 대화가 없다(404, 목록에서만 뺐다), failed = 못 지웠다(목록 그대로) */
export type RemoveResult = "deleted" | "gone" | "failed";

/** 못 지웠을 때 두 화면이 같이 보이는 문구 */
export const DELETE_FAILED = "지우지 못했어요. 잠시 뒤 다시 시도해 주세요.";
/** 404로 목록에서만 뺐을 때(처음 화면 '내 연재') */
export const DELETE_GONE = "이미 지워졌거나 지금 코드로 만든 대화가 아니라서, 이 브라우저 목록에서만 뺐어요.";

export async function removeSeries(id: string, fetcher: Fetcher = (input, init) => fetch(input, init)): Promise<RemoveResult> {
  let result: RemoveResult;
  try {
    const res = await fetcher(`/api/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.status === 204) result = "deleted";
    else if (res.status === 404) result = "gone";
    else return "failed";
  } catch {
    return "failed";
  }
  await deletePayload(id).catch(() => undefined);
  forgetSeries(id);
  return result;
}

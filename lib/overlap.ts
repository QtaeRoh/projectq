import "server-only";
import type { getAdmin } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof getAdmin>;
export interface Keyword { k: string; band: number }

// 흔한 소재 낱말(서버 전용 표). 10분 동안 기억해 둡니다.
let kwCache: { at: number; list: Keyword[] } | null = null;
export async function loadKeywords(admin: Admin): Promise<Keyword[]> {
  if (kwCache && Date.now() - kwCache.at < 600_000) return kwCache.list;
  const { data } = await admin.from("sat_keywords").select("keyword,band").limit(2000);
  const list = (data ?? []).map((r) => ({ k: String(r.keyword).replace(/\s+/g, "").toLowerCase(), band: Number(r.band) }));
  kwCache = { at: Date.now(), list };
  return list;
}

// 겹침 검사: 제목에 들어 있는 낱말 가운데 가장 흔한 단계를 돌려줍니다(0 드묾 · 1 보통 · 2 흔함)
export function overlapOf(title: string, kws: Keyword[]): 0 | 1 | 2 {
  const t = title.replace(/\s+/g, "").toLowerCase();
  let band = 0;
  for (const w of kws) if (w.band > band && t.includes(w.k)) band = w.band;
  return band as 0 | 1 | 2;
}

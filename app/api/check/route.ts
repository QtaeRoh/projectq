import { NextResponse } from "next/server";
import { getAdmin, userFromRequest } from "@/lib/supabase/admin";
import { loadKeywords, overlapOf } from "@/lib/overlap";
import { topicKey } from "@/lib/types";

export const runtime = "nodejs";

// 내 주제 점검: 학생이 적은 주제가 앞선 학생들이 자주 다룬 소재인지 세 단계로만 알려 줍니다.
// AI를 부르지 않습니다. 어떤 낱말에 걸렸는지, 인원·등급은 내보내지 않습니다.
const WINDOW = 10 * 60_000;
const MAX = 20; // 한 회원이 10분 동안 점검할 수 있는 횟수(서버 인스턴스별로 셉니다)
const hits = new Map<string, number[]>();

export async function POST(req: Request) {
  let user;
  let admin;
  try {
    user = await userFromRequest(req);
    admin = getAdmin();
  } catch {
    return NextResponse.json({ error: "지금은 주제 점검을 쓸 수 없습니다." }, { status: 503 });
  }
  if (!user) return NextResponse.json({ error: "주제 점검은 로그인 후 쓸 수 있습니다." }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { title?: unknown } | null;
  const title = String(body?.title ?? "").replace(/\s+/g, " ").trim();
  if (title.length < 6 || title.length > 80) {
    return NextResponse.json({ error: "주제는 6자 이상 80자 이하로 적어 주세요." }, { status: 400 });
  }

  const now = Date.now();
  const mine = (hits.get(user.id) ?? []).filter((t) => now - t < WINDOW);
  if (mine.length >= MAX) return NextResponse.json({ error: "점검을 잠시 쉬었다가 다시 시도해 주세요." }, { status: 429 });
  mine.push(now);
  hits.set(user.id, mine);

  const sat = overlapOf(title, await loadKeywords(admin));
  // 같은 제목이 이미 다른 회원에게 추천되었거나 다른 회원이 고른 주제인지(누구인지는 내보내지 않습니다)
  const { data } = await admin.from("topic_claims").select("user_id").eq("topic_key", topicKey(title)).maybeSingle();
  const taken = !!data && data.user_id !== user.id;

  return NextResponse.json({ sat, taken });
}

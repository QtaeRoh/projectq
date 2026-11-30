import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getAdmin, userFromRequest } from "@/lib/supabase/admin";
import { limitsFor, recommendModelFor, type PlanId, type PriceTier } from "@/lib/plans";
import { buildCandidates, recommendPrompt } from "@/lib/recommend";
import { costUsd } from "@/lib/pricing";
import type { Profile, SubjectsFile } from "@/lib/types";

export const runtime = "nodejs";

let cache: SubjectsFile | null = null;
async function loadData(): Promise<SubjectsFile> {
  if (!cache) {
    const raw = await readFile(path.join(process.cwd(), "public/data/subjects.json"), "utf8");
    cache = JSON.parse(raw) as SubjectsFile;
  }
  return cache;
}

function monthStart() {
  // 한국 시간 기준 이번 달 1일 0시
  const now = new Date(Date.now() + 9 * 3600_000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 9 * 3600_000).toISOString();
}

export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });

  const admin = getAdmin();
  const [{ data: profile }, { data: sub }] = await Promise.all([
    admin.from("profiles").select("grade,track,dept,keywords,subjects").eq("id", user.id).single(),
    admin.from("subscriptions").select("plan,price_tier,status,coupon_until").eq("user_id", user.id).single(),
  ]);
  if (!profile) return NextResponse.json({ error: "프로필을 먼저 저장해 주세요." }, { status: 400 });

  const active = sub?.status === "active";
  const plan = (active ? sub?.plan : "free") as PlanId;
  const couponValid = sub?.price_tier === "coupon" && (!sub.coupon_until || new Date(sub.coupon_until) >= new Date());
  const tier: PriceTier = couponValid ? "coupon" : "list";
  const limit = limitsFor(plan, tier).recommend;

  const { count } = await admin
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("feature", "recommend")
    .gte("created_at", monthStart());
  const used = count ?? 0;
  if (used >= limit) {
    return NextResponse.json({ error: "이번 달 AI 추천 횟수를 모두 사용했습니다.", used, limit }, { status: 429 });
  }

  const p = profile as Profile;
  const cand = buildCandidates(await loadData(), p).slice(0, 14);
  if (!cand.length) return NextResponse.json({ error: "선택과목을 먼저 담아 주세요." }, { status: 400 });

  const model = recommendModelFor(plan, tier);
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model,
    max_tokens: 1200,
    messages: [{ role: "user", content: recommendPrompt(p, cand) }],
  });

  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let picks: { i: number; title: string; reason: string; question: string }[] = [];
  try {
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    picks = (json.picks ?? []).filter((x: { i: unknown }) => Number.isInteger(x.i) && cand[x.i as number]).slice(0, 3);
  } catch {
    picks = [];
  }

  const u = res.usage;
  await admin.from("ai_usage").insert({
    user_id: user.id,
    feature: "recommend",
    model,
    input_tokens: u.input_tokens,
    output_tokens: u.output_tokens,
    cache_read_tokens: u.cache_read_input_tokens ?? 0,
    cost_usd: costUsd(model, u.input_tokens, u.output_tokens, u.cache_read_input_tokens ?? 0),
  });

  return NextResponse.json({
    picks: picks.map((x) => ({ ...x, base: cand[x.i] })),
    used: used + 1,
    limit,
  });
}

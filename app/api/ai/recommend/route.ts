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

// 응답 형식을 고정합니다(구조화 출력). 번호는 후보 목록의 번호입니다.
const PICKS_SCHEMA = {
  type: "object",
  properties: {
    picks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          i: { type: "integer" },
          title: { type: "string" },
          reason: { type: "string" },
          question: { type: "string" },
        },
        required: ["i", "title", "reason", "question"],
        additionalProperties: false,
      },
    },
  },
  required: ["picks"],
  additionalProperties: false,
};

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
    .eq("counted", true)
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
  let res: Anthropic.Message;
  try {
    res = await client.messages.create({
      model,
      // 두 모델 모두 생각(thinking)이 기본으로 켜져 있고 그 토큰도 max_tokens에 들어갑니다.
      // 한도를 낮게 잡으면 답을 쓰기 전에 잘리므로 넉넉히 두고, 비용은 effort로 조절합니다.
      max_tokens: 16000,
      output_config: {
        effort: "low", // 후보 안에서 3개를 고르는 단순 작업
        format: { type: "json_schema", schema: PICKS_SCHEMA },
      },
      messages: [{ role: "user", content: recommendPrompt(p, cand) }],
    });
  } catch (e) {
    // 호출 자체가 실패하면 비용이 생기지 않으므로 기록하지 않습니다.
    if (e instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "지금은 요청이 많습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 503 });
    }
    if (e instanceof Anthropic.APIError) {
      console.error("AI 추천 호출 실패", e.status, e.message);
      return NextResponse.json({ error: "AI 추천을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요." }, { status: 502 });
    }
    throw e;
  }

  let picks: { i: number; title: string; reason: string; question: string }[] = [];
  // 잘리거나(max_tokens) 거절된(refusal) 응답은 JSON이 온전하지 않을 수 있어 읽지 않습니다.
  if (res.stop_reason === "end_turn") {
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    try {
      const json = JSON.parse(text);
      picks = (json.picks ?? []).filter((x: { i: unknown }) => Number.isInteger(x.i) && cand[x.i as number]).slice(0, 3);
    } catch {
      picks = [];
    }
  }
  const ok = picks.length > 0;
  if (!ok) console.error("AI 추천 결과 없음", { model, stop_reason: res.stop_reason, output_tokens: res.usage.output_tokens });

  // 결과를 주지 못한 호출도 원가 추적을 위해 기록하되, 월 한도에서는 빼지 않습니다.
  const u = res.usage;
  await admin.from("ai_usage").insert({
    user_id: user.id,
    feature: "recommend",
    model,
    input_tokens: u.input_tokens,
    output_tokens: u.output_tokens,
    cache_read_tokens: u.cache_read_input_tokens ?? 0,
    cost_usd: costUsd(model, u.input_tokens, u.output_tokens, u.cache_read_input_tokens ?? 0),
    counted: ok,
  });

  if (!ok) {
    return NextResponse.json(
      { error: "AI 추천을 만들지 못했습니다. 다시 시도해 주세요. 이번 요청은 횟수에서 빼지 않았습니다.", used, limit },
      { status: 502 },
    );
  }

  return NextResponse.json({
    picks: picks.map((x) => ({ ...x, base: cand[x.i] })),
    used: used + 1,
    limit,
  });
}

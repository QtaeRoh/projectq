import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getAdmin, userFromRequest } from "@/lib/supabase/admin";
import { limitsFor, recommendModelFor, type PlanId, type PriceTier } from "@/lib/plans";
import { buildCandidates, buildIngredients, recommendPrompt, type Candidate } from "@/lib/recommend";
import { costUsd } from "@/lib/pricing";
import { topicKey, type Profile, type SubjectsFile } from "@/lib/types";

export const runtime = "nodejs";

const WANT = 3; // 한 번에 내주는 주제 수
const FRESH_SPARE = 2; // 겹침 검사에서 떨어질 것을 대비해 더 받아 두는 새 주제 수

let cache: SubjectsFile | null = null;
async function loadData(): Promise<SubjectsFile> {
  if (!cache) {
    const raw = await readFile(path.join(process.cwd(), "public/data/subjects.json"), "utf8");
    cache = JSON.parse(raw) as SubjectsFile;
  }
  return cache;
}

type Admin = ReturnType<typeof getAdmin>;

// 흔한 소재 낱말(서버 전용 표). 10분 동안 기억해 둡니다.
let kwCache: { at: number; list: { k: string; band: number }[] } | null = null;
async function loadKeywords(admin: Admin) {
  if (kwCache && Date.now() - kwCache.at < 600_000) return kwCache.list;
  const { data } = await admin.from("sat_keywords").select("keyword,band").limit(2000);
  const list = (data ?? []).map((r) => ({ k: String(r.keyword).replace(/\s+/g, "").toLowerCase(), band: Number(r.band) }));
  kwCache = { at: Date.now(), list };
  return list;
}
// 겹침 검사: 제목에 들어 있는 낱말 가운데 가장 흔한 단계를 돌려줍니다(0 드묾 · 1 보통 · 2 흔함)
function overlapOf(title: string, kws: { k: string; band: number }[]): 0 | 1 | 2 {
  const t = title.replace(/\s+/g, "").toLowerCase();
  let band = 0;
  for (const w of kws) if (w.band > band && t.includes(w.k)) band = w.band;
  return band as 0 | 1 | 2;
}

// 이미 추천되었거나 누군가 고른 주제 키
async function claimedKeys(admin: Admin, keys: string[]) {
  if (!keys.length) return new Set<string>();
  const { data } = await admin.from("topic_claims").select("topic_key").in("topic_key", keys);
  return new Set((data ?? []).map((r) => r.topic_key as string));
}

// 응답 형식을 고정합니다(구조화 출력). 번호는 프롬프트에 준 목록의 번호입니다.
const text = { type: "string" };
const SCHEMA = {
  type: "object",
  properties: {
    picks: {
      type: "array",
      items: {
        type: "object",
        properties: { i: { type: "integer" }, title: text, reason: text, question: text },
        required: ["i", "title", "reason", "question"],
        additionalProperties: false,
      },
    },
    fresh: {
      type: "array",
      items: {
        type: "object",
        properties: { issue: { type: "integer" }, unit: { type: "integer" }, title: text, reason: text, question: text },
        required: ["issue", "unit", "title", "reason", "question"],
        additionalProperties: false,
      },
    },
  },
  required: ["picks", "fresh"],
  additionalProperties: false,
};

function monthStart() {
  // 한국 시간 기준 이번 달 1일 0시
  const now = new Date(Date.now() + 9 * 3600_000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 9 * 3600_000).toISOString();
}

interface Out {
  title: string;
  reason: string;
  question: string;
  fresh: boolean;
  issue?: string;
  unit?: string;
  base: { title: string; subj: string; track: string; sat?: 0 | 1 | 2 };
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
  if (!p.subjects.length) return NextResponse.json({ error: "선택과목을 먼저 담아 주세요." }, { status: 400 });
  const data = await loadData();

  // 1) 겹침 검사: 흔한 소재는 추천 후보에서 뺍니다.
  // 2) 전체 회원 통틀어 한 번만: 이미 추천되었거나 누군가 고른 주제도 뺍니다.
  const pool = buildCandidates(data, p).filter((c) => c.sat !== 2).slice(0, 60);
  const taken = await claimedKeys(admin, pool.map((c) => topicKey(c.title)));
  const cand: Candidate[] = pool.filter((c) => !taken.has(topicKey(c.title))).slice(0, 14);

  // 3) 남은 후보가 모자라면 시의성 이슈 × 교과 단원 × 학생 진로를 조합해 새 주제를 만듭니다.
  //    후보가 넉넉해도 한 개는 새로 조합해 목록이 계속 새로워지게 합니다.
  const ing = buildIngredients(data, p);
  const canFresh = ing.issues.length > 0 && ing.units.length > 0;
  const nPick = Math.min(cand.length, canFresh ? WANT - 1 : WANT);
  const nFresh = canFresh ? WANT - nPick : 0;
  if (nPick + nFresh === 0) {
    return NextResponse.json({ error: "지금 담은 과목으로는 새로 추천할 주제가 없습니다. 과목이나 관심 키워드를 바꿔 보세요.", used, limit }, { status: 409 });
  }

  const model = recommendModelFor(plan, tier);
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  let res: Anthropic.Message;
  try {
    res = await client.messages.create({
      model,
      // 두 모델 모두 생각(thinking)이 기본으로 켜져 있고 그 토큰도 max_tokens에 들어갑니다.
      // 한도를 낮게 잡으면 답을 쓰기 전에 잘리므로 넉넉히 두고, 비용은 effort로 조절합니다.
      max_tokens: 16000,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: recommendPrompt(p, cand, ing, nPick, nFresh ? nFresh + FRESH_SPARE : 0) }],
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

  const out: Out[] = [];
  // 잘리거나(max_tokens) 거절된(refusal) 응답은 JSON이 온전하지 않을 수 있어 읽지 않습니다.
  if (res.stop_reason === "end_turn") {
    try {
      const json = JSON.parse(res.content.map((b) => (b.type === "text" ? b.text : "")).join(""));
      const seen = new Set<string>();
      // 후보에서 고른 주제: 번호가 후보 안에 있는 것만 받습니다.
      for (const x of (json.picks ?? []) as { i: number; title: string; reason: string; question: string }[]) {
        const c = Number.isInteger(x.i) ? cand[x.i] : undefined;
        if (!c || seen.has(c.title) || out.length >= nPick) continue;
        seen.add(c.title);
        out.push({ title: String(x.title || c.title).slice(0, 90), reason: x.reason, question: x.question, fresh: false, base: { title: c.title, subj: c.subj, track: c.track, sat: c.sat } });
      }
      // 새로 조합한 주제: 재료 번호가 맞고, 겹침 검사를 통과하고, 아직 아무에게도 추천되지 않은 것만 받습니다.
      const kws = nFresh ? await loadKeywords(admin) : [];
      const fresh = ((json.fresh ?? []) as { issue: number; unit: number; title: string; reason: string; question: string }[])
        .map((x) => ({ ...x, title: String(x.title ?? "").replace(/\s+/g, " ").trim() }))
        .filter((x) => ing.issues[x.issue] && ing.units[x.unit] && x.title.length >= 10 && x.title.length <= 80 && !seen.has(x.title));
      const freshTaken = await claimedKeys(admin, fresh.map((x) => topicKey(x.title)));
      let got = 0;
      for (const x of fresh) {
        if (got >= nFresh) break;
        const sat = overlapOf(x.title, kws);
        if (sat === 2 || freshTaken.has(topicKey(x.title)) || seen.has(x.title)) continue;
        seen.add(x.title);
        got++;
        const u = ing.units[x.unit];
        out.push({ title: x.title, reason: x.reason, question: x.question, fresh: true, issue: ing.issues[x.issue].issue, unit: u.unit, base: { title: x.title, subj: u.subj, track: p.track || ing.issues[x.issue].track, sat } });
      }
    } catch {
      out.length = 0;
    }
  }

  // 추천 이력에 올립니다. 같은 순간 다른 회원에게 먼저 추천된 주제는 여기서 걸러집니다.
  let final: Out[] = [];
  if (out.length) {
    const { data: claimed, error } = await admin
      .from("topic_claims")
      .upsert(
        out.map((o) => ({ topic_key: topicKey(o.base.title), title: o.base.title, subject: o.base.subj, track: o.base.track, source: o.fresh ? "ai_new" : "ai", user_id: user.id })),
        { onConflict: "topic_key", ignoreDuplicates: true },
      )
      .select("topic_key");
    if (error) console.error("추천 이력 기록 실패", error.message);
    const ok = new Set((claimed ?? []).map((r) => r.topic_key as string));
    final = out.filter((o) => ok.has(topicKey(o.base.title)));
    // 받은 추천을 계정에 보관합니다. 한 번 나간 주제는 다시 추천되지 않으므로 회원이 언제든 다시 볼 수 있어야 합니다.
    if (final.length) {
      const { error: keepErr } = await admin.from("ai_recs").upsert(
        final.map((o) => ({
          user_id: user.id,
          topic_key: topicKey(o.base.title),
          title: o.title,
          base_title: o.base.title,
          subject: o.base.subj,
          track: o.base.track,
          sat: o.base.sat ?? null,
          reason: o.reason,
          question: o.question,
          issue: o.issue ?? null,
          unit: o.unit ?? null,
          fresh: o.fresh,
        })),
        { onConflict: "user_id,topic_key", ignoreDuplicates: true },
      );
      if (keepErr) console.error("받은 추천 보관 실패", keepErr.message);
    }
  }
  const ok = final.length > 0;
  if (!ok) console.error("AI 추천 결과 없음", { model, stop_reason: res.stop_reason, output_tokens: res.usage.output_tokens, parsed: out.length });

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

  return NextResponse.json({ picks: final, used: used + 1, limit });
}

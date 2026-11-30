// 요금제 설정 — 예산 시트(선택과목 진로 탐색기 사업 예산안)의 확정안과 같게 유지합니다.
// 정가 = 현재안, 쿠폰가 = 인하안 B. 가격은 부가세 포함 원화입니다.

export type PlanId = "free" | "basic" | "premium";
export type PriceTier = "list" | "coupon";
export type AiFeature = "recommend" | "feedback" | "report";

export const MODELS = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-5",
} as const;

type Limits = Record<AiFeature, number>;

export interface PlanTier {
  price: number; // 월 구독료(부가세 포함)
  limits: Limits; // 월 한도
  recommendModel: (typeof MODELS)[keyof typeof MODELS];
}

export const PLANS: Record<Exclude<PlanId, "free">, Record<PriceTier, PlanTier>> = {
  basic: {
    list: { price: 9900, limits: { recommend: 20, feedback: 0, report: 0 }, recommendModel: MODELS.haiku },
    coupon: { price: 4900, limits: { recommend: 10, feedback: 0, report: 0 }, recommendModel: MODELS.haiku },
  },
  premium: {
    list: { price: 24900, limits: { recommend: 100, feedback: 40, report: 4 }, recommendModel: MODELS.sonnet },
    coupon: { price: 12900, limits: { recommend: 40, feedback: 20, report: 1 }, recommendModel: MODELS.haiku },
  },
};

// 무료 회원: AI 맞춤 추천 체험 월 3회
export const FREE_LIMITS: Limits = { recommend: 3, feedback: 0, report: 0 };

export function limitsFor(plan: PlanId, tier: PriceTier): Limits {
  if (plan === "free") return FREE_LIMITS;
  return PLANS[plan][tier].limits;
}

export function recommendModelFor(plan: PlanId, tier: PriceTier) {
  if (plan === "free") return MODELS.haiku;
  return PLANS[plan][tier].recommendModel;
}

// 진로역량 피드백은 정가·쿠폰 모두 Sonnet 5.5 + 프롬프트 캐싱, 추천서는 배치 API로 처리합니다(예산 시트 가정).
export const FEEDBACK_MODEL = MODELS.sonnet;
export const REPORT_MODEL = MODELS.sonnet;

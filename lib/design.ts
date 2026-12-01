// 6단계 탐구 설계: 화면 여러 곳(설계 코칭, 내 탐구 보관함)이 함께 씁니다.
export const STAGES = ["문제제기", "설계", "실행", "분석", "해석", "성찰"] as const;

// 주제에 설계 자료가 없을 때 보여 주는 단계별 안내
export const STAGE_HINT: Record<string, string> = {
  문제제기: "수업에서 생긴 궁금증을 질문 한 문장으로 적습니다.",
  설계: "무엇을 어떤 자료와 방법으로 확인할지 정합니다.",
  실행: "자료를 모으거나 직접 재 봅니다.",
  분석: "모은 자료를 표나 그래프로 정리합니다.",
  해석: "결과가 처음 질문에 무엇을 답하는지 적습니다.",
  성찰: "한계와 다음에 확인할 것을 남깁니다.",
};

// 6단계 탐구 설계 문장을 단계별로 나눕니다
export function stages(design: string): [string, string][] {
  // 형식 1: "문제제기: … 설계: …"
  const parts = design.split(new RegExp(`(${STAGES.join("|")}):`)).map((x) => x.trim());
  const out: [string, string][] = [];
  for (let i = 1; i < parts.length - 1; i += 2) if (parts[i + 1]) out.push([parts[i], parts[i + 1]]);
  if (out.length >= 3) return out;
  // 형식 2: "…에서 출발한다(문제제기). …을 만든다(설계)."
  const tail: [string, string][] = [];
  for (const m of design.matchAll(/([^()]+?)\((문제제기|설계|실행|분석|해석|성찰)\)\.?/g)) {
    const text = m[1].replace(/^[\s.]+/, "").trim();
    if (text) tail.push([m[2], /[.다]$/.test(text) ? text.replace(/([^.])$/, "$1.") : text]);
  }
  if (tail.length >= 3) return tail;
  // 형식 3: 단계 표시가 없는 줄글 → 문장 순서대로 번호를 붙입니다
  const sentences = design.split(/(?<=다\.)\s+/).map((x) => x.trim()).filter(Boolean);
  return sentences.length >= 3 ? sentences.map((x, i) => [`${i + 1}단계`, x] as [string, string]) : out;
}

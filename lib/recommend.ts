import type { Profile, SubjectsFile } from "./types";
import { COMMON_GROUP, sideOf, trackLabel } from "./types";

export interface Candidate {
  title: string;
  subj: string;
  track: string;
  kind: "topic" | "issue";
  score: number;
  why: string[];
  unit: string;
  issue: string;
  sat?: 0 | 1 | 2;
}

// 규칙 기반 맞춤 랭킹. 화면(무료)과 AI 추천의 후보 목록에 같이 씁니다.
export function buildCandidates(data: SubjectsFile, p: Profile): Candidate[] {
  const kws = p.keywords
    .split(/[,\s]+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 2);
  const out: Candidate[] = [];
  for (const s of p.subjects) {
    const v = data.subjects[s];
    if (!v) continue;
    const hasTrack = v.tracks.some((t) => t.track === p.track);
    // 고1 공통과목: 세부 계열 하나로 좁히지 않고 같은 쪽(문과·이과) 계열 전체에서 고릅니다.
    const common = v.group === COMMON_GROUP;
    const side = sideOf(p.track);
    for (const t of v.tracks) {
      if (common) {
        if (side && sideOf(t.track) !== side) continue;
      } else if (p.track && hasTrack && t.track !== p.track) continue;
      const exact = !!p.track && t.track === p.track;
      const tm = common ? true : !p.track || t.track === p.track;
      const dm = !common && !!p.dept && t.depts.some((d) => d.name.includes(p.dept) || p.dept.includes(d.name));
      const add = (title: string, text: string, g: number | null, exp: boolean, kind: Candidate["kind"], unit: string, issue: string, sat?: 0 | 1 | 2) => {
        const hits = kws.filter((w) => text.includes(w));
        // 공통과목은 같은 쪽이면 3점, 희망 계열과 정확히 같으면 1점만 더해 넓게 섞이게 합니다
        const score = (common ? 3 + (exact ? 1 : 0) : tm ? 4 : 0) + (dm ? 2 : 0) + hits.length * 3 + (g === p.grade ? 2 : 0) + (exp ? 0 : 1) + (kind === "issue" ? 1 : 0) + (sat === 0 ? 1 : sat === 2 ? -1 : 0);
        const why: string[] = [];
        // 세부 계열 이름은 붙이지 않습니다(공통과목 주제는 한 계열에 묶이지 않는 넓은 주제로 안내)
        if (common) why.push(side ? `${side} 계열 전반에서 통하는 주제` : "여러 계열에서 두루 통하는 주제");
        else if (tm && p.track) why.push("희망 계열 " + trackLabel(t.track));
        if (dm) why.push(p.dept + " 연계");
        hits.forEach((h) => why.push(`관심 키워드 '${h}'`));
        if (g === p.grade) why.push(`고${p.grade} 수준`);
        if (kind === "issue") why.push("최근 이슈: " + issue);
        if (sat === 0) why.push("겹침이 적은 소재");
        out.push({ title, subj: s, track: t.track, kind, score, why, unit, issue, sat });
      };
      t.topics.forEach((x) => add(x.t, `${x.t} ${x.q} ${x.unit}`, x.g, x.exp, "topic", x.unit, "", x.sat));
      t.issues.forEach((x) => add(x.title, `${x.title} ${x.issue} ${x.how}`, null, false, "issue", "", x.issue));
    }
  }
  const seen = new Set<string>();
  const ranked = out
    .sort((a, b) => b.score - a.score)
    .filter((x) => (seen.has(x.title) ? false : (seen.add(x.title), true)));
  // 공통과목 주제는 한 계열에 몰리지 않게 다시 줄 세웁니다: 같은 과목·계열에서 이미 뽑힌 수만큼 점수를 깎아 고릅니다.
  const isCommon = (c: Candidate) => data.subjects[c.subj]?.group === COMMON_GROUP;
  if (!ranked.some(isCommon)) return ranked;
  const used = new Map<string, number>();
  const rest = [...ranked];
  const mixed: Candidate[] = [];
  while (rest.length) {
    let best = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < rest.length && i < 80; i++) {
      const c = rest[i];
      const adj = c.score - (isCommon(c) ? 1.5 * (used.get(`${c.subj}|${c.track}`) ?? 0) : 0);
      if (adj > bestScore) {
        bestScore = adj;
        best = i;
      }
    }
    const [c] = rest.splice(best, 1);
    if (isCommon(c)) used.set(`${c.subj}|${c.track}`, (used.get(`${c.subj}|${c.track}`) ?? 0) + 1);
    mixed.push(c);
  }
  return mixed;
}

// 새 주제를 조합할 재료: 학생의 과목·계열에 걸리는 시의성 이슈와 교과 단원
export interface Ingredients {
  issues: { issue: string; why: string; subj: string; track: string }[];
  units: { subj: string; unit: string }[];
}

export function buildIngredients(data: SubjectsFile, p: Profile): Ingredients {
  const issues: Ingredients["issues"] = [];
  const units: Ingredients["units"] = [];
  const seenI = new Set<string>();
  const seenU = new Set<string>();
  for (const s of p.subjects) {
    const v = data.subjects[s];
    if (!v) continue;
    const hasTrack = v.tracks.some((t) => t.track === p.track);
    const common = v.group === COMMON_GROUP;
    const side = sideOf(p.track);
    for (const t of v.tracks) {
      if (common) {
        if (side && sideOf(t.track) !== side) continue;
      } else if (p.track && hasTrack && t.track !== p.track) continue;
      for (const x of t.issues) {
        if (seenI.has(x.issue)) continue;
        seenI.add(x.issue);
        issues.push({ issue: x.issue, why: x.why, subj: s, track: t.track });
      }
      for (const x of t.topics) {
        // 교과서·출판사 표기는 빼고 단원만 남깁니다
        const unit = x.unit.replace(/\(.*?\)/g, "").trim();
        const key = `${s}|${unit}`;
        if (!unit || seenU.has(key)) continue;
        seenU.add(key);
        units.push({ subj: s, unit });
      }
    }
  }
  return { issues: issues.slice(0, 12), units: units.slice(0, 16) };
}

// nPick개는 후보에서 고르고, nFresh개는 재료를 조합해 새로 만듭니다.
export function recommendPrompt(p: Profile, cand: Candidate[], ing: Ingredients, nPick: number, nFresh: number): string {
  const student = `학생: 고${p.grade}, 희망 계열 ${p.track ? trackLabel(p.track) : "미정"}, 희망 학과 ${p.dept || "미정"}, 관심 키워드 ${p.keywords || "없음"}, 선택과목 ${p.subjects.join(", ")}`;
  const parts = [
    `당신은 고등학생 탐구 주제 컨설턴트입니다. 아래 학생에게 맞는 탐구 주제를 정합니다.
공통 규칙: 모든 문장은 '~니다'로 끝나는 정중한 설명체로 씁니다. 과장된 수식어를 쓰지 않습니다. 고등학생이 학교 수업과 공개 자료로 할 수 있는 범위를 넘지 않습니다. 실험 기자재가 꼭 필요한 주제로 만들지 않습니다. 보고서나 생활기록부에 들어갈 문장을 대신 써 주지 않습니다. 이유(2문장)와 진로역량을 점검하는 질문(1개)만 씁니다.
${student}`,
  ];
  if (p.grade === 1) {
    const side = sideOf(p.track);
    parts.push(`고1 원칙: 공통과목 주제는 특정 학과 하나에 좁히지 않습니다. ${side ? side + " 계열 전반" : "여러 계열"}에서 두루 통하는 넓은 방향으로 고르고, 서로 다른 방향의 주제가 섞이게 합니다. 희망 학과는 이유를 쓸 때 "이런 쪽으로도 이어질 수 있다"는 정도로만 언급합니다.`);
  }
  if (nPick > 0) {
    parts.push(`[고르기] 아래 후보에서 이 학생에게 가장 맞는 주제를 ${nPick}개 고릅니다. 반드시 후보 번호 안에서만 고릅니다. 제목은 학생의 관심 키워드가 드러나게 조금 다듬되 원래 탐구 대상은 바꾸지 않습니다.
후보:
${cand
  .map((c, i) => `${i}. [${c.subj}/${c.kind === "issue" ? "시의성" : "교과"}] ${c.title}${c.unit ? " (단원: " + c.unit + ")" : ""}${c.issue ? " (이슈: " + c.issue + ")" : ""}`)
  .join("\n")}`);
  }
  if (nFresh > 0) {
    parts.push(`[새로 만들기] 아래 이슈 하나와 단원 하나를 골라 이 학생의 희망 학과와 이어지는 새 탐구 주제를 ${nFresh}개 만듭니다. 서로 다른 이슈나 단원을 씁니다.
새 주제 규칙: 제목은 80자 이내로, 무엇을 무엇으로 확인하는지가 드러나게 씁니다(예: "~가 ~에 미치는 영향을 ~ 자료로 비교"). 이슈 설명에 적힌 사실만 쓰고, 통계 수치·기관·논문·책 이름을 지어내지 않습니다. 누구나 쓰는 넓은 낱말(인공지능, 기후변화, 빅데이터 같은 말)만으로 된 제목을 피하고 대상과 범위를 좁힙니다. 위 후보와 같은 주제를 다시 만들지 않습니다.
이슈:
${ing.issues.map((x, i) => `${i}. ${x.issue}${x.why ? " — " + x.why : ""}`).join("\n")}
단원:
${ing.units.map((x, i) => `${i}. [${x.subj}] ${x.unit}`).join("\n")}`);
  }
  parts.push(`JSON만 출력합니다. picks에는 고른 주제 ${nPick}개(i는 후보 번호), fresh에는 새로 만든 주제 ${nFresh}개(issue는 이슈 번호, unit은 단원 번호)를 넣습니다. 해당이 없으면 빈 배열로 둡니다.`);
  return parts.join("\n\n");
}

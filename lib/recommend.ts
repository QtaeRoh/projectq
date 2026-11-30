import type { Profile, SubjectsFile } from "./types";
import { trackLabel } from "./types";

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
    for (const t of v.tracks) {
      if (p.track && hasTrack && t.track !== p.track) continue;
      const tm = !p.track || t.track === p.track;
      const dm = !!p.dept && t.depts.some((d) => d.name.includes(p.dept) || p.dept.includes(d.name));
      const add = (title: string, text: string, g: number | null, exp: boolean, kind: Candidate["kind"], unit: string, issue: string, sat?: 0 | 1 | 2) => {
        const hits = kws.filter((w) => text.includes(w));
        const score = (tm ? 4 : 0) + (dm ? 2 : 0) + hits.length * 3 + (g === p.grade ? 2 : 0) + (exp ? 0 : 1) + (kind === "issue" ? 1 : 0) + (sat === 0 ? 1 : sat === 2 ? -1 : 0);
        const why: string[] = [];
        if (tm && p.track) why.push("희망 계열 " + trackLabel(t.track));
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
  return out
    .sort((a, b) => b.score - a.score)
    .filter((x) => (seen.has(x.title) ? false : (seen.add(x.title), true)));
}

export function recommendPrompt(p: Profile, cand: Candidate[]): string {
  return `당신은 고등학생 탐구 주제 컨설턴트입니다. 아래 학생 정보와 후보 주제 목록을 보고, 이 학생에게 가장 맞는 주제 3개를 고르세요.
규칙: 반드시 후보 번호 안에서만 고릅니다. 제목은 학생의 관심 키워드가 드러나게 고등학생 수준으로 조금 다듬되 원래 탐구 대상은 바꾸지 않습니다. 실험 기자재가 필요한 방향으로 바꾸지 않습니다. 모든 문장은 '~니다'로 끝나는 정중한 설명체로 씁니다. 과장된 수식어를 쓰지 않습니다. '흔한 소재'로 표시된 후보는 다른 후보가 뚜렷이 못할 때만 고르고, 고른다면 이유에 어떤 점을 달리 보면 좋은지 적습니다. 보고서나 생활기록부에 들어갈 문장을 대신 써 주지 않습니다. 이유와 질문만 씁니다.
학생: 고${p.grade}, 희망 계열 ${p.track ? trackLabel(p.track) : "미정"}, 희망 학과 ${p.dept || "미정"}, 관심 키워드 ${p.keywords || "없음"}, 선택과목 ${p.subjects.join(", ")}
후보:
${cand
  .map((c, i) => `${i}. [${c.subj}/${c.kind === "issue" ? "시의성" : "교과"}] ${c.title}${c.unit ? " (단원: " + c.unit + ")" : ""}${c.issue ? " (이슈: " + c.issue + ")" : ""}${c.sat === 2 ? " (흔한 소재)" : ""}`)
  .join("\n")}
JSON만 출력합니다: {"picks":[{"i":후보번호,"title":"다듬은 제목","reason":"이 학생에게 맞는 이유 2문장","question":"이 주제로 진로역량을 점검하는 질문 1개"}]}`;
}

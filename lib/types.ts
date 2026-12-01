// public/data/subjects.json 의 구조입니다. (docs/prototype/build_data.py 로 생성)

export interface Dept {
  name: string;
  level: "핵심" | "권장" | "도움" | "";
  why: string;
}

export interface Topic {
  t: string; // 주제명
  g: number; // 권장 학년
  unit: string; // 출발 단원
  point: string; // 평가 관점
  type: string;
  q: string; // 핵심 질문
  ext: string; // 이어 가기
  exp: boolean; // 실험 필요 여부
  sat?: 0 | 1 | 2; // 겹침 정도: 0 드묾 · 1 보통 · 2 흔함 (앞선 학생 기록 기준, 숫자·등급은 화면에 쓰지 않습니다)
  alt?: string; // 흔한 소재일 때 방향을 바꾸는 제안
  next?: string; // 다음 학년에 이어 갈 주제
  nextWhy?: string;
  design?: string; // 6단계 탐구 설계 (문제제기→설계→실행→분석→해석→성찰)
  src?: string; // 자료원·도구
  warn?: string; // 주의사항
}

export interface Issue {
  issue: string;
  why: string;
  title: string;
  how: string;
}

export interface TrackData {
  track: string;
  label: string;
  depts: Dept[];
  topics: Topic[];
  issues: Issue[];
}

export interface SubjectData {
  group: string;
  kind: string;
  tracks: TrackData[];
  exam: { q: string; concept: string; type: string }[];
}

export interface SubjectsFile {
  subjects: Record<string, SubjectData>;
}

export interface Profile {
  grade: 1 | 2 | 3;
  track: string;
  dept: string;
  keywords: string;
  subjects: string[];
}

// public/data/guide.json — 과목 선택 도우미
export interface GuideSubject { name: string; group: string; kind: string; core: number; rec: number; help: number }
export interface GuideDept { name: string; track: string; core: string[]; rec: string[]; help: string[] }
export interface GuideFile {
  tracks: Record<string, { label: string; depts: number; subjects: GuideSubject[] }>;
  depts: GuideDept[];
}

// public/data/flows.json — 3개년 탐구 흐름 예시
export interface FlowStep { g: 1 | 2 | 3; topic: string; role: string; subj: string; alt: string; book: string }
export interface Flow { track: string; sub: string; name: string; steps: FlowStep[]; logic: string; caution: string }
export interface FlowsFile { flows: Flow[] }

export interface DataMeta { version: string; asOf: string; generated: string; subjects: number; topics: number; issues: number; depts: number; flows: number }

// 겹침 정도를 문장으로 풉니다. 인원·등급은 쓰지 않습니다.
export const OVERLAP: Record<0 | 1 | 2, { word: string; text: string; pct: number }> = {
  0: { word: "드묾", text: "앞선 학생들이 드물게 다룬 소재입니다", pct: 14 },
  1: { word: "보통", text: "앞선 학생들이 가끔 다룬 소재입니다", pct: 48 },
  2: { word: "흔함", text: "앞선 학생들이 자주 다룬 소재라 접근을 달리하는 편이 좋습니다", pct: 86 },
};

export const TRACKS: [string, string][] = [
  ["인문", "인문·어문"],
  ["사회과학", "사회과학"],
  ["상경·경영", "상경·경영"],
  ["자연과학", "자연과학"],
  ["공학", "공학"],
  ["의약·보건", "의약·보건"],
  ["사범·교육", "사범·교육"],
  ["예체능", "예체능"],
  ["농생명·생활", "농생명·생활"],
  ["자율·융합", "자율·융합"],
];

// 고1 공통과목은 세부 계열이 아니라 문과·이과 단위로 넓게 봅니다.
// 예체능·자율·융합과 계열 미정은 어느 쪽에도 묶지 않고 전체에서 고릅니다.
export const COMMON_GROUP = "공통과목";
const SIDE: Record<string, "문과" | "이과"> = {
  "인문": "문과", "사회과학": "문과", "상경·경영": "문과", "사범·교육": "문과",
  "자연과학": "이과", "공학": "이과", "의약·보건": "이과", "농생명·생활": "이과",
};
export const sideOf = (track: string): "문과" | "이과" | null => SIDE[track] ?? null;

export const trackLabel = (t: string) => TRACKS.find((x) => x[0] === t)?.[1] ?? t;

// 주제 키: 주제명 해시. DB 내부 ID는 화면·저장소 어디에도 쓰지 않습니다.
export function topicKey(title: string): string {
  let h = 5381;
  for (const c of title) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  return "k" + (h >>> 0).toString(36);
}

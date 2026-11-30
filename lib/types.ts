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
  grade: 2 | 3;
  track: string;
  dept: string;
  keywords: string;
  subjects: string[];
}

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

export const trackLabel = (t: string) => TRACKS.find((x) => x[0] === t)?.[1] ?? t;

// 주제 키: 주제명 해시. DB 내부 ID는 화면·저장소 어디에도 쓰지 않습니다.
export function topicKey(title: string): string {
  let h = 5381;
  for (const c of title) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  return "k" + (h >>> 0).toString(36);
}

import { readFileSync } from "node:fs";
import { join } from "node:path";
import Landing, { type Sample } from "@/components/Landing";
import type { SubjectsFile } from "@/lib/types";

const read = <T,>(name: string) => JSON.parse(readFileSync(join(process.cwd(), "public", "data", name), "utf8")) as T;

// 첫 화면(서비스 소개). 예시 주제는 빌드할 때 사이트 데이터에서 읽습니다.
export default function Page() {
  const { subjects } = read<SubjectsFile>("subjects.json");
  const samples: Sample[] = [];
  for (const name of ["확률과 통계", "생명과학", "사회와 문화"]) {
    const tr = subjects[name]?.tracks.find((t) => t.topics.some((x) => x.sat === 0 && x.q));
    const x = tr?.topics.find((t) => t.sat === 0 && t.q);
    if (tr && x) samples.push({ subject: name, track: tr.label, t: x.t, q: x.q, unit: x.unit });
  }
  return <Landing samples={samples} />;
}

import type { Metadata } from "next";
import Guide from "@/components/Guide";

export const metadata: Metadata = {
  title: "과목 선택 도우미 · 선택과목 진로 탐색기",
  description: "희망 학과에서 대학이 핵심·권장으로 꼽은 선택과목을 확인합니다.",
};

export default function Page() {
  return <Guide />;
}

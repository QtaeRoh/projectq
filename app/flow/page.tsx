import type { Metadata } from "next";
import FlowView from "@/components/FlowView";

export const metadata: Metadata = {
  title: "3개년 탐구 흐름 · 선택과목 진로 탐색기",
  description: "고른 주제를 학년별로 놓고 다음 학년으로 이어 갈 길을 살펴봅니다.",
};

export default function Page() {
  return <FlowView />;
}

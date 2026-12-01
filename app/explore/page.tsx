import type { Metadata } from "next";
import Explorer from "@/components/Explorer";

export const metadata: Metadata = {
  title: "주제 찾기 · 선택과목 진로 탐색기",
  description: "내 진로를 저장하고 과목을 담으면 맞춤 탐구 주제가 나옵니다.",
};

export default function Page() {
  return <Explorer />;
}

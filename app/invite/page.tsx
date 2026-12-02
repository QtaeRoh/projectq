import type { Metadata } from "next";
import Invite from "@/components/Invite";

export const metadata: Metadata = {
  title: "초대하기 · 선택과목 진로 탐색기",
  description: "기존 회원이 가입할 분의 이메일 주소로 초대 번호를 만듭니다.",
};

export default function Page() {
  return <Invite />;
}

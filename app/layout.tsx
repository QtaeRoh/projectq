import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "선택과목 진로 탐색기",
  description: "선택과목을 고르면 진로별 탐구 방향과 시의성·진로역량 질문을 보여 주는 서비스입니다.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Gothic+A1:wght@500;700;800&family=Noto+Sans+KR:wght@400;500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}

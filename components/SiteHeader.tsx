"use client";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import { clearLocal, rememberPage } from "@/lib/store";

const PLAN_LABEL: Record<string, string> = { free: "무료", basic: "베이직", premium: "프리미엄" };
const NAV: [string, string][] = [
  ["/explore", "주제 찾기"],
  ["/guide", "과목 선택 도우미"],
  ["/flow", "3개년 탐구 흐름"],
  ["/box", "내 탐구 보관함"],
];

// 모든 화면이 함께 쓰는 적색 띠: 서비스 이름, 메뉴, 로그인 상태
// children을 주면 제목 대신 그 내용을 띠 안에 넣습니다(첫 화면)
export default function SiteHeader({ current, title, lead, children }: { current: string; title?: string; lead?: string; children?: React.ReactNode }) {
  const sb = getSupabase();
  const [session, setSession] = useState<Session | null>(null);
  const [plan, setPlan] = useState("");

  useEffect(() => {
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  useEffect(() => {
    if (!sb || !session) return setPlan("");
    sb.from("subscriptions").select("plan,status").eq("user_id", session.user.id).single().then(({ data }) => {
      setPlan(data && data.status === "active" ? data.plan : "free");
    });
  }, [sb, session]);

  return (
    <header className="band hero">
      <div className="wrap">
        <div className="topbar">
          <a className="brand" href="/">선택과목 진로 탐색기</a>
          <nav className="menu" aria-label="주요 메뉴">
            {NAV.map(([href, label]) => (
              <a key={href} href={href} aria-current={href === current ? "page" : undefined}>{label}</a>
            ))}
          </nav>
          <div className="user">
            {sb && (session ? (
              <>
                {plan && <span className="plan">{PLAN_LABEL[plan] ?? plan}</span>}
                <span className="email">{session.user.email}</span>
                <a href="/invite">초대하기</a>
                <button onClick={async () => { await sb.auth.signOut(); clearLocal(); window.location.href = "/"; }}>로그아웃</button>
              </>
            ) : (
              <a href="/login" onClick={rememberPage}>로그인</a>
            ))}
          </div>
        </div>
        {children ?? <><h1>{title}</h1>{lead && <p>{lead}</p>}</>}
      </div>
    </header>
  );
}

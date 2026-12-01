"use client";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { load } from "@/lib/store";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const sb = getSupabase();

  useEffect(() => {
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => {
      if (data.session) window.location.replace(load<string>("afterLogin", "") || "/explore");
    });
  }, [sb]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sb) return setMsg("Supabase 환경 변수가 설정되지 않았습니다.");
    setBusy(true);
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: process.env.NEXT_PUBLIC_SITE_URL || window.location.origin },
    });
    setBusy(false);
    setSent(!error);
    setMsg(
      error
        ? "메일을 보내지 못했습니다. 주소를 확인하시고, 방금 요청하셨다면 1분쯤 뒤에 다시 시도해 주세요."
        : `${email} 주소로 로그인 링크를 보냈습니다. 메일이 보이지 않으면 스팸함도 확인해 주세요. 링크는 휴대폰이나 다른 기기에서 열어도 되고, 연 기기에서 로그인됩니다.`,
    );
  }

  return (
    <div className="loginpage">
      <header className="band hero">
        <div className="wrap">
          <div className="topbar"><a className="brand" href="/">선택과목 진로 탐색기</a></div>
        </div>
      </header>
      <main className="login">
        <div className="panel">
          <h1>이메일로 로그인</h1>
          <p>비밀번호 없이, 메일로 받은 링크를 누르면 로그인됩니다. 처음이면 자동으로 가입됩니다.</p>
          <form onSubmit={submit}>
            <label htmlFor="email">이메일 주소
              <input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => { setEmail(e.target.value); setSent(false); }} placeholder="name@example.com" />
            </label>
            <button className="save" type="submit" disabled={busy}>{busy ? "보내는 중…" : sent ? "링크 다시 받기" : "로그인 링크 받기"}</button>
          </form>
          {msg && <p className="msg" role="status">{msg}</p>}
        </div>
        <a className="back" href="/explore">로그인 없이 둘러보기</a>
      </main>
    </div>
  );
}

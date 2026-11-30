"use client";
import { useState } from "react";
import { getSupabase } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const sb = getSupabase();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sb) return setMsg("Supabase 환경 변수가 설정되지 않았습니다.");
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: process.env.NEXT_PUBLIC_SITE_URL || window.location.origin },
    });
    setMsg(error ? "메일을 보내지 못했습니다. 주소를 확인해 주세요." : "로그인 링크를 메일로 보냈습니다. 메일함을 확인해 주세요.");
  }

  return (
    <main className="login">
      <h1>로그인</h1>
      <p>이메일로 받은 링크를 누르면 로그인됩니다. 처음이면 자동으로 가입됩니다.</p>
      <form onSubmit={submit}>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="이메일 주소" />
        <button className="save" type="submit">로그인 링크 받기</button>
      </form>
      {msg && <p className="hint">{msg}</p>}
    </main>
  );
}

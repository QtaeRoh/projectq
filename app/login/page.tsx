"use client";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { load } from "@/lib/store";

const clean = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
const pretty = (v: string) => (v.length > 5 ? `${v.slice(0, 5)}-${v.slice(5)}` : v);

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const sb = getSupabase();

  useEffect(() => {
    // 초대한 회원이 보내 준 주소(/login?invite=번호)로 들어오면 번호를 채워 둡니다.
    const given = new URLSearchParams(window.location.search).get("invite");
    if (given) setCode(clean(given));
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => {
      if (data.session) window.location.replace(load<string>("afterLogin", "") || "/explore");
    });
  }, [sb]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sb) return setMsg("Supabase 환경 변수가 설정되지 않았습니다.");
    setBusy(true);
    // 번호가 없으면 이미 가입한 회원의 로그인만 받고, 번호가 있으면 가입 요청에 실어 보냅니다(확인은 서버가 합니다).
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: process.env.NEXT_PUBLIC_SITE_URL || window.location.origin,
        shouldCreateUser: !!code,
        ...(code ? { data: { invite_code: code } } : {}),
      },
    });
    setBusy(false);
    setSent(!error);
    if (!error) {
      return setMsg(`${email} 주소로 로그인 링크를 보냈습니다. 메일이 보이지 않으면 스팸함도 확인해 주세요. 링크는 휴대폰이나 다른 기기에서 열어도 되고, 연 기기에서 로그인됩니다.`);
    }
    const text = `${error.code ?? ""} ${error.message}`;
    if (!code && /otp_disabled|signups? not allowed/i.test(text)) {
      setMsg("가입된 이메일 주소가 아닙니다. 처음 가입하신다면 초대 번호를 함께 입력해 주세요. 가입은 기존 회원의 초대를 받은 분만 할 수 있습니다.");
    } else if (code && (error.status === 500 || /database error|unexpected_failure/i.test(text))) {
      setMsg("초대 번호를 확인하지 못했습니다. 번호가 맞는지, 초대받은 이메일 주소로 입력하셨는지 확인해 주세요. 이미 쓴 번호는 다시 쓸 수 없습니다.");
    } else {
      setMsg("메일을 보내지 못했습니다. 주소를 확인하시고, 방금 요청하셨다면 1분쯤 뒤에 다시 시도해 주세요.");
    }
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
          <p>비밀번호 없이, 메일로 받은 링크를 누르면 로그인됩니다. 처음 가입할 때는 기존 회원에게 받은 초대 번호가 필요합니다.</p>
          <form onSubmit={submit}>
            <label htmlFor="email">이메일 주소
              <input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => { setEmail(e.target.value); setSent(false); }} placeholder="name@example.com" />
            </label>
            <label htmlFor="invite">초대 번호 <small>처음 가입할 때만 입력합니다</small>
              <input id="invite" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={pretty(code)} onChange={(e) => { setCode(clean(e.target.value)); setSent(false); }} placeholder="예: AB12C-D34EF" aria-describedby="invitehelp" />
            </label>
            <p className="help" id="invitehelp">초대 번호는 초대받은 이메일 주소로만 쓸 수 있습니다. 이미 가입한 회원은 비워 두세요.</p>
            <button className="save" type="submit" disabled={busy}>{busy ? "보내는 중…" : sent ? "링크 다시 받기" : "로그인 링크 받기"}</button>
          </form>
          {msg && <p className="msg" role="status">{msg}</p>}
        </div>
        <a className="back" href="/explore">로그인 없이 둘러보기</a>
      </main>
    </div>
  );
}

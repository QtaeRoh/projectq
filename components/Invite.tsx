"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import SiteHeader from "@/components/SiteHeader";
import { getSupabase } from "@/lib/supabase/client";
import { rememberPage } from "@/lib/store";

interface Row { id: number; code: string; email: string; created_at: string; used_at: string | null }

const pretty = (v: string) => (v.length > 5 ? `${v.slice(0, 5)}-${v.slice(5)}` : v);
const day = (v: string) => new Date(v).toLocaleDateString("ko-KR");

const FAIL: Record<string, string> = {
  INVITE_LOGIN: "로그인한 뒤에 초대할 수 있습니다.",
  INVITE_EMAIL: "이메일 주소 형식을 확인해 주세요.",
  INVITE_MEMBER: "이미 가입한 이메일 주소입니다.",
  INVITE_LIMIT: "아직 쓰이지 않은 초대가 20건 있습니다. 쓰지 않을 초대를 취소한 뒤 다시 만들어 주세요.",
};

// 초대하기: 회원이 가입할 사람의 이메일 주소로 초대 번호를 만듭니다. 번호는 직접 전달합니다.
export default function Invite() {
  const sb = getSupabase();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [made, setMade] = useState<{ email: string; code: string } | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!sb) return setSession(null);
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  const refresh = useCallback(async () => {
    if (!sb) return;
    const { data } = await sb.from("invites").select("id,code,email,created_at,used_at").order("created_at", { ascending: false });
    setRows((data as Row[] | null) ?? []);
  }, [sb]);

  useEffect(() => {
    if (session) refresh();
  }, [session, refresh]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 3200);
    return () => clearTimeout(t);
  }, [note]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sb) return;
    setBusy(true);
    setMsg("");
    setMade(null);
    const target = email.trim().toLowerCase();
    const { data, error } = await sb.rpc("create_invite", { p_email: target });
    setBusy(false);
    if (error || !data) {
      const key = Object.keys(FAIL).find((k) => error?.message.includes(k));
      return setMsg(key ? FAIL[key] : "초대 번호를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    }
    setMade({ email: target, code: data as string });
    setEmail("");
    refresh();
  }

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote(done);
    } catch {
      setNote("복사하지 못했습니다. 번호를 직접 적어 전해 주세요.");
    }
  }

  async function cancel(r: Row) {
    if (!sb) return;
    const { error } = await sb.from("invites").delete().eq("id", r.id);
    if (error) return setNote("초대를 취소하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    if (made?.code === r.code) setMade(null);
    setNote("초대를 취소했습니다.");
    refresh();
  }

  const link = (code: string) => `${window.location.origin}/login?invite=${code}`;

  return (
    <>
      <SiteHeader current="/invite" title="초대하기" lead="이 서비스는 기존 회원의 초대를 받은 분만 가입할 수 있습니다. 가입할 분의 이메일 주소로 초대 번호를 만들어 전해 주세요." />
      <main className="band">
        <div className="wrap inv">
          {session === undefined && <p className="hint top">불러오는 중입니다…</p>}

          {session === null && (
            <div className="guide">
              <b>로그인한 회원만 초대할 수 있습니다</b>
              <p>{sb ? "로그인한 뒤 이 화면으로 돌아오면 초대 번호를 만들 수 있습니다." : "이 환경에는 로그인 기능이 연결되어 있지 않습니다."}</p>
              {sb && <a className="flowlink" href="/login" onClick={rememberPage}>로그인하기</a>}
            </div>
          )}

          {session && (
            <>
              <section className="invbox">
                <h2>초대 번호 만들기</h2>
                <form onSubmit={submit}>
                  <label htmlFor="invemail">가입할 분의 이메일 주소
                    <input id="invemail" type="email" inputMode="email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
                  </label>
                  <button className="save" type="submit" disabled={busy}>{busy ? "만드는 중…" : "초대 번호 만들기"}</button>
                </form>
                {msg && <p className="invmsg" role="alert">{msg}</p>}
                {made && (
                  <div className="invmade" role="status">
                    <p><b>{made.email}</b> 주소로 가입할 수 있는 초대 번호입니다.</p>
                    <strong>{pretty(made.code)}</strong>
                    <div className="invacts">
                      <button className="copy" onClick={() => copy(pretty(made.code), "초대 번호를 복사했습니다.")}>번호 복사</button>
                      <button className="copy" onClick={() => copy(link(made.code), "가입 주소를 복사했습니다.")}>가입 주소 복사</button>
                    </div>
                  </div>
                )}
                <ul className="invhelp">
                  <li>번호는 메일로 자동 발송되지 않습니다. 메신저나 문자로 직접 전해 주세요.</li>
                  <li>번호는 위에 적은 이메일 주소로만, 한 번만 쓸 수 있습니다.</li>
                  <li>받은 분은 로그인 화면에서 그 이메일 주소와 초대 번호를 함께 입력하면 가입됩니다.</li>
                </ul>
              </section>

              <section className="invbox">
                <h2>내가 만든 초대</h2>
                {rows && !rows.length && <p className="empty">아직 만든 초대가 없습니다.</p>}
                {rows && rows.length > 0 && (
                  <ul className="invlist">
                    {rows.map((r) => (
                      <li key={r.id}>
                        <div>
                          <b>{r.email}</b>
                          <span>{r.used_at ? `${day(r.used_at)} 가입 완료` : `${day(r.created_at)} 만듦 · 아직 쓰이지 않음`}</span>
                        </div>
                        {!r.used_at && (
                          <div className="invacts">
                            <code>{pretty(r.code)}</code>
                            <button className="link" onClick={() => copy(pretty(r.code), "초대 번호를 복사했습니다.")}>복사</button>
                            <button className="link" onClick={() => cancel(r)}>취소</button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </main>
      <div id="toast" role="status" aria-live="polite" className={note ? "on" : ""}>{note}</div>
    </>
  );
}

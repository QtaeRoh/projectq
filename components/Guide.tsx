"use client";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import SiteHeader from "@/components/SiteHeader";
import { getSupabase } from "@/lib/supabase/client";
import { EMPTY_PROFILE, load, save } from "@/lib/store";
import { TRACKS, trackLabel, type GuideDept, type GuideFile, type Profile } from "@/lib/types";

// 과목 선택 도우미: 희망 계열·학과에서 거꾸로, 대학이 핵심·권장으로 꼽은 과목을 보여 줍니다. 로그인 없이 씁니다.
export default function Guide() {
  const sb = getSupabase();
  const [data, setData] = useState<GuideFile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [track, setTrack] = useState("");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState<GuideDept | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/data/guide.json").then((r) => r.json()).then(setData);
    const p = load<Profile>("profile", EMPTY_PROFILE);
    setProfile(p);
    setTrack(p.track);
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  useEffect(() => {
    if (!sb || !session) return;
    sb.from("profiles").select("grade,track,dept,keywords,subjects").eq("id", session.user.id).single().then(({ data }) => {
      if (!data) return;
      const p = data as Profile;
      setProfile(p);
      setTrack((t) => t || p.track);
    });
  }, [sb, session]);

  const depts = useMemo(() => {
    if (!data || !track) return [];
    const list = data.depts.filter((d) => d.track === track && (!q || d.name.includes(q)));
    return list.slice(0, 40);
  }, [data, track, q]);
  const total = data && track ? data.depts.filter((d) => d.track === track && (!q || d.name.includes(q))).length : 0;
  const top = data && track ? data.tracks[track]?.subjects ?? [] : [];

  function pickTrack(t: string) {
    setTrack(t);
    setDept(null);
    setChosen([]);
    setQ("");
  }
  function pickDept(d: GuideDept) {
    setDept(d);
    setChosen(d.core); // 핵심 과목은 미리 표시해 둡니다
    setMsg("");
  }
  const toggle = (name: string) => setChosen((c) => (c.includes(name) ? c.filter((x) => x !== name) : [...c, name]));

  async function apply() {
    const next: Profile = {
      ...profile,
      track,
      dept: dept ? dept.name.slice(0, 30) : profile.dept,
      subjects: [...new Set([...profile.subjects, ...chosen])],
    };
    save("profile", next);
    if (sb && session) {
      const { error } = await sb.from("profiles").upsert({ id: session.user.id, ...next, updated_at: new Date().toISOString() });
      if (error) return setMsg("저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    }
    window.location.href = "/explore#s2";
  }

  const Chip = ({ name }: { name: string }) => (
    <button className="chip" aria-pressed={chosen.includes(name)} onClick={() => toggle(name)}><i />{name}</button>
  );

  return (
    <>
      <SiteHeader
        current="/guide"
        title="희망 학과에서 거꾸로, 어떤 과목을 고를지 찾아봅니다"
        lead="대학이 학과별로 핵심·권장으로 꼽은 선택과목을 모았습니다. 로그인 없이 쓸 수 있고, 고른 과목은 주제 찾기 화면에 그대로 담깁니다."
      />

      <section className="band">
        <div className="wrap gstep">
          <h2><i>1</i>희망 계열을 고릅니다</h2>
          <div className="chips">
            {TRACKS.map(([k, l]) => (
              <button key={k} className="tab" aria-pressed={track === k} onClick={() => pickTrack(k)}>{l}</button>
            ))}
          </div>
        </div>
      </section>

      {track && (
        <section className="band gband">
          <div className="wrap split2">
            <div className="gstep">
              <h2><i>2</i>학과를 고릅니다 <small>정하지 않았다면 건너뛰어도 됩니다</small></h2>
              <input className="gsearch" type="search" placeholder={`${trackLabel(track)} 계열 학과 이름 찾기`} aria-label="학과 검색" value={q} onChange={(e) => setQ(e.target.value.trim())} />
              <div className="deptlist">
                {depts.map((d) => (
                  <button key={d.name} className="dept" aria-pressed={dept?.name === d.name} onClick={() => pickDept(d)}>{d.name}</button>
                ))}
                {data && !depts.length && <p className="empty">「{q}」(으)로 찾은 학과가 없습니다. 비슷한 이름으로 다시 찾아보세요.</p>}
                {!data && <p className="empty">학과 자료를 불러오는 중입니다.</p>}
              </div>
              {total > depts.length && <p className="hint">{total}개 가운데 {depts.length}개만 보입니다. 이름으로 좁혀 보세요.</p>}
            </div>

            <div className="gstep">
              <h2><i>3</i>과목을 확인하고 담습니다</h2>
              {dept ? (
                <>
                  <p className="lead"><b>{dept.name}</b>에서 꼽은 과목입니다. 누르면 담을 과목에 넣거나 뺍니다.</p>
                  {dept.core.length > 0 && <div className="lv"><h3>핵심 과목 <small>대학이 꼭 이수하기를 권하는 과목</small></h3><div className="chips">{dept.core.map((s) => <Chip key={s} name={s} />)}</div></div>}
                  {dept.rec.length > 0 && <div className="lv"><h3>권장 과목 <small>이수하면 좋은 과목</small></h3><div className="chips">{dept.rec.map((s) => <Chip key={s} name={s} />)}</div></div>}
                  {dept.help.length > 0 && <div className="lv"><h3>도움 과목 <small>여유가 있을 때</small></h3><div className="chips">{dept.help.map((s) => <Chip key={s} name={s} />)}</div></div>}
                </>
              ) : (
                <>
                  <p className="lead">{trackLabel(track)} 계열 학과들이 많이 꼽은 과목 순서입니다. 학과를 고르면 그 학과 기준으로 바뀝니다.</p>
                  <ul className="toplist">
                    {top.map((s) => (
                      <li key={s.name}>
                        <Chip name={s.name} />
                        <span className="who">핵심으로 꼽은 학과 {s.core}곳 · 권장 {s.rec}곳</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="applybar">
                <button className="save" disabled={!chosen.length} onClick={apply}>
                  {chosen.length ? `고른 과목 ${chosen.length}개를 내 선택과목에 담기` : "담을 과목을 눌러 주세요"}
                </button>
                {msg && <p className="hint" role="status">{msg}</p>}
              </div>
              <p className="hint">학교에 개설되지 않은 과목일 수 있으니 학교 교육과정 편성표를 함께 확인하세요. 대학·학과마다 지정이 다르므로 지원 대학의 모집요강으로 최종 확인하시기 바랍니다.</p>
            </div>
          </div>
        </section>
      )}
    </>
  );
}

"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import { buildCandidates } from "@/lib/recommend";
import { TRACKS, topicKey, trackLabel, type Issue, type Profile, type SubjectsFile, type TrackData } from "@/lib/types";

const ORDER = ["국어", "수학", "영어", "사회", "과학", "기술·가정/정보", "교양", "예술", "체육", "제2외국어/한문"];
const MAX_PICKS = 10;

interface Pick { k: string; t: string; s: string; tr: string }
interface Rate { picked: number; members: number; same_track_picked: number; same_track_members: number }
interface AiPick { title: string; reason: string; question: string; base: { title: string; subj: string; track: string } }

const EMPTY: Profile = { grade: 2, track: "", dept: "", keywords: "", subjects: [] };

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

function competencyQs(subject: string, issue: Issue, t: TrackData): [string, string][] {
  const dept = t.depts[0]?.name || t.label + " 계열 학과";
  const unit = t.topics[0]?.unit?.split(">").pop()?.trim();
  const short = issue.title.length > 34 ? issue.title.slice(0, 33) + "…" : issue.title;
  return [
    ["교과 이수", `「${subject}」에서 배운 개념 중 '${issue.issue}'를 설명하는 데 바로 쓸 수 있는 것은 무엇인가요?${unit ? ` '${unit}' 단원에서 출발한다면 어떤 질문을 세울 수 있을까요?` : " 교과서 어느 단원에서 출발할 수 있을까요?"}`],
    ["진로 탐색", `${dept}에 진학한다면 '${issue.issue}'에서 가장 먼저 풀어야 할 문제는 무엇이라고 보나요? 근거가 되는 자료를 한 가지 들어 말해 보세요.`],
    ["탐구 심화", `'${short}'를 직접 탐구한다면, 결론을 내리기 전에 확인해야 할 한계나 반대 근거는 무엇인가요?`],
  ];
}

export default function Explorer() {
  const sb = getSupabase();
  const [data, setData] = useState<SubjectsFile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile>(EMPTY);
  const [draft, setDraft] = useState({ track: "", dept: "", keywords: "" });
  const [picks, setPicks] = useState<Pick[]>([]);
  const [rates, setRates] = useState<Record<string, Rate>>({});
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState("확률과 통계");
  const [track, setTrack] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [ai, setAi] = useState<{ loading: boolean; picks: AiPick[]; msg: string }>({ loading: false, picks: [], msg: "" });

  // 데이터·세션·저장값 불러오기
  useEffect(() => {
    fetch("/data/subjects.json").then((r) => r.json()).then(setData);
    const p = load<Profile>("profile", EMPTY);
    setProfile(p);
    setDraft({ track: p.track, dept: p.dept, keywords: p.keywords });
    setPicks(load<Pick[]>("picks", []));
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  // 로그인 회원은 서버 값으로 덮어씁니다
  useEffect(() => {
    if (!sb || !session) return;
    const uid = session.user.id;
    sb.from("profiles").select("grade,track,dept,keywords,subjects").eq("id", uid).single().then(({ data }) => {
      if (!data) return;
      const p = data as Profile;
      setProfile(p);
      setDraft({ track: p.track, dept: p.dept, keywords: p.keywords });
    });
    sb.from("picks").select("topic_key,title,subject,track").eq("user_id", uid).then(({ data }) => {
      if (data) setPicks(data.map((r) => ({ k: r.topic_key, t: r.title, s: r.subject, tr: r.track })));
    });
  }, [sb, session]);

  const persistProfile = useCallback(
    async (p: Profile) => {
      setProfile(p);
      save("profile", p);
      if (sb && session) {
        const { error } = await sb.from("profiles").upsert({ id: session.user.id, ...p, updated_at: new Date().toISOString() });
        setNote(error ? "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요." : "계정에 저장했습니다. 선택한 주제는 이름 없이 비율 집계에만 쓰입니다.");
      } else setNote("로그인하지 않은 상태라 이 기기에만 보관합니다.");
    },
    [sb, session],
  );

  async function togglePick(t: string, s: string, tr: string) {
    const k = topicKey(t);
    const on = picks.some((p) => p.k === k);
    if (!on && picks.length >= MAX_PICKS) return setNote(`주제는 ${MAX_PICKS}개까지 고를 수 있습니다.`);
    const next = on ? picks.filter((p) => p.k !== k) : [...picks, { k, t, s, tr }];
    setPicks(next);
    save("picks", next);
    if (sb && session) {
      const uid = session.user.id;
      const { error } = on
        ? await sb.from("picks").delete().eq("user_id", uid).eq("topic_key", k)
        : await sb.from("picks").insert({ user_id: uid, topic_key: k, title: t, subject: s, track: tr });
      if (error) setNote("선택을 저장하지 못했습니다.");
      refreshRates();
    }
  }

  // 결과 화면
  const view = useMemo(() => {
    const v = data?.subjects[subject];
    if (!v) return null;
    const tracks = v.tracks.map((t) => ({ ...t, topics: [...t.topics].sort((a, b) => Number(b.g === profile.grade) - Number(a.g === profile.grade)) }));
    const cur = tracks.find((t) => t.track === track) ?? tracks.find((t) => t.track === profile.track) ?? tracks[0];
    return { v, tracks, cur };
  }, [data, subject, track, profile.grade, profile.track]);

  const recs = useMemo(() => (data && profile.subjects.length ? buildCandidates(data, profile).slice(0, 6) : []), [data, profile]);

  // 화면에 보이는 주제들의 선택 비율
  const visibleKeys = useMemo(() => {
    const ks = new Set<string>();
    recs.forEach((r) => ks.add(topicKey(r.title)));
    view?.cur?.topics.slice(0, 3).forEach((x) => ks.add(topicKey(x.t)));
    view?.cur?.issues.forEach((x) => ks.add(topicKey(x.title)));
    ai.picks.forEach((x) => ks.add(topicKey(x.base.title)));
    return [...ks].sort().join(",");
  }, [recs, view, ai.picks]);

  const refreshRates = useCallback(async () => {
    if (!sb || !session || !visibleKeys) return;
    const { data } = await sb.rpc("topic_pick_rates", { keys: visibleKeys.split(","), my_track: profile.track });
    if (data) setRates(Object.fromEntries((data as (Rate & { topic_key: string })[]).map((r) => [r.topic_key, r])));
  }, [sb, session, visibleKeys, profile.track]);
  useEffect(() => {
    refreshRates();
  }, [refreshRates]);

  async function runAi() {
    if (!sb || !session) return setAi({ loading: false, picks: [], msg: "AI 추천은 로그인 후 쓸 수 있습니다." });
    setAi({ loading: true, picks: [], msg: "" });
    const res = await fetch("/api/ai/recommend", { method: "POST", headers: { authorization: `Bearer ${session.access_token}` } });
    const j = await res.json();
    if (!res.ok) return setAi({ loading: false, picks: [], msg: j.error ?? "AI 추천을 불러오지 못했습니다." });
    setAi({ loading: false, picks: j.picks, msg: `이번 달 ${j.used}/${j.limit}회 사용했습니다.` });
  }

  function RateRow({ title, subj, tr }: { title: string; subj: string; tr: string }) {
    const k = topicKey(title);
    const on = picks.some((p) => p.k === k);
    const r = rates[k];
    let label: React.ReactNode = "선택 비율은 로그인한 회원끼리 집계됩니다";
    let pct = 0;
    if (session && r) {
      if (!r.members) label = "아직 집계된 회원이 없습니다";
      else {
        pct = Math.round((r.picked / r.members) * 1000) / 10;
        const ps = r.same_track_members ? Math.round((r.same_track_picked / r.same_track_members) * 1000) / 10 : null;
        label = (
          <span>
            회원 {r.members}명 중 <b>{r.picked}명 · {pct}%</b>
            {ps !== null && <> · 같은 계열 <b>{ps}%</b></>}
            {r.members < 10 && " · 표본 적음"}
          </span>
        );
      }
    }
    return (
      <div className="pickrow">
        <span className="rate">
          <span className="bar"><i style={{ width: `${Math.min(100, pct)}%` }} /></span>
          {label}
        </span>
        <button className="pick" aria-pressed={on} onClick={() => togglePick(title, subj, tr)}>
          {on ? "선택함" : "이 주제 선택"}
        </button>
      </div>
    );
  }

  const subjects = data ? Object.entries(data.subjects).filter(([k]) => !q || k.includes(q)) : [];
  const groups = ORDER.map((g) => [g, subjects.filter(([, v]) => v.group === g)] as const).filter(([, l]) => l.length);
  const inMine = profile.subjects.includes(subject);

  return (
    <>
      <header className="band">
        <div className="wrap">
          <div className="topbar">
            {sb && (session ? (
              <>
                <span>{session.user.email}</span>
                <button onClick={() => sb.auth.signOut()}>로그아웃</button>
              </>
            ) : (
              <a href="/login">로그인</a>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 20, alignItems: "end" }}>
            <div>
              <h1>선택과목을 마킹하면, 진로별 탐구 방향이 나옵니다</h1>
              <p>내 진로를 저장하고 선택과목을 담으면 맞춤 주제가 나옵니다. 주제를 고르면 지금 회원 중 몇 %가 같은 주제를 골랐는지 함께 보여 줍니다.</p>
            </div>
            <div className="ctl">
              <div className="seg" role="group" aria-label="학년">
                {[2, 3].map((g) => (
                  <button key={g} aria-pressed={profile.grade === g} onClick={() => persistProfile({ ...profile, grade: g as 2 | 3 })}>
                    고{g}<small>2022 개정</small>
                  </button>
                ))}
              </div>
              <input id="q" type="search" placeholder="과목 이름 찾기" aria-label="과목 검색" value={q} onChange={(e) => setQ(e.target.value.trim())} />
            </div>
          </div>
        </div>
      </header>

      <section className="band me">
        <div className="wrap">
          <div className="mehead">
            <h2>내 진로 설정</h2>
            <span className="who">{session ? "계정별로 저장됩니다" : "로그인하지 않으면 이 기기에만 저장됩니다"}</span>
          </div>
          <form
            className="pf"
            onSubmit={(e) => {
              e.preventDefault();
              persistProfile({ ...profile, track: draft.track, dept: draft.dept.slice(0, 30), keywords: draft.keywords.slice(0, 60) });
              if (draft.track) setTrack(draft.track);
            }}
          >
            <label htmlFor="pTrack">희망 계열
              <select id="pTrack" value={draft.track} onChange={(e) => setDraft({ ...draft, track: e.target.value })}>
                <option value="">계열 선택</option>
                {TRACKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label htmlFor="pDept">희망 학과<input id="pDept" placeholder="예: 약학과" value={draft.dept} onChange={(e) => setDraft({ ...draft, dept: e.target.value })} /></label>
            <label htmlFor="pKw">관심 키워드<input id="pKw" placeholder="예: 항생제, 신약, 데이터" value={draft.keywords} onChange={(e) => setDraft({ ...draft, keywords: e.target.value })} /></label>
            <button className="save" type="submit">저장</button>
          </form>
          <div className="mysubj">
            <b>내 선택과목</b>
            {profile.subjects.length ? profile.subjects.map((s) => (
              <span className="ms" key={s}>{s}<button aria-label={`${s} 빼기`} onClick={() => persistProfile({ ...profile, subjects: profile.subjects.filter((x) => x !== s) })}>×</button></span>
            )) : <span className="who">아래 답안지에서 과목을 누른 뒤 「내 선택과목에 담기」를 눌러 주세요.</span>}
          </div>
          {note && <p className="hint">{note}</p>}
        </div>
      </section>

      <section className="band rec">
        <div className="wrap">
          <div className="rhead">
            <div>
              <h2>나를 위한 추천 주제</h2>
              <div className="sub">
                {profile.subjects.length ? `내 선택과목 ${profile.subjects.length}개 · ${profile.track ? trackLabel(profile.track) : "계열 미정"} · 고${profile.grade} 기준으로 골랐습니다.` : "선택과목과 희망 계열을 저장하면 맞춤 주제가 나옵니다."}
              </div>
            </div>
            {profile.subjects.length > 0 && (
              <button className="copy" onClick={runAi} disabled={ai.loading}>{ai.loading ? "AI가 고르는 중…" : "AI 맞춤 추천 받기"}</button>
            )}
          </div>
          {ai.msg && <p className="hint">{ai.msg}</p>}
          {ai.picks.length > 0 && (
            <div className="reclist" style={{ marginBottom: 14 }}>
              {ai.picks.map((p) => (
                <div className="rc ai" key={p.base.title}>
                  <span className="lab">AI 맞춤</span>
                  <h4>{p.title}</h4>
                  <div className="meta"><span className="tag red">{p.base.subj}</span><span className="tag orig">원래 주제: {p.base.title}</span></div>
                  <p className="why2">{p.reason}</p>
                  <dl><dt>진로역량 질문</dt><dd>{p.question}</dd></dl>
                  <RateRow title={p.base.title} subj={p.base.subj} tr={p.base.track} />
                </div>
              ))}
            </div>
          )}
          <div className="reclist">
            {recs.map((x) => (
              <div className="rc" key={x.title}>
                <h4>{x.title}</h4>
                <div className="meta"><span className="tag red">{x.subj}</span><span className="tag">{x.kind === "issue" ? "시의성 주제" : "교과 탐구"}</span></div>
                <p className="why2">{x.why.join(" · ") || "교과 연계 주제"}</p>
                <RateRow title={x.title} subj={x.subj} tr={x.track} />
              </div>
            ))}
          </div>
          {picks.length > 0 && (
            <div className="mine">
              <h3>내가 고른 주제 {picks.length}개</h3>
              <ul>{picks.map((p) => <li key={p.k}>{p.t} <span className="who">· {p.s}</span></li>)}</ul>
            </div>
          )}
        </div>
      </section>

      <section className="band board">
        <div className="wrap">
          <div className="groups">
            {groups.map(([g, list]) => (
              <div className="grp" key={g}>
                <h3>{g}<span>{list.length}과목</span></h3>
                <div className="chips">
                  {list.map(([name, v]) => {
                    const n = v.tracks.reduce((m, t) => m + t.topics.length, 0);
                    return (
                      <button key={name} className={`chip${n < 3 ? " thin" : ""}`} aria-pressed={name === subject}
                        onClick={() => { setSubject(name); setTrack(null); document.getElementById("res")?.scrollIntoView({ behavior: "smooth" }); }}>
                        <i />{name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="hint">고2·고3 모두 2022 개정 교육과정 과목명으로 보여 주며, 학년에 맞는 수준의 탐구 방향을 먼저 보여 줍니다.</p>
        </div>
      </section>

      <main className="band" id="res">
        <div className="wrap">
          {!view || !view.cur ? (
            <p className="empty">{data ? "이 과목은 아직 진로별 자료가 준비되지 않았습니다." : "과목 데이터를 불러오는 중입니다."}</p>
          ) : (
            <>
              <div className="rhead">
                <div>
                  <h2>{subject}</h2>
                  <div className="sub">고{profile.grade} · {view.v.group} · 2022 개정 · 이 과목과 이어지는 진로 {view.tracks.length}개</div>
                </div>
                <button className="copy addsubj" aria-pressed={inMine}
                  onClick={() => persistProfile({ ...profile, subjects: inMine ? profile.subjects.filter((s) => s !== subject) : [...profile.subjects, subject] })}>
                  {inMine ? "내 선택과목에 담김" : "내 선택과목에 담기"}
                </button>
              </div>
              <div className="tabs" role="tablist">
                {view.tracks.map((t) => (
                  <button key={t.track} className="tab" role="tab" aria-selected={t.track === view.cur.track} onClick={() => setTrack(t.track)}>{t.label}</button>
                ))}
              </div>
              <div className="cols">
                <div className="sec">
                  <h3>추천 방향</h3>
                  <p className="lead">{view.cur.label} 계열에서 이 과목을 어떻게 살리면 좋은지 정리했습니다.</p>
                  {view.cur.depts.length > 0 && (
                    <>
                      <div className="depts">{view.cur.depts.map((d) => <span className="dp" key={d.name}>{d.level && <b>{d.level}</b>}{d.name}</span>)}</div>
                      <p className="why"><b>{view.cur.depts[0].name}</b>에서 이 과목을 보는 이유: {view.cur.depts[0].why}</p>
                    </>
                  )}
                  {view.cur.topics.slice(0, 3).map((x) => (
                    <div className="card" key={x.t}>
                      <h4>{x.t}</h4>
                      <div className="meta">
                        {x.type && <span className="tag">{x.type}</span>}
                        <span className={`tag${x.g === profile.grade ? " red" : ""}`}>고{x.g} 수준</span>
                        <span className="tag">{x.exp ? "실험 필요" : "자료 조사로 가능"}</span>
                      </div>
                      <dl>
                        {x.unit && <><dt>출발 단원</dt><dd>{x.unit}</dd></>}
                        {x.q && <><dt>핵심 질문</dt><dd>{x.q}</dd></>}
                        <dt>평가 관점</dt><dd>{x.point}</dd>
                        {x.ext && <><dt>이어 가기</dt><dd>{x.ext}</dd></>}
                      </dl>
                      <RateRow title={x.t} subj={subject} tr={view.cur.track} />
                    </div>
                  ))}
                </div>
                <div className="sec">
                  <h3>시의성 질문 → 진로역량 질문</h3>
                  <p className="lead">요즘 이슈를 이 과목으로 풀어 보고, 같은 이슈로 진로역량을 점검하는 질문입니다.</p>
                  {view.cur.issues.length ? view.cur.issues.map((i) => (
                    <div className="issue" key={i.issue}>
                      <div className="top"><b>{i.issue}</b>{i.why && <p>{i.why.replace(/(이슈)?와 연결된다\.?$/, "").trim()}</p>}</div>
                      <div className="body">
                        <p className="how"><b>탐구 질문</b> {i.title}</p>
                        <ol className="qs">{competencyQs(subject, i, view.cur).map(([k, qq]) => <li key={k}><span>{k}</span><div>{qq}</div></li>)}</ol>
                        <RateRow title={i.title} subj={subject} tr={view.cur.track} />
                      </div>
                    </div>
                  )) : <p className="empty">이 계열과 바로 이어지는 최근 이슈는 아직 정리되지 않았습니다.</p>}
                </div>
              </div>
              {view.v.exam.length > 0 && (
                <div className="exam">
                  <h3>대학별 고사에서 이 과목 개념을 묻는 방식</h3>
                  <ul>{view.v.exam.slice(0, 3).map((e) => <li key={e.q}>{e.type && <b>{e.type} · </b>}{e.q}</li>)}</ul>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      <footer className="band"><div className="wrap">추천 방향은 대학의 권장·핵심 과목 지정, 교과 단원 연계, 최근 사회 이슈를 함께 고려해 구성했습니다. 학과 목록은 예시이며 지원 대학의 모집요강으로 최종 확인하시기 바랍니다.</div></footer>
    </>
  );
}

"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import { buildCandidates } from "@/lib/recommend";
import SiteHeader from "@/components/SiteHeader";
import { EMPTY_PROFILE as EMPTY, MAX_PICKS, load, save, type Pick } from "@/lib/store";
import { OVERLAP, TRACKS, topicKey, trackLabel, type DataMeta, type Issue, type Profile, type SubjectsFile, type Topic, type TrackData } from "@/lib/types";

const ORDER = ["국어", "수학", "영어", "사회", "과학", "기술·가정/정보", "교양", "예술", "체육", "제2외국어/한문"];
const COMMON = "공통과목"; // 고1은 선택과목이 아니라 공통과목에서 고릅니다
interface Rate { picked: number; members: number; same_track_picked: number; same_track_members: number }
interface AiPick { title: string; reason: string; question: string; fresh?: boolean; issue?: string; unit?: string; base: { title: string; subj: string; track: string; sat?: 0 | 1 | 2 } }

const STAGES = ["문제제기", "설계", "실행", "분석", "해석", "성찰"];

// 6단계 탐구 설계 문장을 단계별로 나눕니다
function stages(design: string): [string, string][] {
  // 형식 1: "문제제기: … 설계: …"
  const parts = design.split(new RegExp(`(${STAGES.join("|")}):`)).map((x) => x.trim());
  const out: [string, string][] = [];
  for (let i = 1; i < parts.length - 1; i += 2) if (parts[i + 1]) out.push([parts[i], parts[i + 1]]);
  if (out.length >= 3) return out;
  // 형식 2: "…에서 출발한다(문제제기). …을 만든다(설계)."
  const tail: [string, string][] = [];
  for (const m of design.matchAll(/([^()]+?)\((문제제기|설계|실행|분석|해석|성찰)\)\.?/g)) {
    const text = m[1].replace(/^[\s.]+/, "").trim();
    if (text) tail.push([m[2], /[.다]$/.test(text) ? text.replace(/([^.])$/, "$1.") : text]);
  }
  if (tail.length >= 3) return tail;
  // 형식 3: 단계 표시가 없는 줄글 → 문장 순서대로 번호를 붙입니다
  const sentences = design.split(/(?<=다\.)\s+/).map((x) => x.trim()).filter(Boolean);
  return sentences.length >= 3 ? sentences.map((x, i) => [`${i + 1}단계`, x] as [string, string]) : out;
}

// 설계 코칭: 설계의 뼈대와 자료 찾는 길까지 안내합니다. 보고서 문장은 써 주지 않습니다.
function Coach({ x }: { x: Topic }) {
  if (!x.design) return null;
  const st = stages(x.design);
  return (
    <details className="coach">
      <summary>설계 코칭 보기</summary>
      {st.length ? (
        <ol>{st.map(([k, v]) => <li key={k}><b>{k}</b><span>{v}</span></li>)}</ol>
      ) : (
        <p>{x.design}</p>
      )}
      {x.src && <p><b>자료와 도구</b> {x.src}</p>}
      {x.warn && <p><b>주의할 점</b> {x.warn}</p>}
      <p className="line">여기까지가 설계의 뼈대입니다. 측정·조사와 보고서 문장은 직접 해야 하며, 직접 한 과정이 있어야 선생님이 기록으로 남길 수 있습니다.</p>
    </details>
  );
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
  const [meta, setMeta] = useState<DataMeta | null>(null);
  const [profile, setProfile] = useState<Profile>(EMPTY);
  const [draft, setDraft] = useState({ track: "", dept: "", keywords: "" });
  const [editing, setEditing] = useState(false);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [rates, setRates] = useState<Record<string, Rate>>({});
  const [q, setQ] = useState("");
  // 과목 자세히 보기: 직접 고르기 전에는 내가 담은 첫 과목을 보여 줍니다
  const [subjectSel, setSubject] = useState<string | null>(null);
  const [track, setTrack] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [ai, setAi] = useState<{ loading: boolean; picks: AiPick[]; msg: string }>({ loading: false, picks: [], msg: "" });
  const [newOnes, setNew] = useState<string[]>([]); // 방금 받은 추천 표시용
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({}); // 교과군 펼침 상태(직접 연 것)

  // 데이터·세션·저장값 불러오기
  useEffect(() => {
    fetch("/data/subjects.json").then((r) => r.json()).then(setData);
    fetch("/data/meta.json").then((r) => r.json()).then(setMeta).catch(() => {});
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
    sb.from("picks").select("topic_key,title,subject,track,grade").eq("user_id", uid).then(({ data }) => {
      if (data) setPicks(data.map((r) => ({ k: r.topic_key, t: r.title, s: r.subject, tr: r.track, g: r.grade ?? undefined })));
    });
    // 받은 AI 추천은 계정에 보관되어 있습니다(새로 고쳐도 남습니다)
    sb.from("ai_recs").select("title,base_title,subject,track,sat,reason,question,issue,unit,fresh").eq("user_id", uid).order("created_at", { ascending: false }).limit(60).then(({ data }) => {
      if (!data) return;
      const kept: AiPick[] = data.map((r) => ({
        title: r.title, reason: r.reason, question: r.question, fresh: r.fresh, issue: r.issue ?? undefined, unit: r.unit ?? undefined,
        base: { title: r.base_title, subj: r.subject, track: r.track, sat: (r.sat ?? undefined) as 0 | 1 | 2 | undefined },
      }));
      setAi((a) => ({ ...a, picks: kept }));
    });
  }, [sb, session]);

  // 알림은 잠시 보였다가 사라집니다
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 3600);
    return () => clearTimeout(t);
  }, [note]);

  const persistProfile = useCallback(
    async (p: Profile, okMsg?: string) => {
      setProfile(p);
      save("profile", p);
      if (sb && session) {
        const { error } = await sb.from("profiles").upsert({ id: session.user.id, ...p, updated_at: new Date().toISOString() });
        setNote(error ? "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요." : okMsg ?? "계정에 저장했습니다.");
      } else setNote(okMsg ? `${okMsg} 로그인하지 않아 이 기기에만 보관합니다.` : "로그인하지 않은 상태라 이 기기에만 보관합니다.");
    },
    [sb, session],
  );

  // 과목 칩은 담기·빼기만 합니다. 과목 자세히 보기는 viewSubject로 따로 엽니다.
  function viewSubject(name: string) {
    setSubject(name);
    setTrack(null);
    document.getElementById("res")?.scrollIntoView({ behavior: "smooth" });
  }
  function markSubject(name: string) {
    const on = profile.subjects.includes(name);
    persistProfile(
      { ...profile, subjects: on ? profile.subjects.filter((s) => s !== name) : [...profile.subjects, name] },
      on ? `「${name}」을(를) 뺐습니다.` : `「${name}」을(를) 담았습니다.`,
    );
  }

  async function togglePick(t: string, s: string, tr: string) {
    const k = topicKey(t);
    const on = picks.some((p) => p.k === k);
    if (!on && picks.length >= MAX_PICKS) return setNote(`주제는 ${MAX_PICKS}개까지 고를 수 있습니다.`);
    const next = on ? picks.filter((p) => p.k !== k) : [...picks, { k, t, s, tr, g: profile.grade }];
    setPicks(next);
    save("picks", next);
    if (sb && session) {
      const uid = session.user.id;
      const { error } = on
        ? await sb.from("picks").delete().eq("user_id", uid).eq("topic_key", k)
        : await sb.from("picks").insert({ user_id: uid, topic_key: k, title: t, subject: s, track: tr, grade: profile.grade });
      if (error) setNote("선택을 저장하지 못했습니다.");
      refreshRates();
    }
  }

  // 자세히 볼 과목: 직접 고른 과목 → 담은 과목 가운데 탐구 자료가 있는 첫 과목 → 담은 첫 과목 → 기본 과목
  const subject =
    subjectSel ??
    profile.subjects.find((s) => data?.subjects[s]?.tracks.some((t) => t.topics.length)) ??
    profile.subjects.find((s) => data?.subjects[s]) ??
    "확률과 통계";

  // 과목 상세
  const view = useMemo(() => {
    const v = data?.subjects[subject];
    if (!v) return null;
    const tracks = v.tracks.map((t) => ({ ...t, topics: [...t.topics].sort((a, b) => Number(b.g === profile.grade) - Number(a.g === profile.grade)) }));
    const cur = tracks.find((t) => t.track === track) ?? tracks.find((t) => t.track === profile.track) ?? tracks[0];
    return { v, tracks, cur };
  }, [data, subject, track, profile.grade, profile.track]);

  // 추천 목록은 겹침 검사를 거칩니다: 흔한 소재를 빼고, 다른 회원에게 이미 추천되었거나 다른 회원이 고른 주제도 뺍니다
  const pool = useMemo(
    () => (data && profile.subjects.length ? buildCandidates(data, profile).filter((c) => c.sat !== 2).slice(0, 30) : []),
    [data, profile],
  );
  const [claimed, setClaimed] = useState<Set<string>>(new Set());
  const poolKeys = useMemo(() => pool.map((c) => topicKey(c.title)).join(","), [pool]);
  useEffect(() => {
    if (!sb || !poolKeys) return;
    let live = true;
    sb.rpc("claimed_by_others", { keys: poolKeys.split(",") }).then(({ data }) => {
      if (live && data) setClaimed(new Set(data as string[]));
    });
    return () => {
      live = false;
    };
  }, [sb, poolKeys, session, ai.picks]);
  // 내가 이미 AI 추천으로 받은 주제도 아래 목록에서 뺍니다(위 「받은 추천」에 있으므로)
  const recs = useMemo(
    () => pool.filter((c) => !claimed.has(topicKey(c.title)) && !ai.picks.some((p) => p.base.title === c.title)).slice(0, 6),
    [pool, claimed, ai.picks],
  );
  // 담은 과목에 탐구 자료가 아예 없는 경우(일부 제2외국어·교양 과목)
  const noData = useMemo(
    () => !!data && profile.subjects.length > 0 && profile.subjects.every((s) => !data.subjects[s]?.tracks.some((t) => t.topics.length || t.issues.length)),
    [data, profile.subjects],
  );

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
    setAi((a) => ({ ...a, loading: true, msg: "" }));
    try {
      const res = await fetch("/api/ai/recommend", { method: "POST", headers: { authorization: `Bearer ${session.access_token}` } });
      const j = await res.json();
      if (!res.ok) return setAi((a) => ({ ...a, loading: false, msg: j.error ?? "AI 추천을 불러오지 못했습니다." }));
      const fresh = j.picks as AiPick[];
      setNew(fresh.map((x) => x.base.title));
      // 새로 받은 추천을 앞에 두고, 전에 받은 추천은 그대로 둡니다
      setAi((a) => ({ loading: false, picks: [...fresh, ...a.picks.filter((o) => !fresh.some((n) => n.base.title === o.base.title))], msg: `추천 ${fresh.length}개를 받았습니다. 받은 추천은 계정에 보관됩니다. 이번 달 ${j.used}/${j.limit}회 사용했습니다.` }));
    } catch {
      setAi((a) => ({ ...a, loading: false, msg: "AI 추천을 불러오지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요." }));
    }
  }

  // 겹침 정도(앞선 학생 기록 기준)와 회원 선택 현황을 함께 보여 줍니다
  function rateRow(title: string, subj: string, tr: string, sat?: 0 | 1 | 2) {
    const k = topicKey(title);
    const on = picks.some((p) => p.k === k);
    const r = rates[k];
    const o = sat === undefined ? null : OVERLAP[sat];
    let member: React.ReactNode = null;
    let pct = o ? o.pct : 0;
    if (session && r && r.members) {
      const mp = Math.round((r.picked / r.members) * 1000) / 10;
      const ps = r.same_track_members ? Math.round((r.same_track_picked / r.same_track_members) * 1000) / 10 : null;
      if (!o) pct = mp;
      member = (
        <>
          회원 {r.members}명 중 <b>{r.picked}명 선택</b>
          {ps !== null && r.members >= 10 && <> · 같은 계열 <b>{ps}%</b></>}
        </>
      );
    }
    return (
      <div className="pickrow">
        <span className="rate">
          <span className={`bar${sat === undefined ? "" : ` s${sat}`}`}><i style={{ width: `${Math.min(100, pct)}%` }} /></span>
          <span>
            {o && <><b>겹침 {o.word}</b> · {o.text}</>}
            {o && member && <br />}
            {member}
            {!o && !member && (session ? "회원 선택 현황을 모으는 중입니다" : "로그인하면 회원 선택 현황이 보입니다")}
          </span>
        </span>
        <button className="pick" aria-pressed={on} onClick={() => togglePick(title, subj, tr)}>
          {on ? "선택함" : "이 주제 선택"}
        </button>
      </div>
    );
  }

  const subjects = data ? Object.entries(data.subjects).filter(([k]) => !q || k.includes(q)) : [];
  const isG1 = profile.grade === 1;
  // 고1에게는 공통과목을 맨 앞에 펼쳐 보여 주고, 선택과목은 미리 보기로 뒤에 둡니다. 고2·고3에게는 선택과목만 보여 줍니다.
  const groups = (isG1 ? [COMMON, ...ORDER] : ORDER).map((g) => [g, subjects.filter(([, v]) => v.group === g)] as const).filter(([, l]) => l.length);
  const boardName = isG1 ? "공통과목 마킹" : "선택과목 마킹";
  const inMine = profile.subjects.includes(subject);
  const done1 = !!profile.track;
  const done2 = profile.subjects.length > 0;
  const showForm = editing || !done1;
  const stepState = (done: boolean, active: boolean) => (done ? "done" : active ? "now" : "todo");

  return (
    <>
      <SiteHeader
        current="/"
        title="과목을 마킹하면, 진로별 탐구 방향이 나옵니다"
        lead="내 진로를 저장하고 과목을 담으면 맞춤 주제가 나옵니다. 주제마다 다른 학생들과 얼마나 겹치는 소재인지 함께 보여 줍니다."
      />

      <nav className="steps" aria-label="진행 단계">
        <div className="wrap">
          <a href="#s1" className={`step ${stepState(done1, true)}`}><i>1</i>내 진로{done1 && <small>완료</small>}</a>
          <span className={`dash${done1 ? " on" : ""}`} aria-hidden="true" />
          <a href="#s2" className={`step ${stepState(done2, done1)}`}><i>2</i>{boardName}{done2 && <small key={profile.subjects.length} className="bump">{profile.subjects.length}개 담음</small>}</a>
          <span className={`dash${done2 ? " on" : ""}`} aria-hidden="true" />
          <a href="#s3" className={`step ${stepState(false, done1 && done2)}`}><i>3</i>추천 주제</a>
          <a href="#mine" className="count">내가 고른 주제 <b key={picks.length} className="bump">{picks.length} / {MAX_PICKS}</b></a>
        </div>
      </nav>

      <section className="band me" id="s1">
        <div className="wrap">
          {showForm ? (
            <>
              <div className="mehead">
                <h2>내 진로 설정</h2>
                <span className="who">{session ? "계정별로 저장됩니다" : "로그인하지 않으면 이 기기에만 저장됩니다"}</span>
              </div>
              <form
                className="pf"
                onSubmit={(e) => {
                  e.preventDefault();
                  persistProfile({ ...profile, track: draft.track, dept: draft.dept.slice(0, 30), keywords: draft.keywords.slice(0, 60) }, "내 진로를 저장했습니다.");
                  if (draft.track) setTrack(draft.track);
                  setEditing(false);
                }}
              >
                <div className="field">
                  <span className="flabel" id="gradeLabel">학년</span>
                  <div className="seg" role="group" aria-labelledby="gradeLabel">
                    {[1, 2, 3].map((g) => (
                      <button type="button" key={g} aria-pressed={profile.grade === g} onClick={() => persistProfile({ ...profile, grade: g as 1 | 2 | 3 }, `고${g} 기준으로 바꿨습니다.`)}>
                        고{g}
                      </button>
                    ))}
                  </div>
                </div>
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
            </>
          ) : (
            <div className="mesum">
              <b>내 진로</b>
              <span className="fact">고{profile.grade}</span>
              <span className="fact">{trackLabel(profile.track)}</span>
              {profile.dept && <span className="fact">{profile.dept}</span>}
              {profile.keywords && <span className="fact">{profile.keywords}</span>}
              <button className="link" onClick={() => setEditing(true)}>수정</button>
            </div>
          )}
        </div>
      </section>

      {profile.grade === 1 && (
        <div className="band g1">
          <div className="wrap">
            <b>고1은 공통과목으로 주제를 찾습니다.</b> 아래에서 공통국어·통합사회·통합과학 같은 과목을 고르면 됩니다. 고2에 들을 선택과목이 고민이라면 <a href="/guide">과목 선택 도우미</a>에서 희망 학과가 꼽은 과목을 확인해 보세요.
          </div>
        </div>
      )}

      <div className="band work">
        <div className="wrap split">
          <section className="board" id="s2" aria-labelledby="s2h">
            <div className="shead">
              <h2 id="s2h">{boardName}</h2>
              <input id="q" type="search" placeholder="과목 이름 찾기" aria-label="과목 검색" value={q} onChange={(e) => setQ(e.target.value.trim())} />
            </div>
            <p className="hint top">{isG1 ? "고1은 공통과목에서 고릅니다. 주제를 찾고 싶은 과목을 누르면 담기고, 다시 누르면 빠집니다." : "이번 학기에 듣는 과목을 누르면 담기고, 다시 누르면 빠집니다."}</p>
            {profile.subjects.length > 0 && (
              <div className="mybox">
                <b>담은 과목 {profile.subjects.length}개</b>
                <div className="chips">
                  {profile.subjects.map((s) => (
                    <span className="ms" key={s}>
                      <button className="see" onClick={() => viewSubject(s)}>{s} <small>자세히</small></button>
                      <button aria-label={`${s} 빼기`} onClick={() => markSubject(s)}>×</button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="groups">
              {groups.map(([g, list]) => {
                const mine = list.filter(([name]) => profile.subjects.includes(name)).length;
                const open = q ? true : openGroups[g] ?? g === COMMON;
                return (
                  <div className={`grp${open ? " open" : ""}${g === COMMON ? " common" : ""}`} key={g}>
                    {isG1 && !q && g === ORDER[0] && <p className="hint divider">아래는 고2·고3에 듣는 선택과목입니다. 미리 살펴보고 싶을 때 펼쳐 보세요.</p>}
                    <h3>
                      <button aria-expanded={open} onClick={() => setOpenGroups((o) => ({ ...o, [g]: !open }))}>
                        <span>{g}</span>
                        <span className="cnt">{mine ? `${mine}개 담음 · ` : ""}{list.length}과목 {open ? "접기" : "펼치기"}</span>
                      </button>
                    </h3>
                    <div className="chips" hidden={!open}>
                      {list.map(([name, v]) => {
                        const n = v.tracks.reduce((m, t) => m + t.topics.length, 0);
                        return (
                          <button key={name} className={`chip${n < 3 ? " thin" : ""}`} aria-pressed={profile.subjects.includes(name)} onClick={() => markSubject(name)}>
                            <i />{name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {data && !groups.length && <p className="empty">「{q}」(으)로 찾은 과목이 없습니다.</p>}
              {!data && <p className="empty">과목 데이터를 불러오는 중입니다.</p>}
            </div>
            <p className="hint">2022 개정 교육과정 과목명으로 보여 줍니다. 흐리게 보이는 과목은 자료가 아직 적습니다.</p>
          </section>

          <section className="rec" id="s3" aria-labelledby="s3h">
            <div className="shead">
              <div>
                <h2 id="s3h">나를 위한 추천 주제</h2>
                <div className="sub">
                  {done2 ? `담은 과목 ${profile.subjects.length}개 · ${profile.track ? trackLabel(profile.track) : "계열 미정"} · 고${profile.grade} 기준으로 골랐습니다. 흔한 소재와 이미 다른 회원에게 추천된 주제는 빼고 보여 줍니다.` : "과목을 담으면 맞춤 주제가 나옵니다."}
                </div>
              </div>
              {done2 && !noData && (
                <button className="aibtn" onClick={runAi} disabled={ai.loading}>{ai.loading ? "AI가 고르는 중…" : "AI 맞춤 추천 받기"}</button>
              )}
            </div>

            {noData && (
              <div className="guide">
                <b>담은 과목에는 아직 탐구 자료가 없습니다</b>
                <p>지금 담은 과목은 자료를 준비하는 중입니다. 함께 듣는 다른 과목(국어·수학·사회·과학 등)을 담으면 그 과목의 주제를 추천해 드립니다.</p>
              </div>
            )}
            {done2 && !noData && !recs.length && !ai.picks.length && !ai.loading && (
              <div className="guide">
                <b>지금 담은 과목의 추천 주제가 모두 나갔습니다</b>
                <p>「AI 맞춤 추천 받기」를 누르면 최근 이슈와 교과 단원에 맞춘 주제를 더 받아 볼 수 있습니다.</p>
              </div>
            )}
            {!done2 && (
              <div className="guide">
                <b>아직 담은 과목이 없습니다</b>
                <p>{isG1 ? "공통과목에서 주제를 찾고 싶은 과목을 눌러 주세요." : done1 ? "교과군을 펼쳐 이번 학기에 듣는 과목을 눌러 주세요." : "먼저 위에서 희망 계열을 저장하고, 교과군을 펼쳐 듣는 과목을 눌러 주세요."}</p>
              </div>
            )}

            {ai.msg && (
              <p className="aimsg" role="status">
                {ai.msg}
                {!session && sb && <> <a href="/login">로그인하기</a></>}
              </p>
            )}
            {ai.loading && (
              <div className="reclist" aria-hidden="true">
                {[0, 1, 2].map((i) => <div className="rc skel" key={i} style={{ "--i": i } as React.CSSProperties}><span /><span /><span /></div>)}
              </div>
            )}
            {ai.picks.length > 0 && (
              <>
                <h3 className="kept">받은 추천 <span>{ai.picks.length}개 · 계정에 보관됩니다</span></h3>
                <p className="hint top">여기 나온 주제는 다른 회원에게 다시 추천되지 않습니다. 설계에 들어가기 전에 자료가 실제로 있는지 먼저 확인해 보세요.</p>
              </>
            )}
            {ai.picks.length > 0 && (
              <div className="reclist">
                {ai.picks.map((p, i) => (
                  <div className={`rc ai${newOnes.includes(p.base.title) ? " fresh" : ""}`} key={p.base.title} style={{ "--i": Math.min(i, 6) } as React.CSSProperties}>
                    <span className="lab"><span aria-hidden="true">👍</span> 추천{newOnes.includes(p.base.title) && " · 방금 받음"}</span>
                    <h4>{p.title}</h4>
                    <div className="meta">
                      <span className="tag red">{p.base.subj}</span>
                      {p.fresh ? (
                        <>
                          {p.issue && <span className="tag orig">이슈: {p.issue}</span>}
                          {p.unit && <span className="tag orig">단원: {p.unit}</span>}
                        </>
                      ) : (
                        <span className="tag orig">원래 주제: {p.base.title}</span>
                      )}
                    </div>
                    <p className="why2">{p.reason}</p>
                    <dl><dt>진로역량 질문</dt><dd>{p.question}</dd></dl>
                    {rateRow(p.base.title, p.base.subj, p.base.track, p.base.sat)}
                  </div>
                ))}
              </div>
            )}

            {ai.picks.length > 0 && recs.length > 0 && <h3 className="kept">더 살펴볼 주제</h3>}
            <div className="reclist">
              {recs.map((x, i) => (
                <div className="rc" key={x.title} style={{ "--i": i } as React.CSSProperties}>
                  <div className="meta"><button className="tag red" onClick={() => viewSubject(x.subj)}>{x.subj}</button><span className="tag">{x.kind === "issue" ? "시의성 주제" : "교과 탐구"}</span></div>
                  <h4>{x.title}</h4>
                  <p className="why2">{x.why.join(" · ") || "교과 연계 주제"}</p>
                  {rateRow(x.title, x.subj, x.track, x.sat)}
                </div>
              ))}
            </div>

            <div className="mine" id="mine">
              <h3>내가 고른 주제 <span>{picks.length} / {MAX_PICKS}</span></h3>
              {picks.length ? (
                <ul>
                  {picks.map((p) => (
                    <li key={p.k}>
                      <span>{p.t} <span className="who">· {p.s}</span></span>
                      <button aria-label={`${p.t} 선택 취소`} onClick={() => togglePick(p.t, p.s, p.tr)}>×</button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="who">마음에 드는 주제에서 「이 주제 선택」을 누르면 여기에 모입니다.</p>
              )}
              <a className="flowlink" href="/flow">고른 주제를 3개년 탐구 흐름으로 보기</a>
            </div>
          </section>
        </div>
      </div>

      <main className="band" id="res">
        <div className="wrap">
          {!view || !view.cur ? (
            <p className="empty">{data ? "이 과목은 아직 진로별 자료가 준비되지 않았습니다." : "과목 데이터를 불러오는 중입니다."}</p>
          ) : (
            <>
              <div className="rhead">
                <div>
                  <div className="eyebrow">과목 자세히 보기</div>
                  <h2>{subject}</h2>
                  <label className="pickview">다른 과목 보기
                    <select value={subject} onChange={(e) => { setSubject(e.target.value); setTrack(null); }}>
                      {[COMMON, ...ORDER].map((g) => {
                        const list = data ? Object.entries(data.subjects).filter(([, v]) => v.group === g) : [];
                        return list.length ? <optgroup key={g} label={g}>{list.map(([name]) => <option key={name} value={name}>{name}</option>)}</optgroup> : null;
                      })}
                    </select>
                  </label>
                  <div className="sub">고{profile.grade} · {view.v.group} · 2022 개정 · 이 과목과 이어지는 진로 {view.tracks.length}개</div>
                </div>
                <button className="copy addsubj" aria-pressed={inMine} onClick={() => markSubject(subject)}>
                  {inMine ? "내 과목에 담김" : "내 과목에 담기"}
                </button>
              </div>
              <div className="tabs" role="tablist">
                {view.tracks.map((t) => (
                  <button key={t.track} className="tab" role="tab" aria-selected={t.track === view.cur.track} onClick={() => setTrack(t.track)}>{t.label}</button>
                ))}
              </div>
              <div className="cols swap" key={`${subject}|${view.cur.track}`}>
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
                      {x.alt && <p className="altnote"><b>방향을 바꾼다면</b> {x.alt}</p>}
                      {x.next && <p className="nextstep"><b>다음 학년에 이어 가기</b> {x.next}</p>}
                      <Coach x={x} />
                      {rateRow(x.t, subject, view.cur.track, x.sat)}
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
                        {rateRow(i.title, subject, view.cur.track)}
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
      <footer className="band"><div className="wrap">추천 방향은 대학의 권장·핵심 과목 지정, 교과 단원 연계, 최근 사회 이슈를 함께 고려해 구성했습니다. 학과 목록은 예시이며 지원 대학의 모집요강으로 최종 확인하시기 바랍니다.{meta?.asOf && <> 자료 기준일 {meta.asOf}.</>}</div></footer>
      <div id="toast" role="status" aria-live="polite" className={note ? "on" : ""}>{note}</div>
    </>
  );
}

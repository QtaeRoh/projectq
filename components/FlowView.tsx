"use client";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import SiteHeader from "@/components/SiteHeader";
import { getSupabase } from "@/lib/supabase/client";
import { EMPTY_PROFILE, MAX_PICKS, load, save, type Pick } from "@/lib/store";
import { TRACKS, topicKey, trackLabel, type Flow, type FlowsFile, type Profile, type SubjectsFile, type Topic } from "@/lib/types";

type G = 1 | 2 | 3;
const GRADES: G[] = [1, 2, 3];
// 학년이 오를수록 탐구가 한 칸씩 깊어지는 순서
const RISE: Record<G, [string, string]> = {
  1: ["개념으로 세운다", "궁금한 것을 교과 개념으로 정리하고, 아직 재지 못한 것을 남깁니다."],
  2: ["직접 재고, 다시 잰다", "자료를 직접 모아 확인하고, 조건을 바꿔 한 번 더 확인합니다."],
  3: ["결론으로 바꾼다", "쌓인 결과를 모델이나 제안으로 정리합니다."],
};

// 3개년 탐구 흐름: 고른 주제를 학년별로 놓고, 다음 학년으로 이어 갈 길을 보여 줍니다
export default function FlowView() {
  const sb = getSupabase();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [subjects, setSubjects] = useState<SubjectsFile | null>(null);
  const [flows, setFlows] = useState<Flow[]>([]);
  const [track, setTrack] = useState("");
  const [question, setQuestion] = useState("");
  const [note, setNote] = useState("");
  const [more, setMore] = useState(false);

  useEffect(() => {
    fetch("/data/flows.json").then((r) => r.json()).then((d: FlowsFile) => setFlows(d.flows));
    fetch("/data/subjects.json").then((r) => r.json()).then(setSubjects);
    const p = load<Profile>("profile", EMPTY_PROFILE);
    setProfile(p);
    setTrack(p.track);
    setPicks(load<Pick[]>("picks", []));
    setQuestion(load<string>("flowQuestion", ""));
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  useEffect(() => {
    if (!sb || !session) return;
    const uid = session.user.id;
    sb.from("profiles").select("grade,track,dept,keywords,subjects").eq("id", uid).single().then(({ data }) => {
      if (!data) return;
      const p = data as Profile;
      setProfile(p);
      setTrack((t) => t || p.track);
    });
    sb.from("picks").select("topic_key,title,subject,track,grade").eq("user_id", uid).then(({ data }) => {
      if (data) setPicks(data.map((r) => ({ k: r.topic_key, t: r.title, s: r.subject, tr: r.track, g: r.grade ?? undefined })));
    });
  }, [sb, session]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 3600);
    return () => clearTimeout(t);
  }, [note]);

  // 주제명으로 원래 주제 정보를 찾습니다(다음 학년 연결용)
  const byTitle = useMemo(() => {
    const m = new Map<string, Topic>();
    if (subjects) for (const v of Object.values(subjects.subjects)) for (const t of v.tracks) for (const x of t.topics) if (!m.has(x.t)) m.set(x.t, x);
    return m;
  }, [subjects]);

  function store(next: Pick[]) {
    setPicks(next);
    save("picks", next);
  }
  async function setGrade(p: Pick, g: G) {
    store(picks.map((x) => (x.k === p.k ? { ...x, g } : x)));
    if (sb && session) {
      const { error } = await sb.from("picks").update({ grade: g }).eq("user_id", session.user.id).eq("topic_key", p.k);
      if (error) setNote("학년을 저장하지 못했습니다.");
    }
  }
  async function remove(p: Pick) {
    store(picks.filter((x) => x.k !== p.k));
    if (sb && session) await sb.from("picks").delete().eq("user_id", session.user.id).eq("topic_key", p.k);
  }
  async function add(t: string, from: Pick, g: G) {
    const k = topicKey(t);
    if (picks.some((x) => x.k === k)) return;
    if (picks.length >= MAX_PICKS) return setNote(`주제는 ${MAX_PICKS}개까지 고를 수 있습니다.`);
    store([...picks, { k, t, s: from.s, tr: from.tr, g }]);
    if (sb && session) {
      const { error } = await sb.from("picks").insert({ user_id: session.user.id, topic_key: k, title: t, subject: from.s, track: from.tr, grade: g });
      if (error) setNote("선택을 저장하지 못했습니다.");
    }
    setNote(`고${g}에 이어 갈 주제로 담았습니다.`);
  }

  const placed = (g: G) => picks.filter((p) => p.g === g);
  const unplaced = picks.filter((p) => !p.g);
  // 고른 주제에서 다음 학년으로 이어지는 제안
  const nexts = (g: G) =>
    g === 1
      ? []
      : placed((g - 1) as G)
          .map((p) => ({ from: p, t: byTitle.get(p.t)?.next, why: byTitle.get(p.t)?.nextWhy }))
          .filter((x): x is { from: Pick; t: string; why: string | undefined } => !!x.t && !picks.some((q) => q.k === topicKey(x.t!)));

  const checks: string[] = [];
  if (picks.length) {
    const empty = GRADES.filter((g) => g <= profile.grade && !placed(g).length);
    if (unplaced.length) checks.push(`학년을 정하지 않은 주제가 ${unplaced.length}개 있습니다. 학년을 정하면 흐름에 놓입니다.`);
    if (empty.length && !unplaced.length) checks.push(`고${empty.join("·고")} 칸이 비어 있습니다. 이미 한 탐구가 있다면 넣어 두면 흐름이 이어집니다.`);
    GRADES.forEach((g) => placed(g).length > 6 && checks.push(`고${g}에 주제가 ${placed(g).length}개입니다. 한 학기에 2~3개를 넘기면 깊이가 얕아지기 쉽습니다.`));
    if (new Set(picks.map((p) => p.s)).size === 1 && picks.length >= 3) checks.push("모든 주제가 한 과목에 몰려 있습니다. 같은 질문을 다른 과목의 도구로도 다뤄 보면 근거가 늘어납니다.");
    if (!question.trim()) checks.push("3년을 잇는 질문이 아직 비어 있습니다. 학년을 잇는 것은 소재가 아니라 질문입니다.");
  }

  const shown = flows.filter((f) => !track || f.track === track);
  const FIRST = 3; // 예시는 3개만 먼저 보여 주고 나머지는 눌러서 펼칩니다
  const flowTracks = TRACKS.filter(([k]) => flows.some((f) => f.track === k));

  return (
    <>
      <SiteHeader
        current="/flow"
        title="고른 주제를 3년의 흐름으로 이어 봅니다"
        lead="학년이 오를수록 같은 질문이 한 칸씩 깊어지도록 주제를 놓아 봅니다. 한 번의 수행평가가 다음 학년의 출발점이 됩니다."
      />

      <section className="band">
        <div className="wrap">
          <label className="fq" htmlFor="fq">
            3년을 잇는 내 질문
            <input id="fq" value={question} maxLength={80} placeholder="예: 열은 배터리의 수명을 어떻게 줄이는가" onChange={(e) => { setQuestion(e.target.value); save("flowQuestion", e.target.value); }} />
            <small>이 질문은 이 기기에만 보관합니다. 주제가 바뀌어도 이 질문에 답하는 방향이면 흐름이 이어집니다.</small>
          </label>

          {picks.length === 0 ? (
            <div className="guide">
              <b>아직 고른 주제가 없습니다</b>
              <p><a href="/explore">주제 찾기</a>에서 마음에 드는 주제를 고르면 이 화면에 학년별로 놓입니다. 아래 예시 흐름을 먼저 살펴보아도 좋습니다.</p>
            </div>
          ) : (
            <>
              {unplaced.length > 0 && (
                <div className="unplaced">
                  <h3>학년을 정해 주세요</h3>
                  {unplaced.map((p) => (
                    <div className="fcard" key={p.k}>
                      <span>{p.t} <span className="who">· {p.s}</span></span>
                      <span className="gset" role="group" aria-label={`${p.t} 학년`}>
                        {GRADES.map((g) => <button key={g} onClick={() => setGrade(p, g)}>고{g}</button>)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="lanes">
                {GRADES.map((g) => (
                  <div className={`lane${g === profile.grade ? " cur" : ""}`} key={g}>
                    <h3>고{g}<span>{RISE[g][0]}</span></h3>
                    <p className="who">{RISE[g][1]}</p>
                    {placed(g).map((p) => (
                      <div className="fcard" key={p.k}>
                        <span>{p.t} <span className="who">· {p.s}</span></span>
                        <span className="gset" role="group" aria-label={`${p.t} 학년 바꾸기`}>
                          {GRADES.filter((x) => x !== g).map((x) => <button key={x} onClick={() => setGrade(p, x)}>고{x}로</button>)}
                          <button aria-label={`${p.t} 빼기`} onClick={() => remove(p)}>빼기</button>
                        </span>
                      </div>
                    ))}
                    {nexts(g).map((n) => (
                      <div className="fcard ghost" key={n.t}>
                        <span className="lab">이어 갈 제안</span>
                        <span>{n.t}</span>
                        <span className="who">「{n.from.t.length > 22 ? n.from.t.slice(0, 21) + "…" : n.from.t}」에서 이어집니다.{n.why ? ` ${n.why}` : ""}</span>
                        <button className="pick" onClick={() => add(n.t, n.from, g)}>고{g} 주제로 담기</button>
                      </div>
                    ))}
                    {!placed(g).length && !nexts(g).length && <p className="empty">{g > profile.grade ? "아직 오지 않은 학년입니다. 앞 학년 주제를 고르면 이어 갈 제안이 나옵니다." : "놓인 주제가 없습니다."}</p>}
                  </div>
                ))}
              </div>
              {checks.length > 0 && (
                <div className="checks">
                  <h3>흐름 점검</h3>
                  <ul>{checks.map((c) => <li key={c}>{c}</li>)}</ul>
                </div>
              )}
            </>
          )}
          <p className="hint">생활기록부의 세부능력 및 특기사항은 선생님이 쓰십니다. 이 화면은 무엇을 어떤 순서로 탐구할지 정하는 데까지 돕고, 보고서와 기록 문장을 대신 만들지 않습니다.</p>
        </div>
      </section>

      <section className="band gband">
        <div className="wrap">
          <div className="shead">
            <div>
              <h2>참고할 3개년 흐름 예시</h2>
              <div className="sub">한 가지 질문이 3년 동안 어떻게 깊어지는지 보여 주는 예시입니다. 그대로 따라 하기보다 이어지는 방식을 참고하세요.</div>
            </div>
          </div>
          <div className="chips ftracks">
            <button className="tab" aria-pressed={!track} onClick={() => setTrack("")}>전체</button>
            {flowTracks.map(([k, l]) => <button key={k} className="tab" aria-pressed={track === k} onClick={() => setTrack(k)}>{l}</button>)}
          </div>
          {track && !shown.length && <p className="empty">{trackLabel(track)} 계열의 예시는 아직 준비되지 않았습니다. 다른 계열의 이어지는 방식을 참고해 보세요.</p>}
          {shown.slice(0, more ? shown.length : FIRST).map((f) => (
            <article className="flow" key={f.name}>
              <header><span className="tag red">{trackLabel(f.track)}</span><span className="tag">{f.sub}</span><h3>{f.name}</h3></header>
              <ol>
                {f.steps.map((s) => (
                  <li key={s.g}>
                    <b>고{s.g}</b>
                    <div>
                      <h4>{s.topic}</h4>
                      <p>{s.role}</p>
                      <p className="who">{s.subj}{s.book && ` · 함께 읽을 책: ${s.book}`}</p>
                      {s.alt && <p className="who">바꿔 볼 수 있는 주제: {s.alt}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              {f.logic && <p className="why"><b>이어지는 논리</b> {f.logic}</p>}
              {f.caution && <p className="altnote"><b>주의할 점</b> {f.caution}</p>}
            </article>
          ))}
          {!more && shown.length > FIRST && (
            <button className="copy morebtn" onClick={() => setMore(true)}>예시 {shown.length - FIRST}개 더 보기</button>
          )}
        </div>
      </section>
      <div id="toast" role="status" aria-live="polite" className={note ? "on" : ""}>{note}</div>
    </>
  );
}

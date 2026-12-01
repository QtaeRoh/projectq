"use client";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import SiteHeader from "@/components/SiteHeader";
import Meter from "@/components/Meter";
import { getSupabase } from "@/lib/supabase/client";
import { STAGES, STAGE_HINT, stages } from "@/lib/design";
import { MAX_PICKS, load, rememberPage, save, type Pick } from "@/lib/store";
import { OVERLAP, type SubjectsFile, type Topic } from "@/lib/types";

const ALL = (1 << STAGES.length) - 1;
const count = (st: number) => STAGES.filter((_, i) => st & (1 << i)).length;

// 내 탐구 보관함: 고른 주제를 모아 두고, 6단계 가운데 어디까지 했는지 표시합니다
export default function Box() {
  const sb = getSupabase();
  const [session, setSession] = useState<Session | null>(null);
  const [picks, setPicks] = useState<Pick[] | null>(null);
  const [data, setData] = useState<SubjectsFile | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    fetch("/data/subjects.json").then((r) => r.json()).then(setData);
    setPicks(load<Pick[]>("picks", []));
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  useEffect(() => {
    if (!sb || !session) return;
    sb.from("picks").select("topic_key,title,subject,track,grade,stages").eq("user_id", session.user.id).order("created_at").then(({ data }) => {
      if (data) setPicks(data.map((r) => ({ k: r.topic_key, t: r.title, s: r.subject, tr: r.track, g: r.grade ?? undefined, st: r.stages ?? 0 })));
    });
  }, [sb, session]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 3200);
    return () => clearTimeout(t);
  }, [note]);

  // 고른 주제의 설계 자료(있는 경우)를 주제명으로 찾습니다
  const topics = useMemo(() => {
    const m = new Map<string, Topic>();
    if (data) for (const v of Object.values(data.subjects)) for (const t of v.tracks) for (const x of t.topics) if (!m.has(x.t)) m.set(x.t, x);
    return m;
  }, [data]);

  async function toggle(p: Pick, i: number) {
    const st = (p.st ?? 0) ^ (1 << i);
    const next = (picks ?? []).map((x) => (x.k === p.k ? { ...x, st } : x));
    setPicks(next);
    save("picks", next);
    if (sb && session) {
      const { error } = await sb.from("picks").update({ stages: st }).eq("user_id", session.user.id).eq("topic_key", p.k);
      if (error) setNote("진행 표시를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    }
    if (st === ALL) setNote("여섯 단계를 모두 표시했습니다.");
  }

  const list = picks ?? [];
  const done = list.filter((p) => (p.st ?? 0) === ALL).length;

  return (
    <>
      <SiteHeader current="/box" title="내 탐구 보관함" lead="고른 주제를 모아 두고, 탐구 여섯 단계 가운데 어디까지 했는지 표시합니다. 표시는 스스로 점검하기 위한 것이며 다른 사람에게 보이지 않습니다." />
      <main className="band">
        <div className="wrap">
          <div className="boxhead">
            <p>
              고른 주제 <b>{list.length} / {MAX_PICKS}</b>
              {list.length > 0 && <> · 여섯 단계를 모두 마친 주제 <b>{done}개</b></>}
            </p>
            <span className="who">{session ? "계정에 저장됩니다" : sb ? <>로그인하지 않아 이 기기에만 보관합니다. <a href="/login" onClick={rememberPage}>로그인하기</a></> : "이 기기에만 보관합니다"}</span>
          </div>

          {picks && !list.length && (
            <div className="guide">
              <b>아직 고른 주제가 없습니다</b>
              <p>주제 찾기에서 마음에 드는 주제의 「이 주제 선택」을 누르면 여기에 모입니다.</p>
              <a className="flowlink" href="/explore">주제 찾으러 가기</a>
            </div>
          )}

          <div className="boxlist">
            {list.map((p, n) => {
              const x = topics.get(p.t);
              // 설계 자료가 단계 이름 없이 여섯 문장으로만 되어 있으면 순서대로 맞춥니다
              const ds = x?.design ? stages(x.design) : [];
              const hint = new Map(ds);
              const byOrder = ds.length === STAGES.length && !hint.has(STAGES[0]);
              const st = p.st ?? 0;
              const c = count(st);
              return (
                <article className="bx" key={p.k} style={{ "--i": Math.min(n, 6) } as React.CSSProperties}>
                  <div className="meta">
                    <span className="tag red">{p.s}</span>
                    {p.g && <span className="tag">고{p.g}에 고름</span>}
                    {x?.sat !== undefined && <span className="satline"><Meter sat={x.sat} /> 겹침 {OVERLAP[x.sat].word}</span>}
                  </div>
                  <h2>{p.t}</h2>
                  <div className="prog" role="img" aria-label={`여섯 단계 중 ${c}단계 표시`}>
                    <span className="track"><i style={{ width: `${(c / STAGES.length) * 100}%` }} /></span>
                    <b>{c} / {STAGES.length} 단계</b>
                  </div>
                  <ol className="stagelist">
                    {STAGES.map((name, i) => {
                      const on = !!(st & (1 << i));
                      return (
                        <li key={name}>
                          <button className="stg" aria-pressed={on} onClick={() => toggle(p, i)}>
                            <i aria-hidden="true" />
                            <span><b>{name}</b>{hint.get(name) ?? (byOrder ? ds[i][1] : STAGE_HINT[name])}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  {x?.design && !byOrder && !hint.has(STAGES[0]) && <p className="bxnote"><b>설계 뼈대</b> {x.design}</p>}
                  {x?.src && <p className="bxnote"><b>자료와 도구</b> {x.src}</p>}
                  {x?.warn && <p className="bxnote"><b>주의할 점</b> {x.warn}</p>}
                </article>
              );
            })}
          </div>

          {list.length > 0 && (
            <>
              <p className="hint">단계 안내는 설계의 뼈대입니다. 측정·조사와 보고서 문장은 직접 해야 하며, 직접 한 과정이 있어야 선생님이 기록으로 남길 수 있습니다.</p>
              <a className="flowlink" href="/flow">고른 주제를 3개년 탐구 흐름으로 보기</a>
            </>
          )}
        </div>
      </main>
      <div id="toast" role="status" aria-live="polite" className={note ? "on" : ""}>{note}</div>
    </>
  );
}

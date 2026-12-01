"use client";
import { useEffect, useState } from "react";
import SiteHeader from "@/components/SiteHeader";
import Meter from "@/components/Meter";
import { STAGES } from "@/lib/design";
import { FREE_LIMITS } from "@/lib/plans";
import { arrivedByLink, getSupabase, linkFailed } from "@/lib/supabase/client";
import { OVERLAP } from "@/lib/types";

export interface Sample { subject: string; track: string; t: string; q: string; unit: string }
interface Meta { asOf: string; subjects: number; topics: number; issues: number; depts: number; common: number }

// 로그인 메일의 링크는 이 화면으로 돌아옵니다. 로그인 처리는 주제 찾기 화면이 맡으므로 그대로 넘깁니다.
if (typeof window !== "undefined" && window.location.pathname === "/" && (arrivedByLink || linkFailed)) {
  window.location.replace("/explore" + window.location.hash);
}

const STEPS: [string, string][] = [
  ["내 진로 저장", "학년과 희망 계열, 관심 학과를 적어 둡니다. 정하지 못했다면 계열만 골라도 됩니다."],
  ["과목 마킹", "듣고 있거나 들을 과목을 답안지에 표시하듯 담습니다. 고1은 공통과목부터 보여 줍니다."],
  ["추천 주제 확인", "담은 과목과 진로에 맞는 주제가 나옵니다. 마음에 드는 주제는 골라서 보관함에 모읍니다."],
];

const PAGES: [string, string, string, string][] = [
  ["/guide", "과목 선택 도우미", "희망 학과에서 대학이 핵심·권장으로 꼽은 선택과목을 확인합니다.", "로그인 없이 사용"],
  ["/flow", "3개년 탐구 흐름", "고른 주제를 학년별로 놓고, 학기를 잇는 질문을 세웁니다.", ""],
  ["/box", "내 탐구 보관함", "고른 주제마다 여섯 단계 가운데 어디까지 했는지 표시합니다.", ""],
  ["/explore#check", "내 주제 점검", "직접 정한 주제가 흔한 소재인지, 이미 다른 회원이 고른 주제인지 확인합니다.", "로그인 필요"],
];

const DO = ["주제 후보와 탐구 질문", "여섯 단계 설계의 뼈대", "자료를 찾는 길과 주의할 점", "다음 학년으로 잇는 방법", "스스로 점검하는 질문"];
const DONT = ["보고서·발표문 본문", "생활기록부(세특) 문장", "하지 않은 실험·조사의 결과나 수치", "확인하지 않은 자료의 제목·주소"];

export default function Landing({ samples, meta }: { samples: Sample[]; meta: Meta }) {
  const [member, setMember] = useState(false);
  const canLogin = !!getSupabase();

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setMember(!!data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setMember(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const first = samples[0];
  const start = member ? "주제 찾기로 이어가기" : "주제 찾기 시작하기";
  const n = (v: number) => v.toLocaleString("ko-KR");

  return (
    <div className="lp">
      <SiteHeader current="">
        <div className="lphero">
          <div>
            <h1>선택과목에서 시작하는 진로 탐구 주제</h1>
            <p>듣는 과목과 희망 진로를 알려 주면, 수업에서 출발해 직접 해 볼 수 있는 탐구 주제를 추천합니다. 주제마다 다른 학생들과 얼마나 겹치는 소재인지 함께 보여 줍니다.</p>
            <div className="lpcta">
              <a className="lpbtn main" href="/explore">{start}</a>
              <a className="lpbtn" href="/guide">과목 선택부터 살펴보기</a>
            </div>
            <p className="lpnote">로그인하지 않아도 바로 써 볼 수 있습니다. 고1·고2·고3 모두 사용할 수 있습니다.</p>
          </div>
          {first && (
            <div className="lpsheet" aria-label="화면 예시">
              <div className="lpmarks" aria-hidden="true">
                {samples.map((s, i) => <span key={s.subject} className={i < 2 ? "on" : ""}><i />{s.subject}</span>)}
              </div>
              <div className="lpcard">
                <div className="meta"><span className="tag red">{first.subject}</span><span className="tag">{first.track}</span></div>
                <h2>{first.t}</h2>
                <p className="satline"><Meter sat={0} /> 겹침 {OVERLAP[0].word} · {OVERLAP[0].text}</p>
                <p className="lpq"><b>탐구 질문</b> {first.q}</p>
              </div>
            </div>
          )}
        </div>
      </SiteHeader>

      <main>
        <section className="band">
          <div className="wrap">
            <h2 className="lph">세 단계로 씁니다</h2>
            <ol className="lpsteps">
              {STEPS.map(([name, text], i) => (
                <li key={name} style={{ "--i": i } as React.CSSProperties}>
                  <i>{i + 1}</i>
                  <b>{name}</b>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="band lppink">
          <div className="wrap">
            <h2 className="lph">주제마다 함께 보여 주는 것</h2>
            <div className="lpfeat">
              <div>
                <b>겹침 정도</b>
                <p>앞선 학생들이 얼마나 자주 다룬 소재인지 세 단계로 보여 줍니다. 흔한 소재는 추천에서 빼고, 접근을 바꾸는 방법을 안내합니다.</p>
                <ul className="lpmeters">
                  {([0, 1, 2] as const).map((s) => <li key={s}><Meter sat={s} /> {OVERLAP[s].word}</li>)}
                </ul>
              </div>
              <div>
                <b>여섯 단계 설계의 뼈대</b>
                <p>주제를 고른 뒤 무엇부터 할지 단계별로 안내합니다. 측정·조사와 글쓰기는 직접 합니다.</p>
                <div className="locked">{STAGES.map((x) => <span key={x}>{x}</span>)}</div>
              </div>
              <div>
                <b>출발 단원과 탐구 질문</b>
                <p>어느 과목의 어느 단원에서 나온 주제인지, 무엇을 확인하려는 탐구인지 질문 한 문장으로 적어 둡니다.</p>
              </div>
              <div>
                <b>다음 학년으로 잇기</b>
                <p>한 번으로 끝나지 않도록 다음 학기와 학년에 이어 갈 방향을 함께 제안합니다.</p>
              </div>
            </div>

            {samples.length > 1 && (
              <>
                <h3 className="lpsub">주제 예시</h3>
                <div className="lpsamples">
                  {samples.map((s, i) => (
                    <article className="lpcard" key={s.t} style={{ "--i": i } as React.CSSProperties}>
                      <div className="meta"><span className="tag red">{s.subject}</span><span className="tag">{s.track}</span></div>
                      <h4>{s.t}</h4>
                      <p className="lpq"><b>출발 단원</b> {s.unit}</p>
                      <p className="lpq"><b>탐구 질문</b> {s.q}</p>
                    </article>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>

        <section className="band">
          <div className="wrap">
            <h2 className="lph">함께 쓰는 화면</h2>
            <div className="lppages">
              {PAGES.map(([href, name, text, tag]) => (
                <a key={href} href={href}>
                  <b>{name}</b>
                  <p>{text}</p>
                  {tag && <span className="tag">{tag}</span>}
                </a>
              ))}
            </div>
          </div>
        </section>

        <section className="band lppink">
          <div className="wrap">
            <h2 className="lph">설계 코칭까지만 합니다</h2>
            <p className="lplead">탐구는 직접 해야 기록으로 남습니다. 세특은 선생님이 쓰며, 이 서비스는 그 문장을 대신 만들지 않습니다.</p>
            <div className="lpline">
              <div>
                <b>해 드리는 것</b>
                <ul>{DO.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
              <div className="no">
                <b>해 드리지 않는 것</b>
                <ul>{DONT.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            </div>
          </div>
        </section>

        <section className="band">
          <div className="wrap">
            <h2 className="lph">담겨 있는 자료</h2>
            <dl className="lpnums">
              <div><dt>과목</dt><dd>{n(meta.subjects)}개</dd><small>선택과목 {n(meta.subjects - meta.common)}개 · 고1 공통과목 {n(meta.common)}개</small></div>
              <div><dt>탐구 방향</dt><dd>{n(meta.topics)}건</dd><small>과목과 진로 계열별로 정리</small></div>
              <div><dt>시의성 이슈</dt><dd>{n(meta.issues)}건</dd><small>교과 단원과 연결</small></div>
              <div><dt>연결된 학과</dt><dd>{n(meta.depts)}개</dd><small>2022 개정 교육과정 기준</small></div>
            </dl>
            <p className="hint">자료 기준일 {meta.asOf}</p>
          </div>
        </section>

        <section className="band lpend">
          <div className="wrap">
            <h2>듣는 과목부터 표시해 보세요</h2>
            <p>
              로그인 없이 시작할 수 있고, 담아 둔 내용은 로그인하면 계정으로 옮겨집니다.
              {canLogin && <> 로그인한 회원은 AI 맞춤 추천을 한 달에 {FREE_LIMITS.recommend}번 무료로 써 볼 수 있습니다.</>}
            </p>
            <div className="lpcta">
              <a className="lpbtn main" href="/explore">{start}</a>
              {canLogin && !member && <a className="lpbtn" href="/login">이메일로 로그인</a>}
            </div>
          </div>
        </section>
      </main>

      <footer className="band lpfoot">
        <div className="wrap">
          <b>선택과목 진로 탐색기</b>
          <nav aria-label="바닥 메뉴">
            <a href="/explore">주제 찾기</a>
            <a href="/guide">과목 선택 도우미</a>
            <a href="/flow">3개년 탐구 흐름</a>
            <a href="/box">내 탐구 보관함</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

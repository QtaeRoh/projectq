"use client";
import { useEffect, useState } from "react";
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

const NAV: [string, string][] = [
  ["/explore", "주제 찾기"],
  ["/guide", "과목 선택 도우미"],
  ["/flow", "3개년 탐구 흐름"],
  ["/box", "내 탐구 보관함"],
];

const STEPS: [string, string][] = [
  ["진로를 적습니다", "학년과 희망 계열, 관심 학과. 정하지 못했다면 계열만 골라도 됩니다."],
  ["과목을 표시합니다", "듣고 있거나 들을 과목을 답안지에 표시하듯 담습니다."],
  ["주제를 고릅니다", "과목과 진로에 맞는 주제가 나옵니다. 고른 주제는 보관함에 모입니다."],
];

const DO = ["주제 후보와 탐구 질문", "여섯 단계 설계의 뼈대", "자료를 찾는 길과 주의할 점", "다음 학년으로 잇는 방법"];
const DONT = ["보고서·발표문 본문", "생활기록부(세특) 문장", "하지 않은 실험·조사의 결과", "확인하지 않은 자료의 제목·주소"];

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
  const second = samples[1] ?? first;
  const start = member ? "주제 찾기로 이어가기" : "주제 찾기 시작하기";
  const n = (v: number) => v.toLocaleString("ko-KR");

  return (
    <div className="lp">
      <header className="lpnav">
        <div className="lpin">
          <a className="lpbrand" href="/">선택과목 진로 탐색기</a>
          <nav aria-label="주요 메뉴">
            {NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          </nav>
          {canLogin && !member
            ? <a className="lpmini" href="/login">로그인</a>
            : <a className="lpmini" href="/explore">{member ? "이어가기" : "시작하기"}</a>}
        </div>
      </header>

      <main>
        <section className="lpsec lphero">
          <div className="lpin">
            <h1>듣는 과목에서,<br />탐구 주제까지.</h1>
            <p className="lplead">과목과 희망 진로를 알려 주면 수업에서 출발하는 탐구 주제를 추천합니다.</p>
            <div className="lpcta">
              <a className="lpbtn" href="/explore">{start}</a>
              <a className="lplink" href="/guide">과목 선택부터 살펴보기</a>
            </div>
            <p className="lpnote">로그인 없이 써 볼 수 있습니다.</p>

            {first && (
              <div className="lpdemo" aria-label="화면 예시">
                <div className="lpdemoin">
                  <div className="lpchips" aria-hidden="true">
                    {samples.map((s, i) => <span key={s.subject} className={i === 0 ? "on" : ""}>{s.subject}</span>)}
                  </div>
                  <div className="lpcard">
                    <div className="lptags"><span>{first.subject}</span><span>{first.track}</span></div>
                    <h2>{first.t}</h2>
                    <p className="lpsat"><Meter sat={0} /> 겹침 {OVERLAP[0].word}</p>
                    <p className="lpq">{first.q}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="lpsec">
          <div className="lpin">
            <h2 className="lph lpr">세 단계면 됩니다.</h2>
            <ol className="lpsteps">
              {STEPS.map(([name, text], i) => (
                <li key={name} className="lpr">
                  <i>{i + 1}</i>
                  <b>{name}</b>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="lpsec">
          <div className="lpin">
            <h2 className="lph lpr">주제만 드리지 않습니다.<br /><span>설계의 뼈대까지 함께 봅니다.</span></h2>
            <div className="lpbento">
              <div className="lptile wide lpr">
                <div>
                  <h3>겹침 정도</h3>
                  <p>앞선 학생들이 얼마나 자주 다룬 소재인지 세 단계로 보여 줍니다. 흔한 소재는 추천에서 빼고, 접근을 바꾸는 방법을 안내합니다.</p>
                </div>
                <ul className="lpmeters">
                  {([0, 1, 2] as const).map((s) => <li key={s}><Meter sat={s} /><span>{OVERLAP[s].word}</span></li>)}
                </ul>
              </div>
              <div className="lptile lpr">
                <h3>여섯 단계 설계</h3>
                <p>주제를 고른 뒤 무엇부터 할지 단계별로 안내합니다. 측정·조사와 글쓰기는 직접 합니다.</p>
                <ol className="lpstages">{STAGES.map((x) => <li key={x}>{x}</li>)}</ol>
              </div>
              <div className="lptile lpr">
                <h3>출발 단원과 탐구 질문</h3>
                <p>어느 단원에서 나온 주제인지, 무엇을 확인하려는 탐구인지 적어 둡니다.</p>
                {second && (
                  <dl className="lpex">
                    <dt>{second.subject} · {second.unit}</dt>
                    <dd>{second.q}</dd>
                  </dl>
                )}
              </div>
              <div className="lptile wide lpr">
                <div>
                  <h3>다음 학년으로 잇기</h3>
                  <p>한 학기로 끝나지 않도록 다음 학기와 학년에 이어 갈 방향을 함께 제안합니다.</p>
                </div>
                <ol className="lpyears" aria-hidden="true"><li>고1</li><li>고2</li><li>고3</li></ol>
              </div>
            </div>
          </div>
        </section>

        <section className="lpsec">
          <div className="lpin">
            <div className="lpdark lpr">
              <h2 className="lph">설계 코칭까지만 합니다.</h2>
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
          </div>
        </section>

        <section className="lpsec">
          <div className="lpin">
            <dl className="lpnums">
              <div className="lpr"><dd>{n(meta.subjects)}</dd><dt>과목</dt></div>
              <div className="lpr"><dd>{n(meta.topics)}</dd><dt>탐구 방향</dt></div>
              <div className="lpr"><dd>{n(meta.issues)}</dd><dt>시의성 이슈</dt></div>
              <div className="lpr"><dd>{n(meta.depts)}</dd><dt>연결된 학과</dt></div>
            </dl>
            <p className="lpasof">2022 개정 교육과정 기준 · 선택과목 {n(meta.subjects - meta.common)}개와 고1 공통과목 {n(meta.common)}개 · 자료 기준일 {meta.asOf}</p>
          </div>
        </section>

        <section className="lpsec lpend">
          <div className="lpin">
            <h2 className="lph lpr">듣는 과목부터<br />표시해 보세요.</h2>
            <p className="lplead">
              담아 둔 내용은 로그인하면 계정으로 옮겨집니다.
              {canLogin && <> 로그인한 회원은 AI 맞춤 추천을 한 달에 {FREE_LIMITS.recommend}번 무료로 써 볼 수 있습니다.</>}
            </p>
            <div className="lpcta">
              <a className="lpbtn" href="/explore">{start}</a>
              {canLogin && !member && <a className="lplink" href="/login">이메일로 로그인</a>}
            </div>
          </div>
        </section>
      </main>

      <footer className="lpfoot">
        <div className="lpin">
          <b>선택과목 진로 탐색기</b>
          <nav aria-label="바닥 메뉴">
            {NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          </nav>
        </div>
      </footer>
    </div>
  );
}

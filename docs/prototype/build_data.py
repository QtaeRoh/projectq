"""DB → MVP용 data.json 생성 (선택과목 × 진로계열)"""
import sqlite3, json, re, sys
from collections import defaultdict

DB = sys.argv[1] if len(sys.argv) > 1 else "db.sqlite"
c = sqlite3.connect(DB)
q = lambda s, p=(): c.execute(s, p).fetchall()

TRACKS = ["인문", "사회과학", "상경·경영", "자연과학", "공학", "의약·보건", "사범·교육", "예체능", "농생명·생활", "자율·융합"]
TRACK_LABEL = {"인문": "인문·어문", "사회과학": "사회과학", "상경·경영": "상경·경영", "자연과학": "자연과학",
               "공학": "공학", "의약·보건": "의약·보건", "사범·교육": "사범·교육", "예체능": "예체능",
               "농생명·생활": "농생명·생활", "자율·융합": "자율·융합"}

# ---------- 1. 2022 선택과목 목록 (교차표) ----------
subjects = {}
for row in q('select * from "계열×과목 교차표"'):
    grp, kind, name = row[0], row[1], row[2]
    if not name or grp == "합계":
        continue
    counts = dict(zip(TRACKS, [int(x or 0) for x in row[3:13]]))
    subjects[name] = {"group": grp, "kind": kind, "counts": counts}

# ---------- 2. 2015 → 2022 대응 ----------
conv = {}
for a, b in q('select * from "과목 변환표(2015→2022)"'):
    targets = [t.strip() for t in re.split(r"[·]", b.replace(" · ", "|").replace("·", "·")) ]
    # '물리학 · 화학' 형태는 ' · '로 구분됨
    targets = [t.strip() for t in b.split(" · ")]
    if b == "정치 · 법과 사회":
        targets = ["정치", "법과 사회"]
    conv[a] = [t for t in targets if t in subjects]
conv = {k: v for k, v in conv.items() if v}
# 2015 과목 추가 대응 (변환표에 없는 것)
extra = {"제2외국어(중국어Ⅰ 등)": ["중국어"]}

# 과목 별칭(토픽/확장 DB의 과목 표기 → 2022 과목)
alias = defaultdict(set)
for s in subjects:
    alias[s].add(s)
for a, ts in conv.items():
    for t in ts:
        alias[a].add(t)
for a, t in {"사회문화": "사회와 문화", "사회·문화": "사회와 문화", "정치와 법": "정치", "미적분": "미적분Ⅱ",
             "영어독해와 작문": "영어 독해와 작문", "생명과학Ⅰ": "생명과학", "화학Ⅰ": "화학", "물리학Ⅰ": "물리학",
             "지구과학Ⅰ": "지구과학", "수학I": "대수", "수학Ⅰ": "대수", "수학Ⅱ": "미적분Ⅰ", "미술창작": "미술 창작",
             "일본어Ⅰ": "일본어", "중국어Ⅰ": "중국어"}.items():
    alias[a].add(t)
alias["정치와 법"].add("법과 사회")

def to22(name):
    if not name:
        return set()
    name = name.strip()
    return set(alias.get(name, set()))

# 교과군 매핑 (토큰 → 교과군)
GROUP_OF = {s: v["group"] for s, v in subjects.items()}
BASE_GROUP = {"통합과학": "과학", "과학탐구실험": "과학", "통합사회": "사회", "한국사": "사회", "공통국어": "국어",
              "공통수학": "수학", "공통영어": "영어"}

def token_groups(tok):
    g = set()
    for s in to22(tok):
        g.add(GROUP_OF[s])
    for k, v in BASE_GROUP.items():
        if tok.startswith(k):
            g.add(v)
    return g

# ---------- 3. 학과 (대학 권장·핵심과목 기반) ----------
dept = defaultdict(lambda: defaultdict(list))  # subj -> track -> [(rank, 학과, 근거)]
RANK = {"핵심": 0, "권장": 1, "도움": 2}
for subj, grade, why, track, d in q('select "과목명","등급","지정 근거","표준 계열","표준 학과·전공" from "선택과목 상세 매핑"'):
    if subj in subjects and track in TRACKS:
        dept[subj][track].append((RANK.get(grade, 3), d, why or ""))

def top_depts(subj, track, n=5):
    seen, out = set(), []
    freq = defaultdict(int)
    for r, d, why in dept[subj][track]:
        freq[d] += 1
    for r, d, why in sorted(dept[subj][track], key=lambda x: (x[0], -freq[x[1]], len(x[1]))):
        if "," in d:
            continue
        if d in seen:
            continue
        seen.add(d)
        out.append({"name": d, "level": ["핵심", "권장", "도움", ""][r], "why": why})
        if len(out) >= n:
            break
    return out

# ---------- 4. 탐구 방향 (설계 주제만, 실기록 제외, 포화 A 제외) ----------
SRC_OK = ("topic_DB", "학과별 탐구주제 뱅크", "2027 학종 가이드북", "3학년 풀보강 v21(사정관 설계)", "3학년 풀보강 v22(사정관 설계 2차)")
SAT_SCORE = {"D(낮음)": 3, "C(보통)": 2, "B(높음)": 1, "미측정": 1, None: 1}
topics = defaultdict(lambda: defaultdict(list))
rows = q(f'''select "주제명","과목·프로그램","표준 계열","학년","포화 등급","연계 교과서1","연계 단원1","사정관 평가 포인트",
  "유효 학과1","유형","필요 자원","핵심 탐구질문","확장(꼬리물기)","키워드","데이터 출처","주역량","실행 난이도"
    ,"연계 교과서1","연계 교과서2" from topics where "사정관 평가 포인트" is not null
  and "데이터 출처" in ({",".join("?"*len(SRC_OK))})''', SRC_OK)
for (name, subj, track, grade, sat, book, unit, point, d1, typ, res, kq, ext, kw, src, main, diff, b1, b2) in rows:
    if sat and sat.startswith("A"):
        continue
    if track not in TRACKS:
        continue
    targets = set(to22(subj))
    for b in (b1, b2):
        if b:
            targets |= to22(re.sub(r"\(.*?\)", "", b).strip())
    grade = int(grade) if grade else 2
    for s22 in targets:
        exp = bool(res and ("실험" in res or "제작" in res))
        score = SAT_SCORE.get(sat, 1) + (1 if kq else 0) + (0 if exp else 1) + (2 if grade >= 2 else 0) + (1 if s22 in to22(subj) else 0)
        topics[s22][track].append({
            "t": re.sub(r"\s+", " ", name).strip(), "g": int(grade), "unit": " ".join(x for x in [book or "", unit or ""] if x).strip(),
            "point": point, "dept": d1 or "", "type": typ or "", "q": kq or "", "ext": ext or "",
            "exp": exp, "kw": kw or "", "score": score})

def pick_topics(subj, track, n=4):
    out = []
    for gsel in (2, 3, 1):
        lst = sorted([t for t in topics[subj][track] if t["g"] == gsel], key=lambda x: -x["score"])
        seen, k = set(x["t"][:14] for x in out), 0
        for t in lst:
            key = t["t"][:14]
            if key in seen or max(len(w) for w in t["t"].split()) > 11 or any(x in t["t"] for x in ("지배 변수", "결과를 근거로", "원리의 산업", "소논문 수준 재설계")):
                continue
            seen.add(key)
            out.append({kk: v for kk, v in t.items() if kk != "score"})
            k += 1
            if k >= (n if gsel != 1 else 2):
                break
    return out

# ---------- 5. 시의성 이슈 (확장 주제) ----------
exp_rows = q('select "주제명","표준 계열","학년","연계 과목","유형","탐구 방법","연결 이슈","시의성 근거","키워드" from expansion where "연결 이슈" is not null')

def pick_issues(subj, track, n=3):
    grp = GROUP_OF[subj]
    cands = []
    for name, tr, grade, link, typ, how, issue, why, kw in exp_rows:
        toks = [t.strip() for t in re.split(r"[·,]", (link or "").replace("기술·가정", "기술가정")) if t.strip()]
        direct = any(subj in to22(t) for t in toks)
        same_grp = any(grp in token_groups(t) for t in toks)
        if not (direct or same_grp):
            continue
        s = (4 if direct else 1) + (3 if tr == track else 0) + (1 if grade and grade >= 2 else 0)
        if tr != track and not direct:
            continue
        cands.append((s, {"issue": issue, "why": why or "", "title": name, "how": how or "", "type": typ or "",
                          "kw": kw or "", "track": tr}))
    cands.sort(key=lambda x: -x[0])
    out, seen = [], set()
    for s, d in cands:
        if d["issue"] in seen:
            continue
        seen.add(d["issue"])
        out.append(d)
        if len(out) >= n:
            break
    return out

# ---------- 6. 대학별 고사 기출 질문 (과목 연계) ----------
exam = defaultdict(list)
for subj_s, qq, concept, univ, typ in q('select "과목(2022 대응)","질문 요약","핵심 개념","대학","유형" from "대학별 고사 기출(2026)" where "질문 요약" is not null'):
    for s in [x.strip() for x in (subj_s or "").split(",")]:
        if s in subjects:
            exam[s].append({"q": qq, "concept": concept or "", "type": typ or ""})

# ---------- 조립 ----------
out_subj = {}
for s, meta in subjects.items():
    tracks = []
    order = sorted(TRACKS, key=lambda t: -meta["counts"][t])
    for t in order:
        tp = pick_topics(s, t)
        dp = top_depts(s, t)
        if meta["counts"][t] == 0 and len(tp) < 2:
            continue
        if not tp and not dp:
            continue
        tracks.append({"track": t, "label": TRACK_LABEL[t], "depts": dp, "topics": tp, "issues": pick_issues(s, t)})
        if len(tracks) >= 5:
            break
    if not tracks:
        continue
    out_subj[s] = {"group": meta["group"], "kind": meta["kind"], "tracks": tracks, "exam": exam[s][:3]}

# 고3(2015 개정) 과목 목록
g3 = []
for a, ts in conv.items():
    ts = [t for t in ts if t in out_subj]
    if ts and a not in ("국어", "수학", "영어", "통합사회", "한국사", "통합과학", "과학탐구실험"):
        g3.append({"name": a, "maps": ts, "group": out_subj[ts[0]]["group"]})

data = {"subjects": out_subj, "g3": g3}
json.dump(data, open("data.json", "w", encoding="utf-8"), ensure_ascii=False)
# 보고
print("2022 과목:", len(out_subj), " 고3(2015) 과목:", len(g3))
import statistics
print("과목당 진로 수:", statistics.mean(len(v["tracks"]) for v in out_subj.values()))
empty_issue = sum(1 for v in out_subj.values() for t in v["tracks"] if not t["issues"])
total = sum(len(v["tracks"]) for v in out_subj.values())
few_topic = sum(1 for v in out_subj.values() for t in v["tracks"] if len(t["topics"]) < 2)
print("진로 칸 총", total, " 이슈 없음", empty_issue, " 주제<2", few_topic)
print([k for k, v in out_subj.items() if sum(len(t["topics"]) for t in v["tracks"]) < 3])

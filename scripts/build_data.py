"""주제 DB → 사이트 데이터 생성 (엔진 갱신 스크립트)

사용:  npm run data            (최신 DB를 자동으로 찾아 풉니다)
       py scripts/build_data.py <DB 경로(.sqlite 또는 .sqlite.gz)>

DB는 주제 선정·사정관 평가·생기부 로드맵 스킬이 함께 쓰는 통합 주제 DB입니다.
스킬 쪽 DB가 갱신되면 이 스크립트를 다시 돌려 public/data/ 를 새로 만들고 PR로 올립니다.

만드는 파일 (public/data/)
  subjects.json  선택과목 × 진로계열: 학과, 탐구 방향(설계 코칭 재료 포함), 시의성 이슈, 기출 질문
  guide.json     과목 선택 도우미: 계열별 과목 지정 현황, 학과별 핵심·권장·도움 과목
  flows.json     3개년 탐구 흐름 예시(학년별 주제·역할·이어지는 논리)
  meta.json      자료 기준일과 건수

화면에 내보내지 않는 것 (AGENTS.md 원칙 4)
  주제ID, 포화도 인원·등급, DB·시트 이름, 실제 학생 기록, 학교명, 세특 예시 문장.
  겹침 정도는 0(드묾)·1(보통)·2(흔함) 세 단계로만 내보내고, 화면에서는 문장으로 풀어 씁니다.
"""
import sqlite3, json, re, sys, os, gzip, shutil, glob, datetime, statistics
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "data")
CACHE = os.path.join(ROOT, ".tools", "db")


def locate_db():
    """인자로 받은 경로, 환경 변수 JUJE_DB, 설치된 스킬 폴더 순으로 DB를 찾습니다."""
    cand = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("JUJE_DB")
    if not cand:
        base = os.path.join(os.environ.get("APPDATA", ""), "Claude")
        found = glob.glob(os.path.join(base, "**", "skills", "juje-master", "assets", "db", "juje_db.sqlite.gz"), recursive=True)
        if not found:
            sys.exit("주제 DB를 찾지 못했습니다. 경로를 인자로 주거나 JUJE_DB 환경 변수를 지정해 주세요.")
        cand = max(found, key=os.path.getmtime)
    if cand.endswith(".gz"):
        os.makedirs(CACHE, exist_ok=True)
        dst = os.path.join(CACHE, "juje_db.sqlite")
        if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(cand):
            with gzip.open(cand, "rb") as fi, open(dst, "wb") as fo:
                shutil.copyfileobj(fi, fo)
        return dst
    return cand


DB = locate_db()
c = sqlite3.connect(DB)
q = lambda s, p=(): c.execute(s, p).fetchall()
clean = lambda s: re.sub(r"\s+", " ", s or "").strip()

TRACKS = ["인문", "사회과학", "상경·경영", "자연과학", "공학", "의약·보건", "사범·교육", "예체능", "농생명·생활", "자율·융합"]
TRACK_LABEL = {"인문": "인문·어문", "사회과학": "사회과학", "상경·경영": "상경·경영", "자연과학": "자연과학",
               "공학": "공학", "의약·보건": "의약·보건", "사범·교육": "사범·교육", "예체능": "예체능",
               "농생명·생활": "농생명·생활", "자율·융합": "자율·융합"}
TRACK_OF_CODE = {code: t for code, t in q('select distinct "표준 계열코드","표준 계열" from "선택과목 상세 매핑"') if t in TRACKS}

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
for a, b in q('select * from "과목 변환표(2015→2022)"') if q("select 1 from sqlite_master where name='과목 변환표(2015→2022)'") else []:
    targets = [t.strip() for t in b.split(" · ")]
    if b == "정치 · 법과 사회":
        targets = ["정치", "법과 사회"]
    conv[a] = [t for t in targets if t in subjects]
conv = {k: v for k, v in conv.items() if v}

# 과목 별칭(DB의 과목 표기 → 2022 과목)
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
    return set(alias.get(name.strip(), set()))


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
level_count = defaultdict(lambda: defaultdict(lambda: [0, 0, 0]))  # track -> subj -> [핵심, 권장, 도움]
RANK = {"핵심": 0, "권장": 1, "도움": 2}
for subj, grade, why, track, d in q('select "과목명","등급","지정 근거","표준 계열","표준 학과·전공" from "선택과목 상세 매핑"'):
    if subj in subjects and track in TRACKS:
        dept[subj][track].append((RANK.get(grade, 3), d, why or ""))
        if grade in RANK:
            level_count[track][subj][RANK[grade]] += 1


def top_depts(subj, track, n=5):
    seen, out = set(), []
    freq = defaultdict(int)
    for r, d, why in dept[subj][track]:
        freq[d] += 1
    for r, d, why in sorted(dept[subj][track], key=lambda x: (x[0], -freq[x[1]], len(x[1]))):
        if "," in d or d in seen:
            continue
        seen.add(d)
        out.append({"name": d, "level": ["핵심", "권장", "도움", ""][r], "why": why})
        if len(out) >= n:
            break
    return out


# ---------- 4. 탐구 방향 (설계 주제만, 실제 학생 기록 제외, 겹침이 매우 심한 주제 제외) ----------
SRC_OK = ("topic_DB", "학과별 탐구주제 뱅크", "2027 학종 가이드북", "3학년 풀보강 v21(사정관 설계)", "3학년 풀보강 v22(사정관 설계 2차)")
SAT_SCORE = {"D(낮음)": 3, "C(보통)": 2, "B(높음)": 1, "미측정": 1, None: 1}
# 겹침 정도: 앞선 학생 기록에서 같은 소재가 쓰인 정도를 세 단계로만 내보냅니다.
SAT_BAND = {"D(낮음)": 0, "C(보통)": 1, "B(높음)": 2}
DESIGN = "탐구 설계 (문제제기→설계→실행→분석→해석→성찰)"
topics = defaultdict(lambda: defaultdict(list))

# 고1 공통과목: 선택과목과 따로 모읍니다(고1은 선택과목이 아니라 공통과목에서 주제를 고릅니다)
COMMON = ["공통국어", "공통수학", "공통영어", "한국사", "통합사회", "통합과학", "과학탐구실험"]
COMMON_SHORT = {"국어": "공통국어", "수학": "공통수학", "영어": "공통영어"}  # 고1 기록에서 줄여 쓴 표기
COMMON_GROUP = "공통과목"
ctopics = defaultdict(lambda: defaultdict(list))


def common_of(name, grade=None):
    """과목 표기(예: '통합과학1·통합과학2', '공통국어2(비상)')에서 공통과목을 찾습니다."""
    out = set()
    if not name:
        return out
    for tok in re.split(r"[·,/]", re.sub(r"\(.*?\)", "", name)):
        tok = tok.strip()
        for base in COMMON:
            if tok.startswith(base):
                out.add(base)
        if grade == 1 and tok in COMMON_SHORT:
            out.add(COMMON_SHORT[tok])
    return out


rows = q(f'''select "주제명","과목·프로그램","표준 계열","학년","포화 등급","연계 교과서1","연계 단원1","사정관 평가 포인트",
  "유효 학과1","유형","필요 자원","핵심 탐구질문","확장(꼬리물기)","키워드","연계 교과서2",
  "다음 수(후속 주제)","연결 논리","탈출 경로","{DESIGN}","자료원·도구","주의사항"
  from topics where "사정관 평가 포인트" is not null and "데이터 출처" in ({",".join("?"*len(SRC_OK))})''', SRC_OK)
for (name, subj, track, grade, sat, book, unit, point, d1, typ, res, kq, ext, kw, b2, nxt, logic, esc, des, src, warn) in rows:
    if sat and sat.startswith("A"):
        continue
    if track not in TRACKS:
        continue
    targets = set(to22(subj))
    for b in (book, b2):
        if b:
            targets |= to22(re.sub(r"\(.*?\)", "", b).strip())
    grade = int(grade) if grade else 2
    # 공통과목 주제는 고1 수준으로 설계된 것만 씁니다
    direct_common = common_of(subj, grade) if grade == 1 else set()
    ctargets = set(direct_common)
    if grade == 1:
        for b in (book, b2):
            ctargets |= common_of(b)
    for s22 in list(targets) + ["@" + c for c in ctargets]:
        is_common = s22.startswith("@")
        if is_common:
            s22 = s22[1:]
        exp = bool(res and ("실험" in res or "제작" in res))
        direct = (s22 in direct_common) if is_common else (s22 in to22(subj))
        score = SAT_SCORE.get(sat, 1) + (1 if kq else 0) + (0 if exp else 1) + (2 if grade >= 2 else 0) + (1 if direct else 0) + (1 if des else 0)
        t = {"t": clean(name), "g": grade, "unit": " ".join(x for x in [book or "", unit or ""] if x).strip(),
             "point": point, "dept": d1 or "", "type": typ or "", "q": kq or "", "ext": ext or "",
             "exp": exp, "kw": kw or "", "score": score}
        if sat in SAT_BAND:
            t["sat"] = SAT_BAND[sat]
        if sat and sat.startswith("B") and esc:
            t["alt"] = clean(esc)  # 흔한 소재일 때 방향을 바꾸는 제안
        if nxt:
            t["next"] = clean(nxt)
            if logic:
                t["nextWhy"] = clean(logic)
        if des:
            t["design"] = clean(des)
            if src:
                t["src"] = clean(src)
            if warn:
                t["warn"] = clean(warn)
        (ctopics if is_common else topics)[s22][track].append(t)

BAD_TITLE = ("지배 변수", "결과를 근거로", "원리의 산업", "소논문 수준 재설계")


def pick_topics(subj, track, n=4):
    out = []
    for gsel in (2, 3, 1):
        lst = sorted([t for t in topics[subj][track] if t["g"] == gsel], key=lambda x: -x["score"])
        seen, k = set(x["t"][:14] for x in out), 0
        for t in lst:
            key = t["t"][:14]
            if key in seen or max(len(w) for w in t["t"].split()) > 11 or any(x in t["t"] for x in BAD_TITLE):
                continue
            seen.add(key)
            out.append({kk: v for kk, v in t.items() if kk != "score"})
            k += 1
            if k >= (n if gsel != 1 else 3):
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

# ---------- 7. 과목 × 진로 조립 ----------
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

# ---------- 7-1. 고1 공통과목 ----------
def pick_common(subj, track, n=6):
    out, seen = [], set()
    for t in sorted(ctopics[subj][track], key=lambda x: -x["score"]):
        key = t["t"][:14]
        if key in seen or max(len(w) for w in t["t"].split()) > 11 or any(x in t["t"] for x in BAD_TITLE):
            continue
        seen.add(key)
        out.append({kk: v for kk, v in t.items() if kk != "score"})
        if len(out) >= n:
            break
    return out


def pick_common_issues(subj, track, n=3):
    cands = []
    for name, tr, grade, link, typ, how, issue, why, kw in exp_rows:
        if subj not in common_of(link, 1):
            continue
        s = (3 if tr == track else 0) + (1 if grade == 1 else 0)
        if tr != track:
            continue
        cands.append((s, {"issue": issue, "why": why or "", "title": name, "how": how or "", "type": typ or "", "kw": kw or "", "track": tr}))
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


common_subj = {}
for c_name in COMMON:
    tr_list = []
    for t in sorted(TRACKS, key=lambda t: -len(ctopics[c_name][t])):
        tp = pick_common(c_name, t)
        if len(tp) < 2:
            continue
        tr_list.append({"track": t, "label": TRACK_LABEL[t], "depts": [], "topics": tp, "issues": pick_common_issues(c_name, t)})
    if tr_list:
        common_subj[c_name] = {"group": COMMON_GROUP, "kind": "공통", "tracks": tr_list, "exam": []}
# 공통과목을 앞에 둡니다
out_subj = {**common_subj, **out_subj}

# ---------- 8. 과목 선택 도우미 (계열·학과별 핵심·권장·도움 과목) ----------
split_subj = lambda s: [x for x in (y.strip() for y in (s or "").split(",")) if x in subjects]
g_depts, seen_d = [], set()
for name, code, core, rec, helpful in q('select "학과·전공","표준 계열코드","핵심 과목","권장 과목","도움 과목" from "학과 마스터 통합"'):
    tr = TRACK_OF_CODE.get(code)
    name = clean(name)
    if not tr or not name or "," in name or (name, tr) in seen_d:
        continue
    cs, rs, hs = split_subj(core), split_subj(rec), split_subj(helpful)
    if not cs and not rs:
        continue
    seen_d.add((name, tr))
    g_depts.append({"name": name, "track": tr, "core": cs, "rec": rs, "help": hs})
g_depts.sort(key=lambda d: (TRACKS.index(d["track"]), d["name"]))

g_tracks = {}
for t in TRACKS:
    lst = []
    for s, (a, b, h) in level_count[t].items():
        if a + b == 0:
            continue
        lst.append({"name": s, "group": subjects[s]["group"], "kind": subjects[s]["kind"], "core": a, "rec": b, "help": h})
    lst.sort(key=lambda x: (-(x["core"] * 2 + x["rec"]), x["name"]))
    g_tracks[t] = {"label": TRACK_LABEL[t], "depts": sum(1 for d in g_depts if d["track"] == t), "subjects": lst[:16]}

# ---------- 9. 3개년 탐구 흐름 예시 ----------
flows = []
for r in c.execute('select * from tracks'):
    row = dict(zip([d[0] for d in c.execute('select * from tracks').description], r))
    tr = row.get("표준 계열")
    if tr not in TRACKS:
        continue
    steps = []
    for g in (1, 2, 3):
        topic = clean(row.get(f"{g}학년 주제"))
        if not topic:
            continue
        steps.append({"g": g, "topic": topic, "role": clean(row.get(f"{g}학년 역할")), "subj": clean(row.get(f"{g}학년 과목")),
                      "alt": clean(row.get(f"대체옵션({g}학년)")), "book": clean(row.get(f"{g}학년 도서"))})
    if len(steps) < 3:
        continue
    flows.append({"track": tr, "sub": clean(row.get("세부계열")), "name": clean(row.get("트랙명")), "steps": steps,
                  "logic": clean(row.get("연결 논리")), "caution": clean(row.get("주의점"))})
flows.sort(key=lambda f: (TRACKS.index(f["track"]), f["sub"]))

# ---------- 저장 ----------
meta_db = dict(q("select k, v from meta")) if q("select 1 from sqlite_master where name='meta'") else {}
version = re.sub(r"[^0-9v.]", "", (meta_db.get("version") or "").split()[-1] if meta_db.get("version") else "")
n_topics = sum(len(t["topics"]) for v in out_subj.values() for t in v["tracks"])
meta = {"version": version, "asOf": meta_db.get("built", ""), "generated": datetime.date.today().isoformat(),
        "subjects": len(out_subj), "topics": n_topics,
        "issues": sum(len(t["issues"]) for v in out_subj.values() for t in v["tracks"]),
        "depts": len(g_depts), "flows": len(flows)}

os.makedirs(OUT, exist_ok=True)


def dump(name, obj):
    path = os.path.join(OUT, name)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    return os.path.getsize(path)


sizes = {
    "subjects.json": dump("subjects.json", {"subjects": out_subj}),
    "guide.json": dump("guide.json", {"tracks": g_tracks, "depts": g_depts}),
    "flows.json": dump("flows.json", {"flows": flows}),
    "meta.json": dump("meta.json", meta),
}

# ---------- 내부 값이 새지 않았는지 검사 ----------
LEAK = [r"\bT\d{5}\b", r"\bBK\d{4}\b", r"\bDEP\d{3}\b", r"포화도\s*[\(:]|포화도\s*\d|포화 ?(등급|키워드|탈출)|포화 주제", r"topic_DB", r"[ABCD]\((매우 높음|높음|보통|낮음)\)", r"학과별 탐구주제 뱅크"]
leaks = []
for name in sizes:
    text = open(os.path.join(OUT, name), encoding="utf-8").read()
    for pat in LEAK:
        m = re.search(pat, text)
        if m:
            leaks.append(f"{name}: {m.group(0)}")
if leaks:
    sys.exit("내부 값이 결과 파일에 들어갔습니다. 저장한 파일을 배포하지 마세요: " + ", ".join(leaks))

# ---------- 흔한 소재 낱말 (서버 전용: 저장소·public 에 올리지 않고 DB의 sat_keywords 에 넣습니다) ----------
kw_rows = q('select "포화 키워드", max("포화도(명)") from topics where "포화 키워드" is not null group by 1')
kw = [(k.strip(), 2 if n >= 15 else 1) for k, n in kw_rows if k and n is not None and n >= 6 and len(k.strip()) >= 2]
sql_dir = os.path.join(ROOT, ".tools", "out")
os.makedirs(sql_dir, exist_ok=True)
with open(os.path.join(sql_dir, "sat_keywords.sql"), "w", encoding="utf-8", newline="\n") as f:
    f.write("delete from public.sat_keywords;\ninsert into public.sat_keywords (keyword, band) values\n")
    f.write(",\n".join("('%s', %d)" % (k.replace("'", "''"), b) for k, b in sorted(kw)))
    f.write("\non conflict (keyword) do update set band = excluded.band;\n")
print("흔한 소재 낱말:", len(kw), "(.tools/out/sat_keywords.sql — Supabase에 따로 적용)")

# ---------- 보고 ----------
print("자료 기준:", meta["version"], meta["asOf"])
print("과목:", len(out_subj), " 탐구 방향:", n_topics, " 시의성 이슈:", meta["issues"], " 학과:", len(g_depts), " 3개년 흐름:", len(flows))
allt = [t for v in out_subj.values() for tr in v["tracks"] for t in tr["topics"]]
print("겹침 정도 표시:", sum(1 for t in allt if "sat" in t), " 방향 바꾸기 제안:", sum(1 for t in allt if "alt" in t),
      " 다음 학년 연결:", sum(1 for t in allt if "next" in t), " 설계 코칭:", sum(1 for t in allt if "design" in t))
print("고1 공통과목:", {k: (len(v["tracks"]), sum(len(t["topics"]) for t in v["tracks"])) for k, v in common_subj.items()}, "(계열 수, 탐구 방향 수)")
print("학년별 탐구 방향:", {g: sum(1 for t in allt if t["g"] == g) for g in (1, 2, 3)})
print("과목당 진로 수:", round(statistics.mean(len(v["tracks"]) for v in out_subj.values()), 2))
print("파일 크기(KB):", {k: round(v / 1024) for k, v in sizes.items()})

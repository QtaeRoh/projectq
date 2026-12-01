import { OVERLAP } from "@/lib/types";

// 겹침 정도 눈금: 드묾·보통·흔함 세 칸. 인원이나 비율 숫자는 쓰지 않습니다.
export default function Meter({ sat }: { sat: 0 | 1 | 2 }) {
  return (
    <span className={`meter s${sat}`} role="img" aria-label={`겹침 ${OVERLAP[sat].word}`}>
      {[0, 1, 2].map((i) => <i key={i} className={i <= sat ? "on" : ""} />)}
    </span>
  );
}

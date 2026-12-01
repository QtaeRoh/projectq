-- 내 탐구 보관함: 고른 주제마다 6단계(문제제기→설계→실행→분석→해석→성찰) 가운데 어디까지 했는지 남깁니다.
-- 단계별 1비트(0~63). 본인 선택 수정 정책(0005)으로 본인만 바꿉니다.
alter table public.picks add column stages smallint not null default 0 check (stages between 0 and 63);

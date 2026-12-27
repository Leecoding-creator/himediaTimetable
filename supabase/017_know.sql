-- 글 종류에 '지식 공유' 추가 (016 다음에 실행)
-- 지식 공유는 항상 실명이고, 사진이 한 장 이상 있어야 하며 영상은 달 수 없다
alter table public.posts drop constraint posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('share', 'ask', 'free', 'know'));
alter table public.posts add constraint posts_know_check check (kind <> 'know' or (real and video is null and cardinality(images) >= 1));

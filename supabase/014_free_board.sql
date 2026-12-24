-- 글 종류에 '자유' 추가 (013 다음에 실행)
alter table public.posts drop constraint posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('share', 'ask', 'free'));

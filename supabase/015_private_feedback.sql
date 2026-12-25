-- 의견과 버그 제보는 관리자만 본다 (014 다음에 실행). 남기는 것은 전처럼 누구나 할 수 있다
drop policy "누구나 읽기" on public.feedback;
revoke select on public.feedback from anon, authenticated;
revoke select (id, type, body, edited, created_at) on public.feedback from anon, authenticated;

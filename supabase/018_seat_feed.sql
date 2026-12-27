-- 지식 공유: 글로 따로 쓰지 않고, 모니터에 올린 화면이 본인 이름으로 자동으로 보인다 (017 다음에 실행)
-- 017에서 만든 글 종류 'know'는 쓰지 않으므로 되돌린다
alter table public.posts drop constraint posts_know_check;
alter table public.posts drop constraint posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('share', 'ask', 'free'));

-- 모니터에 올린 화면 목록. 올린 사람의 이름과 올린 시각(분 단위)을 함께 준다. 회원 번호는 주지 않는다
create function public.seat_feed() returns table (id bigint, seat int, path text, at timestamptz, name text, mine boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_member() then raise exception 'forbidden'; end if;
  return query select s.id, s.seat::int, s.path, date_trunc('minute', s.created_at), p.login_name, s.owner = auth.uid()
    from public.seat_pics s join public.profiles p on p.id = s.owner
    where s.seat is not null order by s.id desc limit 200;
end $$;
revoke execute on function public.seat_feed() from public, anon;
grant execute on function public.seat_feed() to authenticated;

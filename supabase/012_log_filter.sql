-- 관리자 기록을 종류별로 골라 보기 (011 다음에 실행)
drop function public.admin_logs(bigint);
create function public.admin_logs(before bigint default null, acts text[] default null) returns table (id bigint, at timestamptz, name text, action text, detail text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return query select l.id, l.at, l.name, l.action, l.detail from private.logs l
    where (before is null or l.id < before) and (acts is null or l.action = any (acts)) order by l.id desc limit 50;
end $$;
revoke execute on function public.admin_logs(bigint, text[]) from public, anon;
grant execute on function public.admin_logs(bigint, text[]) to authenticated;

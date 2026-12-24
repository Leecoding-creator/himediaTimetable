-- 자리(1~13번)별 갤러리. 본인이 고르고, 한 자리에 한 명만 앉는다
alter table public.profiles add column seat smallint unique check (seat between 1 and 13);
grant select (seat) on public.profiles to authenticated;

-- n이 null이면 자리를 비운다. 'ok' 또는 'taken'
create function public.set_seat(n int) returns text language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member() then raise exception 'forbidden'; end if;
  update public.profiles set seat = n where id = auth.uid() and seat is distinct from n;
  if found then perform private.log(case when n is null then '자리 비움' else '자리 선택' end, coalesce(n || '번', '')); end if;
  return 'ok';
exception when unique_violation then return 'taken';
end $$;
create function public.admin_clear_seat(target uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.profiles set seat = null where id = target;
  perform private.log('자리 정리', (select login_name from public.profiles where id = target));
end $$;
revoke execute on function public.set_seat(int), public.admin_clear_seat(uuid) from public, anon;
grant execute on function public.set_seat(int), public.admin_clear_seat(uuid) to authenticated;

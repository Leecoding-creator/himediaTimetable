-- 지정석: 본인은 처음 한 번만 고를 수 있고, 그 뒤에는 관리자만 바꾼다
create or replace function public.set_seat(n int) returns text language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member() then raise exception 'forbidden'; end if;
  if n is null then return 'fixed'; end if;
  update public.profiles set seat = n where id = auth.uid() and seat is null;
  if not found then return 'fixed'; end if;
  perform private.log('자리 선택', n || '번');
  return 'ok';
exception when unique_violation then return 'taken';
end $$;
create function public.admin_set_seat(target uuid, n int) returns text language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.profiles set seat = n where id = target;
  perform private.log('자리 지정', (select login_name from public.profiles where id = target) || ' ' || coalesce(n || '번', '없음'));
  return 'ok';
exception when unique_violation then return 'taken';
end $$;
revoke execute on function public.admin_set_seat(uuid, int) from public, anon;
grant execute on function public.admin_set_seat(uuid, int) to authenticated;

-- 초대 코드 → 이름+비밀번호 가입으로 변경, 활동 기록 추가
drop function public.join_class(text, text);
drop function public.admin_members();
drop table private.join_fails;
drop table private.settings;
create unique index profiles_nickname_ci on public.profiles (lower(nickname));   -- Kim과 kim을 같은 이름으로 본다

-- ── 기록: 30일 보관. ip_hash는 도배 방지용이며 관리자 화면에도 보이지 않는다 ──
create table private.logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  name text not null, action text not null, detail text not null default '', ip_hash text
);
alter table private.logs enable row level security;
create index on private.logs (at);

create function private.log(action text, detail text) returns void language sql security definer set search_path = '' as $$
  insert into private.logs (name, action, detail)
  select p.nickname, log.action, left(coalesce(log.detail, ''), 60) from public.profiles p where p.id = (select auth.uid())
$$;
create function private.log_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  perform private.log(tg_argv[0] || case tg_op when 'INSERT' then ' 작성' when 'UPDATE' then ' 수정' else ' 삭제' end, coalesce(r ->> 'title', r ->> 'body'));
  return null;
end $$;
create trigger log_row after insert or update or delete on public.posts for each row execute function private.log_row('글');
create trigger log_row after insert or delete on public.comments for each row execute function private.log_row('댓글');

-- ── 서버 함수(enter)만 부를 수 있는 함수 ──
create function public.svc_check(nick text, ip text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  delete from private.logs where at < now() - interval '30 days';
  select * into p from public.profiles where lower(nickname) = lower(nick);
  if (select count(*) from private.logs l where lower(l.name) = lower(nick) and l.action = '비밀번호 틀림' and l.at > now() - interval '10 minutes') >= 10
  or (select count(*) from private.logs l where l.ip_hash = ip and l.action = '비밀번호 틀림' and l.at > now() - interval '10 minutes') >= 50
    then return jsonb_build_object('state', 'locked'); end if;
  if p.id is not null then return jsonb_build_object('state', case when p.banned then 'banned' else 'exists' end, 'id', p.id, 'nick', p.nickname); end if;
  if (select count(*) from private.logs l where l.ip_hash = ip and l.action = '가입' and l.at > now() - interval '1 hour') >= 40
  or (select count(*) from private.logs l where l.action = '가입' and l.at > now() - interval '1 day') >= 200
    then return jsonb_build_object('state', 'locked'); end if;
  return jsonb_build_object('state', 'new');
end $$;
create function public.svc_register(uid uuid, nick text, ip text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nickname) values (uid, nick);
  insert into private.logs (name, action, ip_hash) values (nick, '가입', ip);
  return true;
exception when unique_violation then return false;
end $$;
create function public.svc_log(nick text, what text, info text, ip text) returns void language sql security definer set search_path = '' as
$$ insert into private.logs (name, action, detail, ip_hash) values (nick, what, info, ip) $$;
create function public.svc_kick(target uuid) returns void language sql security definer set search_path = '' as
$$ delete from auth.sessions where user_id = target $$;

-- ── 관리자 ──
create function public.admin_members() returns table (id uuid, nickname text, is_admin boolean, banned boolean, created_at timestamptz, last_in timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return query select p.id, p.nickname, p.is_admin, p.banned, p.created_at, u.last_sign_in_at
    from public.profiles p join auth.users u on u.id = p.id order by p.created_at;
end $$;
create or replace function public.admin_ban(target uuid, value boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.profiles set banned = value where id = target and not is_admin;
  if found then perform private.log(case when value then '회원 차단' else '차단 해제' end, (select nickname from public.profiles where id = target)); end if;
end $$;
create or replace function public.admin_feedback_save(edits jsonb, deletes bigint[]) returns setof public.feedback
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.feedback f set type = e.type, body = btrim(e.body), edited = true
    from jsonb_to_recordset(edits) as e(id bigint, type text, body text) where f.id = e.id;
  delete from public.feedback where id = any (deletes);
  perform private.log('의견 정리', format('수정 %s, 삭제 %s', jsonb_array_length(edits), cardinality(deletes)));
  return query select * from public.feedback order by id desc;
end $$;
create function public.admin_logs(before bigint default null) returns table (id bigint, at timestamptz, name text, action text, detail text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return query select l.id, l.at, l.name, l.action, l.detail from private.logs l where before is null or l.id < before order by l.id desc limit 50;
end $$;
create function public.admin_logs_clear() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  delete from private.logs where true;
  perform private.log('기록 전체 삭제', '');
end $$;
create or replace function public.leave_class() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = auth.uid() and banned) then raise exception 'banned'; end if;
  perform private.log('탈퇴', '');
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on function public.svc_check(text, text), public.svc_register(uuid, text, text), public.svc_log(text, text, text, text), public.svc_kick(uuid) from public, anon, authenticated;
grant execute on function public.svc_check(text, text), public.svc_register(uuid, text, text), public.svc_log(text, text, text, text), public.svc_kick(uuid) to service_role;
revoke execute on function public.admin_members(), public.admin_logs(bigint), public.admin_logs_clear() from public, anon;
grant execute on function public.admin_members(), public.admin_logs(bigint), public.admin_logs_clear() to authenticated;

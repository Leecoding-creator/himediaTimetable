-- 활동 기록을 30일 뒤 지우지 않고 계속 남긴다 (012 다음에 실행)
create or replace function public.svc_check(nick text, ip text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  -- 기록은 지우지 않고 계속 남긴다. 도배 방지에만 쓰는 접속 지문은 30일 뒤 비운다
  update private.logs set ip_hash = null where at < now() - interval '30 days' and ip_hash is not null;
  select * into p from public.profiles where lower(login_name) = lower(nick);
  if (select count(*) from private.logs l where lower(l.name) = lower(nick) and l.action = '비밀번호 틀림' and l.at > now() - interval '10 minutes') >= 10
  or (select count(*) from private.logs l where l.ip_hash = ip and l.action = '비밀번호 틀림' and l.at > now() - interval '10 minutes') >= 50
    then return jsonb_build_object('state', 'locked'); end if;
  if p.id is not null then return jsonb_build_object('state', case when p.banned then 'banned' else 'exists' end, 'id', p.id, 'nick', p.login_name); end if;
  if (select count(*) from private.logs l where l.ip_hash = ip and l.action = '가입' and l.at > now() - interval '1 hour') >= 40
  or (select count(*) from private.logs l where l.action = '가입' and l.at > now() - interval '1 day') >= 200
    then return jsonb_build_object('state', 'locked'); end if;
  return jsonb_build_object('state', 'new');
end $$;

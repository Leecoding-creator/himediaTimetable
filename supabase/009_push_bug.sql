-- 버그 제보와 새 글 알림 (008 다음에 실행)
alter table public.feedback drop constraint feedback_type_check;
alter table public.feedback add constraint feedback_type_check check (type in ('디자인', '앱 개선', '버그'));

create extension if not exists pg_net;

-- 알림을 켠 기기. 주소는 비밀에 가까우므로 API로 읽을 수 없는 곳에 둔다
create table private.push_subs (
  endpoint text primary key check (char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_=-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_=-]{16,40}$'),
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);
create index on private.push_subs (user_id);
-- 발송 서명 키는 서버 함수가 처음 실행될 때 스스로 만든다. hook은 DB와 서버 함수만 아는 암호
create table private.push_config (
  id boolean primary key default true check (id),
  public_key text, private_key text,
  hook text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into private.push_config default values;
alter table private.push_subs enable row level security;
alter table private.push_config enable row level security;
revoke all on private.push_subs, private.push_config from public, anon, authenticated;

create function public.push_on(endpoint text, p256dh text, auth text) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if not private.is_member() then raise exception 'forbidden'; end if;
  -- 같은 기기에서 다른 사람이 로그인하면 그 사람 것으로 바뀐다
  insert into private.push_subs as s (endpoint, p256dh, auth, user_id) values ($1, $2, $3, uid)
  on conflict on constraint push_subs_pkey do update set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id, created_at = now();
  delete from private.push_subs s where s.user_id = uid and s.endpoint not in
    (select n.endpoint from private.push_subs n where n.user_id = uid order by n.created_at desc limit 5);
end $$;
create function public.push_off(endpoint text) returns void language sql security definer set search_path = '' as
$$ delete from private.push_subs s where s.endpoint = $1 and s.user_id = (select auth.uid()) $$;

-- 서버 함수 전용
create function public.svc_push_keys(pub text default null, priv text default null) returns table (public_key text, private_key text, hook text)
language plpgsql security definer set search_path = '' as $$
begin
  if pub is not null and priv is not null then update private.push_config c set public_key = pub, private_key = priv where c.public_key is null; end if;
  return query select c.public_key, c.private_key, c.hook from private.push_config c;
end $$;
create function public.svc_push_targets(post bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', p.title, 'kind', p.kind, 'nick', a.nickname, 'subs', coalesce((
    select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
    from private.push_subs s join public.profiles m on m.id = s.user_id where m.id <> p.author and not m.banned), '[]'))
  from public.posts p join public.profiles a on a.id = p.author where p.id = post $$;
create function public.svc_push_gone(gone text[]) returns void language sql security definer set search_path = '' as
$$ delete from private.push_subs where endpoint = any (gone) $$;

-- 새 글이 올라오면 서버 함수를 부른다. 알림이 실패해도 글은 올라간다
create function private.push_post() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://irnyjphjmghxghxuuvmp.supabase.co/functions/v1/push',
    body := jsonb_build_object('post', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook', (select c.hook from private.push_config c)));
  return null;
exception when others then raise warning 'push: %', sqlerrm; return null;
end $$;
create trigger push_post after insert on public.posts for each row execute function private.push_post();

revoke execute on function private.push_post() from public, anon, authenticated;
revoke execute on function public.push_on(text, text, text), public.push_off(text) from public, anon;
grant execute on function public.push_on(text, text, text), public.push_off(text) to authenticated;
revoke execute on function public.svc_push_keys(text, text), public.svc_push_targets(bigint), public.svc_push_gone(text[]) from public, anon, authenticated;
grant execute on function public.svc_push_keys(text, text), public.svc_push_targets(bigint), public.svc_push_gone(text[]) to service_role;

-- 글을 실명으로 올리기(기본은 닉네임), 닉네임 중복을 더 엄격하게 (009 다음에 실행)
alter table public.posts add column real boolean not null default false, add column author_name text;

-- 실명은 서버가 채운다. 브라우저에서 보낸 값은 쓰지 않으므로 남의 이름으로 올릴 수 없다
create function private.name_post() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.author_name := case when new.real then (select p.login_name from public.profiles p where p.id = new.author) end;
  return new;
end $$;
create trigger name_post before insert or update on public.posts for each row execute function private.name_post();
revoke execute on function private.name_post() from public, anon, authenticated;
grant insert (real), update (real) on public.posts to authenticated;

-- 대소문자나 띄어쓰기만 다른 닉네임도 같은 것으로 본다
create unique index profiles_nickname_same on public.profiles (lower(regexp_replace(nickname, '\s', '', 'g')));

create or replace function public.svc_push_targets(post bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', p.title, 'kind', p.kind, 'nick', coalesce(p.author_name, a.nickname), 'subs', coalesce((
    select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
    from private.push_subs s join public.profiles m on m.id = s.user_id where m.id <> p.author and not m.banned), '[]'))
  from public.posts p join public.profiles a on a.id = p.author where p.id = post $$;

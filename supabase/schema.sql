-- himediaTimetable 커뮤니티 + 의견 (Supabase SQL Editor에서 한 번 실행)
-- 원칙: 브라우저에 공개되는 키로 접속하므로, 모든 제한은 여기(DB)에서 건다.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ── 설정: 초대 코드와 관리자 이메일 (API로 노출되지 않음) ──
create table private.settings (
  id boolean primary key default true check (id),
  invite_code text not null check (char_length(invite_code) >= 6),
  admin_email text not null
);
create table private.join_fails (user_id uuid not null, at timestamptz not null default now());

-- ── 회원 ──
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nickname text not null unique check (nickname = btrim(nickname) and char_length(nickname) between 2 and 12),
  is_admin boolean not null default false,
  banned boolean not null default false,
  created_at timestamptz not null default now()
);

create function private.is_member() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = (select auth.uid()) and not banned) $$;
create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = (select auth.uid()) and is_admin and not banned) $$;

-- ── 글 ──
create table public.posts (
  id bigint generated always as identity primary key,
  author uuid not null default auth.uid() references public.profiles on delete cascade,
  kind text not null check (kind in ('share', 'ask')),               -- 만든 것 / 참여 요청
  title text not null check (char_length(btrim(title)) between 1 and 60),
  body text not null default '' check (char_length(body) <= 1000),
  link text check (link ~* '^https?://[^\s]+$' and char_length(link) <= 500),
  images text[] not null default '{}' check (cardinality(images) <= 4),
  closes_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index on public.posts (author);

create table public.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts on delete cascade,
  author uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index on public.comments (post_id);
create index on public.comments (author);

-- ── 의견 (로그인 없이 작성, 이름은 관리자만) ──
create table public.feedback (
  id bigint generated always as identity primary key,
  type text not null check (type in ('디자인', '앱 개선')),
  name text not null default '' check (char_length(name) <= 20),
  body text not null check (char_length(btrim(body)) between 1 and 300),
  edited boolean not null default false,
  created_at timestamptz not null default now()
);

-- ── 도배 방지와 값 검증 ──
create function private.check_post() returns trigger language plpgsql security definer set search_path = '' as $$
declare img text;
begin
  -- 사진은 본인 폴더에 올린 것만 붙일 수 있다
  foreach img in array new.images loop
    if img !~ ('^' || new.author || '/[0-9a-f-]{36}\.jpg$') then raise exception 'bad image path'; end if;
  end loop;
  if tg_op = 'INSERT' then
    if (select count(*) from public.posts where author = new.author and created_at > now() - interval '1 hour') >= 10
      then raise exception 'rate_limit'; end if;
  else new.updated_at := now(); end if;
  return new;
end $$;
create trigger check_post before insert or update on public.posts for each row execute function private.check_post();

create function private.check_comment() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.comments where author = new.author and created_at > now() - interval '1 minute') >= 10
    then raise exception 'rate_limit'; end if;
  return new;
end $$;
create trigger check_comment before insert on public.comments for each row execute function private.check_comment();

create function private.check_feedback() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.feedback where created_at > now() - interval '1 minute') >= 10
  or (select count(*) from public.feedback where created_at > now() - interval '1 day') >= 200
    then raise exception 'rate_limit'; end if;
  return new;
end $$;
create trigger check_feedback before insert on public.feedback for each row execute function private.check_feedback();

-- ── 권한: 전부 막고 필요한 열만 연다 ──
revoke all on public.profiles, public.posts, public.comments, public.feedback from anon, authenticated;
grant select (id, nickname, is_admin) on public.profiles to authenticated;
grant select, delete on public.posts, public.comments to authenticated;
grant insert (kind, title, body, link, images, closes_on), update (kind, title, body, link, images, closes_on) on public.posts to authenticated;
grant insert (post_id, body) on public.comments to authenticated;
grant select (id, type, body, edited, created_at), insert (type, name, body) on public.feedback to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.feedback enable row level security;
alter table private.settings enable row level security;
alter table private.join_fails enable row level security;

create policy "회원끼리 닉네임 보기" on public.profiles for select to authenticated using ((select private.is_member()));
create policy "회원만 읽기" on public.posts for select to authenticated using ((select private.is_member()));
create policy "본인 이름으로 쓰기" on public.posts for insert to authenticated with check (author = (select auth.uid()) and (select private.is_member()));
create policy "본인 글 수정" on public.posts for update to authenticated
  using (author = (select auth.uid()) and (select private.is_member())) with check (author = (select auth.uid()));
create policy "본인 또는 관리자 삭제" on public.posts for delete to authenticated
  using ((author = (select auth.uid()) and (select private.is_member())) or (select private.is_admin()));
create policy "회원만 읽기" on public.comments for select to authenticated using ((select private.is_member()));
create policy "본인 이름으로 쓰기" on public.comments for insert to authenticated with check (author = (select auth.uid()) and (select private.is_member()));
create policy "본인 또는 관리자 삭제" on public.comments for delete to authenticated
  using ((author = (select auth.uid()) and (select private.is_member())) or (select private.is_admin()));
create policy "누구나 읽기" on public.feedback for select to anon, authenticated using (true);
create policy "누구나 쓰기" on public.feedback for insert to anon, authenticated with check (true);

-- ── 함수 ──
create function public.me() returns table (nickname text, is_admin boolean, banned boolean)
language sql stable security definer set search_path = '' as
$$ select p.nickname, p.is_admin, p.banned from public.profiles p where p.id = (select auth.uid()) $$;

-- 초대 코드로 가입. 성공 'ok', 아니면 이유를 돌려준다 (예외를 던지면 실패 기록이 취소되므로)
create function public.join_class(code text, nick text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s private.settings;
begin
  if uid is null then return 'login'; end if;
  if (select count(*) from private.join_fails f where f.user_id = uid and f.at > now() - interval '1 hour') >= 5 then return 'locked'; end if;
  select * into s from private.settings;
  if s.invite_code is null or btrim(code) is distinct from s.invite_code then
    insert into private.join_fails (user_id) values (uid);
    return 'code';
  end if;
  nick := btrim(regexp_replace(nick, '\s+', ' ', 'g'));
  if nick is null or char_length(nick) not between 2 and 12 then return 'nick'; end if;
  insert into public.profiles (id, nickname, is_admin)
  values (uid, nick, exists (select 1 from auth.users u where u.id = uid and u.email_confirmed_at is not null and lower(u.email) = lower(s.admin_email)))
  on conflict (id) do nothing;
  return 'ok';
exception when unique_violation then return 'taken';
end $$;

-- 탈퇴: 계정과 글, 댓글을 모두 지운다. 차단된 사람은 다시 가입하지 못하도록 막는다
create function public.leave_class() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = auth.uid() and banned) then raise exception 'banned'; end if;
  delete from auth.users where id = auth.uid();
end $$;

create function public.admin_feedback() returns setof public.feedback language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return query select * from public.feedback order by id desc;
end $$;
create function public.admin_feedback_save(edits jsonb, deletes bigint[]) returns setof public.feedback
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.feedback f set type = e.type, body = btrim(e.body), edited = true
    from jsonb_to_recordset(edits) as e(id bigint, type text, body text) where f.id = e.id;
  delete from public.feedback where id = any (deletes);
  return query select * from public.feedback order by id desc;
end $$;
create function public.admin_members() returns table (id uuid, nickname text, email text, is_admin boolean, banned boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return query select p.id, p.nickname, u.email::text, p.is_admin, p.banned, p.created_at
    from public.profiles p join auth.users u on u.id = p.id order by p.created_at;
end $$;
create function public.admin_ban(target uuid, value boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.profiles set banned = value where id = target and not is_admin;
end $$;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_member(), private.is_admin() to authenticated;
revoke execute on function public.me(), public.join_class(text, text), public.leave_class(), public.admin_feedback(),
  public.admin_feedback_save(jsonb, bigint[]), public.admin_members(), public.admin_ban(uuid, boolean) from public, anon;
grant execute on function public.me(), public.join_class(text, text), public.leave_class(), public.admin_feedback(),
  public.admin_feedback_save(jsonb, bigint[]), public.admin_members(), public.admin_ban(uuid, boolean) to authenticated;

-- ── 사진 보관함: 비공개, 2MB 이하 JPEG만 ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posts', 'posts', false, 2097152, array['image/jpeg']);
create policy "posts 회원만 보기" on storage.objects for select to authenticated using (bucket_id = 'posts' and (select private.is_member()));
create policy "posts 본인 폴더에 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'posts' and (select private.is_member()) and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "posts 본인 또는 관리자 삭제" on storage.objects for delete to authenticated
  using (bucket_id = 'posts' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));

-- 마지막으로 아래 줄의 값을 바꿔 따로 실행한다. 바꾼 값은 저장소에 올리지 않는다.
-- insert into private.settings (invite_code, admin_email) values ('초대코드', '관리자구글이메일');

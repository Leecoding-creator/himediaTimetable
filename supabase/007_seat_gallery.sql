-- 자리와 닉네임을 분리한다. 회원은 어떤 닉네임이 몇 번 자리인지 어디서도 알 수 없어야 한다.
--  - profiles.seat 읽기 권한 회수
--  - 자리 사진은 글과 별개로 저장하고, 파일 경로에 사용자 id를 넣지 않는다 (글 작성자 id와 비교하면 들통나므로)
revoke select (seat) on public.profiles from authenticated;

create table public.seat_pics (
  id bigint generated always as identity primary key,
  owner uuid not null references public.profiles on delete cascade,   -- 회원에게 권한을 주지 않는다
  seat smallint,
  path text not null unique,
  created_at timestamptz not null default now()                       -- 글 올린 시각과 비교할 수 없게 역시 숨긴다
);
create index on public.seat_pics (owner);
create index on public.seat_pics (seat);
alter table public.seat_pics enable row level security;
revoke all on public.seat_pics from anon, authenticated;
grant select (id, seat, path) on public.seat_pics to authenticated;
create policy "회원만 보기" on public.seat_pics for select to authenticated using ((select private.is_member()));

create function public.my_seat() returns int language sql stable security definer set search_path = '' as
$$ select seat::int from public.profiles where id = (select auth.uid()) and not banned $$;

create function public.add_seat_pic(file text) returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s smallint;
begin
  if not private.is_member() then raise exception 'forbidden'; end if;
  select p.seat into s from public.profiles p where p.id = uid;
  if s is null then return 'noseat'; end if;
  if file !~ '^seat/[0-9a-f-]{36}\.jpg$' or not exists (select 1 from storage.objects o where o.bucket_id = 'posts' and o.name = file and o.owner_id = uid::text)
    then raise exception 'bad image path'; end if;
  if (select count(*) from public.seat_pics where owner = uid) >= 12 then return 'full'; end if;
  insert into public.seat_pics (owner, seat, path) values (uid, s, file);
  perform private.log('자리 사진 올림', s || '번');
  return 'ok';
end $$;
-- 본인 또는 관리자. 지운 파일 경로를 돌려준다
create function public.del_seat_pic(pic bigint) returns text language plpgsql security definer set search_path = '' as $$
declare p text;
begin
  if not private.is_member() then raise exception 'forbidden'; end if;
  delete from public.seat_pics where id = pic and (owner = auth.uid() or private.is_admin()) returning path into p;
  if p is null then raise exception 'forbidden'; end if;
  perform private.log('자리 사진 삭제', '');
  return p;
end $$;

-- 관리자가 자리를 바꾸면 사진도 따라간다
create function private.move_pics() returns trigger language plpgsql security definer set search_path = '' as $$
begin update public.seat_pics set seat = new.seat where owner = new.id; return null; end $$;
create trigger move_pics after update of seat on public.profiles for each row when (old.seat is distinct from new.seat) execute function private.move_pics();

create function public.admin_seats() returns table (id uuid, seat int) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return query select p.id, p.seat::int from public.profiles p where p.seat is not null;
end $$;

create policy "posts 자리 사진 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'posts' and (storage.foldername(name))[1] = 'seat' and (select public.my_seat()) is not null);
create policy "posts 자리 사진 삭제" on storage.objects for delete to authenticated
  using (bucket_id = 'posts' and (storage.foldername(name))[1] = 'seat' and owner_id = (select auth.uid())::text);

revoke execute on function private.move_pics() from public, anon, authenticated;
revoke execute on function public.my_seat(), public.add_seat_pic(text), public.del_seat_pic(bigint), public.admin_seats() from public, anon;
grant execute on function public.my_seat(), public.add_seat_pic(text), public.del_seat_pic(bigint), public.admin_seats() to authenticated;

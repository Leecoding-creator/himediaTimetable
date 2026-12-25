-- 실명 글과 닉네임 글이 같은 사람 것인지 알 수 없게 한다 (015 다음에 실행)
-- 1) 글은 public.feed 로만 읽는다: 작성자 번호 대신 "내 글인지"만 알려 주고, 실명 글에는 닉네임이 없다
-- 2) 실명 글의 사진·영상은 회원 번호가 아닌 별도 폴더(alias)에 올린다

create table private.alias_key (id boolean primary key default true check (id), key text not null);
insert into private.alias_key (key) values (gen_random_uuid()::text || gen_random_uuid()::text);
revoke all on private.alias_key from public, anon, authenticated;

-- 회원 번호에서 만든 실명용 폴더 이름. 열쇠를 모르면 거꾸로 맞출 수 없다
create function private.alias(u uuid) returns text language sql stable security definer set search_path = ''
as $$ select md5(k.key || u::text)::uuid::text from private.alias_key k $$;
revoke execute on function private.alias(uuid) from public, anon, authenticated;

create function private.my_alias() returns text language sql stable security definer set search_path = ''
as $$ select private.alias((select auth.uid())) $$;
revoke execute on function private.my_alias() from public, anon;
grant execute on function private.my_alias() to authenticated;

create function public.my_alias() returns text language sql stable security definer set search_path = ''
as $$ select private.my_alias() $$;
revoke execute on function public.my_alias() from public, anon;
grant execute on function public.my_alias() to authenticated;

-- 실명 글은 실명용 폴더의 파일만, 닉네임 글은 본인 폴더의 파일만 달 수 있다
create or replace function private.check_post() returns trigger language plpgsql security definer set search_path = '' as $$
declare img text; dir text := case when new.real then private.alias(new.author) else new.author::text end;
begin
  foreach img in array new.images loop
    if img !~ ('^' || dir || '/[0-9a-f-]{36}\.jpg$') then raise exception 'bad image path'; end if;
  end loop;
  if new.poster is not null and new.poster !~ ('^' || dir || '/[0-9a-f-]{36}\.jpg$') then raise exception 'bad image path'; end if;
  if new.video is not null and new.video !~ ('^' || dir || '/[0-9a-f-]{36}\.(mp4|webm|mov)$') then raise exception 'bad video path'; end if;
  if new.video is null then new.poster := null; end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.posts where author = new.author and created_at > now() - interval '1 hour') >= 10
      then raise exception 'rate_limit'; end if;
    if new.video is not null and (select count(*) from public.posts where author = new.author and video is not null and created_at > now() - interval '1 day') >= 5
      then raise exception 'rate_limit'; end if;
  else new.updated_at := now(); end if;
  return new;
end $$;

-- 저장소: 본인 폴더 또는 본인의 실명용 폴더
drop policy "posts 본인 폴더에 올리기" on storage.objects;
create policy "posts 본인 폴더에 올리기" on storage.objects for insert to authenticated with check (
  bucket_id = 'posts' and (select private.is_member())
  and (storage.foldername(name))[1] in ((select auth.uid())::text, (select private.my_alias())));
drop policy "posts 본인 또는 관리자 삭제" on storage.objects;
create policy "posts 본인 또는 관리자 삭제" on storage.objects for delete to authenticated using (
  bucket_id = 'posts' and ((storage.foldername(name))[1] in ((select auth.uid())::text, (select private.my_alias())) or (select private.is_admin())));
drop policy "videos 본인 폴더에 올리기" on storage.objects;
create policy "videos 본인 폴더에 올리기" on storage.objects for insert to authenticated with check (
  bucket_id = 'videos' and (select private.is_member())
  and (storage.foldername(name))[1] in ((select auth.uid())::text, (select private.my_alias()))
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(mp4|webm|mov)$' and (select private.video_room()));
drop policy "videos 본인 또는 관리자 삭제" on storage.objects;
create policy "videos 본인 또는 관리자 삭제" on storage.objects for delete to authenticated using (
  bucket_id = 'videos' and ((storage.foldername(name))[1] in ((select auth.uid())::text, (select private.my_alias())) or (select private.is_admin())));

-- 글 읽기 창구. 예전에 본인 폴더로 올린 실명 글의 파일은 글쓴이가 옮길 때까지 남에게는 보이지 않는다
create view public.feed as
select p.id, p.kind, p.title, p.body, p.link, p.closes_on, p.created_at, p.updated_at, p.real,
  case when p.real then p.author_name else pr.nickname end as name,
  p.author = (select auth.uid()) as mine,
  case when p.real and p.author <> (select auth.uid())
    then coalesce((select array_agg(i) from unnest(p.images) i where i not like p.author::text || '/%'), '{}') else p.images end as images,
  case when p.real and p.author <> (select auth.uid()) and p.video like p.author::text || '/%' then null else p.video end as video,
  case when p.real and p.author <> (select auth.uid()) and (p.poster like p.author::text || '/%' or p.video like p.author::text || '/%') then null else p.poster end as poster,
  (select count(*) from public.comments c where c.post_id = p.id)::int as comments
from public.posts p join public.profiles pr on pr.id = p.author
where (select private.is_member());
revoke all on public.feed from public, anon, authenticated;
grant select on public.feed to authenticated;

-- 표를 직접 읽을 때는 번호만 보인다 (수정·삭제할 글을 가리키는 데 필요)
revoke select on public.posts from authenticated;
grant select (id) on public.posts to authenticated;

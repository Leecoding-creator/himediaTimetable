-- 글에 짧은 영상 한 개 올리기 (010 다음에 실행)
-- 영상은 사진과 다른 보관함에 두고, 파일 하나 30MB와 전체 700MB로 제한한다 (무료 저장 공간 1GB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 31457280, array['video/mp4', 'video/webm', 'video/quicktime']);

create function private.video_room() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce(sum((o.metadata->>'size')::bigint), 0) < 700 * 1024 * 1024 from storage.objects o where o.bucket_id = 'videos' $$;
revoke execute on function private.video_room() from public, anon;
grant execute on function private.video_room() to authenticated;

create policy "videos 회원만 보기" on storage.objects for select to authenticated using (bucket_id = 'videos' and (select private.is_member()));
create policy "videos 본인 폴더에 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and (select private.is_member()) and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(mp4|webm|mov)$' and (select private.video_room()));
create policy "videos 본인 또는 관리자 삭제" on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));

-- video: 영상 파일, poster: 목록에 보여 줄 첫 장면 사진(사진 보관함)
alter table public.posts add column video text, add column poster text;
grant insert (video, poster), update (video, poster) on public.posts to authenticated;

create or replace function private.check_post() returns trigger language plpgsql security definer set search_path = '' as $$
declare img text;
begin
  -- 사진과 영상은 본인 폴더에 올린 것만 붙일 수 있다
  foreach img in array new.images loop
    if img !~ ('^' || new.author || '/[0-9a-f-]{36}\.jpg$') then raise exception 'bad image path'; end if;
  end loop;
  if new.poster is not null and new.poster !~ ('^' || new.author || '/[0-9a-f-]{36}\.jpg$') then raise exception 'bad image path'; end if;
  if new.video is not null and new.video !~ ('^' || new.author || '/[0-9a-f-]{36}\.(mp4|webm|mov)$') then raise exception 'bad video path'; end if;
  if new.video is null then new.poster := null; end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.posts where author = new.author and created_at > now() - interval '1 hour') >= 10
      then raise exception 'rate_limit'; end if;
    -- 영상 글은 한 사람이 하루 5개까지
    if new.video is not null and (select count(*) from public.posts where author = new.author and video is not null and created_at > now() - interval '1 day') >= 5
      then raise exception 'rate_limit'; end if;
  else new.updated_at := now(); end if;
  return new;
end $$;

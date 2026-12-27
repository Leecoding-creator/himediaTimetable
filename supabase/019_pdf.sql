-- 글에 PDF 한 개 붙이기 (018 다음에 실행)
-- PDF는 따로 둔 보관함(docs)에 넣고, 파일 하나 15MB와 전체 150MB로 제한한다 (무료 저장 공간 1GB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('docs', 'docs', false, 15728640, array['application/pdf']);

create function private.doc_room() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce(sum((o.metadata->>'size')::bigint), 0) < 150 * 1024 * 1024 from storage.objects o where o.bucket_id = 'docs' $$;
revoke execute on function private.doc_room() from public, anon;
grant execute on function private.doc_room() to authenticated;

create policy "docs 회원만 보기" on storage.objects for select to authenticated using (bucket_id = 'docs' and (select private.is_member()));
create policy "docs 본인 폴더에 올리기" on storage.objects for insert to authenticated with check (
  bucket_id = 'docs' and (select private.is_member())
  and (storage.foldername(name))[1] in ((select auth.uid())::text, (select private.my_alias()))
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$' and (select private.doc_room()));
create policy "docs 본인 또는 관리자 삭제" on storage.objects for delete to authenticated using (
  bucket_id = 'docs' and ((storage.foldername(name))[1] in ((select auth.uid())::text, (select private.my_alias())) or (select private.is_admin())));

-- pdf: 파일 경로, pdf_name: 내려받을 때 쓸 원래 파일 이름
alter table public.posts add column pdf text, add column pdf_name text;
grant insert (pdf, pdf_name), update (pdf, pdf_name) on public.posts to authenticated;

create or replace function private.check_post() returns trigger language plpgsql security definer set search_path = '' as $$
declare img text; dir text := case when new.real then private.alias(new.author) else new.author::text end;
begin
  foreach img in array new.images loop
    if img !~ ('^' || dir || '/[0-9a-f-]{36}\.jpg$') then raise exception 'bad image path'; end if;
  end loop;
  if new.poster is not null and new.poster !~ ('^' || dir || '/[0-9a-f-]{36}\.jpg$') then raise exception 'bad image path'; end if;
  if new.video is not null and new.video !~ ('^' || dir || '/[0-9a-f-]{36}\.(mp4|webm|mov)$') then raise exception 'bad video path'; end if;
  if new.video is null then new.poster := null; end if;
  if new.pdf is not null and new.pdf !~ ('^' || dir || '/[0-9a-f-]{36}\.pdf$') then raise exception 'bad pdf path'; end if;
  if new.pdf is null then new.pdf_name := null;
  else   -- 파일 이름에서 경로 기호와 제어 문자를 빼고 길이를 줄인다
    new.pdf_name := btrim(left(regexp_replace(coalesce(new.pdf_name, ''), '[/\\[:cntrl:]]', '', 'g'), 120));
    if new.pdf_name !~* '\.pdf$' then new.pdf_name := new.pdf_name || '.pdf'; end if;
    if new.pdf_name = '.pdf' then new.pdf_name := '문서.pdf'; end if;
  end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.posts where author = new.author and created_at > now() - interval '1 hour') >= 10
      then raise exception 'rate_limit'; end if;
    if new.video is not null and (select count(*) from public.posts where author = new.author and video is not null and created_at > now() - interval '1 day') >= 5
      then raise exception 'rate_limit'; end if;
    -- PDF 글은 한 사람이 하루 10개까지
    if new.pdf is not null and (select count(*) from public.posts where author = new.author and pdf is not null and created_at > now() - interval '1 day') >= 10
      then raise exception 'rate_limit'; end if;
  else new.updated_at := now(); end if;
  return new;
end $$;

-- 글 읽기 창구에 PDF 두 칸을 더한다 (나머지는 016과 같다)
create or replace view public.feed as
select p.id, p.kind, p.title, p.body, p.link, p.closes_on, p.created_at, p.updated_at, p.real,
  case when p.real then p.author_name else pr.nickname end as name,
  p.author = (select auth.uid()) as mine,
  case when p.real and p.author <> (select auth.uid())
    then coalesce((select array_agg(i) from unnest(p.images) i where i not like p.author::text || '/%'), '{}') else p.images end as images,
  case when p.real and p.author <> (select auth.uid()) and p.video like p.author::text || '/%' then null else p.video end as video,
  case when p.real and p.author <> (select auth.uid()) and (p.poster like p.author::text || '/%' or p.video like p.author::text || '/%') then null else p.poster end as poster,
  (select count(*) from public.comments c where c.post_id = p.id)::int as comments,
  p.pdf, p.pdf_name
from public.posts p join public.profiles pr on pr.id = p.author
where (select private.is_member());

-- 자리별 개인 노션과 팀 노션 링크. 회원만 볼 수 있고, 주소 값은 저장소에 올리지 않는다:
--   insert into public.class_links (kind, no, url) values ('seat', 1, 'https://...'), ('team', 1, 'https://...');
create table public.class_links (
  kind text not null check (kind in ('seat', 'team')),
  no smallint not null,
  url text not null check (url ~ '^https://[^\s]+$'),
  primary key (kind, no)
);
alter table public.class_links enable row level security;
revoke all on public.class_links from anon, authenticated;
grant select on public.class_links to authenticated;
create policy "회원만 보기" on public.class_links for select to authenticated using ((select private.is_member()));

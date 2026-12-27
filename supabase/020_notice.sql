-- 공지: 관리자가 알람 시각을 정해 올리면, 그 12시간 전부터 12시간 후까지 앱에 보이고 알람 시각에 알림이 한 번 간다 (019 다음에 실행)
-- 메인 화면은 로그인 없이도 보이므로, 지금 보이는 공지는 누구나 읽을 수 있다. 쓰기와 전체 목록은 관리자만
create extension if not exists pg_cron;

create table private.notices (
  id bigint generated always as identity primary key,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  body text not null default '' check (char_length(body) <= 600),
  alarm_at timestamptz not null,   -- 알림을 보내는 시각
  show_from timestamptz not null,  -- 앱에 보이기 시작하는 시각 (보통 알람 12시간 전, '지금부터 보이기'면 등록한 때)
  due_on date,                     -- 마감일(선택). 화면에 D-3처럼 표시
  sent_at timestamptz,             -- 알림을 보낸 때
  created_at timestamptz not null default now(),
  check (show_from <= alarm_at)
);
alter table private.notices enable row level security;
revoke all on private.notices from public, anon, authenticated;

-- 지금 보이는 공지 (누구나)
create function public.notices_now() returns table (id bigint, title text, body text, alarm_at timestamptz, due_on date)
language sql stable security definer set search_path = '' as $$
  select n.id, n.title, n.body, n.alarm_at, n.due_on from private.notices n
  where now() >= n.show_from and now() < n.alarm_at + interval '12 hours' order by n.alarm_at, n.id limit 5 $$;
grant execute on function public.notices_now() to anon, authenticated;

-- 알람 시각이 된 공지를 찾아 알림 함수를 부른다. 1분마다 돈다
create function private.notice_tick() returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in update private.notices n set sent_at = now()
    where n.sent_at is null and n.alarm_at <= now() and n.alarm_at > now() - interval '12 hours' returning n.id loop
    begin
      perform net.http_post(
        url := 'https://irnyjphjmghxghxuuvmp.supabase.co/functions/v1/push',
        body := jsonb_build_object('notice', r.id),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook', (select c.hook from private.push_config c)));
    exception when others then raise warning 'notice push: %', sqlerrm;
    end;
  end loop;
end $$;
revoke execute on function private.notice_tick() from public, anon, authenticated;
select cron.schedule('notice_tick', '* * * * *', 'select private.notice_tick()');

-- 알림 함수가 쓰는 창구: 공지 내용과 알림을 켠 모든 회원
create function public.svc_notice_targets(notice bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', n.title, 'body', n.body, 'subs', coalesce((
    select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
    from private.push_subs s join public.profiles m on m.id = s.user_id where not m.banned), '[]'))
  from private.notices n where n.id = notice and n.sent_at is not null $$;
revoke execute on function public.svc_notice_targets(bigint) from public, anon, authenticated;
grant execute on function public.svc_notice_targets(bigint) to service_role;

-- 관리자: 전체 목록, 등록과 수정, 삭제
create function public.admin_notices() returns table (id bigint, title text, body text, alarm_at timestamptz, show_from timestamptz, due_on date, sent_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return query select n.id, n.title, n.body, n.alarm_at, n.show_from, n.due_on, n.sent_at from private.notices n order by n.alarm_at desc, n.id desc limit 50;
end $$;

-- nid가 없으면 새로 등록. early가 참이면 지금부터 보이고, 아니면 알람 12시간 전부터 보인다
create function public.admin_notice_save(nid bigint, title text, body text, alarm_at timestamptz, due_on date, early boolean) returns bigint
language plpgsql security definer set search_path = '' as $$
declare t text := btrim(title); b text := btrim(coalesce(body, '')); a timestamptz := alarm_at; d date := due_on; out_id bigint; f timestamptz;
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  if a is null then raise exception 'no_time'; end if;
  if a < now() - interval '5 minutes' then raise exception 'past'; end if;
  if a > now() + interval '90 days' then raise exception 'too_far'; end if;
  f := case when early then least(now(), a - interval '12 hours') else a - interval '12 hours' end;
  if nid is null then
    insert into private.notices (title, body, alarm_at, show_from, due_on) values (t, b, a, f, d) returning id into out_id;
    perform private.log('공지 등록', t);
  else
    -- 이미 보낸 공지의 알람 시각을 바꾸면 새 시각에 다시 보낸다. 보이기 시작한 때가 더 이르면 그대로 둔다
    update private.notices n set title = t, body = b, due_on = d, show_from = case when early then least(n.show_from, f) else f end,
      sent_at = case when n.alarm_at = a then n.sent_at else null end, alarm_at = a
      where n.id = nid returning n.id into out_id;
    if out_id is null then raise exception 'not_found'; end if;
    perform private.log('공지 수정', t);
  end if;
  perform private.notice_tick();   -- 알람 시각이 지금이면 바로 보낸다
  return out_id;
end $$;

create function public.admin_notice_delete(nid bigint) returns void language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  delete from private.notices n where n.id = nid returning n.title into t;
  if found then perform private.log('공지 삭제', t); end if;
end $$;

revoke execute on function public.admin_notices(), public.admin_notice_save(bigint, text, text, timestamptz, date, boolean), public.admin_notice_delete(bigint) from public, anon;
grant execute on function public.admin_notices(), public.admin_notice_save(bigint, text, text, timestamptz, date, boolean), public.admin_notice_delete(bigint) to authenticated;

-- 1분마다 도는 작업의 실행 기록이 쌓이지 않게 이틀 지난 것은 하루에 한 번 지운다
select cron.schedule('cron_cleanup', '17 19 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);

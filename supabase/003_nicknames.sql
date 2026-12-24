-- 로그인 이름(관리자만 봄)과 공개 닉네임을 분리하고, 가입할 때 과일·동물 닉네임을 자동으로 준다
create function private.random_nick() returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  a text[] := array['졸린','용감한','말랑한','수줍은','느긋한','씩씩한','배고픈','엉뚱한','포근한','새콤한','달콤한','반짝이는','통통한','신난','조용한','똑똑한','재빠른','동그란','상냥한','호기심많은'];
  b text[] := array['수달','고양이','강아지','판다','여우','토끼','펭귄','다람쥐','고슴도치','너구리','코알라','하마','돌고래','알파카','부엉이','햄스터','거북이','오리','사슴','물개',
                    '사과','복숭아','포도','수박','딸기','망고','귤','자두','키위','체리','레몬','참외','바나나','블루베리','파인애플','살구','석류','무화과','멜론','감'];
  n text;
begin
  for i in 1..60 loop
    n := a[1 + floor(random() * array_length(a, 1))::int] || ' ' || b[1 + floor(random() * array_length(b, 1))::int];
    if i > 30 then n := n || (1 + floor(random() * 99))::int; end if;   -- 거의 다 찼으면 숫자를 붙인다
    if char_length(n) <= 12 and not exists (select 1 from public.profiles where lower(nickname) = lower(n)) then return n; end if;
  end loop;
  return '수달' || (1000 + floor(random() * 900000))::int;
end $$;

alter table public.profiles add column login_name text check (char_length(login_name) between 2 and 12);
update public.profiles set login_name = nickname, nickname = private.random_nick();
alter table public.profiles alter column login_name set not null;
create unique index profiles_login_ci on public.profiles (lower(login_name));
-- login_name에는 select 권한을 주지 않는다: 회원은 읽을 수 없고 관리자 함수로만 보인다

-- 기록에는 로그인 이름을 남긴다
create or replace function private.log(action text, detail text) returns void language sql security definer set search_path = '' as $$
  insert into private.logs (name, action, detail)
  select p.login_name, log.action, left(coalesce(log.detail, ''), 60) from public.profiles p where p.id = (select auth.uid())
$$;
create or replace function public.svc_check(nick text, ip text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  delete from private.logs where at < now() - interval '30 days';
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
create or replace function public.svc_register(uid uuid, nick text, ip text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, login_name, nickname) values (uid, nick, private.random_nick());
  insert into private.logs (name, action, ip_hash) values (nick, '가입', ip);
  return true;
exception when unique_violation then return false;
end $$;

-- 닉네임 변경. nick이 null이면 랜덤으로 다시 뽑는다. {nick} 또는 {error}를 돌려준다
create function public.set_nickname(nick text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n text;
begin
  if not private.is_member() then raise exception 'forbidden'; end if;
  if (select count(*) from private.logs l join public.profiles p on p.login_name = l.name where p.id = uid and l.action = '닉네임 변경' and l.at > now() - interval '1 hour') >= 20
    then return jsonb_build_object('error', 'rate'); end if;
  if nick is null then n := private.random_nick();
  else
    n := btrim(regexp_replace(nick, '\s+', ' ', 'g'));
    if char_length(n) not between 2 and 12 or n ~ '[[:cntrl:]<>]' then return jsonb_build_object('error', 'length'); end if;
    if n ~* '관리자|운영자|하이미디어|admin' then return jsonb_build_object('error', 'reserved'); end if;
    -- 남의 로그인 이름을 닉네임으로 써서 사칭하지 못하게 한다
    if exists (select 1 from public.profiles where id <> uid and lower(login_name) = lower(n)) then return jsonb_build_object('error', 'taken'); end if;
  end if;
  update public.profiles set nickname = n where id = uid and nickname <> n;
  if found then perform private.log('닉네임 변경', n); end if;
  return jsonb_build_object('nick', n);
exception when unique_violation then return jsonb_build_object('error', 'taken');
end $$;

create function public.admin_people() returns table (id uuid, name text, nickname text, is_admin boolean, banned boolean, last_in timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return query select p.id, p.login_name, p.nickname, p.is_admin, p.banned, u.last_sign_in_at
    from public.profiles p join auth.users u on u.id = p.id order by p.created_at;
end $$;
create function public.admin_log_reset(target uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  perform private.log('비밀번호 초기화', (select login_name from public.profiles where id = target));
end $$;
create or replace function public.admin_ban(target uuid, value boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.profiles set banned = value where id = target and not is_admin;
  if found then perform private.log(case when value then '회원 차단' else '차단 해제' end, (select login_name from public.profiles where id = target)); end if;
end $$;

revoke execute on function private.random_nick() from public, anon, authenticated;
revoke execute on function public.set_nickname(text), public.admin_people(), public.admin_log_reset(uuid) from public, anon;
grant execute on function public.set_nickname(text), public.admin_people(), public.admin_log_reset(uuid) to authenticated;

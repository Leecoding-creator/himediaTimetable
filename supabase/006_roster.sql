-- 명단에 있는 이름(성+이름 또는 이름만)으로 가입하면 지정석이 자동으로 연결된다
-- 실명이 들어가므로 명단 값은 저장소에 올리지 않고 DB에만 넣는다:
--   insert into private.roster (seat, family, given) values (1, '홍', '길동'), ...;
create table private.roster (
  seat smallint primary key check (seat between 1 and 13),
  family text not null, given text not null
);
alter table private.roster enable row level security;

create function private.roster_seat(nm text) returns smallint language sql stable security definer set search_path = '' as $$
  select min(r.seat) from private.roster r
  where replace(nm, ' ', '') in (r.family || r.given, r.given)
  having count(*) = 1   -- 이름만으로 두 명이 겹치면 연결하지 않는다
$$;
create or replace function public.svc_register(uid uuid, nick text, ip text) returns boolean language plpgsql security definer set search_path = '' as $$
declare s smallint := private.roster_seat(nick);
begin
  if exists (select 1 from public.profiles where seat = s) then s := null; end if;   -- 이미 주인이 있으면 관리자가 정리
  insert into public.profiles (id, login_name, nickname, seat) values (uid, nick, private.random_nick(), s);
  insert into private.logs (name, action, detail, ip_hash) values (nick, '가입', coalesce(s || '번 자리', '자리 없음'), ip);
  return true;
exception when unique_violation then return false;
end $$;

-- 자리는 명단과 관리자만 정한다
revoke execute on function public.set_seat(int) from authenticated;

-- 명단에 있는 남의 이름은 닉네임으로도 쓸 수 없다
create or replace function public.set_nickname(nick text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    if exists (select 1 from public.profiles where id <> uid and lower(login_name) = lower(n))
    or private.roster_seat(n) is distinct from (select p.seat from public.profiles p where p.id = uid) and private.roster_seat(n) is not null
      then return jsonb_build_object('error', 'taken'); end if;
  end if;
  update public.profiles set nickname = n where id = uid and nickname <> n;
  if found then perform private.log('닉네임 변경', n); end if;
  return jsonb_build_object('nick', n);
exception when unique_violation then return jsonb_build_object('error', 'taken');
end $$;
revoke execute on function private.roster_seat(text) from public, anon, authenticated;

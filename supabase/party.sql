-- ── Party games: the secrets of The Bluffer and The Spy ─────────────────────
-- Run once in Supabase → SQL Editor. Then run supabase/private/bluff_answers.sql (the answers).
--
-- Why: in a multiplayer game the host's browser used to know everything (the true answer, who the
-- spy is, the secret country), so anyone could read it in the browser console. Now the server
-- keeps the secrets and gives each player only what they're allowed to see, when they're allowed
-- to see it. Rooms still talk over Realtime for everything that isn't secret.
--
-- Identity: each browser tab makes a random secret key and registers its hash for its player id
-- when it enters a room (party_join, before the others can see it); every later call for that
-- player must bring the same key. Rounds are stored per match: "bluff:K7P2Q:ab12cd34".
-- The tables have row-level security and no policies: they're only read through the functions.

create extension if not exists unaccent with schema extensions;
create extension if not exists fuzzystrmatch with schema extensions;

-- ── Helpers ─────────────────────────────────────────────────────────────────
-- letters and digits only, lower case, no accents: "Reykjavík" → "reykjavik"
create or replace function public.party_norm(t text) returns text
language sql immutable set search_path = public, extensions as $$
  select regexp_replace(lower(unaccent(translate(coalesce(t, ''), 'șțşţȘȚŞŢ', 'ststSTST'))), '[^a-z0-9]', '', 'g')
$$;
-- the number in a typed answer: "8 849", "8.849", "8,849 m" → 8849
create or replace function public.party_num(t text) returns bigint
language sql immutable as $$
  select (substring(regexp_replace(coalesce(t, ''), '[\s.,''’]', '', 'g') from '-?\d{1,15}'))::bigint
$$;

create table if not exists public.party_players (
  room       text not null,
  pid        text not null,
  key_hash   text not null,
  created_at timestamptz not null default now(),
  primary key (room, pid)
);
alter table public.party_players enable row level security;

-- A player arrives in a room ("bluff:K7P2Q"): the first key for a player id wins. Called before the
-- player shows up in the room, so nobody else can claim their id first.
create or replace function public.party_join(p_room text, p_pid text, p_key text) returns boolean
language plpgsql security definer set search_path = public as $$
declare h text := encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
begin
  if p_room is null or p_room !~ '^[a-z]+:[A-Z0-9]{5}$' or p_pid is null or length(p_pid) not between 4 and 20 or length(coalesce(p_key, '')) < 16 then
    return false;
  end if;
  insert into party_players (room, pid, key_hash) values (p_room, p_pid, h) on conflict do nothing;
  return exists (select 1 from party_players where room = p_room and pid = p_pid and key_hash = h);
end $$;

-- Is this really that player? (p_room is "game:CODE:match"; players are registered per "game:CODE")
create or replace function public.party_auth(p_room text, p_pid text, p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from party_players
    where room = regexp_replace(coalesce(p_room, ''), ':[^:]*$', '') and pid = p_pid
      and key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex'))
$$;

-- ── The Bluffer ─────────────────────────────────────────────────────────────
create table if not exists public.bluff_answers (
  qid   int primary key,
  kind  char(1) not null check (kind in ('n', 'w')),
  num   bigint,          -- kind 'n'
  names text[]           -- kind 'w': [en, ro, es, …other spellings]
);
create table if not exists public.bluff_rounds (
  room         text not null,
  round        int not null,
  qid          int not null,
  players      text[] not null,
  phase        text not null default 'writing' check (phase in ('writing', 'voting', 'reveal')),
  write_until  timestamptz not null,
  vote_seconds int not null,
  vote_until   timestamptz,
  created_at   timestamptz not null default now(),
  primary key (room, round)
);
create table if not exists public.bluff_entries (
  room       text not null,
  round      int not null,
  pid        text not null,
  lie        text,
  lie_key    text,
  lucky      boolean not null default false,
  vote       text,
  created_at timestamptz not null default now(),
  primary key (room, round, pid)
);
create table if not exists public.bluff_options (
  room       text not null,
  round      int not null,
  okey       text not null,
  txt        text,
  authors    text[] not null default '{}',
  truth      boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (room, round, okey)
);
alter table public.bluff_answers enable row level security;
alter table public.bluff_rounds  enable row level security;
alter table public.bluff_entries enable row level security;
alter table public.bluff_options enable row level security;

-- Is a typed answer the truth? Numbers: the exact value. Names: any spelling, a small typo allowed.
create or replace function public.bluff_is_truth(p_qid int, p_text text) returns boolean
language plpgsql stable security definer set search_path = public, extensions as $$
declare a bluff_answers; k text; n text;
begin
  select * into a from bluff_answers where qid = p_qid;
  if not found then return false; end if;
  if a.kind = 'n' then return party_num(p_text) = a.num; end if;
  k := party_norm(p_text);
  if k = '' then return false; end if;
  foreach n in array a.names loop
    n := party_norm(n);
    if n = k then return true; end if;
    if length(n) >= 5 and levenshtein(n, k) <= (case when length(n) >= 9 then 2 else 1 end) then return true; end if;
  end loop;
  return false;
end $$;

create or replace function public.bluff_truth_text(p_qid int, p_lang text) returns text
language sql stable security definer set search_path = public as $$
  select case when kind = 'n' then num::text else names[case p_lang when 'ro' then 2 when 'es' then 3 else 1 end] end
  from bluff_answers where qid = p_qid
$$;

-- old matches are cleared away as new ones start
create or replace function public.party_cleanup() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from party_players where created_at < now() - interval '2 days';
  delete from bluff_rounds  where created_at < now() - interval '2 days';
  delete from bluff_entries where created_at < now() - interval '2 days';
  delete from bluff_options where created_at < now() - interval '2 days';
  delete from spy_rounds    where created_at < now() - interval '2 days';
  delete from spy_votes     where created_at < now() - interval '2 days';
end $$;

-- The host starts a round: the server picks the question (one not asked yet in this match)
create or replace function public.bluff_start(p_room text, p_round int, p_pid text, p_key text, p_players text[], p_write int, p_vote int)
returns int
language plpgsql security definer set search_path = public as $$
declare q int;
begin
  if not party_auth(p_room, p_pid, p_key) or not (p_pid = any (p_players)) or coalesce(array_length(p_players, 1), 0) not between 2 and 8 or p_round not between 1 and 50 then
    raise exception 'denied';
  end if;
  select qid into q from bluff_rounds where room = p_room and round = p_round;
  if found then return q; end if;
  if random() < 0.05 then perform party_cleanup(); end if;
  select a.qid into q from bluff_answers a
    where a.qid not in (select r.qid from bluff_rounds r where r.room = p_room) order by random() limit 1;
  if q is null then select qid into q from bluff_answers order by random() limit 1; end if;
  if q is null then raise exception 'no questions'; end if;
  insert into bluff_rounds (room, round, qid, players, write_until, vote_seconds)
    values (p_room, p_round, q, p_players, now() + make_interval(secs => least(greatest(p_write, 10), 120)), least(greatest(p_vote, 10), 120));
  return q;
end $$;

-- A player's lie → 'ok' | 'lucky' (that's the truth: +500, now write a lie) | 'already' | 'closed' | 'invalid' | 'denied'
create or replace function public.bluff_lie(p_room text, p_round int, p_pid text, p_key text, p_text text)
returns text
language plpgsql security definer set search_path = public as $$
declare r bluff_rounds; kind_ char(1); t text := left(regexp_replace(trim(coalesce(p_text, '')), '\s+', ' ', 'g'), 40); k text;
begin
  if not party_auth(p_room, p_pid, p_key) then return 'denied'; end if;
  select * into r from bluff_rounds where room = p_room and round = p_round for update;
  if not found or not (p_pid = any (r.players)) then return 'denied'; end if;
  if r.phase <> 'writing' or now() > r.write_until + interval '3 seconds' then return 'closed'; end if;
  if exists (select 1 from bluff_entries where room = p_room and round = p_round and pid = p_pid and lie is not null) then return 'already'; end if;
  select a.kind into kind_ from bluff_answers a where a.qid = r.qid;
  k := case when kind_ = 'n' then 'n' || party_num(t) else 'w' || nullif(party_norm(t), '') end;
  if k is null then return 'invalid'; end if;
  if bluff_is_truth(r.qid, t) then
    insert into bluff_entries (room, round, pid, lucky) values (p_room, p_round, p_pid, true)
      on conflict (room, round, pid) do update set lucky = true;
    return 'lucky';
  end if;
  if kind_ = 'n' then t := party_num(t)::text; end if;
  insert into bluff_entries (room, round, pid, lie, lie_key) values (p_room, p_round, p_pid, t, k)
    on conflict (room, round, pid) do update set lie = excluded.lie, lie_key = excluded.lie_key;
  return 'ok';
end $$;

-- End of the writing: when everyone has a lie, or the time is up. Identical lies become one option.
create or replace function public.bluff_close_writing(p_room text, p_round int) returns boolean
language plpgsql security definer set search_path = public as $$
declare r bluff_rounds; n_lies int;
begin
  select * into r from bluff_rounds where room = p_room and round = p_round for update;
  if not found then return false; end if;
  if r.phase <> 'writing' then return true; end if;
  if now() < r.write_until and exists (
    select 1 from unnest(r.players) p where not exists (select 1 from bluff_entries e where e.room = p_room and e.round = p_round and e.pid = p and e.lie is not null)
  ) then return false; end if;
  with groups as (
    select (array_agg(lie order by pid))[1] as txt, array_agg(pid order by pid) as authors, false as truth
      from bluff_entries where room = p_room and round = p_round and lie is not null group by lie_key
    union all select null, '{}'::text[], true
  ), shuffled as (select *, row_number() over (order by random()) as n from groups)
  insert into bluff_options (room, round, okey, txt, authors, truth)
    select p_room, p_round, 'o' || n, txt, authors, truth from shuffled
    on conflict do nothing;
  select count(*) into n_lies from bluff_options where room = p_room and round = p_round and not truth;
  update bluff_rounds set phase = case when n_lies = 0 then 'reveal' else 'voting' end,
    vote_until = now() + make_interval(secs => r.vote_seconds)
    where room = p_room and round = p_round;
  return true;
end $$;

-- The options to vote on, in the player's language. Who wrote what stays hidden; "own" marks yours.
create or replace function public.bluff_options_for(p_room text, p_round int, p_pid text, p_key text, p_lang text)
returns table (okey text, txt text, own boolean)
language plpgsql security definer set search_path = public as $$
declare r bluff_rounds; me text;
begin
  select * into r from bluff_rounds b where b.room = p_room and b.round = p_round;
  if not found or r.phase = 'writing' then return; end if;
  me := case when party_auth(p_room, p_pid, p_key) then p_pid else null end;
  return query select o.okey, case when o.truth then bluff_truth_text(r.qid, p_lang) else o.txt end, coalesce(me = any (o.authors), false)
    from bluff_options o where o.room = p_room and o.round = p_round order by o.okey;
end $$;

-- A vote → 'ok' | 'own' | 'lucky' (you know the truth: no vote) | 'already' | 'closed' | 'invalid' | 'denied'
create or replace function public.bluff_vote(p_room text, p_round int, p_pid text, p_key text, p_okey text)
returns text
language plpgsql security definer set search_path = public as $$
declare r bluff_rounds; e bluff_entries; au text[];
begin
  if not party_auth(p_room, p_pid, p_key) then return 'denied'; end if;
  select * into r from bluff_rounds where room = p_room and round = p_round for update;
  if not found or not (p_pid = any (r.players)) then return 'denied'; end if;
  if r.phase <> 'voting' or now() > r.vote_until + interval '3 seconds' then return 'closed'; end if;
  select * into e from bluff_entries where room = p_room and round = p_round and pid = p_pid;
  if found and e.lucky then return 'lucky'; end if;
  if found and e.vote is not null then return 'already'; end if;
  select authors into au from bluff_options where room = p_room and round = p_round and okey = p_okey;
  if not found then return 'invalid'; end if;
  if p_pid = any (au) then return 'own'; end if;
  insert into bluff_entries (room, round, pid, vote) values (p_room, p_round, p_pid, p_okey)
    on conflict (room, round, pid) do update set vote = excluded.vote;
  return 'ok';
end $$;

-- End of the vote: when everyone who may vote has voted, or the time is up
create or replace function public.bluff_close_voting(p_room text, p_round int) returns boolean
language plpgsql security definer set search_path = public as $$
declare r bluff_rounds;
begin
  select * into r from bluff_rounds where room = p_room and round = p_round for update;
  if not found then return false; end if;
  if r.phase = 'reveal' then return true; end if;
  if r.phase <> 'voting' then return false; end if;
  if now() < r.vote_until and exists (
    select 1 from unnest(r.players) p where not exists (
      select 1 from bluff_entries e where e.room = p_room and e.round = p_round and e.pid = p and (e.lucky or e.vote is not null))
  ) then return false; end if;
  update bluff_rounds set phase = 'reveal' where room = p_room and round = p_round;
  return true;
end $$;

-- Everything, once the vote is over: the options with their authors and voters, and the points
--   +1000 for finding the truth · +500 to a lie's authors for each player it fooled · +500 for typing the truth by luck
create or replace function public.bluff_reveal(p_room text, p_round int, p_lang text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r bluff_rounds; opts jsonb; gains jsonb := '{}'; found_ jsonb; lucky_ jsonb; p text; g int;
begin
  select * into r from bluff_rounds where room = p_room and round = p_round;
  if not found or r.phase <> 'reveal' then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', o.okey,
      'text', case when o.truth then bluff_truth_text(r.qid, p_lang) else o.txt end,
      'authors', to_jsonb(o.authors), 'truth', o.truth,
      'voters', (select coalesce(jsonb_agg(e.pid order by e.pid), '[]') from bluff_entries e where e.room = p_room and e.round = p_round and e.vote = o.okey)
    ) order by o.okey), '[]') into opts
    from bluff_options o where o.room = p_room and o.round = p_round;
  select coalesce(jsonb_agg(pid order by pid), '[]') into lucky_ from bluff_entries where room = p_room and round = p_round and lucky;
  select coalesce(jsonb_agg(e.pid order by e.pid), '[]') into found_ from bluff_entries e
    join bluff_options o on o.room = e.room and o.round = e.round and o.okey = e.vote and o.truth
    where e.room = p_room and e.round = p_round;
  foreach p in array r.players loop
    g := 0;
    if exists (select 1 from bluff_entries where room = p_room and round = p_round and pid = p and lucky) then g := g + 500; end if;
    if found_ ? p then g := g + 1000; end if;
    g := g + 500 * (select count(*) from bluff_entries e join bluff_options o on o.room = e.room and o.round = e.round and o.okey = e.vote
                     where e.room = p_room and e.round = p_round and p = any (o.authors));
    gains := gains || jsonb_build_object(p, g);
  end loop;
  return jsonb_build_object('options', opts, 'lucky', lucky_, 'found', found_, 'gains', gains);
end $$;

-- ── The Spy ─────────────────────────────────────────────────────────────────
create table if not exists public.spy_countries (name text primary key);
alter table public.spy_countries enable row level security;
insert into public.spy_countries (name) values
  ('Argentina'),
  ('Australia'),
  ('Austria'),
  ('Belgium'),
  ('Brazil'),
  ('Bulgaria'),
  ('Canada'),
  ('Chile'),
  ('China'),
  ('Colombia'),
  ('Croatia'),
  ('Cuba'),
  ('Czech Republic'),
  ('Denmark'),
  ('Egypt'),
  ('Ethiopia'),
  ('Finland'),
  ('France'),
  ('Germany'),
  ('Greece'),
  ('Hungary'),
  ('Iceland'),
  ('India'),
  ('Indonesia'),
  ('Iran'),
  ('Iraq'),
  ('Ireland'),
  ('Israel'),
  ('Italy'),
  ('Jamaica'),
  ('Japan'),
  ('Kenya'),
  ('Mexico'),
  ('Mongolia'),
  ('Morocco'),
  ('Nepal'),
  ('Netherlands'),
  ('New Zealand'),
  ('Nigeria'),
  ('Norway'),
  ('Pakistan'),
  ('Peru'),
  ('Philippines'),
  ('Poland'),
  ('Portugal'),
  ('Romania'),
  ('Russia'),
  ('Saudi Arabia'),
  ('Serbia'),
  ('South Africa'),
  ('South Korea'),
  ('North Korea'),
  ('Spain'),
  ('Sweden'),
  ('Switzerland'),
  ('Thailand'),
  ('Turkey'),
  ('Ukraine'),
  ('United Kingdom'),
  ('United States of America'),
  ('Vietnam'),
  ('Venezuela'),
  ('Madagascar'),
  ('Senegal'),
  ('Ghana'),
  ('Tanzania'),
  ('Algeria'),
  ('Tunisia'),
  ('Kazakhstan'),
  ('Malaysia'),
  ('Singapore'),
  ('Sri Lanka'),
  ('Bangladesh'),
  ('Afghanistan'),
  ('Syria'),
  ('Lebanon'),
  ('Jordan'),
  ('United Arab Emirates'),
  ('Qatar'),
  ('Bolivia'),
  ('Ecuador'),
  ('Uruguay'),
  ('Paraguay'),
  ('Panama'),
  ('Costa Rica'),
  ('Guatemala'),
  ('Haiti'),
  ('Dominican Republic'),
  ('Estonia'),
  ('Latvia'),
  ('Lithuania'),
  ('Slovakia'),
  ('Slovenia'),
  ('Belarus'),
  ('Moldova'),
  ('Georgia'),
  ('Armenia'),
  ('Albania'),
  ('Cyprus'),
  ('Malta'),
  ('Luxembourg'),
  ('Monaco'),
  ('Vatican'),
  ('Bhutan'),
  ('Maldives'),
  ('Fiji'),
  ('Papua New Guinea'),
  ('Cambodia'),
  ('Laos'),
  ('Myanmar'),
  ('Uzbekistan'),
  ('Libya'),
  ('Sudan'),
  ('Cameroon'),
  ('Angola'),
  ('Mozambique'),
  ('Zimbabwe'),
  ('Namibia'),
  ('Botswana'),
  ('Uganda'),
  ('Rwanda'),
  ('Mali'),
  ('Somalia')
on conflict do nothing;

create table if not exists public.spy_rounds (
  room        text not null,
  round       int not null,
  players     text[] not null,
  spy         text not null,
  country     text not null,
  phase       text not null default 'clues' check (phase in ('clues', 'voting', 'guess', 'reveal')),
  vote_until  timestamptz,
  guess_until timestamptz,
  accused     text,
  outcome     text,            -- escaped · guessed · caught
  guess       text,
  created_at  timestamptz not null default now(),
  primary key (room, round)
);
create table if not exists public.spy_votes (
  room       text not null,
  round      int not null,
  pid        text not null,
  who        text not null,
  created_at timestamptz not null default now(),
  primary key (room, round, pid)
);
alter table public.spy_rounds enable row level security;
alter table public.spy_votes  enable row level security;

-- The host starts a round: the server picks the spy (among the players who've been spy the
-- fewest times — the host passes those) and a country not used yet in this match
create or replace function public.spy_start(p_room text, p_round int, p_pid text, p_key text, p_players text[], p_candidates text[])
returns boolean
language plpgsql security definer set search_path = public as $$
declare s text; c text;
begin
  if not party_auth(p_room, p_pid, p_key) or not (p_pid = any (p_players)) or coalesce(array_length(p_players, 1), 0) not between 3 and 8 or p_round not between 1 and 50 then
    raise exception 'denied';
  end if;
  if exists (select 1 from spy_rounds where room = p_room and round = p_round) then return true; end if;
  if random() < 0.05 then perform party_cleanup(); end if;
  select x into s from unnest(p_players) x where x = any (coalesce(p_candidates, p_players)) order by random() limit 1;
  if s is null then select x into s from unnest(p_players) x order by random() limit 1; end if;
  select name into c from spy_countries where name not in (select country from spy_rounds where room = p_room) order by random() limit 1;
  if c is null then select name into c from spy_countries order by random() limit 1; end if;
  insert into spy_rounds (room, round, players, spy, country) values (p_room, p_round, p_players, s, c);
  return true;
end $$;

-- Your card: {"spy": true}, or {"country": "Italy"}
create or replace function public.spy_card(p_room text, p_round int, p_pid text, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r spy_rounds;
begin
  if not party_auth(p_room, p_pid, p_key) then return null; end if;
  select * into r from spy_rounds where room = p_room and round = p_round;
  if not found or not (p_pid = any (r.players)) then return null; end if;
  return case when r.spy = p_pid then jsonb_build_object('spy', true) else jsonb_build_object('country', r.country) end;
end $$;

create or replace function public.spy_open_votes(p_room text, p_round int, p_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update spy_rounds set phase = 'voting', vote_until = now() + make_interval(secs => least(greatest(p_seconds, 10), 120))
    where room = p_room and round = p_round and phase = 'clues';
  return exists (select 1 from spy_rounds where room = p_room and round = p_round and phase <> 'clues');
end $$;

-- A vote for who the spy is → 'ok' | 'already' | 'closed' | 'invalid' | 'denied'
create or replace function public.spy_vote(p_room text, p_round int, p_pid text, p_key text, p_who text) returns text
language plpgsql security definer set search_path = public as $$
declare r spy_rounds;
begin
  if not party_auth(p_room, p_pid, p_key) then return 'denied'; end if;
  select * into r from spy_rounds where room = p_room and round = p_round;
  if not found or not (p_pid = any (r.players)) then return 'denied'; end if;
  if r.phase <> 'voting' or now() > r.vote_until + interval '3 seconds' then return 'closed'; end if;
  if p_who = p_pid or not (p_who = any (r.players)) then return 'invalid'; end if;
  insert into spy_votes (room, round, pid, who) values (p_room, p_round, p_pid, p_who) on conflict do nothing;
  return case when found then 'ok' else 'already' end;
end $$;

-- End of the vote (everyone voted, or the time is up). The player with the most votes is accused;
-- a tie lets the spy off. Accused and really the spy → one last guess. → {"phase", "accused"}
create or replace function public.spy_close_votes(p_room text, p_round int, p_guess_seconds int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r spy_rounds; top text; top_n int; second_n int;
begin
  select * into r from spy_rounds where room = p_room and round = p_round for update;
  if not found then return null; end if;
  if r.phase in ('guess', 'reveal') then return jsonb_build_object('phase', r.phase, 'accused', r.accused); end if;
  if r.phase <> 'voting' then return null; end if;
  if now() < r.vote_until and exists (select 1 from unnest(r.players) p where not exists (select 1 from spy_votes v where v.room = p_room and v.round = p_round and v.pid = p)) then
    return null;
  end if;
  select who, n into top, top_n from (select who, count(*) n from spy_votes where room = p_room and round = p_round group by who) t order by n desc, who limit 1;
  select n into second_n from (select who, count(*) n from spy_votes where room = p_room and round = p_round group by who) t order by n desc, who offset 1 limit 1;
  if top is not null and second_n is not null and second_n = top_n then top := null; end if;
  if top is not null and top = r.spy then
    update spy_rounds set phase = 'guess', accused = top, guess_until = now() + make_interval(secs => least(greatest(p_guess_seconds, 10), 120))
      where room = p_room and round = p_round;
    return jsonb_build_object('phase', 'guess', 'accused', top);
  end if;
  update spy_rounds set phase = 'reveal', accused = top, outcome = 'escaped' where room = p_room and round = p_round;
  return jsonb_build_object('phase', 'reveal', 'accused', top);
end $$;

-- The caught spy's one guess (the spy's own browser works out which country was typed)
create or replace function public.spy_guess(p_room text, p_round int, p_pid text, p_key text, p_country text, p_text text) returns boolean
language plpgsql security definer set search_path = public as $$
declare r spy_rounds; ok boolean;
begin
  if not party_auth(p_room, p_pid, p_key) then return null; end if;
  select * into r from spy_rounds where room = p_room and round = p_round for update;
  if not found or r.phase <> 'guess' or r.spy <> p_pid or now() > r.guess_until + interval '3 seconds' then return null; end if;
  ok := coalesce(p_country = r.country, false);
  update spy_rounds set phase = 'reveal', outcome = case when ok then 'guessed' else 'caught' end, guess = left(coalesce(p_text, ''), 40)
    where room = p_room and round = p_round;
  return ok;
end $$;

-- No guess in time: caught
create or replace function public.spy_end_guess(p_room text, p_round int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update spy_rounds set phase = 'reveal', outcome = 'caught'
    where room = p_room and round = p_round and phase = 'guess' and now() >= guess_until;
  return exists (select 1 from spy_rounds where room = p_room and round = p_round and phase = 'reveal');
end $$;

-- Everything, once the round is over, with the points:
--   spy not caught +3 · caught but guessed +2 (and +1 to those who voted for the spy)
--   caught and wrong: +1 to every agent, +1 more to those who voted for the spy
create or replace function public.spy_reveal(p_room text, p_round int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r spy_rounds; votes jsonb; gains jsonb := '{}'; p text; g int; voted_spy boolean;
begin
  select * into r from spy_rounds where room = p_room and round = p_round;
  if not found or r.phase <> 'reveal' then return null; end if;
  select coalesce(jsonb_object_agg(pid, who), '{}') into votes from spy_votes where room = p_room and round = p_round;
  foreach p in array r.players loop
    voted_spy := (votes ->> p) = r.spy;
    g := case
      when p = r.spy then case r.outcome when 'escaped' then 3 when 'guessed' then 2 else 0 end
      when r.outcome = 'guessed' then case when voted_spy then 1 else 0 end
      when r.outcome = 'caught' then 1 + case when voted_spy then 1 else 0 end
      else 0 end;
    gains := gains || jsonb_build_object(p, g);
  end loop;
  return jsonb_build_object('spy', r.spy, 'country', r.country, 'accused', r.accused, 'outcome', r.outcome, 'guess', r.guess, 'votes', votes, 'gains', gains);
end $$;

-- ── Who may call what ───────────────────────────────────────────────────────
revoke execute on function public.party_auth(text, text, text), public.party_cleanup(), public.bluff_is_truth(int, text), public.bluff_truth_text(int, text)
  from public, anon, authenticated;
grant execute on function
  public.party_join(text, text, text),
  public.bluff_start(text, int, text, text, text[], int, int),
  public.bluff_lie(text, int, text, text, text),
  public.bluff_close_writing(text, int),
  public.bluff_options_for(text, int, text, text, text),
  public.bluff_vote(text, int, text, text, text),
  public.bluff_close_voting(text, int),
  public.bluff_reveal(text, int, text),
  public.spy_start(text, int, text, text, text[], text[]),
  public.spy_card(text, int, text, text),
  public.spy_open_votes(text, int, int),
  public.spy_vote(text, int, text, text, text),
  public.spy_close_votes(text, int, int),
  public.spy_guess(text, int, text, text, text, text),
  public.spy_end_guess(text, int),
  public.spy_reveal(text, int)
to anon, authenticated;

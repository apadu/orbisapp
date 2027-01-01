-- ── Class mode: a teacher's own quizzes ─────────────────────────────────────
-- Run in the SQL Editor; running it again is safe (and needed if you ran it before sharing was
-- added). Until then, teachers' quizzes are kept in their browser only;
-- the next time they open /class after this has run, those move into their account.
--
-- Only the questions a teacher writes are stored here, nothing about pupils. Everyone sees and
-- changes only their own, except that a quiz its teacher shared can be read by a signed-in
-- player who has its link. Deleting the account deletes them (ON DELETE CASCADE).

create table if not exists public.class_quizzes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 60),
  questions   jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 30 and pg_column_size(questions) < 40000),
  updated_at  timestamptz not null default now()
);
alter table public.class_quizzes add column if not exists shared boolean not null default false;
create index if not exists class_quizzes_user_idx on public.class_quizzes (user_id, updated_at desc);

alter table public.class_quizzes enable row level security;
drop policy if exists "own class quizzes" on public.class_quizzes;
create policy "own class quizzes" on public.class_quizzes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.class_quizzes from anon;
grant select, insert, update, delete on public.class_quizzes to authenticated;

-- At most 50 quizzes each
create or replace function public.class_quiz_check()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT'
     and not exists (select 1 from public.class_quizzes where id = new.id)
     and (select count(*) from public.class_quizzes where user_id = new.user_id) >= 50 then
    raise exception 'too_many_quizzes';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists class_quiz_check on public.class_quizzes;
create trigger class_quiz_check before insert or update on public.class_quizzes
  for each row execute function public.class_quiz_check();

-- A colleague opens the link of a shared quiz. The id can't be guessed, and it only works while the
-- quiz is shared; it says nothing about whose quiz it is.
create or replace function public.shared_class_quiz(p_id uuid)
returns table (title text, questions jsonb)
language sql stable
security definer set search_path = public
as $$
  select title, questions from public.class_quizzes where id = p_id and shared;
$$;
revoke all on function public.shared_class_quiz(uuid) from public, anon;
grant execute on function public.shared_class_quiz(uuid) to authenticated;

create table if not exists public.daily_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_date date not null,
  confirmed boolean not null default false,
  activities jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, plan_date)
);

alter table public.daily_plans enable row level security;

create policy "Users can read own plans"
on public.daily_plans for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can insert own plans"
on public.daily_plans for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update own plans"
on public.daily_plans for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete own plans"
on public.daily_plans for delete
to authenticated
using ((select auth.uid()) = user_id);

create or replace function public.set_daily_plans_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_daily_plans_updated_at on public.daily_plans;
create trigger set_daily_plans_updated_at
before update on public.daily_plans
for each row execute function public.set_daily_plans_updated_at();

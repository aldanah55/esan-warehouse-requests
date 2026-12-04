-- 1) أنشئ حسابي المستخدمين من Authentication > Users أولاً.
-- 2) استبدل البريدين أدناه بالبريدين المعتمدين، ثم نفّذ INSERT.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  role text not null check (role in ('requester','manager')),
  created_at timestamptz not null default now()
);

create table if not exists public.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  request_no bigint generated always as identity,
  item_name text not null,
  quantity numeric not null check (quantity > 0),
  unit text not null default 'حبة',
  needed_by date,
  priority text not null default 'normal' check (priority in ('normal','urgent')),
  status text not null default 'new' check (status in ('new','in_progress','ordered','delayed','cancelled')),
  notes text,
  manager_note text,
  requester_email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.purchase_requests enable row level security;

create or replace function public.current_role()
returns text language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() $$;

create policy "Users can read own profile" on public.profiles
for select to authenticated using (id=auth.uid());

create policy "Both approved users can read requests" on public.purchase_requests
for select to authenticated using (exists(select 1 from public.profiles where id=auth.uid()));

create policy "Requester can create requests" on public.purchase_requests
for insert to authenticated with check (
  public.current_role()='requester' and requester_email=(select email from public.profiles where id=auth.uid())
);

create policy "Manager can update requests" on public.purchase_requests
for update to authenticated using (public.current_role()='manager')
with check (public.current_role()='manager');

-- تفعيل Realtime من Supabase Dashboard لجدول purchase_requests.
-- أدخل المستخدمين بعد إنشائهما في Auth:
-- insert into public.profiles(id,email,role) values
-- ('UUID_REQUESTER','requester@company.com','requester'),
-- ('UUID_MANAGER','manager@company.com','manager');

-- ESL World — database schema for Supabase.
-- Run this whole file once in Supabase: SQL Editor → New query → paste → Run.
-- Students and teachers only READ through these rules; every change (grading,
-- tokens, buying) goes through the website's server, so students cannot edit
-- their own balance.


create table if not exists classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('teacher', 'student')),
  display_name text not null,
  username text unique,
  class_id uuid references classes(id) on delete set null,
  world_type text check (world_type in ('garden', 'house', 'farm', 'town')),
  world_name text,
  avatar jsonb not null default '{}',
  income_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists items (
  id text primary key,
  name text not null,
  world text not null check (world in ('all', 'garden', 'house', 'farm', 'town')),
  price int not null check (price >= 0),
  income int not null default 0 check (income >= 0),
  enabled boolean not null default true,
  sort int not null default 0
);

create table if not exists assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  kind text not null default 'homework' check (kind in ('homework', 'mission')),
  title text not null,
  instructions text not null default '',
  due_at timestamptz not null,
  reward int not null default 1000,
  questions jsonb not null default '[]',      -- what students see (no answers)
  created_at timestamptz not null default now()
);

create table if not exists assignment_keys (
  assignment_id uuid primary key references assignments(id) on delete cascade,
  full_questions jsonb not null default '[]'  -- questions with answers (teachers only)
);

create table if not exists submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  answers jsonb not null default '[]',
  marks jsonb not null default '[]',
  score int not null default 0,
  max_score int not null default 0,
  status text not null check (status in ('submitted', 'pending_review', 'passed', 'failed', 'excused')),
  auto_status text,
  late boolean not null default false,
  feedback text not null default '',
  submitted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

create table if not exists transactions (
  id bigint generated always as identity primary key,
  student_id uuid not null references profiles(id) on delete cascade,
  amount int not null,
  kind text not null,       -- start, result, streak, purchase, sale, manual
  reason text not null,
  ref text,
  created_at timestamptz not null default now(),
  unique (student_id, kind, ref)
);

create table if not exists placements (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references profiles(id) on delete cascade,
  item_id text not null references items(id),
  x int not null check (x between 0 and 13),
  y int not null check (y between 0 and 9),
  price_paid int not null,
  created_at timestamptz not null default now(),
  unique (student_id, x, y)
);

create table if not exists notifications (
  id bigint generated always as identity primary key,
  student_id uuid not null references profiles(id) on delete cascade,
  type text not null check (type in ('warning', 'reward', 'info')),
  message text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- Columns added in version 2 (safe to run again on an older database)
alter table profiles add column if not exists avatar jsonb not null default '{}';
alter table profiles add column if not exists income_at timestamptz not null default now();
alter table items add column if not exists income int not null default 0;

create index if not exists submissions_student on submissions(student_id);
create index if not exists transactions_student on transactions(student_id);
create index if not exists placements_student on placements(student_id);
create index if not exists assignments_class on assignments(class_id);

-- ---------- Who can read what ----------
create or replace function is_teacher() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'teacher')
$$;

create or replace function my_class() returns uuid
language sql stable security definer set search_path = public as $$
  select class_id from profiles where id = auth.uid()
$$;

create or replace function in_my_class(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = sid and class_id is not null and class_id = my_class())
$$;

alter table classes enable row level security;
alter table profiles enable row level security;
alter table items enable row level security;
alter table assignments enable row level security;
alter table assignment_keys enable row level security;
alter table submissions enable row level security;
alter table transactions enable row level security;
alter table placements enable row level security;
alter table notifications enable row level security;

drop policy if exists "read classes" on classes;
create policy "read classes" on classes for select to authenticated using (is_teacher() or id = my_class());
drop policy if exists "read profiles" on profiles;
create policy "read profiles" on profiles for select to authenticated
  using (is_teacher() or id = auth.uid() or (role = 'student' and in_my_class(id)));
drop policy if exists "read items" on items;
create policy "read items" on items for select to authenticated using (true);
drop policy if exists "read assignments" on assignments;
create policy "read assignments" on assignments for select to authenticated using (is_teacher() or class_id = my_class());
drop policy if exists "read keys" on assignment_keys;
create policy "read keys" on assignment_keys for select to authenticated using (is_teacher());
drop policy if exists "read submissions" on submissions;
create policy "read submissions" on submissions for select to authenticated using (is_teacher() or student_id = auth.uid());
drop policy if exists "read transactions" on transactions;
create policy "read transactions" on transactions for select to authenticated using (is_teacher() or student_id = auth.uid());
drop policy if exists "read placements" on placements;
create policy "read placements" on placements for select to authenticated
  using (is_teacher() or student_id = auth.uid() or in_my_class(student_id));
drop policy if exists "read notifications" on notifications;
create policy "read notifications" on notifications for select to authenticated using (is_teacher() or student_id = auth.uid());

-- ---------- Shop items (teachers can change prices later on the website) ----------
insert into items (id, name, world, price, income, sort) values
  ('path', 'Stone Path', 'all', 80, 0, 1),
  ('flowers', 'Flower Patch', 'all', 100, 0, 2),
  ('bush', 'Bush', 'all', 150, 0, 3),
  ('fence', 'Wooden Fence', 'all', 250, 0, 4),
  ('fruit_tree', 'Fruit Tree', 'all', 300, 10, 5),
  ('lamp', 'Street Lamp', 'all', 400, 0, 6),
  ('bench', 'Park Bench', 'all', 500, 0, 7),
  ('pond', 'Fish Pond', 'all', 1000, 25, 8),
  ('tulips', 'Tulip Bed', 'garden', 200, 6, 10),
  ('sunflowers', 'Sunflowers', 'garden', 250, 8, 11),
  ('veg_bed', 'Vegetable Bed', 'garden', 300, 10, 12),
  ('birdbath', 'Bird Bath', 'garden', 700, 15, 13),
  ('gazebo', 'Gazebo', 'garden', 2500, 60, 14),
  ('fountain', 'Fountain', 'garden', 3500, 90, 15),
  ('greenhouse', 'Greenhouse', 'garden', 5000, 150, 16),
  ('mailbox', 'Mailbox', 'house', 300, 0, 20),
  ('doghouse', 'Dog House', 'house', 800, 15, 21),
  ('car', 'Family Car', 'house', 2500, 40, 22),
  ('cottage', 'Cottage', 'house', 3000, 90, 23),
  ('pool', 'Swimming Pool', 'house', 4000, 110, 24),
  ('townhouse', 'Townhouse', 'house', 6000, 170, 25),
  ('villa', 'Villa', 'house', 10000, 280, 26),
  ('wheat', 'Wheat Field', 'farm', 200, 8, 30),
  ('carrots', 'Carrot Patch', 'farm', 200, 8, 31),
  ('chicken', 'Chicken', 'farm', 600, 20, 32),
  ('pig', 'Pig', 'farm', 900, 30, 33),
  ('cow', 'Dairy Cow', 'farm', 1500, 50, 34),
  ('tractor', 'Tractor', 'farm', 3000, 70, 35),
  ('barn', 'Barn', 'farm', 4000, 110, 36),
  ('windmill', 'Windmill', 'farm', 6000, 180, 37),
  ('bus_stop', 'Bus Stop', 'town', 600, 15, 40),
  ('stall', 'Market Stall', 'town', 1200, 40, 41),
  ('shop', 'Corner Shop', 'town', 2500, 80, 42),
  ('cafe', 'Café', 'town', 3000, 100, 43),
  ('restaurant', 'Restaurant', 'town', 5000, 160, 44),
  ('hotel', 'Hotel', 'town', 10000, 300, 45)
on conflict (id) do nothing;

-- Daily income for databases created before version 2 (only fills items still at 0)
update items set income = v.income from (values ('fruit_tree', 10), ('pond', 25), ('tulips', 6), ('sunflowers', 8), ('veg_bed', 10), ('birdbath', 15), ('gazebo', 60), ('fountain', 90), ('greenhouse', 150), ('doghouse', 15), ('car', 40), ('cottage', 90), ('pool', 110), ('townhouse', 170), ('villa', 280), ('wheat', 8), ('carrots', 8), ('chicken', 20), ('pig', 30), ('cow', 50), ('tractor', 70), ('barn', 110), ('windmill', 180), ('bus_stop', 15), ('stall', 40), ('shop', 80), ('cafe', 100), ('restaurant', 160), ('hotel', 300)) as v(id, income)
where items.id = v.id and items.income = 0;

-- ---------- Your classes ----------
insert into classes (name)
select n from (values ('ESL 6-01'), ('ESL 7-01'), ('ESL Stage 6 Tutor'), ('ESL 8-02'), ('ESL Stage 8 Tutor')) as v(n)
where not exists (select 1 from classes c where c.name = v.n);

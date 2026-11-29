-- Esquema SQL completo e idempotente para Supabase (Ruta Pesada)
-- Tablas: profiles, trip_history, truck_profiles, road_reports y authorized_routes
-- Copia y pega este script en el SQL Editor de tu proyecto Supabase y presiona "Run".

-- 1. Perfiles de usuario (Operadores y Administradores de Flotilla) vinculados a auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null default 'operador' check (role in ('operador', 'admin_flotilla')),
  company_name text not null default 'Independiente',
  economic_number text not null default '',
  license_type text not null default 'Federal Tipo B',
  default_truck_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Asegurar columnas en caso de que public.profiles ya existiera de una versión anterior
alter table public.profiles add column if not exists email text not null default '';
alter table public.profiles add column if not exists full_name text not null default 'Operador';
alter table public.profiles add column if not exists role text not null default 'operador';
alter table public.profiles add column if not exists company_name text not null default 'Independiente';
alter table public.profiles add column if not exists economic_number text not null default '';
alter table public.profiles add column if not exists license_type text not null default 'Federal Tipo B';
alter table public.profiles add column if not exists default_truck_id text;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- Funciones auxiliares SECURITY DEFINER para políticas RLS sin recursión
create or replace function public.is_fleet_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin_flotilla'
  );
$$;

create or replace function public.my_company_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select company_name from public.profiles where id = auth.uid() limit 1;
$$;

-- Trigger automático para crear perfil al registrarse en Supabase Auth
create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role, company_name, economic_number, license_type)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
      split_part(coalesce(new.email, 'Operador'), '@', 1)
    ),
    case
      when new.raw_user_meta_data->>'role' = 'admin_flotilla' then 'admin_flotilla'
      else 'operador'
    end,
    coalesce(nullif(trim(new.raw_user_meta_data->>'company_name'), ''), 'Independiente'),
    coalesce(trim(new.raw_user_meta_data->>'economic_number'), ''),
    coalesce(nullif(trim(new.raw_user_meta_data->>'license_type'), ''), 'Federal Tipo B')
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = coalesce(nullif(trim(public.profiles.full_name), ''), excluded.full_name),
    company_name = coalesce(nullif(trim(public.profiles.company_name), ''), excluded.company_name),
    economic_number = coalesce(nullif(trim(public.profiles.economic_number), ''), excluded.economic_number),
    license_type = coalesce(nullif(trim(public.profiles.license_type), ''), excluded.license_type),
    updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user_profile();

-- Sincronizar automáticamente a public.profiles cualquier usuario ya registrado en auth.users
insert into public.profiles (id, email, full_name, role, company_name, economic_number, license_type)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
    split_part(coalesce(u.email, 'Operador'), '@', 1)
  ),
  case
    when u.raw_user_meta_data->>'role' = 'admin_flotilla' then 'admin_flotilla'
    else 'operador'
  end,
  coalesce(nullif(trim(u.raw_user_meta_data->>'company_name'), ''), 'Independiente'),
  coalesce(trim(u.raw_user_meta_data->>'economic_number'), ''),
  coalesce(nullif(trim(u.raw_user_meta_data->>'license_type'), ''), 'Federal Tipo B')
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
)
on conflict (id) do nothing;

-- 2. Historial de viajes / Bitácora de rutas realizadas
create table if not exists public.trip_history (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  driver_name text not null,
  company_name text not null default 'Independiente',
  economic_number text default '',
  origin_id text not null,
  origin_name text not null,
  origin_lat double precision not null,
  origin_lng double precision not null,
  destination_id text not null,
  destination_name text not null,
  destination_lat double precision not null,
  destination_lng double precision not null,
  destination_urban_cdmx boolean not null default false,
  truck_id text not null,
  truck_name text not null,
  truck_height numeric(4,2) not null,
  truck_weight numeric(5,2) not null,
  truck_axles integer not null,
  is_hazmat boolean not null default false,
  avoid_tolls boolean not null default false,
  planned_distance_km numeric(7,1) not null default 0,
  actual_distance_km numeric(7,1) not null default 0,
  planned_duration_minutes integer not null default 0,
  actual_duration_minutes integer not null default 0,
  estimated_tolls_mxn numeric(10,2) not null default 0,
  actual_tolls_mxn numeric(10,2) not null default 0,
  diesel_cost_mxn numeric(10,2) not null default 0,
  other_expenses_mxn numeric(10,2) not null default 0,
  status text not null default 'en_curso' check (status in ('en_curso', 'completado', 'cancelado')),
  notes text default '',
  checklist_completed boolean not null default false,
  checklist_json jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

alter table public.trip_history add column if not exists economic_number text default '';
alter table public.trip_history add column if not exists destination_urban_cdmx boolean not null default false;
alter table public.trip_history add column if not exists is_hazmat boolean not null default false;
alter table public.trip_history add column if not exists avoid_tolls boolean not null default false;
alter table public.trip_history add column if not exists checklist_completed boolean not null default false;
alter table public.trip_history add column if not exists checklist_json jsonb;
alter table public.trip_history add column if not exists finished_at timestamptz;

-- 3. Perfiles de camión (creación, edición de medidas, HAZMAT y unidad seleccionada)
create table if not exists public.truck_profiles (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  company_name text not null default 'Mi Flotilla',
  name text not null,
  short_name text not null,
  height numeric(4,2) not null,
  width numeric(4,2) not null,
  length numeric(5,2) not null,
  weight numeric(5,2) not null,
  axles integer not null,
  visual_type text not null default 'sencillo',
  sct_class text not null default 'T3-S2',
  restricted_to_et_and_a boolean not null default false,
  restriction_note text,
  is_hazmat boolean not null default false,
  is_custom boolean not null default false,
  is_selected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.truck_profiles add column if not exists is_hazmat boolean not null default false;
alter table public.truck_profiles add column if not exists user_id uuid references auth.users(id) on delete cascade;

-- 4. Reportes en carretera comunitarios (Retén, Accidente, Cierre, Puente Bajo, etc.)
create table if not exists public.road_reports (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  type text not null check (type in ('reten', 'accidente', 'bloqueo', 'puente_bajo', 'calle_estrecha', 'paradero_seguro')),
  label text not null,
  comment text default '',
  lat double precision not null,
  lng double precision not null,
  reported_by text default 'Operador en cabina',
  created_at timestamptz not null default now()
);

alter table public.road_reports add column if not exists user_id uuid references auth.users(id) on delete set null;

-- 5. Rutas autorizadas asignadas por el dueño de la flotilla (incluye coordenadas reales de HERE)
create table if not exists public.authorized_routes (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  company_name text not null default 'Independiente',
  code text not null,
  title text not null,
  origin_id text not null,
  origin_name text,
  origin_lat double precision,
  origin_lng double precision,
  destination_id text not null,
  destination_name text,
  destination_lat double precision,
  destination_lng double precision,
  destination_urban_cdmx boolean not null default false,
  assigned_truck_id text not null,
  assigned_driver text not null,
  notes text default '',
  status text not null default 'Activa' check (status in ('Activa', 'Completada', 'En Revisión')),
  created_at timestamptz not null default now()
);

alter table public.authorized_routes add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.authorized_routes add column if not exists company_name text not null default 'Independiente';
alter table public.authorized_routes add column if not exists origin_name text;
alter table public.authorized_routes add column if not exists origin_lat double precision;
alter table public.authorized_routes add column if not exists origin_lng double precision;
alter table public.authorized_routes add column if not exists destination_name text;
alter table public.authorized_routes add column if not exists destination_lat double precision;
alter table public.authorized_routes add column if not exists destination_lng double precision;
alter table public.authorized_routes add column if not exists destination_urban_cdmx boolean not null default false;

-- Índices para consultas rápidas
create index if not exists idx_profiles_company on public.profiles (company_name);
create index if not exists idx_trip_history_user_started on public.trip_history (user_id, started_at desc);
create index if not exists idx_trip_history_company_started on public.trip_history (company_name, started_at desc);
create index if not exists idx_truck_profiles_created_at on public.truck_profiles (created_at asc);
create index if not exists idx_road_reports_created_at on public.road_reports (created_at desc);
create index if not exists idx_authorized_routes_created_at on public.authorized_routes (created_at desc);

-- Permisos base para usuarios autenticados, servicio y lectura pública de reportes viales
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant select, insert, update, delete on public.profiles, public.trip_history, public.truck_profiles, public.road_reports, public.authorized_routes to authenticated;
grant select on public.road_reports, public.authorized_routes, public.truck_profiles to anon;
grant execute on function public.is_fleet_admin() to anon, authenticated;
grant execute on function public.my_company_name() to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- Habilitar Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.trip_history enable row level security;
alter table public.truck_profiles enable row level security;
alter table public.road_reports enable row level security;
alter table public.authorized_routes enable row level security;

-- Políticas de profiles
drop policy if exists "Ver propio perfil o flotilla" on public.profiles;
create policy "Ver propio perfil o flotilla" on public.profiles
  for select using (
    auth.uid() = id
    or (public.is_fleet_admin() and company_name <> 'Independiente' and company_name = public.my_company_name())
  );

drop policy if exists "Crear propio perfil" on public.profiles;
create policy "Crear propio perfil" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "Actualizar propio perfil" on public.profiles;
create policy "Actualizar propio perfil" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Políticas de trip_history (privado por usuario; admin ve viajes de su empresa)
drop policy if exists "Ver historial propio o de empresa" on public.trip_history;
create policy "Ver historial propio o de empresa" on public.trip_history
  for select using (
    auth.uid() = user_id
    or (public.is_fleet_admin() and company_name <> 'Independiente' and company_name = public.my_company_name())
  );

drop policy if exists "Registrar viaje propio" on public.trip_history;
create policy "Registrar viaje propio" on public.trip_history
  for insert with check (auth.uid() = user_id);

drop policy if exists "Actualizar viaje propio" on public.trip_history;
drop policy if exists "Actualizar viaje propio o de empresa" on public.trip_history;
create policy "Actualizar viaje propio o de empresa" on public.trip_history
  for update using (
    auth.uid() = user_id
    or (public.is_fleet_admin() and company_name <> 'Independiente' and company_name = public.my_company_name())
  )
  with check (
    auth.uid() = user_id
    or (public.is_fleet_admin() and company_name <> 'Independiente' and company_name = public.my_company_name())
  );

drop policy if exists "Eliminar viaje propio o admin" on public.trip_history;
create policy "Eliminar viaje propio o admin" on public.trip_history
  for delete using (
    auth.uid() = user_id
    or (public.is_fleet_admin() and company_name <> 'Independiente' and company_name = public.my_company_name())
  );

-- Políticas de truck_profiles
drop policy if exists "Lectura pública truck_profiles" on public.truck_profiles;
drop policy if exists "Inserción truck_profiles" on public.truck_profiles;
drop policy if exists "Actualización truck_profiles" on public.truck_profiles;
drop policy if exists "Eliminación truck_profiles" on public.truck_profiles;
drop policy if exists "Ver unidades propias o flotilla" on public.truck_profiles;
drop policy if exists "Insertar unidad propia" on public.truck_profiles;
drop policy if exists "Actualizar unidad propia o flotilla" on public.truck_profiles;
drop policy if exists "Eliminar unidad propia o flotilla" on public.truck_profiles;

create policy "Ver unidades propias o flotilla" on public.truck_profiles
  for select using (
    user_id is null
    or auth.uid() = user_id
    or (company_name <> 'Independiente' and company_name = public.my_company_name())
  );

create policy "Insertar unidad propia" on public.truck_profiles
  for insert with check (auth.uid() is not null and (user_id is null or auth.uid() = user_id));

create policy "Actualizar unidad propia o flotilla" on public.truck_profiles
  for update using (
    user_id is null
    or auth.uid() = user_id
    or (public.is_fleet_admin() and company_name = public.my_company_name())
  );

create policy "Eliminar unidad propia o flotilla" on public.truck_profiles
  for delete using (
    auth.uid() = user_id
    or (public.is_fleet_admin() and company_name = public.my_company_name())
  );

-- Políticas de road_reports (comunitarios visibles para todos; creación/resolución para autenticados)
drop policy if exists "Lectura pública road_reports" on public.road_reports;
drop policy if exists "Inserción road_reports" on public.road_reports;
drop policy if exists "Eliminación road_reports" on public.road_reports;
drop policy if exists "Lectura comunitaria road_reports" on public.road_reports;
drop policy if exists "Inserción autenticada road_reports" on public.road_reports;
drop policy if exists "Resolución autenticada road_reports" on public.road_reports;

create policy "Lectura comunitaria road_reports" on public.road_reports
  for select using (true);

create policy "Inserción autenticada road_reports" on public.road_reports
  for insert with check (auth.uid() is not null);

create policy "Resolución autenticada road_reports" on public.road_reports
  for delete using (auth.uid() is not null);

-- Políticas de authorized_routes
drop policy if exists "Lectura pública authorized_routes" on public.authorized_routes;
drop policy if exists "Inserción authorized_routes" on public.authorized_routes;
drop policy if exists "Eliminación authorized_routes" on public.authorized_routes;
drop policy if exists "Ver rutas autorizadas de empresa" on public.authorized_routes;
drop policy if exists "Crear ruta autorizada" on public.authorized_routes;
drop policy if exists "Actualizar ruta autorizada" on public.authorized_routes;
drop policy if exists "Eliminar ruta autorizada" on public.authorized_routes;

create policy "Ver rutas autorizadas de empresa" on public.authorized_routes
  for select using (
    user_id is null
    or auth.uid() = user_id
    or (company_name <> 'Independiente' and company_name = public.my_company_name())
  );

create policy "Crear ruta autorizada" on public.authorized_routes
  for insert with check (auth.uid() is not null);

create policy "Actualizar ruta autorizada" on public.authorized_routes
  for update using (
    auth.uid() = user_id
    or (public.is_fleet_admin() and company_name <> 'Independiente' and company_name = public.my_company_name())
  );

create policy "Eliminar ruta autorizada" on public.authorized_routes
  for delete using (
    auth.uid() = user_id
    or (public.is_fleet_admin() and company_name <> 'Independiente' and company_name = public.my_company_name())
  );

-- Habilitar sincronización en tiempo real (Supabase Realtime) sin errores si ya existen
do $$
begin
  alter publication supabase_realtime add table public.truck_profiles;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.road_reports;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.authorized_routes;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.trip_history;
exception when duplicate_object then null;
end $$;

-- Recargar caché de esquema y permisos de PostgREST inmediatamente
notify pgrst, 'reload schema';

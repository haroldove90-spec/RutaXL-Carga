-- Esquema SQL completo para Supabase (RutaXL Carga)
-- Tablas: truck_profiles, road_reports y authorized_routes
-- Copia y pega este script en el SQL Editor de tu proyecto Supabase y presiona "Run".

-- 1. Perfiles de camión (creación, edición de medidas y unidad seleccionada)
create table if not exists public.truck_profiles (
  id text primary key,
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
  is_custom boolean not null default false,
  is_selected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Reportes en carretera enviados por operadores (Retén, Accidente, Cierre, Puente Bajo, etc.)
create table if not exists public.road_reports (
  id text primary key,
  type text not null check (type in ('reten', 'accidente', 'bloqueo', 'puente_bajo', 'calle_estrecha', 'paradero_seguro')),
  label text not null,
  comment text default '',
  lat double precision not null,
  lng double precision not null,
  reported_by text default 'Operador en cabina',
  created_at timestamptz not null default now()
);

-- 3. Rutas autorizadas asignadas por el dueño de la flotilla
create table if not exists public.authorized_routes (
  id text primary key,
  code text not null,
  title text not null,
  origin_id text not null,
  destination_id text not null,
  assigned_truck_id text not null,
  assigned_driver text not null,
  notes text default '',
  status text not null default 'Activa' check (status in ('Activa', 'Completada', 'En Revisión')),
  created_at timestamptz not null default now()
);

-- Índices para consultas rápidas por fecha
create index if not exists idx_truck_profiles_created_at on public.truck_profiles (created_at asc);
create index if not exists idx_road_reports_created_at on public.road_reports (created_at desc);
create index if not exists idx_authorized_routes_created_at on public.authorized_routes (created_at desc);

-- Row Level Security (ajusta las políticas al activar Supabase Auth en producción)
alter table public.truck_profiles enable row level security;
alter table public.road_reports enable row level security;
alter table public.authorized_routes enable row level security;

create policy "Lectura pública truck_profiles" on public.truck_profiles for select using (true);
create policy "Inserción truck_profiles" on public.truck_profiles for insert with check (true);
create policy "Actualización truck_profiles" on public.truck_profiles for update using (true);

create policy "Lectura pública road_reports" on public.road_reports for select using (true);
create policy "Inserción road_reports" on public.road_reports for insert with check (true);

create policy "Lectura pública authorized_routes" on public.authorized_routes for select using (true);
create policy "Inserción authorized_routes" on public.authorized_routes for insert with check (true);

-- Habilitar sincronización en tiempo real (Supabase Realtime)
alter publication supabase_realtime add table public.truck_profiles;
alter publication supabase_realtime add table public.road_reports;
alter publication supabase_realtime add table public.authorized_routes;

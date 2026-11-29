-- Esquema SQL listo para Supabase (Etapa 3: RutaXL Carga)
-- Ejecuta este archivo en el SQL Editor de tu proyecto Supabase para activar
-- persistencia en tiempo real para flotillas, reportes comunitarios y rutas autorizadas.

-- 1. Camiones registrados por cada empresa o usuario
create table if not exists public.fleet_trucks (
  id text primary key,
  company_name text not null default 'Flotilla Local',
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
  created_at timestamptz not null default now()
);

-- 2. Reportes comunitarios enviados por choferes en ruta
create table if not exists public.community_reports (
  id text primary key,
  type text not null check (type in ('puente_bajo', 'calle_estrecha', 'bloqueo', 'paradero_seguro', 'reten', 'accidente')),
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

-- Habilitar Row Level Security (ajusta las políticas al integrar Supabase Auth)
alter table public.fleet_trucks enable row level security;
alter table public.community_reports enable row level security;
alter table public.authorized_routes enable row level security;

create policy "Lectura pública demo flotilla" on public.fleet_trucks for select using (true);
create policy "Inserción demo flotilla" on public.fleet_trucks for insert with check (true);
create policy "Lectura pública reportes" on public.community_reports for select using (true);
create policy "Inserción reportes" on public.community_reports for insert with check (true);
create policy "Lectura pública rutas autorizadas" on public.authorized_routes for select using (true);
create policy "Inserción rutas autorizadas" on public.authorized_routes for insert with check (true);

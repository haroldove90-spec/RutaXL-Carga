import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  AuthorizedRoute,
  IncidentReport,
  IncidentType,
  predefinedTrucks,
  TruckProfile,
} from '../types';

export const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
export const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_URL.startsWith('http') &&
    SUPABASE_ANON_KEY.length > 10
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const STORAGE_KEYS = {
  trucks: 'rutaxl_truck_profiles_v2',
  selectedTruckId: 'rutaxl_selected_truck_id_v2',
  reports: 'rutaxl_road_reports_v2',
  routes: 'rutaxl_authorized_routes_v2',
};

export const SEED_ROAD_REPORTS: IncidentReport[] = [
  {
    id: 'rep-seed-1',
    type: 'puente_bajo',
    label: 'Puente Bajo',
    comment: 'Gálibo real 3.90m en carriles centrales Periférico Norte, usar lateral.',
    coords: { lat: 19.5582, lng: -99.2114 },
    timestamp: '08:40',
    reportedBy: 'Operador #142',
  },
  {
    id: 'rep-seed-2',
    type: 'paradero_seguro',
    label: 'Paradero Seguro',
    comment: 'Paradero iluminado con vigilancia 24h y espacio para doble remolque (km 78).',
    coords: { lat: 20.1415, lng: -99.6742 },
    timestamp: '09:15',
    reportedBy: 'Flotilla Bajío',
  },
  {
    id: 'rep-seed-3',
    type: 'calle_estrecha',
    label: 'Calle Estrecha',
    comment: 'Radio de giro muy cerrado en acceso poniente de Industrial Vallejo.',
    coords: { lat: 19.4961, lng: -99.1635 },
    timestamp: '10:05',
    reportedBy: 'Operador #089',
  },
];

export const SEED_AUTHORIZED_ROUTES: AuthorizedRoute[] = [
  {
    id: 'auth-route-1',
    code: 'RT-57D-01',
    title: 'Tepotzotlán → CEDIS Querétaro',
    originId: 'tepotzotlan',
    originName: 'Tepotzotlán (Caseta 57D)',
    originCoords: { lat: 19.7136, lng: -99.2225 },
    destinationId: 'cedis-queretaro',
    destinationName: 'CEDIS Querétaro (Autopista 57D)',
    destinationCoords: { lat: 20.5888, lng: -100.3899 },
    destinationRequiresUrbanCDMX: false,
    assignedTruckId: 'trailer-sencillo-53',
    assignedDriver: 'Carlos Hernández (Eco 204)',
    notes: 'Corredor federal ET autorizado. Caseta Tepotzotlán y Palmillas con IAVE.',
    status: 'Activa',
  },
  {
    id: 'auth-route-2',
    code: 'RT-150D-04',
    title: 'Tlalnepantla → Puebla FINSA (Arco Norte)',
    originId: 'tlalnepantla',
    originName: 'Tlalnepantla (Zona Industrial)',
    originCoords: { lat: 19.5409, lng: -99.1954 },
    destinationId: 'puebla-vw',
    destinationName: 'Corredor Industrial Puebla (FINSA)',
    destinationCoords: { lat: 19.1246, lng: -98.2581 },
    destinationRequiresUrbanCDMX: false,
    assignedTruckId: 'trailer-full-9',
    assignedDriver: 'Miguel Ángel Torres (Full 09)',
    notes: 'Obligatorio Arco Norte para evitar cruce CDMX. Descarga ventana 14:00-18:00.',
    status: 'Activa',
  },
  {
    id: 'auth-route-3',
    code: 'RT-TOL-07',
    title: 'Tlalnepantla → Parque Toluca 2000',
    originId: 'tlalnepantla',
    originName: 'Tlalnepantla (Zona Industrial)',
    originCoords: { lat: 19.5409, lng: -99.1954 },
    destinationId: 'toluca-2000',
    destinationName: 'Parque Industrial Toluca 2000',
    destinationCoords: { lat: 19.3492, lng: -99.5663 },
    destinationRequiresUrbanCDMX: false,
    assignedTruckId: 'torton-3',
    assignedDriver: 'Jorge Ramírez (Torton 12)',
    notes: 'Usar Chamapa-Lechería + Libramiento Bicentenario. Evitar libre La Marquesa.',
    status: 'Activa',
  },
];

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignorar errores de cuota en modo privado
  }
}

interface TruckProfileRow {
  id: string;
  company_name?: string | null;
  name: string;
  short_name: string;
  height: number;
  width: number;
  length: number;
  weight: number;
  axles: number;
  visual_type: TruckProfile['visualType'];
  sct_class: string;
  restricted_to_et_and_a: boolean;
  restriction_note?: string | null;
  is_hazmat?: boolean;
  is_custom?: boolean;
  is_selected?: boolean;
}

interface RoadReportRow {
  id: string;
  type: IncidentType;
  label: string;
  comment?: string | null;
  lat: number;
  lng: number;
  reported_by?: string | null;
  created_at: string;
}

function mapRowToTruckProfile(row: TruckProfileRow): TruckProfile {
  return {
    id: row.id,
    name: row.name,
    shortName: row.short_name,
    height: Number(row.height),
    width: Number(row.width),
    length: Number(row.length),
    weight: Number(row.weight),
    axles: Number(row.axles),
    visualType: row.visual_type || 'sencillo',
    sctClass: row.sct_class || 'T3-S2',
    restrictedToETAndA: Boolean(row.restricted_to_et_and_a),
    restrictionNote: row.restriction_note ?? undefined,
    companyName: row.company_name ?? undefined,
    hazmat: Boolean(row.is_hazmat),
    isCustom: Boolean(row.is_custom),
  };
}

function mapTruckProfileToRow(truck: TruckProfile, isSelected: boolean): TruckProfileRow {
  return {
    id: truck.id,
    company_name: truck.companyName || 'Mi Flotilla',
    name: truck.name,
    short_name: truck.shortName,
    height: truck.height,
    width: truck.width,
    length: truck.length,
    weight: truck.weight,
    axles: truck.axles,
    visual_type: truck.visualType,
    sct_class: truck.sctClass,
    restricted_to_et_and_a: Boolean(truck.restrictedToETAndA),
    restriction_note: truck.restrictionNote || null,
    is_hazmat: Boolean(truck.hazmat),
    is_custom: Boolean(truck.isCustom),
    is_selected: isSelected,
  };
}

function mapRowToRoadReport(row: RoadReportRow): IncidentReport {
  return {
    id: row.id,
    type: row.type,
    label: row.label,
    comment: row.comment || '',
    coords: { lat: Number(row.lat), lng: Number(row.lng) },
    timestamp: new Date(row.created_at).toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    reportedBy: row.reported_by || 'Operador en cabina',
  };
}

export async function fetchTruckProfiles(): Promise<{
  trucks: TruckProfile[];
  selectedTruck: TruckProfile;
}> {
  const localTrucks = readLocal<TruckProfile[]>(STORAGE_KEYS.trucks, predefinedTrucks);
  const localSelectedId = readLocal<string>(STORAGE_KEYS.selectedTruckId, predefinedTrucks[1].id);

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('truck_profiles')
        .select('*')
        .order('created_at', { ascending: true });

      if (!error && data && data.length > 0) {
        const rows = data as TruckProfileRow[];
        const remoteById = new Map<string, TruckProfile>();
        rows.forEach((r) => remoteById.set(r.id, mapRowToTruckProfile(r)));

        const mergedBase = predefinedTrucks.map((base) => remoteById.get(base.id) || base);
        const customRemote = rows
          .filter((r) => !predefinedTrucks.some((base) => base.id === r.id))
          .map(mapRowToTruckProfile);

        const merged = [...mergedBase, ...customRemote];
        const selectedRow = rows.find((r) => r.is_selected);
        const selected =
          (selectedRow && merged.find((t) => t.id === selectedRow.id)) ||
          merged.find((t) => t.id === localSelectedId) ||
          merged[1] ||
          merged[0];

        writeLocal(STORAGE_KEYS.trucks, merged);
        writeLocal(STORAGE_KEYS.selectedTruckId, selected.id);

        return { trucks: merged, selectedTruck: selected };
      }
    } catch {
      // Respaldo transparente a localStorage
    }
  }

  const selected =
    localTrucks.find((t) => t.id === localSelectedId) || localTrucks[1] || predefinedTrucks[1];
  return { trucks: localTrucks, selectedTruck: selected };
}

export async function upsertTruckProfile(
  truck: TruckProfile,
  markAsSelected = true
): Promise<TruckProfile> {
  const existing = readLocal<TruckProfile[]>(STORAGE_KEYS.trucks, predefinedTrucks);
  const existsIdx = existing.findIndex((t) => t.id === truck.id);
  const updatedList =
    existsIdx >= 0
      ? existing.map((t, idx) => (idx === existsIdx ? truck : t))
      : [...existing, truck];

  writeLocal(STORAGE_KEYS.trucks, updatedList);
  if (markAsSelected) {
    writeLocal(STORAGE_KEYS.selectedTruckId, truck.id);
  }

  if (supabase) {
    try {
      if (markAsSelected) {
        await supabase
          .from('truck_profiles')
          .update({ is_selected: false })
          .neq('id', truck.id);
      }

      await supabase
        .from('truck_profiles')
        .upsert(mapTruckProfileToRow(truck, markAsSelected), { onConflict: 'id' });
    } catch {
      // Mantiene copia local si falla la red
    }
  }

  return truck;
}

export async function deleteTruckProfile(truckId: string): Promise<void> {
  const existing = readLocal<TruckProfile[]>(STORAGE_KEYS.trucks, predefinedTrucks);
  const filtered = existing.filter((t) => t.id !== truckId);
  writeLocal(STORAGE_KEYS.trucks, filtered);

  if (supabase) {
    try {
      await supabase.from('truck_profiles').delete().eq('id', truckId);
    } catch {
      // Eliminado localmente
    }
  }
}

export async function fetchRoadReports(): Promise<IncidentReport[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('road_reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (!error && data) {
        const mapped = (data as RoadReportRow[]).map(mapRowToRoadReport);
        if (mapped.length > 0) {
          writeLocal(STORAGE_KEYS.reports, mapped);
          return mapped;
        }
      }
    } catch {
      // Respaldo local
    }
  }
  return readLocal<IncidentReport[]>(STORAGE_KEYS.reports, SEED_ROAD_REPORTS);
}

export async function insertRoadReport(report: IncidentReport): Promise<IncidentReport> {
  const existing = readLocal<IncidentReport[]>(STORAGE_KEYS.reports, SEED_ROAD_REPORTS);
  const updated = [report, ...existing.filter((r) => r.id !== report.id)];
  writeLocal(STORAGE_KEYS.reports, updated);

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('road_reports')
        .insert({
          id: report.id,
          type: report.type,
          label: report.label,
          comment: report.comment,
          lat: report.coords.lat,
          lng: report.coords.lng,
          reported_by: report.reportedBy || 'Operador en cabina',
          created_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (!error && data) {
        return mapRowToRoadReport(data as RoadReportRow);
      }
    } catch {
      // Guardado local ya exitoso
    }
  }

  return report;
}

/**
 * Marca un reporte comunitario como "Ya no está / Resuelto" eliminándolo de `road_reports`
 */
export async function resolveRoadReport(reportId: string): Promise<void> {
  const existing = readLocal<IncidentReport[]>(STORAGE_KEYS.reports, SEED_ROAD_REPORTS);
  const filtered = existing.filter((r) => r.id !== reportId);
  writeLocal(STORAGE_KEYS.reports, filtered);

  if (supabase) {
    try {
      await supabase.from('road_reports').delete().eq('id', reportId);
    } catch {
      // Resuelto localmente
    }
  }
}

export function subscribeToRoadReports(
  onNewReport: (report: IncidentReport) => void,
  onDeleteReport?: (reportId: string) => void
): () => void {
  if (!supabase) return () => {};

  const channel: RealtimeChannel = supabase
    .channel('road_reports_live')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'road_reports' },
      (payload) => {
        if (payload.new) {
          onNewReport(mapRowToRoadReport(payload.new as RoadReportRow));
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'road_reports' },
      (payload) => {
        const oldRow = payload.old as { id?: string } | undefined;
        if (oldRow?.id && onDeleteReport) {
          onDeleteReport(oldRow.id);
        }
      }
    )
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}

export async function fetchAuthorizedRoutes(): Promise<AuthorizedRoute[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('authorized_routes')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && data && data.length > 0) {
        return data.map((row) => ({
          id: row.id,
          code: row.code,
          title: row.title,
          originId: row.origin_id,
          originName: row.origin_name ?? undefined,
          originCoords:
            typeof row.origin_lat === 'number' && typeof row.origin_lng === 'number'
              ? { lat: row.origin_lat, lng: row.origin_lng }
              : undefined,
          destinationId: row.destination_id,
          destinationName: row.destination_name ?? undefined,
          destinationCoords:
            typeof row.destination_lat === 'number' && typeof row.destination_lng === 'number'
              ? { lat: row.destination_lat, lng: row.destination_lng }
              : undefined,
          destinationRequiresUrbanCDMX: Boolean(row.destination_urban_cdmx),
          assignedTruckId: row.assigned_truck_id,
          assignedDriver: row.assigned_driver,
          notes: row.notes || '',
          status: row.status,
        }));
      }
    } catch {
      // Respaldo local
    }
  }
  return readLocal<AuthorizedRoute[]>(STORAGE_KEYS.routes, SEED_AUTHORIZED_ROUTES);
}

export async function saveAuthorizedRoute(route: AuthorizedRoute): Promise<AuthorizedRoute> {
  const existing = readLocal<AuthorizedRoute[]>(STORAGE_KEYS.routes, SEED_AUTHORIZED_ROUTES);
  writeLocal(STORAGE_KEYS.routes, [route, ...existing]);

  if (supabase) {
    try {
      await supabase.from('authorized_routes').insert({
        id: route.id,
        code: route.code,
        title: route.title,
        origin_id: route.originId,
        origin_name: route.originName || null,
        origin_lat: route.originCoords?.lat ?? null,
        origin_lng: route.originCoords?.lng ?? null,
        destination_id: route.destinationId,
        destination_name: route.destinationName || null,
        destination_lat: route.destinationCoords?.lat ?? null,
        destination_lng: route.destinationCoords?.lng ?? null,
        destination_urban_cdmx: Boolean(route.destinationRequiresUrbanCDMX),
        assigned_truck_id: route.assignedTruckId,
        assigned_driver: route.assignedDriver,
        notes: route.notes,
        status: route.status,
      });
    } catch {
      // Guardado local ya exitoso
    }
  }

  return route;
}

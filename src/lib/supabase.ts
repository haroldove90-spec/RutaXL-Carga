import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  AuthorizedRoute,
  IncidentReport,
  predefinedTrucks,
  TruckProfile,
} from '../types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_URL.startsWith('http') &&
    SUPABASE_ANON_KEY.length > 10
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!)
  : null;

const STORAGE_KEYS = {
  trucks: 'rutaxl_fleet_trucks_v1',
  reports: 'rutaxl_community_reports_v1',
  routes: 'rutaxl_authorized_routes_v1',
};

// Datos iniciales comunitarios de demostración en el Valle de México y Bajío
export const SEED_COMMUNITY_REPORTS: IncidentReport[] = [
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

// Rutas autorizadas de demostración asignadas por el dueño de la flotilla
export const SEED_AUTHORIZED_ROUTES: AuthorizedRoute[] = [
  {
    id: 'auth-route-1',
    code: 'RT-57D-01',
    title: 'Tepotzotlán → CEDIS Querétaro',
    originId: 'tepotzotlan',
    destinationId: 'cedis-queretaro',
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
    destinationId: 'puebla-vw',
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
    destinationId: 'toluca-2000',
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
    // Ignorar cuota de almacenamiento en modo privado
  }
}

/**
 * Carga camiones registrados de la flotilla (Supabase si está configurado, respaldo localStorage)
 */
export async function fetchFleetTrucks(): Promise<TruckProfile[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('fleet_trucks')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && data && data.length > 0) {
        const mapped: TruckProfile[] = data.map((row) => ({
          id: row.id,
          name: row.name,
          shortName: row.short_name,
          height: Number(row.height),
          width: Number(row.width),
          length: Number(row.length),
          weight: Number(row.weight),
          axles: Number(row.axles),
          visualType: row.visual_type,
          sctClass: row.sct_class,
          restrictedToETAndA: Boolean(row.restricted_to_et_and_a),
          restrictionNote: row.restriction_note ?? undefined,
          companyName: row.company_name ?? undefined,
          isCustom: true,
        }));
        return [...predefinedTrucks, ...mapped];
      }
    } catch {
      // Respaldo transparente a almacenamiento local
    }
  }
  const savedCustom = readLocal<TruckProfile[]>(STORAGE_KEYS.trucks, []);
  return [...predefinedTrucks, ...savedCustom];
}

export async function saveCustomFleetTruck(truck: TruckProfile): Promise<TruckProfile> {
  const customTruck: TruckProfile = {
    ...truck,
    id: truck.id || `custom-${Date.now()}`,
    isCustom: true,
  };

  const existing = readLocal<TruckProfile[]>(STORAGE_KEYS.trucks, []);
  const updated = [customTruck, ...existing.filter((t) => t.id !== customTruck.id)];
  writeLocal(STORAGE_KEYS.trucks, updated);

  if (supabase) {
    try {
      await supabase.from('fleet_trucks').upsert({
        id: customTruck.id,
        company_name: customTruck.companyName || 'Mi Flotilla',
        name: customTruck.name,
        short_name: customTruck.shortName,
        height: customTruck.height,
        width: customTruck.width,
        length: customTruck.length,
        weight: customTruck.weight,
        axles: customTruck.axles,
        visual_type: customTruck.visualType,
        sct_class: customTruck.sctClass,
        restricted_to_et_and_a: Boolean(customTruck.restrictedToETAndA),
        restriction_note: customTruck.restrictionNote || null,
      });
    } catch {
      // Mantiene copia local si no hay red
    }
  }

  return customTruck;
}

/**
 * Carga reportes comunitarios de choferes en ruta
 */
export async function fetchCommunityReports(): Promise<IncidentReport[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('community_reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (!error && data && data.length > 0) {
        return data.map((row) => ({
          id: row.id,
          type: row.type,
          label: row.label,
          comment: row.comment || '',
          coords: { lat: Number(row.lat), lng: Number(row.lng) },
          timestamp: new Date(row.created_at).toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          reportedBy: row.reported_by || 'Operador',
        }));
      }
    } catch {
      // Respaldo local
    }
  }
  return readLocal<IncidentReport[]>(STORAGE_KEYS.reports, SEED_COMMUNITY_REPORTS);
}

export async function createCommunityReport(report: IncidentReport): Promise<IncidentReport> {
  const existing = readLocal<IncidentReport[]>(STORAGE_KEYS.reports, SEED_COMMUNITY_REPORTS);
  writeLocal(STORAGE_KEYS.reports, [report, ...existing]);

  if (supabase) {
    try {
      await supabase.from('community_reports').insert({
        id: report.id,
        type: report.type,
        label: report.label,
        comment: report.comment,
        lat: report.coords.lat,
        lng: report.coords.lng,
        reported_by: report.reportedBy || 'Operador en cabina',
      });
    } catch {
      // Guardado local ya exitoso
    }
  }

  return report;
}

/**
 * Carga y guarda rutas autorizadas asignadas por el dueño de la flotilla
 */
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
          destinationId: row.destination_id,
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
        destination_id: route.destinationId,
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

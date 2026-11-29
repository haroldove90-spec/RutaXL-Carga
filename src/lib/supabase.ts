import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  AuthorizedRoute,
  IncidentReport,
  IncidentType,
  predefinedTrucks,
  PreTripChecklist,
  TripRecord,
  TripStatus,
  TruckProfile,
  UserProfile,
  UserRole,
} from '../types';

function stripQuotesAndTrim(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function normalizeSupabaseUrl(raw: string | undefined): string {
  const cleaned = stripQuotesAndTrim(raw);
  if (!cleaned) return '';

  // Si el usuario pegó la URL del dashboard (https://supabase.com/dashboard/project/<ref>/...)
  const dashboardMatch = cleaned.match(
    /^https?:\/\/(?:app\.)?supabase\.com\/(?:dashboard\/)?project\/([a-z0-9-]+)/i
  );
  if (dashboardMatch?.[1]) {
    return `https://${dashboardMatch[1]}.supabase.co`;
  }

  try {
    const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    const parsed = new URL(withProtocol);
    // Eliminar rutas accidentales como /rest/v1, /auth/v1, /storage/v1 o slash final
    return parsed.origin;
  } catch {
    return cleaned.replace(/\/+$/, '');
  }
}

export const SUPABASE_URL = normalizeSupabaseUrl(
  import.meta.env.VITE_SUPABASE_URL as string | undefined
);
export const SUPABASE_ANON_KEY = stripQuotesAndTrim(
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
);

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_URL.startsWith('http') &&
    SUPABASE_ANON_KEY.length > 10
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

function formatSupabaseAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid path specified in request url')) {
    return 'La variable VITE_SUPABASE_URL tiene una ruta inválida. Debe ser exactamente https://TU-PROYECTO.supabase.co (sin /rest/v1 ni rutas extra).';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos.';
  }
  if (lower.includes('user already registered')) {
    return 'Ya existe una cuenta registrada con este correo. Intenta iniciar sesión.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Tu correo aún no ha sido confirmado. Revisa tu bandeja de entrada o desactiva "Confirm email" en Supabase Auth.';
  }
  if (lower.includes('rate limit')) {
    return 'Demasiados intentos en poco tiempo. Espera un minuto antes de intentar de nuevo.';
  }
  if (lower.includes('database error saving new user')) {
    return 'Error al guardar el perfil en la base de datos. Ejecuta el SQL actualizado en el SQL Editor de Supabase.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'No se pudo conectar con Supabase. Verifica tu conexión y que VITE_SUPABASE_URL sea válida.';
  }
  return message;
}

const STORAGE_KEYS = {
  trucks: 'rutaxl_truck_profiles_v3',
  selectedTruckId: 'rutaxl_selected_truck_id_v3',
  reports: 'rutaxl_road_reports_v2',
  routes: 'rutaxl_authorized_routes_v3',
  trips: 'rutaxl_trip_history_v1',
  activeTripSession: 'ruta_pesada_active_trip_v1',
  localAccounts: 'rutaxl_local_accounts_v1',
  localSessionUserId: 'rutaxl_local_session_uid_v1',
};

const PREDEFINED_TRUCK_IDS = new Set(predefinedTrucks.map((t) => t.id));

function toScopedTruckDbId(truckId: string, userId?: string): string {
  if (!userId || !PREDEFINED_TRUCK_IDS.has(truckId)) return truckId;
  return `${userId}:${truckId}`;
}

function fromScopedTruckDbId(dbId: string): string {
  const colonIdx = dbId.indexOf(':');
  if (colonIdx > 0) {
    const baseCandidate = dbId.slice(colonIdx + 1);
    if (PREDEFINED_TRUCK_IDS.has(baseCandidate)) {
      return baseCandidate;
    }
  }
  return dbId;
}

export interface PersistedActiveTrip {
  trip: TripRecord;
}

export function saveActiveTripSession(trip: TripRecord | null): void {
  if (!trip) {
    try {
      localStorage.removeItem(STORAGE_KEYS.activeTripSession);
    } catch {
      // ignorar
    }
    return;
  }
  writeLocal<PersistedActiveTrip>(STORAGE_KEYS.activeTripSession, { trip });
}

export function readActiveTripSession(): TripRecord | null {
  const stored = readLocal<PersistedActiveTrip | null>(STORAGE_KEYS.activeTripSession, null);
  return stored?.trip ?? null;
}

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

// Hash criptográfico salted SHA-256 para respaldo local cuando Supabase no está configurado
async function hashPasswordWithSalt(password: string, saltHex: string): Promise<string> {
  const data = new TextEncoder().encode(`${saltHex}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface LocalStoredAccount {
  profile: UserProfile;
  salt: string;
  passwordHash: string;
}

interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  company_name: string;
  economic_number: string;
  license_type: string;
  default_truck_id?: string | null;
  created_at?: string;
}

function mapRowToUserProfile(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role === 'admin_flotilla' ? 'admin_flotilla' : 'operador',
    companyName: row.company_name || 'Independiente',
    economicNumber: row.economic_number || '',
    licenseType: row.license_type || 'Federal Tipo B',
    defaultTruckId: row.default_truck_id ?? undefined,
    createdAt: row.created_at,
  };
}

export interface SignUpInput {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
  companyName: string;
  economicNumber: string;
  licenseType: string;
}

export interface AuthActionResult {
  user?: UserProfile;
  error?: string;
  needsEmailConfirmation?: boolean;
}

const warnedPermissionTables = new Set<string>();

function isPermissionDeniedError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === '42501' || /permission denied/i.test(err.message || '');
}

function logSupabaseWriteIssue(table: string, action: string, err: { code?: string; message?: string }): void {
  if (isPermissionDeniedError(err)) {
    if (!warnedPermissionTables.has(table)) {
      warnedPermissionTables.add(table);
      console.warn(
        `[Ruta Pesada · Supabase] Permisos SQL faltantes en public.${table} (${action}). Ejecuta supabase/schema.sql en el SQL Editor de Supabase.`
      );
    }
    return;
  }
  console.warn(`[Ruta Pesada · Supabase] Error en ${table} (${action}):`, err.message);
}

async function hasActiveSupabaseSession(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session?.access_token);
  } catch {
    return false;
  }
}

async function loadSupabaseProfile(
  userId: string,
  fallbackEmail: string,
  meta?: Record<string, unknown>
): Promise<UserProfile> {
  const fallbackRow: ProfileRow = {
    id: userId,
    email: fallbackEmail,
    full_name: String(meta?.full_name || fallbackEmail.split('@')[0] || 'Operador'),
    role: meta?.role === 'admin_flotilla' ? 'admin_flotilla' : 'operador',
    company_name: String(meta?.company_name || 'Independiente'),
    economic_number: String(meta?.economic_number || ''),
    license_type: String(meta?.license_type || 'Federal Tipo B'),
  };

  if (supabase) {
    // Asegurar que exista un JWT autenticado activo antes de consultar/escribir en public.profiles
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session?.access_token) {
      return mapRowToUserProfile(fallbackRow);
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      return mapRowToUserProfile(data as ProfileRow);
    }

    // Si falta el GRANT a authenticated (42501), no reintentar upsert/insert en cascada
    if (error && isPermissionDeniedError(error)) {
      logSupabaseWriteIssue('profiles', 'select', error);
      return mapRowToUserProfile(fallbackRow);
    }

    // Si el trigger aún no creó la fila, crearla directamente una sola vez
    const { error: upsertError } = await supabase
      .from('profiles')
      .upsert(fallbackRow, { onConflict: 'id' });
    if (upsertError) {
      logSupabaseWriteIssue('profiles', 'upsert', upsertError);
    }
    return mapRowToUserProfile(fallbackRow);
  }

  return mapRowToUserProfile(fallbackRow);
}

export async function getCurrentUserProfile(): Promise<UserProfile | null> {
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const sessionUser = data.session?.user;
      if (sessionUser) {
        return await loadSupabaseProfile(
          sessionUser.id,
          sessionUser.email || '',
          sessionUser.user_metadata
        );
      }
      return null;
    } catch {
      return null;
    }
  }

  // Respaldo local (modo sin Supabase)
  const activeUid = readLocal<string | null>(STORAGE_KEYS.localSessionUserId, null);
  if (!activeUid) return null;
  const accounts = readLocal<LocalStoredAccount[]>(STORAGE_KEYS.localAccounts, []);
  return accounts.find((a) => a.profile.id === activeUid)?.profile || null;
}

export function onAuthSessionChange(
  callback: (user: UserProfile | null, event?: string) => void
): () => void {
  if (!supabase) return () => {};
  let active = true;
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (!session?.user) {
      callback(null, event);
      return;
    }
    const { id, email, user_metadata } = session.user;
    // Diferir la consulta PostgREST fuera del lock interno de Auth para garantizar rol authenticated
    setTimeout(() => {
      if (!active) return;
      void loadSupabaseProfile(id, email || '', user_metadata).then((profile) => {
        if (active) callback(profile, event);
      });
    }, 0);
  });

  return () => {
    active = false;
    data.subscription.unsubscribe();
  };
}

export async function requestPasswordReset(emailRaw: string): Promise<{ error?: string }> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return { error: 'Ingresa un correo electrónico válido.' };
  }
  if (!supabase) {
    return {
      error:
        'La recuperación por correo requiere conectar Supabase. En modo local puedes crear una nueva cuenta.',
    };
  }
  try {
    const redirectTo =
      typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      return { error: formatSupabaseAuthError(error.message) };
    }
    return {};
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'No se pudo enviar el correo de recuperación.';
    return { error: formatSupabaseAuthError(msg) };
  }
}

export async function resendConfirmationEmail(emailRaw: string): Promise<{ error?: string }> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return { error: 'Ingresa tu correo electrónico primero.' };
  }
  if (!supabase) {
    return { error: 'Supabase no está configurado en este entorno.' };
  }
  try {
    const emailRedirectTo =
      typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo },
    });
    if (error) {
      return { error: formatSupabaseAuthError(error.message) };
    }
    return {};
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'No se pudo reenviar el correo de confirmación.';
    return { error: formatSupabaseAuthError(msg) };
  }
}

export async function updateUserPassword(newPassword: string): Promise<{ error?: string }> {
  if (newPassword.length < 6) {
    return { error: 'La nueva contraseña debe tener al menos 6 caracteres.' };
  }
  if (!supabase) {
    return { error: 'Supabase no está configurado.' };
  }
  try {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return { error: formatSupabaseAuthError(error.message) };
    }
    return {};
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.';
    return { error: formatSupabaseAuthError(msg) };
  }
}

export async function fetchCompanyDrivers(user: UserProfile | null): Promise<UserProfile[]> {
  if (!user || user.isGuest || user.companyName === 'Independiente') return [];
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('company_name', user.companyName)
        .order('full_name', { ascending: true });
      if (!error && data) {
        return (data as ProfileRow[]).map(mapRowToUserProfile);
      }
    } catch {
      // respaldo silencioso
    }
  }
  const accounts = readLocal<LocalStoredAccount[]>(STORAGE_KEYS.localAccounts, []);
  return accounts
    .map((a) => a.profile)
    .filter((p) => p.companyName === user.companyName);
}

export async function signUpUser(input: SignUpInput): Promise<AuthActionResult> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim().slice(0, 80);
  const companyName = (input.companyName.trim() || 'Independiente').slice(0, 80);
  const economicNumber = input.economicNumber.trim().slice(0, 30);
  const licenseType = input.licenseType.trim().slice(0, 50) || 'Federal Tipo B';

  if (!email || !email.includes('@')) {
    return { error: 'Ingresa un correo electrónico válido.' };
  }
  if (input.password.length < 6) {
    return { error: 'La contraseña debe tener al menos 6 caracteres.' };
  }
  if (!fullName) {
    return { error: 'Ingresa tu nombre completo.' };
  }

  if (supabase) {
    try {
      const emailRedirectTo =
        typeof window !== 'undefined' ? window.location.origin : undefined;
      const { data, error } = await supabase.auth.signUp({
        email,
        password: input.password,
        options: {
          emailRedirectTo,
          data: {
            full_name: fullName,
            role: input.role,
            company_name: companyName,
            economic_number: economicNumber,
            license_type: licenseType,
          },
        },
      });

      if (error) {
        return { error: formatSupabaseAuthError(error.message) };
      }

      // Cuando Confirm Email está activo y el correo ya existe en auth.users, Supabase devuelve identities: []
      if (
        data.user &&
        !data.session &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        return {
          error:
            'Este correo ya está registrado en Supabase. Confirma el correo enviado anteriormente o inicia sesión directamente.',
        };
      }

      if (data.user && !data.session) {
        return { needsEmailConfirmation: true };
      }

      if (data.user) {
        const profile = await loadSupabaseProfile(data.user.id, email, {
          full_name: fullName,
          role: input.role,
          company_name: companyName,
          economic_number: economicNumber,
          license_type: licenseType,
        });
        return { user: profile };
      }

      return { error: 'No se pudo completar el registro.' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al conectar con Supabase.';
      return { error: formatSupabaseAuthError(msg) };
    }
  }

  console.warn(
    '[Ruta Pesada] VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY no están configuradas en este despliegue; la cuenta se guardó solo localmente.'
  );
  // Respaldo local seguro (salted SHA-256, sin contraseñas en texto plano)
  const accounts = readLocal<LocalStoredAccount[]>(STORAGE_KEYS.localAccounts, []);
  if (accounts.some((a) => a.profile.email === email)) {
    return { error: 'Ya existe una cuenta registrada con este correo.' };
  }

  const salt = generateSaltHex();
  const passwordHash = await hashPasswordWithSalt(input.password, salt);
  const newProfile: UserProfile = {
    id: `local-user-${Date.now()}`,
    email,
    fullName,
    role: input.role,
    companyName,
    economicNumber,
    licenseType,
    createdAt: new Date().toISOString(),
  };

  writeLocal(STORAGE_KEYS.localAccounts, [
    ...accounts,
    { profile: newProfile, salt, passwordHash },
  ]);
  writeLocal(STORAGE_KEYS.localSessionUserId, newProfile.id);

  return { user: newProfile };
}

export async function signInUser(emailRaw: string, password: string): Promise<AuthActionResult> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !password) {
    return { error: 'Ingresa tu correo y contraseña.' };
  }

  if (supabase) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return { error: formatSupabaseAuthError(error.message) };
      }

      if (data.user) {
        const profile = await loadSupabaseProfile(
          data.user.id,
          data.user.email || email,
          data.user.user_metadata
        );
        return { user: profile };
      }
      return { error: 'No se pudo iniciar sesión.' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al conectar con Supabase.';
      return { error: formatSupabaseAuthError(msg) };
    }
  }

  // Respaldo local
  const accounts = readLocal<LocalStoredAccount[]>(STORAGE_KEYS.localAccounts, []);
  const found = accounts.find((a) => a.profile.email === email);
  if (!found) {
    return { error: 'No existe una cuenta registrada con este correo.' };
  }
  const candidateHash = await hashPasswordWithSalt(password, found.salt);
  if (candidateHash !== found.passwordHash) {
    return { error: 'Correo o contraseña incorrectos.' };
  }

  writeLocal(STORAGE_KEYS.localSessionUserId, found.profile.id);
  return { user: found.profile };
}

export async function signOutUser(): Promise<void> {
  if (supabase) {
    await supabase.auth.signOut();
  }
  writeLocal<string | null>(STORAGE_KEYS.localSessionUserId, null);
}

export async function updateUserProfile(
  updates: Partial<UserProfile> & { id: string }
): Promise<UserProfile | null> {
  if (supabase && !updates.isGuest) {
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (updates.fullName !== undefined) patch.full_name = updates.fullName.trim().slice(0, 80);
    if (updates.companyName !== undefined) patch.company_name = updates.companyName.trim().slice(0, 80) || 'Independiente';
    if (updates.economicNumber !== undefined) patch.economic_number = updates.economicNumber.trim().slice(0, 30);
    if (updates.licenseType !== undefined) patch.license_type = updates.licenseType.trim().slice(0, 50);
    if (updates.defaultTruckId !== undefined) patch.default_truck_id = updates.defaultTruckId;

    const { data, error } = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', updates.id)
      .select()
      .maybeSingle();

    if (error) {
      logSupabaseWriteIssue('profiles', 'update', error);
      return null;
    }
    if (data) {
      return mapRowToUserProfile(data as ProfileRow);
    }
    return null;
  }

  // Respaldo local
  const accounts = readLocal<LocalStoredAccount[]>(STORAGE_KEYS.localAccounts, []);
  let updatedProfile: UserProfile | null = null;
  const nextAccounts = accounts.map((acc) => {
    if (acc.profile.id !== updates.id) return acc;
    updatedProfile = { ...acc.profile, ...updates };
    return { ...acc, profile: updatedProfile };
  });
  if (updatedProfile) {
    writeLocal(STORAGE_KEYS.localAccounts, nextAccounts);
  }
  return updatedProfile;
}

// ============================================================================
// PERFILES DE CAMIÓN (`truck_profiles`)
// ============================================================================

interface TruckProfileRow {
  id: string;
  user_id?: string | null;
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

function mapRowToTruckProfile(row: TruckProfileRow): TruckProfile {
  return {
    id: fromScopedTruckDbId(row.id),
    userId: row.user_id ?? undefined,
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

function mapTruckProfileToRow(
  truck: TruckProfile,
  isSelected: boolean,
  user?: UserProfile | null
): TruckProfileRow {
  const userId = user && !user.isGuest ? user.id : undefined;
  return {
    id: toScopedTruckDbId(truck.id, userId),
    user_id: userId ?? null,
    company_name: user?.companyName || truck.companyName || 'Mi Flotilla',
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

export async function fetchTruckProfiles(user?: UserProfile | null): Promise<{
  trucks: TruckProfile[];
  selectedTruck: TruckProfile;
}> {
  const localTrucks = readLocal<TruckProfile[]>(STORAGE_KEYS.trucks, predefinedTrucks);
  const localSelectedId =
    user?.defaultTruckId || readLocal<string>(STORAGE_KEYS.selectedTruckId, predefinedTrucks[1].id);

  if (supabase && user && !user.isGuest) {
    try {
      const { data, error } = await supabase
        .from('truck_profiles')
        .select('*')
        .order('created_at', { ascending: true });

      if (!error && data && data.length > 0) {
        const rows = data as TruckProfileRow[];
        const remoteById = new Map<string, TruckProfile>();

        // Priorizar filas propias del usuario sobre filas globales/empresa en perfiles predefinidos
        rows.forEach((r) => {
          const mapped = mapRowToTruckProfile(r);
          const existing = remoteById.get(mapped.id);
          if (!existing || r.user_id === user.id) {
            remoteById.set(mapped.id, mapped);
          }
        });

        const mergedBase = predefinedTrucks.map((base) => remoteById.get(base.id) || base);
        const customRemote = rows
          .filter((r) => !PREDEFINED_TRUCK_IDS.has(fromScopedTruckDbId(r.id)))
          .map(mapRowToTruckProfile);

        const merged = [...mergedBase, ...customRemote];
        const selectedRow = rows.find((r) => r.is_selected && r.user_id === user.id);
        const selectedRowLogicalId = selectedRow ? fromScopedTruckDbId(selectedRow.id) : undefined;
        const selected =
          (user.defaultTruckId && merged.find((t) => t.id === user.defaultTruckId)) ||
          (selectedRowLogicalId && merged.find((t) => t.id === selectedRowLogicalId)) ||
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
  markAsSelected = true,
  user?: UserProfile | null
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

  if (supabase && user && !user.isGuest) {
    try {
      const { error: truckErr } = await supabase
        .from('truck_profiles')
        .upsert(mapTruckProfileToRow(truck, markAsSelected, user), { onConflict: 'id' });
      if (truckErr) {
        logSupabaseWriteIssue('truck_profiles', 'upsert', truckErr);
      }

      if (markAsSelected) {
        const { error: profErr } = await supabase
          .from('profiles')
          .update({ default_truck_id: truck.id, updated_at: new Date().toISOString() })
          .eq('id', user.id);
        if (profErr) {
          logSupabaseWriteIssue('profiles', 'update', profErr);
        }
      }
    } catch {
      // Mantiene copia local si falla la red
    }
  } else if (user && !user.isGuest && markAsSelected) {
    void updateUserProfile({ id: user.id, defaultTruckId: truck.id });
  }

  return truck;
}

export async function deleteTruckProfile(truckId: string, user?: UserProfile | null): Promise<void> {
  const existing = readLocal<TruckProfile[]>(STORAGE_KEYS.trucks, predefinedTrucks);
  const filtered = existing.filter((t) => t.id !== truckId);
  writeLocal(STORAGE_KEYS.trucks, filtered);

  if (supabase && user && !user.isGuest && (await hasActiveSupabaseSession())) {
    try {
      const dbId = toScopedTruckDbId(truckId, user.id);
      const { error } = await supabase.from('truck_profiles').delete().eq('id', dbId);
      if (error) logSupabaseWriteIssue('truck_profiles', 'delete', error);
    } catch {
      // Eliminado localmente
    }
  }
}

// ============================================================================
// REPORTES COMUNITARIOS EN CARRETERA (`road_reports`)
// ============================================================================

interface RoadReportRow {
  id: string;
  user_id?: string | null;
  type: IncidentType;
  label: string;
  comment?: string | null;
  lat: number;
  lng: number;
  reported_by?: string | null;
  created_at: string;
}

function mapRowToRoadReport(row: RoadReportRow): IncidentReport {
  return {
    id: row.id,
    userId: row.user_id ?? undefined,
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
        writeLocal(STORAGE_KEYS.reports, mapped);
        return mapped;
      }
    } catch {
      // Respaldo local
    }
  }
  return readLocal<IncidentReport[]>(STORAGE_KEYS.reports, SEED_ROAD_REPORTS);
}

export async function insertRoadReport(
  report: IncidentReport,
  user?: UserProfile | null
): Promise<IncidentReport> {
  const existing = readLocal<IncidentReport[]>(STORAGE_KEYS.reports, SEED_ROAD_REPORTS);
  const updated = [report, ...existing.filter((r) => r.id !== report.id)];
  writeLocal(STORAGE_KEYS.reports, updated);

  if (supabase && user && !user.isGuest) {
    try {
      const { data, error } = await supabase
        .from('road_reports')
        .insert({
          id: report.id,
          user_id: user.id,
          type: report.type,
          label: report.label,
          comment: report.comment.slice(0, 280),
          lat: report.coords.lat,
          lng: report.coords.lng,
          reported_by: report.reportedBy || user.fullName || 'Operador en cabina',
          created_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (error) {
        logSupabaseWriteIssue('road_reports', 'insert', error);
      } else if (data) {
        return mapRowToRoadReport(data as RoadReportRow);
      }
    } catch {
      // Guardado local ya exitoso
    }
  }

  return report;
}

export async function resolveRoadReport(reportId: string): Promise<void> {
  const existing = readLocal<IncidentReport[]>(STORAGE_KEYS.reports, SEED_ROAD_REPORTS);
  const filtered = existing.filter((r) => r.id !== reportId);
  writeLocal(STORAGE_KEYS.reports, filtered);

  if (supabase && (await hasActiveSupabaseSession())) {
    try {
      const { error } = await supabase.from('road_reports').delete().eq('id', reportId);
      if (error) logSupabaseWriteIssue('road_reports', 'delete', error);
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

// ============================================================================
// RUTAS AUTORIZADAS (`authorized_routes`)
// ============================================================================

interface AuthorizedRouteRow {
  id: string;
  user_id?: string | null;
  company_name?: string | null;
  code: string;
  title: string;
  origin_id: string;
  origin_name?: string | null;
  origin_lat?: number | null;
  origin_lng?: number | null;
  destination_id: string;
  destination_name?: string | null;
  destination_lat?: number | null;
  destination_lng?: number | null;
  destination_urban_cdmx?: boolean;
  assigned_truck_id: string;
  assigned_driver: string;
  notes?: string | null;
  status: AuthorizedRoute['status'];
}

function mapRowToAuthorizedRoute(row: AuthorizedRouteRow): AuthorizedRoute {
  return {
    id: row.id,
    userId: row.user_id ?? undefined,
    companyName: row.company_name ?? undefined,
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
  };
}

export async function fetchAuthorizedRoutes(): Promise<AuthorizedRoute[]> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('authorized_routes')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && data) {
        const mapped = (data as AuthorizedRouteRow[]).map(mapRowToAuthorizedRoute);
        writeLocal(STORAGE_KEYS.routes, mapped);
        return mapped;
      }
    } catch {
      // Respaldo local
    }
  }
  return readLocal<AuthorizedRoute[]>(STORAGE_KEYS.routes, SEED_AUTHORIZED_ROUTES);
}

export async function saveAuthorizedRoute(
  route: AuthorizedRoute,
  user?: UserProfile | null
): Promise<AuthorizedRoute> {
  const existing = readLocal<AuthorizedRoute[]>(STORAGE_KEYS.routes, SEED_AUTHORIZED_ROUTES);
  writeLocal(STORAGE_KEYS.routes, [route, ...existing]);

  if (supabase && user && !user.isGuest) {
    try {
      const { error } = await supabase.from('authorized_routes').insert({
        id: route.id,
        user_id: user.id,
        company_name: user.companyName || 'Independiente',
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
      if (error) {
        logSupabaseWriteIssue('authorized_routes', 'insert', error);
      }
    } catch {
      // Guardado local ya exitoso
    }
  }

  return route;
}

export async function updateAuthorizedRouteStatus(
  routeId: string,
  status: AuthorizedRoute['status']
): Promise<void> {
  const existing = readLocal<AuthorizedRoute[]>(STORAGE_KEYS.routes, SEED_AUTHORIZED_ROUTES);
  writeLocal(
    STORAGE_KEYS.routes,
    existing.map((r) => (r.id === routeId ? { ...r, status } : r))
  );

  if (supabase && (await hasActiveSupabaseSession())) {
    try {
      const { error } = await supabase
        .from('authorized_routes')
        .update({ status })
        .eq('id', routeId);
      if (error) logSupabaseWriteIssue('authorized_routes', 'update', error);
    } catch {
      // Actualizado localmente
    }
  }
}

export async function deleteAuthorizedRoute(routeId: string): Promise<void> {
  const existing = readLocal<AuthorizedRoute[]>(STORAGE_KEYS.routes, SEED_AUTHORIZED_ROUTES);
  writeLocal(
    STORAGE_KEYS.routes,
    existing.filter((r) => r.id !== routeId)
  );

  if (supabase && (await hasActiveSupabaseSession())) {
    try {
      const { error } = await supabase.from('authorized_routes').delete().eq('id', routeId);
      if (error) logSupabaseWriteIssue('authorized_routes', 'delete', error);
    } catch {
      // Eliminado localmente
    }
  }
}

export function subscribeToAuthorizedRoutes(
  onUpsert: (route: AuthorizedRoute) => void,
  onDelete?: (routeId: string) => void
): () => void {
  if (!supabase) return () => {};

  const channel: RealtimeChannel = supabase
    .channel('authorized_routes_live')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'authorized_routes' },
      (payload) => {
        if (payload.new) {
          onUpsert(mapRowToAuthorizedRoute(payload.new as AuthorizedRouteRow));
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'authorized_routes' },
      (payload) => {
        if (payload.new) {
          onUpsert(mapRowToAuthorizedRoute(payload.new as AuthorizedRouteRow));
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'authorized_routes' },
      (payload) => {
        const oldRow = payload.old as { id?: string } | undefined;
        if (oldRow?.id && onDelete) {
          onDelete(oldRow.id);
        }
      }
    )
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}

// ============================================================================
// HISTORIAL DE VIAJES / BITÁCORA (`trip_history`)
// ============================================================================

interface TripHistoryRow {
  id: string;
  user_id?: string | null;
  driver_name: string;
  company_name: string;
  economic_number?: string | null;
  origin_id: string;
  origin_name: string;
  origin_lat: number;
  origin_lng: number;
  destination_id: string;
  destination_name: string;
  destination_lat: number;
  destination_lng: number;
  destination_urban_cdmx?: boolean;
  truck_id: string;
  truck_name: string;
  truck_height: number;
  truck_weight: number;
  truck_axles: number;
  is_hazmat?: boolean;
  avoid_tolls?: boolean;
  planned_distance_km: number;
  actual_distance_km: number;
  planned_duration_minutes: number;
  actual_duration_minutes: number;
  estimated_tolls_mxn: number;
  actual_tolls_mxn: number;
  diesel_cost_mxn: number;
  other_expenses_mxn: number;
  status: TripStatus;
  notes?: string | null;
  checklist_completed?: boolean;
  checklist_json?: PreTripChecklist | null;
  started_at: string;
  finished_at?: string | null;
}

function mapRowToTripRecord(row: TripHistoryRow): TripRecord {
  return {
    id: row.id,
    userId: row.user_id || 'local',
    driverName: row.driver_name,
    companyName: row.company_name || 'Independiente',
    economicNumber: row.economic_number ?? undefined,
    originId: row.origin_id,
    originName: row.origin_name,
    originCoords: { lat: Number(row.origin_lat), lng: Number(row.origin_lng) },
    destinationId: row.destination_id,
    destinationName: row.destination_name,
    destinationCoords: { lat: Number(row.destination_lat), lng: Number(row.destination_lng) },
    destinationRequiresUrbanCDMX: Boolean(row.destination_urban_cdmx),
    truckId: row.truck_id,
    truckName: row.truck_name,
    truckHeight: Number(row.truck_height),
    truckWeight: Number(row.truck_weight),
    truckAxles: Number(row.truck_axles),
    isHazmat: Boolean(row.is_hazmat),
    avoidTolls: Boolean(row.avoid_tolls),
    plannedDistanceKm: Number(row.planned_distance_km),
    actualDistanceKm: Number(row.actual_distance_km),
    plannedDurationMinutes: Number(row.planned_duration_minutes),
    actualDurationMinutes: Number(row.actual_duration_minutes),
    estimatedTollsMXN: Number(row.estimated_tolls_mxn),
    actualTollsMXN: Number(row.actual_tolls_mxn),
    dieselCostMXN: Number(row.diesel_cost_mxn),
    otherExpensesMXN: Number(row.other_expenses_mxn),
    status: row.status,
    notes: row.notes || '',
    checklistCompleted: Boolean(row.checklist_completed),
    checklist: row.checklist_json ?? undefined,
    startedAt: row.started_at,
    finishedAt: row.finished_at ?? undefined,
  };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapTripRecordToRow(trip: TripRecord, user?: UserProfile | null): TripHistoryRow {
  const preservedOwnerId = UUID_PATTERN.test(trip.userId)
    ? trip.userId
    : user && !user.isGuest
      ? user.id
      : null;

  return {
    id: trip.id,
    user_id: preservedOwnerId,
    driver_name: trip.driverName,
    company_name: trip.companyName || 'Independiente',
    economic_number: trip.economicNumber || '',
    origin_id: trip.originId,
    origin_name: trip.originName,
    origin_lat: trip.originCoords.lat,
    origin_lng: trip.originCoords.lng,
    destination_id: trip.destinationId,
    destination_name: trip.destinationName,
    destination_lat: trip.destinationCoords.lat,
    destination_lng: trip.destinationCoords.lng,
    destination_urban_cdmx: trip.destinationRequiresUrbanCDMX,
    truck_id: trip.truckId,
    truck_name: trip.truckName,
    truck_height: trip.truckHeight,
    truck_weight: trip.truckWeight,
    truck_axles: trip.truckAxles,
    is_hazmat: trip.isHazmat,
    avoid_tolls: trip.avoidTolls,
    planned_distance_km: trip.plannedDistanceKm,
    actual_distance_km: trip.actualDistanceKm,
    planned_duration_minutes: trip.plannedDurationMinutes,
    actual_duration_minutes: trip.actualDurationMinutes,
    estimated_tolls_mxn: trip.estimatedTollsMXN,
    actual_tolls_mxn: trip.actualTollsMXN,
    diesel_cost_mxn: trip.dieselCostMXN,
    other_expenses_mxn: trip.otherExpensesMXN,
    status: trip.status,
    notes: trip.notes.slice(0, 400),
    checklist_completed: trip.checklistCompleted,
    checklist_json: trip.checklist ?? null,
    started_at: trip.startedAt,
    finished_at: trip.finishedAt ?? null,
  };
}

export async function fetchTripHistory(user: UserProfile | null): Promise<TripRecord[]> {
  if (supabase && user && !user.isGuest) {
    try {
      const { data, error } = await supabase
        .from('trip_history')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(100);

      if (!error && data) {
        const mapped = (data as TripHistoryRow[]).map(mapRowToTripRecord);
        writeLocal(STORAGE_KEYS.trips, mapped);
        return mapped;
      }
    } catch {
      // Respaldo local
    }
  }

  const allLocal = readLocal<TripRecord[]>(STORAGE_KEYS.trips, []);
  if (!user) return [];
  if (user.isGuest) {
    return allLocal.filter((t) => t.userId === user.id);
  }
  if (user.role === 'admin_flotilla' && user.companyName !== 'Independiente') {
    return allLocal.filter(
      (t) => t.userId === user.id || t.companyName === user.companyName
    );
  }
  return allLocal.filter((t) => t.userId === user.id);
}

export async function startTripRecord(
  trip: TripRecord,
  user?: UserProfile | null
): Promise<TripRecord> {
  const existing = readLocal<TripRecord[]>(STORAGE_KEYS.trips, []);
  writeLocal(STORAGE_KEYS.trips, [trip, ...existing.filter((t) => t.id !== trip.id)]);

  if (supabase && user && !user.isGuest) {
    try {
      const { error } = await supabase.from('trip_history').insert(mapTripRecordToRow(trip, user));
      if (error) {
        logSupabaseWriteIssue('trip_history', 'insert', error);
      }
    } catch {
      // Guardado local ya exitoso
    }
  }

  return trip;
}

export async function finishTripRecord(
  trip: TripRecord,
  user?: UserProfile | null
): Promise<TripRecord> {
  const existing = readLocal<TripRecord[]>(STORAGE_KEYS.trips, []);
  const exists = existing.some((t) => t.id === trip.id);
  const nextList = exists
    ? existing.map((t) => (t.id === trip.id ? trip : t))
    : [trip, ...existing];
  writeLocal(STORAGE_KEYS.trips, nextList);

  if (supabase && user && !user.isGuest) {
    try {
      const row = mapTripRecordToRow(trip, user);
      const { data: updatedRows, error: updateErr } = await supabase
        .from('trip_history')
        .update({
          status: row.status,
          actual_distance_km: row.actual_distance_km,
          actual_duration_minutes: row.actual_duration_minutes,
          actual_tolls_mxn: row.actual_tolls_mxn,
          diesel_cost_mxn: row.diesel_cost_mxn,
          other_expenses_mxn: row.other_expenses_mxn,
          notes: row.notes,
          finished_at: row.finished_at,
        })
        .eq('id', trip.id)
        .select('id');

      if (updateErr) {
        logSupabaseWriteIssue('trip_history', 'update', updateErr);
      } else if ((!updatedRows || updatedRows.length === 0) && row.user_id === user.id) {
        const { error: upsertErr } = await supabase
          .from('trip_history')
          .upsert(row, { onConflict: 'id' });
        if (upsertErr) {
          logSupabaseWriteIssue('trip_history', 'upsert', upsertErr);
        }
      }
    } catch {
      // Guardado local ya exitoso
    }
  }

  return trip;
}

export async function deleteTripRecord(tripId: string): Promise<void> {
  const existing = readLocal<TripRecord[]>(STORAGE_KEYS.trips, []);
  writeLocal(STORAGE_KEYS.trips, existing.filter((t) => t.id !== tripId));

  if (supabase && (await hasActiveSupabaseSession())) {
    try {
      const { error } = await supabase.from('trip_history').delete().eq('id', tripId);
      if (error) logSupabaseWriteIssue('trip_history', 'delete', error);
    } catch {
      // Eliminado localmente
    }
  }
}

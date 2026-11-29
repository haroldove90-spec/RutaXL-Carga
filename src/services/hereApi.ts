import {
  AvoidedRestriction,
  DestinationOption,
  HereNoticeItem,
  LatLng,
  ManeuverStep,
  RouteResult,
  TollPoint,
  TruckProfile,
} from '../types';

export const HERE_API_KEY =
  (import.meta.env.VITE_HERE_API_KEY as string | undefined)?.trim() || '';

export const isHereApiConfigured =
  HERE_API_KEY.length > 10 && HERE_API_KEY !== 'MY_HERE_API_KEY';

export interface HerePlaceSuggestion {
  id: string;
  title: string;
  subtitle: string;
  addressLabel: string;
  coords: LatLng;
  resultType: string;
  isUrbanCDMX: boolean;
}

// Tabla oficial RFC HERE Flexible Polyline
const DECODING_TABLE = [
  62, -1, -1, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, -1, -1, -1, -1, -1, -1, -1,
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
  22, 23, 24, 25, -1, -1, -1, -1, 63, -1, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35,
  36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51,
];

/**
 * Decodifica una polilínea en formato HERE Flexible Polyline a arreglo [lat, lng][] para Leaflet
 */
export function decodeHereFlexiblePolyline(encoded: string): [number, number][] {
  const result: [number, number][] = [];
  if (!encoded) return result;

  let index = 0;

  const decodeUnsigned = (): number => {
    let shift = 0;
    let value = 0;
    while (index < encoded.length) {
      const charCode = encoded.charCodeAt(index++) - 45;
      const chunk =
        charCode >= 0 && charCode < DECODING_TABLE.length ? DECODING_TABLE[charCode] : -1;
      if (chunk < 0) {
        throw new Error('Carácter inválido en HERE Flexible Polyline');
      }
      value |= (chunk & 0x1f) << shift;
      if ((chunk & 0x20) === 0) return value;
      shift += 5;
    }
    return value;
  };

  const decodeSigned = (): number => {
    const unsigned = decodeUnsigned();
    return unsigned & 1 ? ~(unsigned >> 1) : unsigned >> 1;
  };

  const version = decodeUnsigned();
  if (version !== 1) return result;

  const header = decodeUnsigned();
  const precision = header & 15;
  const thirdDim = (header >> 4) & 7;
  const factor = Math.pow(10, precision);

  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    lat += decodeSigned();
    lng += decodeSigned();
    if (thirdDim !== 0) {
      decodeSigned(); // tercera dimensión (elevación/altitud)
    }
    result.push([lat / factor, lng / factor]);
  }

  return result;
}

interface HereAutosuggestItem {
  id?: string;
  title?: string;
  resultType?: string;
  position?: { lat: number; lng: number };
  address?: {
    label?: string;
    city?: string;
    state?: string;
    county?: string;
    district?: string;
    postalCode?: string;
  };
}

function mapHereItemToSuggestion(item: HereAutosuggestItem, idx: number): HerePlaceSuggestion | null {
  if (!item.position || typeof item.position.lat !== 'number' || typeof item.position.lng !== 'number') {
    return null;
  }

  const label = item.address?.label || item.title || 'Ubicación en México';
  const state = item.address?.state || '';
  const city = item.address?.city || item.address?.county || '';
  const district = item.address?.district || '';
  const subtitleParts = [district, city, state].filter(Boolean);
  const subtitle = subtitleParts.length > 0 ? subtitleParts.join(', ') : label;

  const normalized = `${label} ${state} ${city} ${district}`.toLowerCase();
  const isUrbanCDMX =
    normalized.includes('ciudad de méxico') ||
    normalized.includes('cdmx') ||
    normalized.includes('cuauhtémoc') ||
    normalized.includes('azcapotzalco') ||
    normalized.includes('benito juárez') ||
    normalized.includes('miguel hidalgo') ||
    normalized.includes('circuito interior');

  return {
    id: item.id || `here-place-${idx}-${item.position.lat.toFixed(4)}`,
    title: item.title || label,
    subtitle,
    addressLabel: label,
    coords: { lat: item.position.lat, lng: item.position.lng },
    resultType: item.resultType || 'place',
    isUrbanCDMX,
  };
}

/**
 * Busca direcciones, parques industriales y CEDIS reales en México usando
 * HERE Autosuggest API v1 con respaldo a HERE Geocoding API v1.
 */
export async function searchHerePlaces(
  query: string,
  at: LatLng,
  signal?: AbortSignal
): Promise<HerePlaceSuggestion[]> {
  if (!isHereApiConfigured || query.trim().length < 2) {
    return [];
  }

  const cleanQuery = query.trim();

  // 1) HERE Autosuggest API v1 (optimizado para búsquedas en vivo en México)
  const autosuggestParams = new URLSearchParams({
    q: cleanQuery,
    in: 'countryCode:MEX',
    at: `${at.lat.toFixed(5)},${at.lng.toFixed(5)}`,
    lang: 'es-MX',
    limit: '7',
    apiKey: HERE_API_KEY,
  });

  const autosuggestRes = await fetch(
    `https://autosuggest.search.hereapi.com/v1/autosuggest?${autosuggestParams.toString()}`,
    { signal }
  );

  if (autosuggestRes.ok) {
    const data = (await autosuggestRes.json()) as { items?: HereAutosuggestItem[] };
    const mapped = (data.items || [])
      .map(mapHereItemToSuggestion)
      .filter((item): item is HerePlaceSuggestion => item !== null);

    if (mapped.length > 0) {
      return mapped;
    }
  }

  // 2) Respaldo con HERE Geocoding API v1 para direcciones completas o códigos postales
  const geocodeParams = new URLSearchParams({
    q: cleanQuery,
    in: 'countryCode:MEX',
    lang: 'es-MX',
    limit: '6',
    apiKey: HERE_API_KEY,
  });

  const geocodeRes = await fetch(
    `https://geocode.search.hereapi.com/v1/geocode?${geocodeParams.toString()}`,
    { signal }
  );

  if (!geocodeRes.ok) {
    throw new Error(`HERE Geocoding respondió con estado ${geocodeRes.status}`);
  }

  const geoData = (await geocodeRes.json()) as { items?: HereAutosuggestItem[] };
  return (geoData.items || [])
    .map(mapHereItemToSuggestion)
    .filter((item): item is HerePlaceSuggestion => item !== null);
}

/**
 * Obtiene el nombre legible de la ubicación GPS actual (ej. "Tlalnepantla de Baz, Méx.")
 * usando HERE Reverse Geocoding API v1.
 */
export async function reverseGeocodeHere(coords: LatLng): Promise<string | null> {
  if (!isHereApiConfigured) return null;
  try {
    const params = new URLSearchParams({
      at: `${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`,
      lang: 'es-MX',
      limit: '1',
      apiKey: HERE_API_KEY,
    });
    const res = await fetch(
      `https://revgeocode.search.hereapi.com/v1/revgeocode?${params.toString()}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { items?: HereAutosuggestItem[] };
    const first = data.items?.[0];
    if (!first) return null;
    const city = first.address?.city || first.address?.county || first.address?.district;
    const state = first.address?.state;
    if (city && state) return `${city}, ${state}`;
    return first.address?.label || first.title || null;
  } catch {
    return null;
  }
}

/**
 * Construye los parámetros exactos de camión que se envían a HERE Routing API v8
 */
export function buildHereTruckQueryParams(
  origin: LatLng,
  destination: LatLng,
  truckProfile: TruckProfile
): URLSearchParams {
  return new URLSearchParams({
    transportMode: 'truck',
    origin: `${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`,
    destination: `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`,
    'truck[height]': String(Math.round(truckProfile.height * 100)),      // centímetros
    'truck[width]': String(Math.round(truckProfile.width * 100)),        // centímetros
    'truck[length]': String(Math.round(truckProfile.length * 100)),      // centímetros
    'truck[grossWeight]': String(Math.round(truckProfile.weight * 1000)),// kilogramos
    'truck[axleCount]': String(Math.max(2, Math.round(truckProfile.axles))),
    return: 'polyline,summary,actions,instructions,tolls',
    currency: 'MXN',
    lang: 'es-MX',
    apiKey: HERE_API_KEY,
  });
}

interface HereRouteAction {
  action?: string;
  direction?: string;
  instruction?: string;
  length?: number;
  offset?: number;
  nextRoad?: {
    name?: { value: string }[];
    number?: { value: string }[];
  };
  exitSign?: {
    number?: { value: string }[];
    text?: { value: string }[];
  };
}

interface HereRouteNotice {
  title?: string;
  code?: string;
  severity?: 'critical' | 'info';
}

interface HereRouteToll {
  tollSystem?: string;
  tollCollectionLocations?: {
    name?: string;
    location?: { lat: number; lng: number };
  }[];
  fares?: {
    price?: { value?: number; currency?: string };
  }[];
}

function mapActionDirection(action?: string, direction?: string): ManeuverStep['direction'] {
  const dir = (direction || '').toLowerCase();
  const act = (action || '').toLowerCase();
  if (dir.includes('left')) return 'left';
  if (dir.includes('right')) return 'right';
  if (act.includes('merge') || act.includes('ramp') || act.includes('fork')) return 'merge';
  return 'straight';
}

function translateHereNotice(notice: HereRouteNotice): { title: string; severity: 'critical' | 'warning' | 'info' } {
  const code = (notice.code || '').toLowerCase();
  const rawTitle = notice.title || notice.code || 'Aviso vial detectado por HERE';

  if (notice.severity === 'critical' || code.includes('violated')) {
    return {
      title: `Restricción crítica de unidad: ${rawTitle}`,
      severity: 'critical',
    };
  }
  if (
    code.includes('bridge') ||
    code.includes('height') ||
    code.includes('weight') ||
    code.includes('turn') ||
    code.includes('tunnel') ||
    code.includes('truck')
  ) {
    return {
      title: rawTitle,
      severity: 'warning',
    };
  }
  return {
    title: rawTitle,
    severity: 'info',
  };
}

/**
 * Llama a HERE Routing API v8 real para camiones pesados:
 * https://router.hereapi.com/v8/routes?transportMode=truck
 */
export async function fetchHereTruckRoute(
  origin: LatLng,
  destination: DestinationOption,
  truckProfile: TruckProfile,
  originName: string
): Promise<RouteResult> {
  const params = buildHereTruckQueryParams(origin, destination.coords, truckProfile);
  const url = `https://router.hereapi.com/v8/routes?${params.toString()}`;

  const response = await fetch(url);
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const errBody = (await response.json()) as { title?: string; cause?: string };
      detail = errBody.title || errBody.cause || detail;
    } catch {
      // mantener código HTTP
    }
    throw new Error(`HERE Routing v8: ${detail}`);
  }

  const data = (await response.json()) as {
    routes?: {
      sections?: {
        polyline?: string;
        summary?: { length?: number; duration?: number };
        actions?: HereRouteAction[];
        tolls?: HereRouteToll[];
        notices?: HereRouteNotice[];
      }[];
    }[];
    notices?: HereRouteNotice[];
  };

  const section = data?.routes?.[0]?.sections?.[0];
  if (!section?.polyline) {
    const rootNotice = data?.notices?.[0]?.title;
    throw new Error(rootNotice || 'HERE no encontró una ruta transitable para estas dimensiones.');
  }

  const decodedPolyline = decodeHereFlexiblePolyline(section.polyline);
  if (decodedPolyline.length < 2) {
    throw new Error('La polilínea devuelta por HERE está vacía.');
  }

  const distanceKm = Math.max(1, Math.round((section.summary?.length || 0) / 1000));
  const durationMinutes = Math.max(1, Math.round((section.summary?.duration || 0) / 60));

  // Extraer casetas reales de HERE Tolls
  const rawTolls = Array.isArray(section.tolls) ? section.tolls : [];
  const tollPoints: TollPoint[] = [];
  let estimatedTollsMXN = 0;

  rawTolls.forEach((toll, idx) => {
    const fareVal = toll.fares?.[0]?.price?.value;
    const cost = typeof fareVal === 'number' && !Number.isNaN(fareVal) ? Math.round(fareVal) : 0;
    estimatedTollsMXN += cost;

    const loc = toll.tollCollectionLocations?.[0];
    if (loc?.location) {
      tollPoints.push({
        id: `here-toll-${idx}`,
        name: loc.name || toll.tollSystem || `Caseta #${idx + 1}`,
        coords: { lat: loc.location.lat, lng: loc.location.lng },
        estimatedCostMXN: cost,
      });
    }
  });

  // Si HERE devuelve número de casetas pero sin tarifa MXN calculada, estima por ejes
  if (rawTolls.length > 0 && estimatedTollsMXN === 0) {
    estimatedTollsMXN = Math.round(rawTolls.length * 145 * Math.max(1, truckProfile.axles / 5));
  }

  // Extraer maniobras reales en español (lang=es-MX)
  const rawActions = Array.isArray(section.actions) ? section.actions : [];
  const maneuvers: ManeuverStep[] = rawActions
    .filter((a) => Boolean(a.instruction))
    .map((act, idx) => {
      const km = Number(((act.length || 0) / 1000).toFixed(1));
      const roadNumber = act.nextRoad?.number?.[0]?.value;
      const roadName = act.nextRoad?.name?.[0]?.value;
      const exitNum = act.exitSign?.number?.[0]?.value;
      const exitLabel = exitNum
        ? `Salida ${exitNum}`
        : roadNumber || roadName || 'HERE Truck v8';

      return {
        id: `here-act-${idx}`,
        instruction: act.instruction || 'Continúe por la vía',
        subInstruction:
          km > 0
            ? `Durante ${km} km${roadName ? ` · ${roadName}` : ''}`
            : roadName || 'Siguiente maniobra HERE v8',
        distanceKm: km,
        direction: mapActionDirection(act.action, act.direction),
        exitLabel,
        polylineOffset: typeof act.offset === 'number' ? act.offset : undefined,
      };
    });

  // Extraer avisos y restricciones detectadas por HERE Routing API v8
  const combinedNotices = [...(data.notices || []), ...(section.notices || [])];
  const hereNotices: HereNoticeItem[] = combinedNotices.map((n) => {
    const translated = translateHereNotice(n);
    return {
      code: n.code || 'notice',
      title: translated.title,
      severity: translated.severity,
    };
  });

  const hasCriticalHereViolation = hereNotices.some((n) => n.severity === 'critical');

  // Regla adicional NOM-012 México para Tráiler Full en zona urbana CDMX
  const isFullConfiguration =
    truckProfile.id === 'trailer-full-9' ||
    truckProfile.restrictedToETAndA ||
    truckProfile.axles >= 9 ||
    truckProfile.weight >= 54 ||
    truckProfile.length >= 25;

  const violatesFullCDMX = isFullConfiguration && destination.requiresUrbanCDMX;
  const safe = !hasCriticalHereViolation && !violatesFullCDMX;

  const midpoint = decodedPolyline[Math.floor(decodedPolyline.length / 2)];

  const avoidedRestrictions: AvoidedRestriction[] = hereNotices
    .filter((n) => n.severity !== 'info')
    .slice(0, 4)
    .map((n, idx) => ({
      id: `here-notice-${idx}`,
      title: n.title,
      location: `${destination.name}`,
      limitLabel: `Código HERE: ${n.code}`,
      coords: { lat: midpoint[0], lng: midpoint[1] },
      severity: n.severity === 'critical' ? 'danger' : 'warning',
    }));

  if (avoidedRestrictions.length === 0) {
    avoidedRestrictions.push({
      id: 'here-compliant',
      title: `Ruta verificada por HERE para ${truckProfile.height.toFixed(2)}m alto y ${truckProfile.weight}t`,
      location: destination.region || 'Red Carretera México',
      limitLabel: `${truckProfile.length}m largo · ${truckProfile.axles} ejes`,
      coords: { lat: midpoint[0], lng: midpoint[1] },
      severity: 'warning',
    });
  }

  let alertMessage: string | undefined;
  let alternateSuggestion: string | undefined;

  if (violatesFullCDMX) {
    alertMessage =
      'RUTA NO SEGURA PARA FULL: Requiere permiso federal y ruta alterna obligatoria';
    alternateSuggestion =
      'HERE calculó el trazo, pero la NOM-012 restringe el Doble Remolque en vías urbanas de la CDMX. Utilice Arco Norte o Circuito Exterior Mexiquense.';
  } else if (hasCriticalHereViolation) {
    const criticalTitle = hereNotices.find((n) => n.severity === 'critical')?.title;
    alertMessage = `RESTRICCIÓN DETECTADA POR HERE: ${criticalTitle}`;
    alternateSuggestion =
      'Verifique altura, peso bruto o ejes de su unidad antes de ingresar a este tramo.';
  }

  return {
    safe,
    provider: 'here-v8',
    alertMessage,
    alternateSuggestion,
    hereNotices,
    destination,
    originName,
    distanceKm,
    durationMinutes,
    tollsCount: rawTolls.length,
    estimatedTollsMXN,
    polyline: decodedPolyline,
    avoidedRestrictions,
    tollPoints,
    maneuvers:
      maneuvers.length > 0
        ? maneuvers
        : [
            {
              id: 'here-default-step',
              instruction: `Siga la ruta hacia ${destination.name}`,
              subInstruction: `Distancia total ${distanceKm} km · HERE Routing API v8`,
              distanceKm,
              direction: 'straight',
              exitLabel: 'HERE v8',
            },
          ],
    highwaySummary: `${destination.highwayCode || 'México'} · HERE Routing v8`,
  };
}

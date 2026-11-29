import {
  DestinationOption,
  LatLng,
  OriginOption,
  RouteResult,
  RoutingMode,
  TruckProfile,
} from '../types';
import {
  fetchHereTruckRoutes,
  HERE_API_KEY,
  isHereApiConfigured,
} from '../services/hereApi';

export { HERE_API_KEY, isHereApiConfigured as hasHereApiKey };

// Posición por defecto en el Valle de México (Caseta Tepotzotlán / Autopista México-Querétaro)
export const DEFAULT_ORIGIN: LatLng = {
  lat: 19.7136,
  lng: -99.2225,
};

export const MEXICAN_ORIGINS: OriginOption[] = [
  {
    id: 'gps-actual',
    name: 'Mi ubicación GPS actual',
    region: 'Geolocalización en cabina',
    coords: DEFAULT_ORIGIN,
    isCurrentGps: true,
  },
  {
    id: 'tlalnepantla',
    name: 'Tlalnepantla (Zona Industrial)',
    region: 'Estado de México',
    coords: { lat: 19.5409, lng: -99.1954 },
  },
  {
    id: 'tepotzotlan',
    name: 'Tepotzotlán (Caseta 57D)',
    region: 'Estado de México',
    coords: { lat: 19.7136, lng: -99.2225 },
  },
  {
    id: 'cuautitlan',
    name: 'Cuautitlán Izcalli (CEDIS Norte)',
    region: 'Estado de México',
    coords: { lat: 19.6552, lng: -99.2104 },
  },
];

export const MEXICAN_DESTINATIONS: DestinationOption[] = [
  {
    id: 'cedis-queretaro',
    name: 'CEDIS Querétaro (Autopista 57D)',
    region: 'El Marqués, Qro.',
    highwayCode: 'MEX-57D · Red ET',
    coords: { lat: 20.5888, lng: -100.3899 },
    requiresUrbanCDMX: false,
    roadClassification: 'ET',
    description: 'Corredor logístico federal vía Tepotzotlán y Autopista 57D.',
  },
  {
    id: 'puebla-vw',
    name: 'Corredor Industrial Puebla (FINSA)',
    region: 'Puebla, Pue.',
    highwayCode: 'Arco Norte + MEX-150D · Red ET',
    coords: { lat: 19.1246, lng: -98.2581 },
    requiresUrbanCDMX: false,
    roadClassification: 'ET',
    description: 'Desvío por Arco Norte evitando cruce urbano de la Ciudad de México.',
  },
  {
    id: 'cdmx-centro-urbano',
    name: 'Centro Histórico / Circuito Interior CDMX',
    region: 'Cuauhtémoc, CDMX',
    highwayCode: 'Vía Urbana Primaria (Restringida)',
    coords: { lat: 19.4326, lng: -99.1332 },
    requiresUrbanCDMX: true,
    roadClassification: 'URBANA',
    description: 'Cruce urbano denso en CDMX con restricción horaria y prohibición a Doble Remolque.',
  },
  {
    id: 'toluca-2000',
    name: 'Parque Industrial Toluca 2000',
    region: 'Toluca, Edo. Méx.',
    highwayCode: 'Libramiento Bicentenario · Red ET',
    coords: { lat: 19.3492, lng: -99.5663 },
    requiresUrbanCDMX: false,
    roadClassification: 'ET',
    description: 'Libramiento Bicentenario evitando pendientes críticas de la carretera libre.',
  },
  {
    id: 'tlalnepantla-industrial',
    name: 'Parque Industrial Tlalnepantla',
    region: 'Estado de México',
    highwayCode: 'Circuito Exterior Mexiquense · Red A',
    coords: { lat: 19.5409, lng: -99.1954 },
    requiresUrbanCDMX: false,
    roadClassification: 'A',
    description: 'Acceso periférico evitando carriles centrales de Periférico y puentes bajos.',
  },
  {
    id: 'vallejo-urbana',
    name: 'Industrial Vallejo (Vía Carriles Centrales)',
    region: 'Azcapotzalco, CDMX',
    highwayCode: 'Vialidad Secundaria CDMX',
    coords: { lat: 19.4902, lng: -99.1536 },
    requiresUrbanCDMX: true,
    roadClassification: 'URBANA',
    description: 'Zona urbana densa con múltiples pasos a desnivel de 3.9m y restricción NOM-012.',
  },
];

function createOffsetPolyline(polyline: [number, number][], deltaLat: number, deltaLng: number): [number, number][] {
  if (polyline.length <= 2) return polyline;
  return polyline.map((pt, idx) => {
    if (idx === 0 || idx === polyline.length - 1) return pt;
    const bell = Math.sin((idx / (polyline.length - 1)) * Math.PI);
    return [pt[0] + deltaLat * bell, pt[1] + deltaLng * bell];
  });
}

function makeTollFreeVariant(
  base: RouteResult,
  routeLabel: string,
  suffix: string
): RouteResult {
  const freePolyline = createOffsetPolyline(base.polyline, 0.045, 0.055);
  return {
    ...base,
    id: `${base.id || base.destination.id}-${suffix}`,
    routeLabel,
    avoidTolls: true,
    distanceKm: Math.round(base.distanceKm * 1.14),
    durationMinutes: Math.round(base.durationMinutes * 1.24),
    tollsCount: 0,
    estimatedTollsMXN: 0,
    tollPoints: [],
    polyline: freePolyline,
    highwaySummary: `Carretera Federal Libre · Sin casetas`,
    maneuvers: base.maneuvers.map((m, idx) => ({
      ...m,
      id: `${m.id}-free-${idx}`,
      subInstruction: idx === 0 ? 'Vía federal libre (sin plazas de cobro)' : m.subInstruction,
    })),
  };
}

/**
 * Ruteo de demostración (respaldo cuando VITE_HERE_API_KEY no está configurada o el usuario elige Modo Demo)
 */
export function simulatedRouting(
  origin: LatLng,
  destination: DestinationOption,
  truckProfile: TruckProfile,
  originName = 'Tepotzotlán',
  avoidTolls = false
): RouteResult {
  const isFullConfiguration =
    truckProfile.id === 'trailer-full-9' ||
    truckProfile.visualType === 'full' ||
    Boolean(truckProfile.restrictedToETAndA) ||
    truckProfile.axles >= 9 ||
    truckProfile.weight >= 54 ||
    truckProfile.length >= 25;

  const originPoint: [number, number] = [origin.lat, origin.lng];

  if (isFullConfiguration && destination.requiresUrbanCDMX) {
    return {
      id: `demo-blocked-${destination.id}`,
      routeLabel: 'Ruta Restringida',
      safe: false,
      provider: 'demo',
      avoidTolls,
      alertMessage:
        'RUTA NO SEGURA PARA FULL: Requiere permiso federal y ruta alterna obligatoria',
      alternateSuggestion:
        'Desvíe por Circuito Exterior Mexiquense o Arco Norte (Red ET) y realice transbordo en patio periférico de Tepotzotlán o Cuautitlán.',
      destination,
      originName,
      distanceKm: 42,
      durationMinutes: 118,
      tollsCount: 2,
      estimatedTollsMXN: 490,
      polyline: [
        originPoint,
        [19.6581, -99.2084],
        [19.5892, -99.1881],
        [19.5182, -99.1674],
        [destination.coords.lat, destination.coords.lng],
      ],
      avoidedRestrictions: [
        {
          id: 'cdmx-full-ban',
          title: 'Prohibición de Doble Remolque en CDMX',
          location: 'Acceso Periférico Norte / Circuito Interior',
          limitLabel: 'Solo carreteras ET y A · Máx 3.95m',
          coords: { lat: 19.5182, lng: -99.1674 },
          severity: 'danger',
        },
        {
          id: 'puente-circuito-interior',
          title: 'Puente bajo en Circuito Interior (Carriles Centrales)',
          location: 'Circuito Interior / Vallejo',
          limitLabel: 'Altura máx. 3.85m',
          coords: { lat: 19.4688, lng: -99.1512 },
          severity: 'danger',
        },
      ],
      tollPoints: [
        {
          id: 'caseta-tepotzotlan',
          name: 'Caseta Tepotzotlán',
          coords: { lat: 19.7136, lng: -99.2225 },
          estimatedCostMXN: 345,
        },
      ],
      maneuvers: [
        {
          id: 'm-blocked',
          instruction: 'Ruta bloqueada para Tráiler Full',
          subInstruction: 'Seleccione un corredor federal ET/A o solicite permiso SCT',
          distanceKm: 0,
          direction: 'left',
          exitLabel: 'Alerta NOM-012',
          polylineOffset: 0,
        },
      ],
      highwaySummary: 'Restringido · Zona Urbana CDMX',
    };
  }

  const axleMultiplier = Math.max(1, truckProfile.axles / 5);
  const weightSlowdown = truckProfile.weight > 40 ? 1.16 : truckProfile.weight > 25 ? 1.08 : 1.0;

  let baseRoute: RouteResult;

  if (destination.id === 'cedis-queretaro') {
    const startsInTlalne = origin.lat < 19.6;
    baseRoute = {
      id: `demo-qro-${avoidTolls ? 'free' : 'toll'}`,
      routeLabel: 'Ruta 1 · Autopista 57D',
      safe: true,
      provider: 'demo',
      avoidTolls: false,
      destination,
      originName,
      distanceKm: startsInTlalne ? 216 : 198,
      durationMinutes: Math.round((startsInTlalne ? 182 : 165) * weightSlowdown),
      tollsCount: 6,
      estimatedTollsMXN: Math.round(850 * axleMultiplier),
      polyline: [
        originPoint,
        ...(startsInTlalne ? ([[19.6215, -99.1984], [19.7136, -99.2225]] as [number, number][]) : []),
        [19.7425, -99.2391],
        [19.8392, -99.3145],
        [19.9742, -99.4821],
        [20.1635, -99.6982],
        [20.3694, -99.9854],
        [20.5112, -100.2156],
        [destination.coords.lat, destination.coords.lng],
      ],
      avoidedRestrictions: [
        {
          id: 'puente-cem',
          title: '1 Puente bajo evitado en Circuito Exterior',
          location: 'Entronque Circuito Exterior Mexiquense km 18',
          limitLabel: `Altura máx. 4.0m (Tu unidad: ${truckProfile.height.toFixed(2)}m)`,
          coords: { lat: 19.6695, lng: -99.1842 },
          severity: 'warning',
        },
        {
          id: 'bajo-puente-periferico',
          title: 'Carriles centrales Periférico Norte evitados',
          location: 'Tlalnepantla · Paso deprimido',
          limitLabel: 'Restricción peso > 20t',
          coords: { lat: 19.5612, lng: -99.2115 },
          severity: 'warning',
        },
      ],
      tollPoints: [
        {
          id: 'caseta-tepotzotlan',
          name: 'Plaza de Cobro Tepotzotlán',
          coords: { lat: 19.7215, lng: -99.2255 },
          estimatedCostMXN: Math.round(420 * axleMultiplier),
        },
        {
          id: 'caseta-palmillas',
          name: 'Plaza de Cobro Palmillas',
          coords: { lat: 20.3248, lng: -99.9362 },
          estimatedCostMXN: Math.round(430 * axleMultiplier),
        },
      ],
      maneuvers: [
        {
          id: 'qro-1',
          instruction: 'Manténgase a la izquierda - Carriles centrales',
          subInstruction: 'En 2 km: Incorporación a Autopista 57D (Qro/Mex)',
          distanceKm: 2.0,
          direction: 'left',
          exitLabel: 'Exit 57 · CDMX / Qro',
          polylineOffset: 0,
        },
        {
          id: 'qro-2',
          instruction: 'Continúe por Autopista 57D hacia Querétaro',
          subInstruction: 'En 18 km: Plaza de Cobro Tepotzotlán (Carril Carga)',
          distanceKm: 18.0,
          direction: 'straight',
          exitLabel: 'MEX-57D Norte',
          polylineOffset: 3,
        },
        {
          id: 'qro-3',
          instruction: 'Tome rampa derecha hacia Parque Industrial El Marqués',
          subInstruction: 'En 4.5 km: Acceso de patios CEDIS Querétaro',
          distanceKm: 4.5,
          direction: 'right',
          exitLabel: 'Salida 204 · CEDIS',
          polylineOffset: 6,
        },
      ],
      highwaySummary: 'Autopista 57D · Corredor Federal ET',
    };
  } else if (destination.id === 'puebla-vw') {
    baseRoute = {
      id: `demo-pue-${avoidTolls ? 'free' : 'toll'}`,
      routeLabel: 'Ruta 1 · Arco Norte',
      safe: true,
      provider: 'demo',
      avoidTolls: false,
      destination,
      originName,
      distanceKm: 174,
      durationMinutes: Math.round(152 * weightSlowdown),
      tollsCount: 4,
      estimatedTollsMXN: Math.round(790 * axleMultiplier),
      polyline: [
        originPoint,
        [19.6421, -99.1385],
        [19.7924, -99.0452],
        [19.8651, -98.8142],
        [19.6312, -98.5415],
        [19.3284, -98.3951],
        [destination.coords.lat, destination.coords.lng],
      ],
      avoidedRestrictions: [
        {
          id: 'puente-zaragoza',
          title: 'Cruce urbano CDMX y Calzada Ignacio Zaragoza evitados',
          location: 'Desvío por Circuito Exterior y Arco Norte (Red ET)',
          limitLabel: 'Restricción carga pesada y puentes 4.1m',
          coords: { lat: 19.3925, lng: -99.0481 },
          severity: 'warning',
        },
      ],
      tollPoints: [
        {
          id: 'caseta-cem-oriente',
          name: 'Caseta Circuito Exterior Mexiquense',
          coords: { lat: 19.6421, lng: -99.1385 },
          estimatedCostMXN: Math.round(210 * axleMultiplier),
        },
        {
          id: 'caseta-arco-norte',
          name: 'Caseta Arco Norte Tula/Pachuca',
          coords: { lat: 19.8651, lng: -98.8142 },
          estimatedCostMXN: Math.round(580 * axleMultiplier),
        },
      ],
      maneuvers: [
        {
          id: 'pue-1',
          instruction: 'Tome Circuito Exterior hacia enlace Arco Norte',
          subInstruction: 'En 3.2 km: Evita zona metropolitana CDMX y puentes bajos',
          distanceKm: 3.2,
          direction: 'right',
          exitLabel: 'CEM · Arco Norte',
          polylineOffset: 0,
        },
        {
          id: 'pue-2',
          instruction: 'Incorpórese a Autopista 150D México-Puebla',
          subInstruction: 'En 22 km: Salida Parque Industrial FINSA',
          distanceKm: 22.0,
          direction: 'merge',
          exitLabel: 'MEX-150D Sur',
          polylineOffset: 4,
        },
      ],
      highwaySummary: 'Circuito Exterior + Arco Norte + MEX-150D',
    };
  } else if (destination.id === 'toluca-2000') {
    baseRoute = {
      id: `demo-tol-${avoidTolls ? 'free' : 'toll'}`,
      routeLabel: 'Ruta 1 · Libramiento',
      safe: true,
      provider: 'demo',
      avoidTolls: false,
      destination,
      originName,
      distanceKm: 86,
      durationMinutes: Math.round(88 * weightSlowdown),
      tollsCount: 3,
      estimatedTollsMXN: Math.round(540 * axleMultiplier),
      polyline: [
        originPoint,
        [19.6242, -99.2614],
        [19.5812, -99.3541],
        [19.4765, -99.4425],
        [19.3945, -99.5122],
        [destination.coords.lat, destination.coords.lng],
      ],
      avoidedRestrictions: [
        {
          id: 'pendiente-marquesa',
          title: 'Pendiente pronunciada evitada en Carretera Libre México-Toluca',
          location: 'La Marquesa km 34',
          limitLabel: 'Pendiente > 8% · Riesgo de frenos',
          coords: { lat: 19.3021, lng: -99.3812 },
          severity: 'warning',
        },
      ],
      tollPoints: [
        {
          id: 'caseta-chamapa',
          name: 'Caseta Lechería-Chamapa',
          coords: { lat: 19.5812, lng: -99.3541 },
          estimatedCostMXN: Math.round(280 * axleMultiplier),
        },
      ],
      maneuvers: [
        {
          id: 'tol-1',
          instruction: 'Incorpórese a Autopista Chamapa-Lechería',
          subInstruction: 'En 1.8 km: Mantenga carril derecho de ascenso lento',
          distanceKm: 1.8,
          direction: 'right',
          exitLabel: 'Salida Toluca / Naucalpan',
          polylineOffset: 0,
        },
        {
          id: 'tol-2',
          instruction: 'Tome Libramiento Ruta de la Independencia Bicentenario',
          subInstruction: 'En 14 km: Salida directa a Toluca 2000',
          distanceKm: 14.0,
          direction: 'merge',
          exitLabel: 'Libramiento Toluca',
          polylineOffset: 3,
        },
      ],
      highwaySummary: 'Chamapa-Lechería + Libramiento Bicentenario',
    };
  } else {
    baseRoute = {
      id: `demo-gen-${destination.id}-${avoidTolls ? 'free' : 'toll'}`,
      routeLabel: 'Ruta 1 · Recomendada',
      safe: true,
      provider: 'demo',
      avoidTolls: false,
      destination,
      originName,
      distanceKm: destination.requiresUrbanCDMX ? 46 : 31,
      durationMinutes: Math.round((destination.requiresUrbanCDMX ? 78 : 49) * weightSlowdown),
      tollsCount: 2,
      estimatedTollsMXN: Math.round(295 * axleMultiplier),
      polyline: [
        originPoint,
        [19.6712, -99.2124],
        [19.6145, -99.1682],
        [19.5698, -99.1615],
        [destination.coords.lat, destination.coords.lng],
      ],
      avoidedRestrictions: [
        {
          id: 'circuito-interior-low',
          title: 'Puente bajo evitado en Circuito Interior (Carriles Centrales)',
          location: 'Desvío por lateral y Circuito Exterior',
          limitLabel: `Gálibo máx. 3.85m (Tu unidad: ${truckProfile.height.toFixed(2)}m)`,
          coords: { lat: 19.5415, lng: -99.2085 },
          severity: 'warning',
        },
      ],
      tollPoints: [
        {
          id: 'caseta-cem',
          name: 'Caseta Circuito Exterior Mexiquense',
          coords: { lat: 19.6145, lng: -99.1682 },
          estimatedCostMXN: Math.round(165 * axleMultiplier),
        },
      ],
      maneuvers: [
        {
          id: 'val-1',
          instruction: 'Manténgase en carriles laterales de carga',
          subInstruction: 'En 1.5 km: Desvío seguro hacia Circuito Exterior Mexiquense',
          distanceKm: 1.5,
          direction: 'right',
          exitLabel: 'Lateral Carga · CEM',
          polylineOffset: 0,
        },
        {
          id: 'val-2',
          instruction: `Continúe hacia ${destination.name}`,
          subInstruction: 'Verifique horario de descarga y altura en puente peatonal',
          distanceKm: 8.4,
          direction: 'straight',
          exitLabel: destination.highwayCode,
          polylineOffset: 2,
        },
      ],
      highwaySummary: destination.highwayCode,
    };
  }

  if (truckProfile.hazmat) {
    baseRoute = {
      ...baseRoute,
      avoidedRestrictions: [
        {
          id: 'hazmat-nom002',
          title: 'Filtro HAZMAT (NOM-002): Túneles y zonas densas evitados',
          location: destination.region,
          limitLabel: 'Material peligroso · Libramiento perimetral',
          coords: baseRoute.avoidedRestrictions[0]?.coords || destination.coords,
          severity: 'warning',
        },
        ...baseRoute.avoidedRestrictions,
      ],
    };
  }

  if (avoidTolls) {
    return makeTollFreeVariant(baseRoute, 'Ruta 1 · Sin casetas', 'free-primary');
  }

  return baseRoute;
}

/**
 * Devuelve hasta 2 rutas alternas en Modo Demo para comparar distancia, tiempo y casetas
 */
export function simulatedRoutingAlternatives(
  origin: LatLng,
  destination: DestinationOption,
  truckProfile: TruckProfile,
  originName = 'Tepotzotlán',
  avoidTolls = false
): RouteResult[] {
  const primary = simulatedRouting(origin, destination, truckProfile, originName, avoidTolls);
  if (!primary.safe) {
    return [primary];
  }

  if (avoidTolls) {
    const secondaryFree: RouteResult = {
      ...primary,
      id: `${primary.id}-alt2`,
      routeLabel: 'Alterna 2 · Libramiento libre',
      distanceKm: Math.round(primary.distanceKm * 1.07),
      durationMinutes: Math.round(primary.durationMinutes * 1.09),
      polyline: createOffsetPolyline(primary.polyline, -0.04, -0.045),
    };
    return [primary, secondaryFree];
  }

  const alternateFree = makeTollFreeVariant(primary, 'Alterna 2 · Sin casetas', 'alt-free');
  return [primary, alternateFree];
}

export interface ComputeRouteOptions {
  avoidTolls?: boolean;
  signal?: AbortSignal;
}

/**
 * Motor principal de ruteo pesado (con soporte de rutas alternas, evitar casetas y AbortSignal):
 * - Si mode === 'here' y VITE_HERE_API_KEY está configurada, llama en vivo a HERE Routing API v8.
 * - Si falta la variable o falla la red, devuelve un respaldo seguro con el aviso correspondiente.
 */
export async function computeTruckRoutes(
  origin: LatLng,
  destination: DestinationOption,
  truckProfile: TruckProfile,
  mode: RoutingMode,
  originName = 'Tepotzotlán',
  options: ComputeRouteOptions = {}
): Promise<RouteResult[]> {
  const avoidTolls = Boolean(options.avoidTolls);

  if (mode === 'here' && isHereApiConfigured) {
    try {
      return await fetchHereTruckRoutes(origin, destination, truckProfile, originName, {
        avoidTolls,
        alternatives: 2,
        signal: options.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw error;
      }
      const fallback = simulatedRoutingAlternatives(
        origin,
        destination,
        truckProfile,
        originName,
        avoidTolls
      );
      fallback[0] = {
        ...fallback[0],
        apiError:
          error instanceof Error
            ? error.message
            : 'No se pudo conectar con HERE Routing API v8. Mostrando respaldo local.',
      };
      return fallback;
    }
  }

  return simulatedRoutingAlternatives(origin, destination, truckProfile, originName, avoidTolls);
}

/**
 * Síntesis de voz nativa en español
 */
export function speakSpanish(message: string, enabled = true): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = 'es-MX';
    utterance.rate = 0.98;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const spanishVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('es-mx')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('es'));
    if (spanishVoice) {
      utterance.voice = spanishVoice;
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignorar errores si el navegador bloquea la reproducción sin gesto previo
  }
}

export function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins.toString().padStart(2, '0')}m`;
}

export function formatEtaTime(durationMinutes: number): string {
  const now = new Date();
  const arrival = new Date(now.getTime() + durationMinutes * 60000);
  const hh = arrival.getHours().toString().padStart(2, '0');
  const mm = arrival.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

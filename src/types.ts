export type TruckVisualType = 'torton' | 'sencillo' | 'full' | 'rabon';

export type UserRole = 'operador' | 'admin_flotilla';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  companyName: string;
  economicNumber: string;
  licenseType: string;
  defaultTruckId?: string;
  isGuest?: boolean;
  createdAt?: string;
}

export interface PreTripChecklist {
  brakesAirOk: boolean;
  lightsTiresOk: boolean;
  heightVerified: boolean;
  cartaPorteReady: boolean;
}

export type TripStatus = 'en_curso' | 'completado' | 'cancelado';

export interface TripRecord {
  id: string;
  userId: string;
  driverName: string;
  companyName: string;
  economicNumber?: string;
  originId: string;
  originName: string;
  originCoords: LatLng;
  destinationId: string;
  destinationName: string;
  destinationCoords: LatLng;
  destinationRequiresUrbanCDMX: boolean;
  truckId: string;
  truckName: string;
  truckHeight: number;
  truckWeight: number;
  truckAxles: number;
  isHazmat: boolean;
  avoidTolls: boolean;
  plannedDistanceKm: number;
  actualDistanceKm: number;
  plannedDurationMinutes: number;
  actualDurationMinutes: number;
  estimatedTollsMXN: number;
  actualTollsMXN: number;
  dieselCostMXN: number;
  otherExpensesMXN: number;
  status: TripStatus;
  notes: string;
  checklistCompleted: boolean;
  checklist?: PreTripChecklist;
  startedAt: string;
  finishedAt?: string;
}

export interface TruckProfile {
  id: string;
  name: string;
  shortName: string;
  height: number; // metros
  width: number;  // metros
  length: number; // metros
  weight: number; // toneladas (peso bruto vehicular)
  axles: number;  // número de ejes
  visualType: TruckVisualType;
  restrictedToETAndA?: boolean;
  sctClass: string;
  restrictionNote?: string;
  companyName?: string;
  userId?: string;
  isCustom?: boolean;
  hazmat?: boolean; // Carga peligrosa (NOM-002-SCT / HERE shippedHazardousGoods)
}

export const predefinedTrucks: TruckProfile[] = [
  {
    id: 'torton-3',
    name: 'Torton (3 Ejes)',
    shortName: 'Torton 3 Ejes',
    height: 3.8,
    width: 2.5,
    length: 11.5,
    weight: 24,
    axles: 3,
    visualType: 'torton',
    sctClass: 'C3',
    restrictionNote: 'Apto para vías primarias y libramientos urbanos',
    hazmat: false,
  },
  {
    id: 'trailer-sencillo-53',
    name: "Tráiler Sencillo (53')",
    shortName: "Tráiler Sencillo 53'",
    height: 4.2,
    width: 2.6,
    length: 20.5,
    weight: 38,
    axles: 5,
    visualType: 'sencillo',
    sctClass: 'T3-S2',
    restrictionNote: 'Evita puentes menores a 4.3m y carriles centrales CDMX',
    hazmat: false,
  },
  {
    id: 'trailer-full-9',
    name: 'Tráiler Full (9 Ejes)',
    shortName: "Tráiler Full 2x40'",
    height: 4.25,
    width: 2.6,
    length: 31.0,
    weight: 75.5,
    axles: 9,
    visualType: 'full',
    restrictedToETAndA: true,
    sctClass: 'T3-S2-R4',
    restrictionNote: 'Solo permitido en carreteras federales tipo ET y A (NOM-012)',
    hazmat: false,
  },
  {
    id: 'rabon-2',
    name: 'Rabón (2 Ejes)',
    shortName: 'Rabón',
    height: 3.4,
    width: 2.4,
    length: 8.5,
    weight: 12,
    axles: 2,
    visualType: 'rabon',
    sctClass: 'C2',
    restrictionNote: 'Distribución urbana y corredores metropolitanos',
    hazmat: false,
  },
];

export type AppView = 'auth' | 'select' | 'map' | 'navigate' | 'history';

export type RoutingMode = 'demo' | 'here';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface OriginOption {
  id: string;
  name: string;
  region: string;
  coords: LatLng;
  isCurrentGps?: boolean;
}

export interface DestinationOption {
  id: string;
  name: string;
  region: string;
  highwayCode: string;
  coords: LatLng;
  requiresUrbanCDMX: boolean;
  roadClassification: 'ET' | 'A' | 'URBANA';
  description: string;
}

export interface AvoidedRestriction {
  id: string;
  title: string;
  location: string;
  limitLabel: string;
  coords: LatLng;
  severity: 'warning' | 'danger';
}

export interface TollPoint {
  id: string;
  name: string;
  coords: LatLng;
  estimatedCostMXN: number;
}

export interface ManeuverStep {
  id: string;
  instruction: string;
  subInstruction: string;
  distanceKm: number;
  direction: 'left' | 'right' | 'straight' | 'merge';
  exitLabel: string;
  polylineOffset?: number;
}

export interface HereNoticeItem {
  code: string;
  title: string;
  severity: 'critical' | 'warning' | 'info';
}

export interface RouteResult {
  id?: string;
  routeLabel?: string;
  safe: boolean;
  provider: 'demo' | 'here-v8';
  avoidTolls?: boolean;
  alertMessage?: string;
  alternateSuggestion?: string;
  apiError?: string;
  hereNotices?: HereNoticeItem[];
  destination: DestinationOption;
  originName: string;
  distanceKm: number;
  durationMinutes: number;
  tollsCount: number;
  estimatedTollsMXN: number;
  polyline: [number, number][];
  avoidedRestrictions: AvoidedRestriction[];
  tollPoints: TollPoint[];
  maneuvers: ManeuverStep[];
  highwaySummary: string;
}

export type IncidentType =
  | 'puente_bajo'
  | 'calle_estrecha'
  | 'bloqueo'
  | 'paradero_seguro'
  | 'reten'
  | 'accidente';

export interface IncidentReport {
  id: string;
  type: IncidentType;
  label: string;
  comment: string;
  coords: LatLng;
  timestamp: string;
  reportedBy?: string;
  userId?: string;
}

export interface AuthorizedRoute {
  id: string;
  code: string;
  title: string;
  originId: string;
  originName?: string;
  originCoords?: LatLng;
  destinationId: string;
  destinationName?: string;
  destinationCoords?: LatLng;
  destinationRequiresUrbanCDMX?: boolean;
  assignedTruckId: string;
  assignedDriver: string;
  companyName?: string;
  userId?: string;
  notes: string;
  status: 'Activa' | 'Completada' | 'En Revisión';
}

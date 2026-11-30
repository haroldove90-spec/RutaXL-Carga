import { LatLng } from '../types';

const EARTH_RADIUS_M = 6371000;

/**
 * Distancia en metros entre dos coordenadas GPS usando la fórmula de Haversine
 */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Calcula la distancia perpendicular exacta (en metros) de un punto a un segmento [a, b]
 * usando proyección equirectangular local escalada por cos(lat).
 */
function pointToSegmentDistanceMeters(
  p: LatLng,
  a: [number, number],
  b: [number, number]
): number {
  const latRad = (p.lat * Math.PI) / 180;
  const mPerDegLat = 111132.92;
  const mPerDegLng = 111412.84 * Math.cos(latRad);

  const ax = (a[1] - p.lng) * mPerDegLng;
  const ay = (a[0] - p.lat) * mPerDegLat;
  const bx = (b[1] - p.lng) * mPerDegLng;
  const by = (b[0] - p.lat) * mPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq < 1e-6) {
    return Math.hypot(ax, ay);
  }

  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  const closestX = ax + t * dx;
  const closestY = ay + t * dy;
  return Math.hypot(closestX, closestY);
}

/**
 * Encuentra el punto/segmento más cercano en una polilínea [lat, lng][] y la distancia exacta en metros
 */
export function findClosestPolylinePoint(
  point: LatLng,
  polyline: [number, number][]
): { index: number; distanceMeters: number } {
  if (!polyline || polyline.length === 0) {
    return { index: 0, distanceMeters: Infinity };
  }

  if (polyline.length === 1) {
    return {
      index: 0,
      distanceMeters: haversineMeters(point, { lat: polyline[0][0], lng: polyline[0][1] }),
    };
  }

  let closestIndex = 0;
  let minDistance = Infinity;

  for (let i = 0; i < polyline.length - 1; i++) {
    const segDist = pointToSegmentDistanceMeters(point, polyline[i], polyline[i + 1]);
    if (segDist < minDistance) {
      minDistance = segDist;
      // Elegir el vértice más cercano dentro del segmento ganador para el índice de progreso
      const dStart = haversineMeters(point, { lat: polyline[i][0], lng: polyline[i][1] });
      const dEnd = haversineMeters(point, { lat: polyline[i + 1][0], lng: polyline[i + 1][1] });
      closestIndex = dEnd < dStart ? i + 1 : i;
    }
  }

  return { index: closestIndex, distanceMeters: minDistance };
}

/**
 * Calcula los kilómetros restantes exactos desde un índice de la polilínea hasta el destino
 */
export function computeRemainingKmFromIndex(
  polyline: [number, number][],
  startIndex: number
): number {
  if (!polyline || polyline.length < 2) return 0;
  const safeStart = Math.max(0, Math.min(startIndex, polyline.length - 1));
  let totalMeters = 0;

  for (let i = safeStart; i < polyline.length - 1; i++) {
    totalMeters += haversineMeters(
      { lat: polyline[i][0], lng: polyline[i][1] },
      { lat: polyline[i + 1][0], lng: polyline[i + 1][1] }
    );
  }

  return totalMeters / 1000;
}

/**
 * Calcula el rumbo geodésico inicial (0–360°, 0=Norte, 90=Este, 180=Sur, 270=Oeste) entre dos coordenadas
 */
export function computeBearingDegrees(from: LatLng, to: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;

  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Calcula un rumbo estable mirando hacia adelante (~80m) sobre la polilínea de ruta activa
 */
export function computePolylineBearing(
  polyline: [number, number][],
  fromIndex: number,
  lookAheadMeters = 80
): number | null {
  if (!polyline || polyline.length < 2) return null;

  const safeStart = Math.max(0, Math.min(fromIndex, polyline.length - 2));
  const origin: LatLng = { lat: polyline[safeStart][0], lng: polyline[safeStart][1] };

  let accumulated = 0;
  let targetIdx = safeStart + 1;

  for (let i = safeStart; i < polyline.length - 1; i++) {
    const a: LatLng = { lat: polyline[i][0], lng: polyline[i][1] };
    const b: LatLng = { lat: polyline[i + 1][0], lng: polyline[i + 1][1] };
    accumulated += haversineMeters(a, b);
    targetIdx = i + 1;
    if (accumulated >= lookAheadMeters) break;
  }

  const target: LatLng = { lat: polyline[targetIdx][0], lng: polyline[targetIdx][1] };
  if (haversineMeters(origin, target) < 2) {
    // Si estamos justo en el último punto, usar el segmento previo
    const prevIdx = Math.max(0, safeStart - 1);
    const prev: LatLng = { lat: polyline[prevIdx][0], lng: polyline[prevIdx][1] };
    if (haversineMeters(prev, target) < 2) return null;
    return computeBearingDegrees(prev, target);
  }

  return computeBearingDegrees(origin, target);
}

/**
 * Proyecta un punto GPS hacia adelante en una dirección y distancia dadas (para cámara con vista adelantada)
 */
export function projectPointMeters(
  origin: LatLng,
  bearingDeg: number,
  distanceMeters: number
): LatLng {
  if (!distanceMeters || !Number.isFinite(bearingDeg)) return origin;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;

  const angularDist = distanceMeters / EARTH_RADIUS_M;
  const bearingRad = toRad(bearingDeg);
  const lat1 = toRad(origin.lat);
  const lng1 = toRad(origin.lng);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDist) +
      Math.cos(lat1) * Math.sin(angularDist) * Math.cos(bearingRad)
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angularDist) * Math.cos(lat1),
      Math.cos(angularDist) - Math.sin(lat1) * Math.sin(lat2)
    );

  return { lat: toDeg(lat2), lng: toDeg(lng2) };
}

/**
 * Diferencia angular más corta en (-180, 180] para rotar el mapa suavemente sin giros de 350°
 */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  const normFrom = ((fromDeg % 360) + 360) % 360;
  const normTo = ((toDeg % 360) + 360) % 360;
  return ((normTo - normFrom + 540) % 360) - 180;
}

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
 * Encuentra el vértice más cercano en una polilínea [lat, lng][] y la distancia en metros a él
 */
export function findClosestPolylinePoint(
  point: LatLng,
  polyline: [number, number][]
): { index: number; distanceMeters: number } {
  if (!polyline || polyline.length === 0) {
    return { index: 0, distanceMeters: Infinity };
  }

  let closestIndex = 0;
  let minDistance = Infinity;

  for (let i = 0; i < polyline.length; i++) {
    const dist = haversineMeters(point, { lat: polyline[i][0], lng: polyline[i][1] });
    if (dist < minDistance) {
      minDistance = dist;
      closestIndex = i;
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

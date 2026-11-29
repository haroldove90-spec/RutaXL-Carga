import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { LocateFixed } from 'lucide-react';
import { IncidentReport, LatLng, RouteResult } from '../types';

interface LeafletMapProps {
  center: LatLng;
  route: RouteResult | null;
  incidents: IncidentReport[];
  isNavigating: boolean;
  truckProgressIndex?: number;
  onRecenter?: () => void;
}

export const LeafletMap: React.FC<LeafletMapProps> = ({
  center,
  route,
  incidents,
  isNavigating,
  truckProgressIndex = 0,
  onRecenter,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  // Inicializar mapa Leaflet oscuro
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 11,
      zoomControl: false,
      attributionControl: true,
    });

    // TODO: Integrar HERE Map Tile API v3 (raster/vector dark truck layer) en producción
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Actualizar capas de ruta, marcadores de restricciones, casetas e incidencias
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (route && route.polyline.length > 0) {
      // Halo de contraste debajo de la polilínea
      const glowColor = !route.safe
        ? '#ef4444'
        : isNavigating
          ? '#06b6d4'
          : '#22c55e';

      const mainColor = !route.safe
        ? '#f87171'
        : isNavigating
          ? '#38bdf8'
          : '#22c55e';

      L.polyline(route.polyline, {
        color: glowColor,
        weight: 12,
        opacity: 0.24,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);

      const routeLine = L.polyline(route.polyline, {
        color: mainColor,
        weight: 5,
        opacity: 0.96,
        dashArray: !route.safe ? '10 10' : undefined,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);

      // En navegación activa, traza el tramo inmediato en verde brillante sobre cian
      if (isNavigating && route.safe && route.polyline.length >= 2) {
        const clampedIdx = Math.min(truckProgressIndex, route.polyline.length - 2);
        const segmentEnd = Math.min(route.polyline.length, clampedIdx + 15);
        const immediateSegment = route.polyline.slice(clampedIdx, segmentEnd);
        L.polyline(immediateSegment, {
          color: '#22c55e',
          weight: 6,
          opacity: 1,
          lineCap: 'round',
        }).addTo(group);
      }

      // Marcadores de casetas
      route.tollPoints.forEach((toll) => {
        const tollIcon = L.divIcon({
          html: `<div style="width:26px;height:26px;border-radius:8px;background:#2563eb;border:2px solid #93c5fd;display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,0.45);">$</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        L.marker([toll.coords.lat, toll.coords.lng], { icon: tollIcon })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.4;"><strong>${toll.name}</strong><br/><span style="color:#94a3b8;">Estimado: $${toll.estimatedCostMXN} MXN</span></div>`
          )
          .addTo(group);
      });

      // Marcadores de puentes bajos / restricciones evitadas
      route.avoidedRestrictions.forEach((rest) => {
        const bg = rest.severity === 'danger' ? '#dc2626' : '#f97316';
        const warnIcon = L.divIcon({
          html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};border:2px solid #fef08a;display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:800;box-shadow:0 4px 14px rgba(0,0,0,0.5);">!</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        L.marker([rest.coords.lat, rest.coords.lng], { icon: warnIcon })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.4;"><strong>${rest.title}</strong><br/><span style="color:#fdba74;">${rest.limitLabel}</span><br/><span style="color:#94a3b8;">${rest.location}</span></div>`
          )
          .addTo(group);
      });

      // Marcador de destino
      const destCoords = route.polyline[route.polyline.length - 1];
      const destIcon = L.divIcon({
        html: `<div style="display:flex;flex-direction:column;align-items:center;">
          <div style="padding:3px 8px;border-radius:6px;background:#111827;border:1px solid #334155;color:#f8fafc;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.5);margin-bottom:4px;">${route.destination.name.split(' (')[0]}</div>
          <div style="width:14px;height:14px;border-radius:9999px;background:#22c55e;border:3px solid #ffffff;box-shadow:0 0 12px rgba(34,197,94,0.8);"></div>
        </div>`,
        iconSize: [140, 42],
        iconAnchor: [70, 35],
      });
      L.marker(destCoords, { icon: destIcon }).addTo(group);

      // Marcador de camión (en origen o avanzando por la ruta durante navegación)
      const truckPoint = isNavigating
        ? route.polyline[Math.min(truckProgressIndex, route.polyline.length - 1)]
        : route.polyline[0];

      const truckIcon = L.divIcon({
        html: isNavigating
          ? `<div style="width:38px;height:38px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 18px rgba(37,99,235,0.85);">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="white"><path d="M12 2L19 21L12 17L5 21L12 2Z"/></svg>
             </div>`
          : `<div style="width:38px;height:38px;border-radius:9999px;background:#2563eb;border:3px solid #93c5fd;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(0,0,0,0.6);">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>
             </div>`,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      });
      L.marker(truckPoint, { icon: truckIcon }).addTo(group);

      // Ajustar vista del mapa
      if (isNavigating) {
        map.setView(truckPoint, 13, { animate: true, duration: 0.5 });
      } else {
        const bounds = routeLine.getBounds();
        map.fitBounds(bounds, {
          paddingTopLeft: [40, 110],
          paddingBottomRight: [40, 220],
          maxZoom: 12,
        });
      }
    } else {
      // Sin ruta aún: centrar en posición GPS
      const gpsIcon = L.divIcon({
        html: `<div style="width:20px;height:20px;border-radius:9999px;background:#3b82f6;border:3px solid #ffffff;box-shadow:0 0 16px rgba(59,130,246,0.9);"></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      L.marker([center.lat, center.lng], { icon: gpsIcon }).addTo(group);
      map.setView([center.lat, center.lng], 12);
    }

    // Marcadores de incidencias comunitarias reportadas por operadores
    incidents.forEach((inc) => {
      const colorMap: Record<IncidentReport['type'], { bg: string; text: string }> = {
        puente_bajo: { bg: '#f97316', text: '#111827' },
        calle_estrecha: { bg: '#facc15', text: '#111827' },
        bloqueo: { bg: '#ef4444', text: '#ffffff' },
        paradero_seguro: { bg: '#22c55e', text: '#052e16' },
        reten: { bg: '#eab308', text: '#111827' },
        accidente: { bg: '#f59e0b', text: '#111827' },
      };
      const palette = colorMap[inc.type] || { bg: '#f97316', text: '#111827' };
      const incIcon = L.divIcon({
        html: `<div style="padding:4px 9px;border-radius:9999px;background:${palette.bg};color:${palette.text};font-size:11px;font-weight:800;white-space:nowrap;border:2px solid #111827;box-shadow:0 4px 12px rgba(0,0,0,0.55);">${inc.label}</div>`,
        iconSize: [120, 28],
        iconAnchor: [60, 14],
      });
      L.marker([inc.coords.lat, inc.coords.lng], { icon: incIcon })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.4;"><strong>${inc.label}</strong><br/><span style="color:#cbd5e1;">${inc.comment || 'Reportado en cabina'}</span><br/><span style="color:#94a3b8;">${inc.reportedBy || 'Operador'} · ${inc.timestamp}</span></div>`
        )
        .addTo(group);
    });
  }, [route, incidents, isNavigating, truckProgressIndex, center]);

  // Asegurar redimensionado limpio cuando cambia el contenedor
  useEffect(() => {
    const timer = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [isNavigating]);

  const handleRecenterClick = () => {
    if (mapRef.current) {
      if (isNavigating && route) {
        const pt = route.polyline[Math.min(truckProgressIndex, route.polyline.length - 1)];
        mapRef.current.setView(pt, 13, { animate: true });
      } else {
        mapRef.current.setView([center.lat, center.lng], 12, { animate: true });
      }
    }
    onRecenter?.();
  };

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Botón flotante para recentrar GPS */}
      <button
        type="button"
        onClick={handleRecenterClick}
        aria-label="Centrar en ubicación actual"
        className={`absolute right-4 z-[450] w-12 h-12 rounded-full bg-[#1C212E]/95 border border-slate-700 text-slate-100 hover:text-white hover:border-slate-500 flex items-center justify-center shadow-xl active:scale-95 transition-all cursor-pointer ${
          isNavigating ? 'bottom-56 lg:bottom-8' : 'bottom-6'
        }`}
      >
        <LocateFixed className="w-5 h-5" />
      </button>
    </div>
  );
};

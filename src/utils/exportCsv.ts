import { TripRecord } from '../types';

/**
 * Neutraliza caracteres de inicio de fórmula (=, +, -, @, tab, CR) para evitar inyección CSV en Excel/Sheets
 */
function sanitizeCsvCell(raw: string | number | boolean | undefined | null): string {
  const str = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportTripsToCsv(trips: TripRecord[], filenamePrefix = 'ruta-pesada-historial'): void {
  const headers = [
    'Fecha Inicio',
    'Fecha Fin',
    'Estado',
    'Operador',
    'Económico',
    'Empresa',
    'Origen',
    'Destino',
    'Unidad',
    'Altura (m)',
    'Peso (t)',
    'Ejes',
    'HAZMAT',
    'Evitó Casetas',
    'Km Planeados',
    'Km Recorridos',
    'Duración Real (min)',
    'Casetas (MXN)',
    'Diésel (MXN)',
    'Otros Gastos (MXN)',
    'Total Gastos (MXN)',
    'Checklist Pre-Viaje',
    'Notas',
  ];

  const rows = trips.map((t) => {
    const totalExpenses =
      Number(t.actualTollsMXN || 0) +
      Number(t.dieselCostMXN || 0) +
      Number(t.otherExpensesMXN || 0);

    const statusLabel =
      t.status === 'completado'
        ? 'Completado'
        : t.status === 'cancelado'
          ? 'Cancelado'
          : 'En curso';

    return [
      new Date(t.startedAt).toLocaleString('es-MX'),
      t.finishedAt ? new Date(t.finishedAt).toLocaleString('es-MX') : '',
      statusLabel,
      t.driverName,
      t.economicNumber || '',
      t.companyName,
      t.originName,
      t.destinationName,
      t.truckName,
      t.truckHeight.toFixed(2),
      t.truckWeight,
      t.truckAxles,
      t.isHazmat ? 'Sí' : 'No',
      t.avoidTolls ? 'Sí' : 'No',
      t.plannedDistanceKm,
      t.actualDistanceKm,
      t.actualDurationMinutes,
      t.actualTollsMXN,
      t.dieselCostMXN,
      t.otherExpensesMXN,
      totalExpenses,
      t.checklistCompleted ? 'Completo' : 'Omitido',
      t.notes || '',
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  // BOM UTF-8 para acentos correctos en Excel
  const csvContent = `\uFEFF${headers.map(sanitizeCsvCell).join(',')}\n${rows.join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const today = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filenamePrefix}-${today}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

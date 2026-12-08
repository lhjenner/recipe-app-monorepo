import { formatWeightKg } from '../models/weightDisplay';
import type { DiaryGraph, DiaryGraphMode } from '../services/diaryApi';

type EnergyUnit = 'kcal' | 'kj' | 'both';

interface DiaryGraphDataTableProps {
  mode: DiaryGraphMode;
  points: DiaryGraph['points'];
  energyUnit: EnergyUnit;
}

function energyLabel(
  kcal: number | null,
  kj: number | null,
  unit: EnergyUnit,
): string {
  if (kcal === null || kj === null) return 'Energy unknown';
  if (unit === 'both') return `${kcal.toFixed(1)} kcal (${kj.toFixed(1)} kJ)`;
  return unit === 'kj' ? `${kj.toFixed(1)} kJ` : `${kcal.toFixed(1)} kcal`;
}

export default function DiaryGraphDataTable({
  mode, points, energyUnit,
}: DiaryGraphDataTableProps) {
  if (mode === 'weight') {
    return (
      <div className="diary-graph-table-scroll">
        <table className="diary-graph-table" aria-label="Weight graph data">
          <caption>Daily actual and estimated weights with the seven-calendar-day average.</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Weight</th>
              <th scope="col">Reading type</th>
              <th scope="col">7-day average</th>
              <th scope="col">Average details</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.date}>
                <th scope="row">{point.date}</th>
                <td>{point.weightKg === null ? 'Unavailable' : `${formatWeightKg(point.weightKg)} kg`}</td>
                <td>{point.isEstimated ? 'Estimated midpoint' : 'Actual reading'}</td>
                <td>{point.averageKg === null ? 'Unavailable' : `${formatWeightKg(point.averageKg)} kg`}</td>
                <td>{point.averageKg === null
                  ? 'No available values'
                  : `${point.averageDays} of 7 days; ${point.estimatedDays} estimated`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="diary-graph-table-scroll">
      <table className="diary-graph-table" aria-label="Energy graph data">
        <caption>Daily known energy totals. Dates without diary entries are omitted, not zero-filled.</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Daily energy</th>
            <th scope="col">Completeness</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.date}>
              <th scope="row">{point.date}</th>
              <td>{energyLabel(point.energyKcal, point.energyKj, energyUnit)}</td>
              <td>{point.completeness}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

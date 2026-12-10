import type { DiaryGraph } from '../services/diaryApi';

type EnergyUnit = 'kcal' | 'kj' | 'both';

interface DiaryGraphDataTableProps {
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
  points, energyUnit,
}: DiaryGraphDataTableProps) {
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

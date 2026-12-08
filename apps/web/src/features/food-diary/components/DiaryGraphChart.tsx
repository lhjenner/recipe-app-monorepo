import { useId } from 'react';
import { formatWeightKg } from '../models/weightDisplay';
import type { DiaryGraph, DiaryGraphMode } from '../services/diaryApi';

type GraphPoint = DiaryGraph['points'][number];
type EnergyUnit = 'kcal' | 'kj' | 'both';

interface DiaryGraphChartProps {
  mode: DiaryGraphMode;
  from: string;
  to: string;
  points: GraphPoint[];
  energyUnit: EnergyUnit;
}

const width = 900;
const height = 320;
const plot = { left: 70, right: 24, top: 20, bottom: 46 };

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 86_400_000;
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function dateLabel(date: string): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));
}

function energyValue(point: GraphPoint, unit: EnergyUnit): number | null {
  if (unit === 'kj') return point.energyKj;
  return point.energyKcal;
}

function valueLabel(value: number, mode: DiaryGraphMode, unit: EnergyUnit): string {
  return mode === 'weight'
    ? `${formatWeightKg(value)} kg`
    : `${value.toFixed(1)} ${unit === 'kj' ? 'kJ' : 'kcal'}`;
}

function segments(
  points: GraphPoint[],
  valueFor: (point: GraphPoint) => number | null,
): GraphPoint[][] {
  const result: GraphPoint[][] = [];
  let segment: GraphPoint[] = [];
  let previousDate: string | null = null;
  for (const point of points) {
    if (valueFor(point) === null) {
      if (segment.length > 0) result.push(segment);
      segment = [];
      previousDate = null;
      continue;
    }
    if (previousDate !== null && dayNumber(point.date) - dayNumber(previousDate) > 1) {
      if (segment.length > 0) result.push(segment);
      segment = [];
    }
    segment.push(point);
    previousDate = point.date;
  }
  if (segment.length > 0) result.push(segment);
  return result;
}

function pointsPath(
  points: GraphPoint[],
  valueFor: (point: GraphPoint) => number | null,
  xFor: (date: string) => number,
  yFor: (value: number) => number,
): string {
  return points.map((point, index) => {
    const value = valueFor(point)!;
    return `${index === 0 ? 'M' : 'L'} ${xFor(point.date)} ${yFor(value)}`;
  }).join(' ');
}

function WeightValues({ points }: { points: GraphPoint[] }) {
  return (
    <ul className="diary-graph-visually-hidden" aria-label="Weight graph values">
      {points.map((point) => (
        <li key={point.date}>
          {point.date}: {point.weightKg === null ? 'Weight unavailable'
            : `${formatWeightKg(point.weightKg)} kg, ${point.isEstimated ? 'estimated midpoint' : 'actual reading'}`};
          {' '}{point.averageKg === null ? 'Average unavailable'
            : `${formatWeightKg(point.averageKg)} kg 7-day average, ${point.averageDays} of 7 days, ${point.estimatedDays} estimated`}
        </li>
      ))}
    </ul>
  );
}

export default function DiaryGraphChart({
  mode, from, to, points, energyUnit,
}: DiaryGraphChartProps) {
  const titleId = useId();
  const endDate = dayNumber(to);
  const dateSpan = Math.max(1, endDate - dayNumber(from));
  const xFor = (date: string) =>
    plot.left + ((dayNumber(date) - dayNumber(from)) / dateSpan) * (width - plot.left - plot.right);
  const mainValue = (point: GraphPoint) => mode === 'weight'
    ? point.weightKg
    : energyValue(point, energyUnit);
  const averageValue = (point: GraphPoint) => mode === 'weight' ? point.averageKg : null;
  const values = points.flatMap((point) => [mainValue(point), averageValue(point)])
    .filter((value): value is number => value !== null);
  if (values.length === 0) return mode === 'weight' ? <WeightValues points={points} /> : null;

  let minimum = Math.min(...values);
  let maximum = Math.max(...values);
  if (minimum === maximum) {
    minimum -= mode === 'weight' ? 0.5 : 1;
    maximum += mode === 'weight' ? 0.5 : 1;
  }
  const padding = (maximum - minimum) * 0.08;
  minimum = Math.max(0, minimum - padding);
  maximum += padding;
  if (mode === 'energy') minimum = 0;
  const yFor = (value: number) =>
    plot.top + ((maximum - value) / Math.max(0.001, maximum - minimum))
      * (height - plot.top - plot.bottom);
  const mainSegments = segments(points, mainValue);
  const averageSegments = segments(points, averageValue);
  const tickDates = [...new Set([from, addDays(from, Math.floor(dateSpan / 2)), to])];
  const unitLabel = mode === 'weight'
    ? 'Weight in kilograms'
    : `Energy in ${energyUnit === 'kj' ? 'kilojoules' : 'kilocalories'}`;

  return (
    <figure className="diary-graph-figure">
      <svg
        className="diary-graph-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={titleId}
      >
        <title id={titleId}>{unitLabel} by calendar date</title>
        {[0, 1, 2, 3].map((index) => {
          const value = maximum - ((maximum - minimum) * index) / 3;
          const y = yFor(value);
          return (
            <g key={index}>
              <line className="diary-graph-gridline" x1={plot.left} x2={width - plot.right}
                y1={y} y2={y} />
              <text className="diary-graph-axis-label" x={plot.left - 10} y={y + 4}
                textAnchor="end">
                {valueLabel(value, mode, energyUnit)}
              </text>
            </g>
          );
        })}
        <line className="diary-graph-axis" x1={plot.left} x2={width - plot.right}
          y1={height - plot.bottom} y2={height - plot.bottom} />
        {tickDates.map((date) => (
          <text className="diary-graph-axis-label" key={date} x={xFor(date)}
            y={height - 16} textAnchor="middle">{dateLabel(date)}</text>
        ))}
        {mode === 'weight' && averageSegments.map((segment, index) => (
          <path className="diary-graph-average-line" key={`average-${index}`}
            d={pointsPath(segment, averageValue, xFor, yFor)} />
        ))}
        {mainSegments.map((segment, index) => (
          <path className={mode === 'weight' ? 'diary-graph-weight-line' : 'diary-graph-energy-line'}
            key={`series-${index}`} d={pointsPath(segment, mainValue, xFor, yFor)} />
        ))}
        {points.map((point) => {
          const main = mainValue(point);
          const average = averageValue(point);
          return (
            <g key={point.date}>
              {main !== null && (mode === 'weight' && point.isEstimated
                ? <rect className="diary-graph-estimated-marker" x={xFor(point.date) - 4}
                  y={yFor(main) - 4} width="8" height="8">
                  <title>{`${point.date}: ${valueLabel(main, mode, energyUnit)}, estimated midpoint`}</title>
                </rect>
                : mode === 'energy' && point.completeness === 'Partial'
                  ? <rect className="diary-graph-partial-marker" x={xFor(point.date) - 4}
                    y={yFor(main) - 4} width="8" height="8">
                    <title>{`${point.date}: ${valueLabel(main, mode, energyUnit)}, partial total`}</title>
                  </rect>
                  : <circle className={mode === 'weight'
                    ? 'diary-graph-actual-marker' : 'diary-graph-energy-marker'}
                    cx={xFor(point.date)} cy={yFor(main)} r="4">
                    <title>{`${point.date}: ${valueLabel(main, mode, energyUnit)}${mode === 'weight' ? ', actual' : ''}`}</title>
                  </circle>)}
              {average !== null && (
                <circle className="diary-graph-average-marker" cx={xFor(point.date)}
                  cy={yFor(average)} r="3">
                  <title>{`${point.date}: ${formatWeightKg(average)} kg rolling average, ${point.averageDays} of 7 days, ${point.estimatedDays} estimated`}</title>
                </circle>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption>
        <ul className="diary-graph-legend" aria-label={`${mode === 'weight' ? 'Weight' : 'Energy'} graph legend`}>
          <li>
            <svg viewBox="0 0 24 16" aria-hidden="true">
              <circle className={mode === 'weight' ? 'diary-graph-actual-marker' : 'diary-graph-energy-marker'}
                cx="12" cy="8" r="4" />
            </svg>
            {mode === 'weight' ? 'Actual reading' : 'Complete total'}
          </li>
          <li>
            <svg viewBox="0 0 24 16" aria-hidden="true">
              <rect className={mode === 'weight' ? 'diary-graph-estimated-marker' : 'diary-graph-partial-marker'}
                x="8" y="4" width="8" height="8" />
            </svg>
            {mode === 'weight' ? 'Estimated midpoint' : 'Partial total'}
          </li>
          {mode === 'weight' && <li>
            <svg viewBox="0 0 24 16" aria-hidden="true">
              <line className="diary-graph-average-line" x1="0" x2="24" y1="8" y2="8" />
              <circle className="diary-graph-average-marker" cx="12" cy="8" r="3" />
            </svg>
            7-day average
          </li>}
        </ul>
        {mode === 'energy' && <p>Days without entries or known energy are not drawn as zero.</p>}
      </figcaption>
      {mode === 'weight' && <WeightValues points={points} />}
    </figure>
  );
}

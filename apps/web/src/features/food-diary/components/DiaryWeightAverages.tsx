import { formatWeightKg } from '../models/weightDisplay';
import type { DiaryDay } from '../services/diaryApi';

interface DiaryWeightAveragesProps {
  current: DiaryDay['weightAverage'];
  previous: DiaryDay['previousWeightAverage'];
}

export default function DiaryWeightAverages({ current, previous }: DiaryWeightAveragesProps) {
  return (
    <dl className="food-diary-weight-averages" role="group" aria-label="Weight averages">
      {[{ label: '7-day average', average: current }, { label: 'Previous average', average: previous }]
        .map(({ label, average }) => (
          <div className="food-diary-weight-average" role="group" aria-label={label} key={label}>
            <dt>{label}</dt>
            <dd className="food-diary-average-value">
              {average.averageKg === null ? 'Unavailable' : `${formatWeightKg(average.averageKg)} kg`}
            </dd>
            {average.estimatedDays > 0 && (
              <dd className="food-diary-average-details">{average.estimatedDays} estimated</dd>
            )}
          </div>
        ))}
    </dl>
  );
}

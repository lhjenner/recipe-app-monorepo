import IconButton from '../../../shared/components/IconButton';
import { ChevronLeft, ChevronRight } from '../../../shared/components/icons';
import { getAucklandToday } from '../../grocery-list/models/groceryDate';

interface DiaryDateSelectorProps {
  date: string;
  onChange: (date: string) => void;
}

export default function DiaryDateSelector({ date, onChange }: DiaryDateSelectorProps) {
  const today = getAucklandToday();

  function stepDate(days: number) {
    const next = new Date(`${date}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + days);
    onChange(next.toISOString().slice(0, 10));
  }

  return (
    <div className="food-diary-field">
      <label htmlFor="diary-date">Date</label>
      <div className="food-diary-date-control" role="group" aria-label="Date navigation">
        <IconButton label="Previous day" tooltip="Previous day"
          icon={<ChevronLeft aria-hidden="true" />} variant="btn-secondary btn-mobile-icon"
          disabled={!date || date <= '0001-01-01'} onClick={() => stepDate(-1)} />
        <input id="diary-date" type="date" min="0001-01-01" max={today}
          value={date} onChange={(event) => onChange(event.target.value)} />
        <IconButton label="Next day" tooltip="Next day"
          icon={<ChevronRight aria-hidden="true" />} variant="btn-secondary btn-mobile-icon"
          disabled={!date || date >= today} onClick={() => stepDate(1)} />
      </div>
    </div>
  );
}

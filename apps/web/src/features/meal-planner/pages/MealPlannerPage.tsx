import { useEffect, useMemo, useState } from 'react';
import PageTitle from '../../../shared/components/PageTitle';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import MealPlannerDayCard from '../components/MealPlannerDayCard';
import {
  addCalendarDays,
  formatCalendarDate,
  getAucklandToday,
  getSevenDates,
  getWeekStart,
  parseCalendarDate,
  WEEKDAYS,
  type MealPlannerWeekday,
} from '../models/mealPlannerDates';
import {
  getMealPlannerPreference,
  getMealPlannerRange,
  updateMealPlannerPreference,
  type MealPlannerPreference,
  type MealPlannerRange,
} from '../services/mealPlannerApi';

function getWeekdayLabel(date: string): string {
  return new Intl.DateTimeFormat('en-NZ', {
    weekday: 'long', timeZone: 'UTC',
  }).format(parseCalendarDate(date));
}

function MealPlannerPage() {
  const isMobile = useIsMobile();
  const [today, setToday] = useState(getAucklandToday);
  const [preference, setPreference] = useState<MealPlannerPreference | null>(null);
  const [selectedStart, setSelectedStart] = useState<string | null>(null);
  const [range, setRange] = useState<MealPlannerRange | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  const [expandedCards, setExpandedCards] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const saved = await getMealPlannerPreference();
        if (!active) return;
        setPreference(saved);
        const start = getWeekStart(getAucklandToday(), saved.weekStart);
        setSelectedStart(start);
      } catch {
        if (active) setError('Could not load your meal planner preference.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedStart) return;
    let active = true;
    setLoading(true);
    setError('');
    const dates = getSevenDates(selectedStart);
    void getMealPlannerRange(dates[0], dates[6]).then((nextRange) => {
      if (active) setRange(nextRange);
    }).catch(() => {
      if (active) setError('Could not load meal planner data.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [selectedStart]);

  useEffect(() => {
    function refreshToday() {
      setToday(getAucklandToday());
    }
    const timer = window.setInterval(refreshToday, 30000);
    window.addEventListener('focus', refreshToday);
    document.addEventListener('visibilitychange', refreshToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshToday);
      document.removeEventListener('visibilitychange', refreshToday);
    };
  }, []);

  useEffect(() => {
    if (!selectedStart) return;
    if (isMobile) {
      const dates = getSevenDates(selectedStart);
      const todayIndex = dates.indexOf(today);
      setExpandedCards(new Set(dates.slice(todayIndex + 1)));
      return;
    }
    const dates = getSevenDates(selectedStart);
    const todayIndex = dates.indexOf(today);
    if (todayIndex === -1) {
      setExpandedRows(new Set([0, 1, 2]));
    } else if (todayIndex >= 3 && todayIndex <= 5) {
      setExpandedRows(new Set([1, 2]));
    } else if (todayIndex >= 6) {
      setExpandedRows(new Set([2]));
    } else {
      setExpandedRows(new Set([0, 1, 2]));
    }
  }, [isMobile, selectedStart, today]);

  const dates = useMemo(() => selectedStart ? getSevenDates(selectedStart) : [], [selectedStart]);
  const currentStart = preference ? getWeekStart(today, preference.weekStart) : null;
  const isCurrent = selectedStart !== null && selectedStart === currentStart;
  const rangeLabel = selectedStart
    ? `${formatCalendarDate(selectedStart)} - ${formatCalendarDate(addCalendarDays(selectedStart, 6))}${isCurrent ? ' (Current)' : ''}`
    : '';

  async function changeWeekStart(weekStart: MealPlannerWeekday) {
    if (!preference) return;
    setError('');
    try {
      const saved = await updateMealPlannerPreference(weekStart, preference.version);
      setPreference(saved);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the week start.');
    }
  }

  const rangeOptions = useMemo(() => {
    if (!preference) return [];
    const currentBase = getWeekStart(today, preference.weekStart);
    const centers = selectedStart ? [currentBase, selectedStart] : [currentBase];
    const options = new Set<string>();
    for (const center of centers) {
      for (let index = -104; index <= 104; index += 1) {
        options.add(addCalendarDays(center, index * 7));
      }
    }
    return [...options].sort();
  }, [preference, selectedStart, today]);

  function toggleRow(row: number) {
    setExpandedRows((previous) => {
      const next = new Set(previous);
      if (next.has(row)) next.delete(row); else next.add(row);
      return next;
    });
  }

  function toggleCard(date: string) {
    setExpandedCards((previous) => {
      const next = new Set(previous);
      if (next.has(date)) next.delete(date); else next.add(date);
      return next;
    });
  }

  return (
    <>
      <PageTitle title="Meal Planner" />
      <main className="app-main">
        <section className="app-page meal-planner-page" aria-labelledby="meal-planner-heading">
          <h1 id="meal-planner-heading">Meal Planner</h1>
          {error && <p role="alert" className="meal-planner-error">{error}</p>}
          {loading && <p role="status">Loading meal planner…</p>}
          {preference && selectedStart && (
            <>
              <div className="meal-planner-controls">
                <div className="meal-planner-field">
                  <label htmlFor="week-start">Week starts on</label>
                  <select id="week-start" className="dropdown" value={preference.weekStart}
                    onChange={(event) => void changeWeekStart(event.target.value as MealPlannerWeekday)}>
                    {WEEKDAYS.map((weekday) => <option key={weekday} value={weekday}>
                      {weekday.charAt(0).toUpperCase() + weekday.slice(1)}
                    </option>)}
                  </select>
                </div>
                <div className="meal-planner-range-control">
                  <button type="button" className="btn btn-secondary" aria-label="Previous week"
                    onClick={() => setSelectedStart(addCalendarDays(selectedStart, -7))}>Previous</button>
                  <div className="meal-planner-field">
                    <label htmlFor="week-range">Week range</label>
                    <select id="week-range" className="dropdown" value={selectedStart}
                      onChange={(event) => setSelectedStart(event.target.value)}>
                      {rangeOptions.map((option) => {
                        const end = addCalendarDays(option, 6);
                        const optionCurrent = option === currentStart;
                        return <option key={option} value={option}>
                          {formatCalendarDate(option)} - {formatCalendarDate(end)}{optionCurrent ? ' (Current)' : ''}
                        </option>;
                      })}
                    </select>
                  </div>
                  <button type="button" className="btn btn-secondary" aria-label="Next week"
                    onClick={() => setSelectedStart(addCalendarDays(selectedStart, 7))}>Next</button>
                </div>
              </div>
              <p className="meal-planner-selected-range" role="status">{rangeLabel}</p>
              <div className="meal-planner-grid">
                {dates.map((date, index) => {
                  const day = range?.days.find((candidate) => candidate.date === date);
                  if (!day) return null;
                  const row = Math.floor(index / 3);
                  const expanded = isMobile ? expandedCards.has(date) : expandedRows.has(row);
                  return (
                    <MealPlannerDayCard
                      key={date} day={day} weekdayLabel={getWeekdayLabel(date)}
                      isToday={date === today} expanded={expanded}
                      controlName={`the ${getWeekdayLabel(date)} card`}
                      onToggle={() => isMobile ? toggleCard(date) : toggleRow(row)} />
                  );
                })}
              </div>
            </>
          )}
        </section>
      </main>
    </>
  );
}

export default MealPlannerPage;

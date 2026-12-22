import { useEffect, useMemo, useRef, useState } from 'react';
import PageTitle from '../../../shared/components/PageTitle';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import MealPlannerBulkAdd from '../components/MealPlannerBulkAdd';
import MealPlannerClearWeek from '../components/MealPlannerClearWeek';
import MealPlannerDayCard from '../components/MealPlannerDayCard';
import { useMealPlannerDayActions } from '../hooks/useMealPlannerDayActions';
import { useMealPlannerDropFeedback } from '../hooks/useMealPlannerDropFeedback';
import { useMealPlannerTouchDrag } from '../hooks/useMealPlannerTouchDrag';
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
  const selectedStartRef = useRef(selectedStart);
  const [range, setRange] = useState<MealPlannerRange | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [expansionOverrides, setExpansionOverrides] = useState<Record<string, boolean>>({});
  const dayActions = useMealPlannerDayActions(selectedStart, setRange, setError);
  const dropFeedback = useMealPlannerDropFeedback();

  useEffect(() => {
    selectedStartRef.current = selectedStart;
  }, [selectedStart]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const saved = await getMealPlannerPreference();
        if (!active) return;
        setPreference(saved);
        const start = getWeekStart(getAucklandToday(), saved.weekStart);
        selectedStartRef.current = start;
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

  const dates = useMemo(() => selectedStart ? getSevenDates(selectedStart) : [], [selectedStart]);
  const currentStart = preference ? getWeekStart(today, preference.weekStart) : null;
  const isCurrent = selectedStart !== null && selectedStart === currentStart;
  const viewKey = `${selectedStart}:${today}:${isMobile ? 'mobile' : 'desktop'}`;
  const isRangeLoading = selectedStart !== null
    && range?.from !== selectedStart
    && error.length === 0;
  const visibleRange = range?.from === selectedStart ? range : null;
  const touchDrag = useMealPlannerTouchDrag(
    visibleRange?.days ?? [], dayActions, dropFeedback, setError,
  );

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

  function isRowExpanded(row: number): boolean {
    const key = `${viewKey}:row:${row}`;
    if (expansionOverrides[key] !== undefined) return expansionOverrides[key];
    if (!isCurrent) return true;
    const todayIndex = dates.indexOf(today);
    const todayRow = Math.floor(todayIndex / 3);
    return todayIndex === -1 || row >= todayRow;
  }

  function isCardExpanded(date: string, index: number): boolean {
    const key = `${viewKey}:card:${date}`;
    if (expansionOverrides[key] !== undefined) return expansionOverrides[key];
    if (!isCurrent) return true;
    const todayIndex = dates.indexOf(today);
    return todayIndex === -1 || index >= todayIndex;
  }

  function toggleRow(row: number) {
    const key = `${viewKey}:row:${row}`;
    setExpansionOverrides((previous) => ({ ...previous, [key]: !isRowExpanded(row) }));
  }

  function toggleCard(date: string) {
    const index = dates.indexOf(date);
    const key = `${viewKey}:card:${date}`;
    setExpansionOverrides((previous) => ({ ...previous, [key]: !isCardExpanded(date, index) }));
  }

  function selectWeek(start: string) {
    setError('');
    selectedStartRef.current = start;
    setSelectedStart(start);
  }

  function updateSelectedRange(nextRange: MealPlannerRange) {
    if (nextRange.from === selectedStartRef.current) setRange(nextRange);
  }

  return (
    <>
      <PageTitle title="Meal Planner" />
      <main className="app-main">
        <section className="app-page meal-planner-page" aria-labelledby="meal-planner-heading">
          <h1 id="meal-planner-heading">Meal Planner</h1>
          {error && <p role="alert" className="meal-planner-error">{error}</p>}
          {(loading || isRangeLoading) && <p role="status">Loading meal planner…</p>}
          {preference && selectedStart && (
            <>
              <div className="meal-planner-controls">
                <div className={`meal-planner-range-control${!isCurrent ? ' has-today' : ''}`}>
                  <button type="button" className="btn btn-secondary meal-planner-previous-week"
                    aria-label="Previous week"
                    onClick={() => selectWeek(addCalendarDays(selectedStart, -7))}>Previous</button>
                  <div className="meal-planner-field">
                    <label htmlFor="week-range">Week range</label>
                    <select id="week-range" className="dropdown" value={selectedStart}
                      onChange={(event) => selectWeek(event.target.value)}>
                      {rangeOptions.map((option) => {
                        const end = addCalendarDays(option, 6);
                        const optionCurrent = option === currentStart;
                        return <option key={option} value={option}>
                          {formatCalendarDate(option)} - {formatCalendarDate(end)}{optionCurrent ? ' (Current)' : ''}
                        </option>;
                      })}
                    </select>
                  </div>
                  <button type="button" className="btn btn-secondary meal-planner-next-week" aria-label="Next week"
                    onClick={() => selectWeek(addCalendarDays(selectedStart, 7))}>Next</button>
                  {!isCurrent && currentStart && (
                    <button type="button" className="btn btn-secondary meal-planner-today"
                      onClick={() => selectWeek(currentStart)}>Today</button>
                  )}
                </div>
                <div className="meal-planner-week-settings">
                  <div className="meal-planner-field">
                    <label htmlFor="week-start">Week starts on</label>
                    <select id="week-start" className="dropdown" value={preference.weekStart}
                      onChange={(event) => void changeWeekStart(event.target.value as MealPlannerWeekday)}>
                      {WEEKDAYS.map((weekday) => <option key={weekday} value={weekday}>
                        {weekday.charAt(0).toUpperCase() + weekday.slice(1)}
                      </option>)}
                    </select>
                  </div>
                  <MealPlannerBulkAdd key={`bulk-add:${selectedStart}`} start={selectedStart} range={visibleRange} />
                  <MealPlannerClearWeek
                    key={selectedStart}
                    start={selectedStart}
                    onRangeChanged={updateSelectedRange}
                  />
                </div>
              </div>
              <div
                className="meal-planner-grid"
                onDragStart={dropFeedback.start}
                onDragOverCapture={dropFeedback.over}
                onDragLeave={dropFeedback.leave}
                onDropCapture={dropFeedback.clearHighlight}
                onDragEnd={dropFeedback.finish}
                onPointerDown={touchDrag.start}
                onPointerMove={touchDrag.move}
                onPointerUp={touchDrag.end}
                onPointerCancel={touchDrag.cancel}
                onLostPointerCapture={touchDrag.cancel}
              >
                {dates.map((date, index) => {
                  const day = visibleRange?.days.find((candidate) => candidate.date === date);
                  if (!day) return null;
                  const row = Math.floor(index / 3);
                  const expanded = isMobile
                    ? isCardExpanded(date, index)
                    : isRowExpanded(row);
                  return (
                    <MealPlannerDayCard
                      key={date} day={day} weekdayLabel={getWeekdayLabel(date)}
                      isToday={date === today} expanded={expanded}
                      controlName={`the ${getWeekdayLabel(date)} card`}
                      onToggle={() => isMobile ? toggleCard(date) : toggleRow(row)}
                      onAddRecipe={dayActions.addRecipe}
                      onRemoveRecipe={dayActions.removeRecipe}
                      onSaveNote={dayActions.saveNote}
                      onMoveRecipe={dayActions.moveRecipe}
                      onSwapRecipes={dayActions.swapRecipes}
                      onSwapDays={dayActions.swapDays}
                      onSwapNotes={dayActions.swapNotes} />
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

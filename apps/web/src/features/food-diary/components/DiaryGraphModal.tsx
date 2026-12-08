import { useRef, useState, type RefObject } from 'react';
import ModalContainer from '../../../shared/components/ModalContainer';
import { getAucklandToday } from '../../grocery-list/models/groceryDate';
import DiaryGraphChart from './DiaryGraphChart';
import DiaryGraphDataTable from './DiaryGraphDataTable';
import { useDiaryGraph } from '../hooks/useDiaryGraph';
import type { DiaryGraph, DiaryGraphMode } from '../services/diaryApi';

type Preset = '7' | '30' | '90' | 'custom';
type EnergyUnit = 'kcal' | 'kj' | 'both';

interface DateRange {
  from: string;
  to: string;
}

interface DiaryGraphModalProps {
  profileId: string;
  profileName: string;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

function addCalendarDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function defaultRange(): DateRange {
  const today = getAucklandToday();
  return { from: addCalendarDays(today, -29), to: today };
}

function rangeFor(days: 7 | 30 | 90): DateRange {
  const today = getAucklandToday();
  return { from: addCalendarDays(today, -(days - 1)), to: today };
}

function matchesIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp)
    && new Date(timestamp).toISOString().slice(0, 10) === value;
}

export default function DiaryGraphModal({
  profileId, profileName, returnFocusRef, onClose,
}: DiaryGraphModalProps) {
  const [mode, setMode] = useState<DiaryGraphMode>('weight');
  const [energyUnit, setEnergyUnit] = useState<EnergyUnit>('kcal');
  const [preset, setPreset] = useState<Preset>('30');
  const [customOpen, setCustomOpen] = useState(false);
  const [customVisible, setCustomVisible] = useState(false);
  const customButton = useRef<HTMLButtonElement>(null);
  const [range, setRange] = useState<DateRange>(defaultRange);
  const [draftRange, setDraftRange] = useState<DateRange>(defaultRange);
  const [rangeError, setRangeError] = useState('');
  const cache = useRef(new Map<string, DiaryGraph>());
  const { data, previousData, error, loading } = useDiaryGraph(
    profileId,
    mode,
    range.from,
    range.to,
    cache,
  );
  const pointCount = data?.points.length ?? 0;
  const graphData = data ?? previousData;
  const hasKnownEnergy = data?.points.some((point) => point.energyKcal !== null) ?? false;

  function applyPreset(days: 7 | 30 | 90) {
    const next = rangeFor(days);
    setRange(next);
    setDraftRange(next);
    setPreset(days === 7 ? '7' : days === 30 ? '30' : '90');
    setCustomOpen(false);
    setRangeError('');
  }

  function toggleCustomRange() {
    if (!customOpen) setCustomVisible(true);
    setCustomOpen(!customOpen);
    setRangeError('');
  }

  function applyCustomRange() {
    if (!matchesIsoDate(draftRange.from) || !matchesIsoDate(draftRange.to)) {
      setRangeError('Enter a valid start and end date.');
      return;
    }
    if (draftRange.from > draftRange.to) {
      setRangeError('Start date must be on or before end date.');
      return;
    }
    setRange(draftRange);
    setPreset('custom');
    setCustomOpen(false);
    setRangeError('');
    customButton.current?.focus();
  }

  return (
    <ModalContainer labelledBy="diary-graph-title" className="diary-graph-dialog"
      initialFocusSelector="#diary-graph-weight-mode" returnFocusRef={returnFocusRef} locked={false} onClose={onClose}>
      <div className="diary-graph-content">
        <div className="diary-graph-header">
          <h2 id="diary-graph-title">{profileName} graph</h2>
          <button id="diary-graph-close" className="btn btn-danger-secondary" type="button"
            onClick={onClose}>Close</button>
        </div>
        <div className="diary-graph-controls">
          <div className="diary-graph-mode-controls" role="group" aria-label="Graph mode">
            <button id="diary-graph-weight-mode" className={`btn ${mode === 'weight' ? 'btn-primary' : 'btn-secondary'}`} type="button"
              aria-pressed={mode === 'weight'} onClick={() => setMode('weight')}>Weight</button>
            <button className={`btn ${mode === 'energy' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={mode === 'energy'}
              onClick={() => setMode('energy')}>Energy</button>
          </div>
          <div className="diary-graph-range-controls" role="group" aria-label="Date range">
            <button className={`btn ${preset === '7' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={preset === '7'}
              onClick={() => applyPreset(7)}>Last 7 days</button>
            <button className={`btn ${preset === '30' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={preset === '30'}
              onClick={() => applyPreset(30)}>Last 30 days</button>
            <button className={`btn ${preset === '90' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={preset === '90'}
              onClick={() => applyPreset(90)}>Last 90 days</button>
            <button ref={customButton} className={`btn ${preset === 'custom' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={preset === 'custom'}
              aria-expanded={customOpen} aria-controls={customVisible ? 'diary-graph-custom-range' : undefined}
              onClick={toggleCustomRange}>Custom range</button>
          </div>
          {customVisible && (
            <div id="diary-graph-custom-range"
              className={`diary-graph-custom-range-panel${customOpen ? '' : ' is-closing'}`}
              inert={!customOpen}
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget && !customOpen) setCustomVisible(false);
              }}>
              <div className="diary-graph-custom-range">
                <div className="food-diary-field">
                  <label htmlFor="diary-graph-start">Start date</label>
                  <input id="diary-graph-start" type="date" value={draftRange.from}
                    onChange={(event) => {
                      setDraftRange((current) => ({ ...current, from: event.target.value }));
                      setRangeError('');
                    }} />
                </div>
                <div className="food-diary-field">
                  <label htmlFor="diary-graph-end">End date</label>
                  <input id="diary-graph-end" type="date" value={draftRange.to}
                    onChange={(event) => {
                      setDraftRange((current) => ({ ...current, to: event.target.value }));
                      setRangeError('');
                    }} />
                </div>
                <button className="btn btn-secondary" type="button" onClick={applyCustomRange}>
                  Apply range
                </button>
              </div>
            </div>
          )}
          {rangeError && <p role="alert">{rangeError}</p>}
          {mode === 'energy' && (
            <div className="food-diary-field diary-graph-unit-control">
              <label htmlFor="diary-graph-units">Energy units</label>
              <select id="diary-graph-units" className="dropdown" value={energyUnit}
                onChange={(event) => {
                  const unit = event.currentTarget.value;
                  if (unit === 'kcal' || unit === 'kj' || unit === 'both') setEnergyUnit(unit);
                }}>
                <option value="kcal">kcal</option>
                <option value="kj">kJ</option>
                <option value="both">Both</option>
              </select>
            </div>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {loading && !graphData?.points.length && <p role="status">Loading graph…</p>}
        {!loading && !error && data && pointCount === 0 && (
          <p role="status">{mode === 'weight'
            ? 'No weight readings for this profile in this date range.'
            : 'No diary entries for this profile in this date range.'}</p>
        )}
        {!loading && !error && data && mode === 'energy' && pointCount > 0 && !hasKnownEnergy && (
          <p role="status">No known energy totals in this range. Unknown-entry days remain in the table.</p>
        )}
        {graphData && graphData.points.length > 0 && !error && (
          <div className={`diary-graph-result${loading ? ' is-loading' : ''}`}>
            {loading && <p className="diary-graph-loading-label" role="status">Loading graph…</p>}
            <div className="diary-graph-result-content" aria-hidden={loading || undefined} inert={loading}>
              <DiaryGraphChart mode={mode} from={graphData.from} to={graphData.to}
                points={graphData.points} energyUnit={energyUnit} />
              {mode === 'energy' && energyUnit === 'both' && (
                <p>Both mode shows one energy series with equivalent kcal and kJ values.</p>
              )}
              {mode === 'energy' && <DiaryGraphDataTable points={graphData.points} energyUnit={energyUnit} />}
            </div>
          </div>
        )}
      </div>
    </ModalContainer>
  );
}

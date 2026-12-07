import { useEffect, useState } from 'react';
import ModalContainer from '../../../shared/components/ModalContainer';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { deleteSavedMeal, listSavedMeals, type SavedMeal } from '../services/diaryApi';
import DiaryMealComposer from './DiaryMealComposer';

interface Props {
  profileId: string;
  date: string;
  onClose: () => void;
}

export default function SavedMealsManager({ profileId, date, onClose }: Props) {
  const [meals, setMeals] = useState<SavedMeal[]>([]);
  const [editing, setEditing] = useState<SavedMeal | null>(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [revision, setRevision] = useState(0);
  const { confirm, confirmDialog } = useConfirmDialog();

  useEffect(() => {
    const controller = new AbortController();
    void listSavedMeals(controller.signal).then((items) => {
      if (!controller.signal.aborted) { setMeals(items); setLoadError(''); setLoading(false); }
    }).catch((caught: unknown) => {
      if (!controller.signal.aborted) { setLoadError(caught instanceof Error ? caught.message : 'Could not load saved meals.'); setLoading(false); }
    });
    return () => controller.abort();
  }, [revision]);

  function reload() {
    setLoading(true);
    setLoadError('');
    setRevision((value) => value + 1);
  }

  async function remove(meal: SavedMeal) {
    if (!await confirm({
      title: 'Delete this saved meal?', message: `Delete ${toTitleCase(meal.name)}? Existing diary entries will not change.`,
      confirmLabel: 'Delete meal', tone: 'danger',
    })) return;
    setError(''); setDeleting(true);
    try { await deleteSavedMeal(meal.id, meal.version); reload(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not delete the saved meal.'); }
    finally { setDeleting(false); }
  }

  return <>
    <ModalContainer labelledBy="saved-meals-heading" className="food-diary-people-dialog"
      initialFocusSelector="#saved-meals-heading" locked={deleting} onClose={onClose}>
      <div className="food-diary-section">
        <h2 id="saved-meals-heading" tabIndex={-1}>Edit Meals</h2>
        {error && <p role="alert">{error}</p>}
        {loadError && <div>
          <p role="alert">{loadError}</p>
          <button type="button" className="btn btn-secondary" onClick={reload}>Retry loading meals</button>
        </div>}
        {loading && <p role="status">Loading saved meals…</p>}
        {!loading && !loadError && meals.length === 0 && <p>No saved meals.</p>}
        <ul className="food-diary-profiles">
          {meals.map((meal) => <li key={meal.id}>
            <span>{toTitleCase(meal.name)}</span>
            <div className="food-diary-profile-actions">
              <button type="button" className="btn btn-secondary" disabled={deleting || loading || !!loadError} onClick={() => setEditing(meal)}
                aria-label={`Edit ${toTitleCase(meal.name)}`}>Edit</button>
              <button type="button" className="btn btn-danger-secondary" disabled={deleting || loading || !!loadError} onClick={() => void remove(meal)}
                aria-label={`Delete ${toTitleCase(meal.name)}`}>Delete</button>
            </div>
          </li>)}
        </ul>
        <div className="food-diary-meal-actions">
          <button type="button" className="btn btn-danger-secondary" disabled={deleting} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </ModalContainer>
    {editing && <DiaryMealComposer profileId={profileId} date={date} templateMode template={editing}
      onSaved={() => {}} onTemplateSaved={reload}
      onClose={() => setEditing(null)} />}
    {confirmDialog}
  </>;
}

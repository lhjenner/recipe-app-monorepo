import { useRef, useState } from 'react';
import PageTitle from '../../../shared/components/PageTitle';
import { ChartLine, Check, Trash2 } from '../../../shared/components/icons';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { getAucklandToday } from '../../grocery-list/models/groceryDate';
import { formatWeightKg } from '../models/weightDisplay';
import {
  createDiaryProfile,
  deleteDiaryWeight,
  setDiaryWeight,
  DiaryApiError,
  type DiaryMeal,
} from '../services/diaryApi';
import { useDiaryDay, useDiaryProfiles } from '../hooks/useDiaryData';
import DiaryMealSection from '../components/DiaryMealSection';
import DiaryDateSelector from '../components/DiaryDateSelector';
import DiaryWeightAverages from '../components/DiaryWeightAverages';
import DiaryGraphModal from '../components/DiaryGraphModal';
import DiaryPeopleModal from '../components/DiaryPeopleModal';
import DiaryMealComposer from '../components/DiaryMealComposer';
import SavedMealsManager from '../components/SavedMealsManager';
import RecordedMeals from '../components/RecordedMeals';
import DiaryCaloriesBanner from '../components/DiaryCaloriesBanner';

interface FoodDiaryPageProps {
  userId: string;
}

function FoodDiaryPage({ userId }: FoodDiaryPageProps) {
  const isMobile = useIsMobile();
  const preferenceKey = `recipe-app:food-diary:selected-profile:${userId}`;
  const { profiles, selectedId, loading, error: profileError, selectProfile, reloadProfiles } =
    useDiaryProfiles(preferenceKey);
  const [date, setDate] = useState(getAucklandToday);
  const { day, error: dayError, reloadDay } = useDiaryDay(selectedId, date);
  const [name, setName] = useState('');
  const [managingPeople, setManagingPeople] = useState(false);
  const [graphProfile, setGraphProfile] = useState<{ id: string; name: string } | null>(null);
  const graphButtonRef = useRef<HTMLButtonElement>(null);
  const [mealDialog, setMealDialog] = useState<'add' | 'create' | 'manage' | DiaryMeal | null>(null);
  const editingMeal = typeof mealDialog === 'object' ? mealDialog : null;
  const [weightDraft, setWeightDraft] = useState<{
    profileId: string;
    date: string;
    value: string;
  } | null>(null);
  const [mutationError, setError] = useState('');
  const { confirm, confirmDialog } = useConfirmDialog();
  const error = mutationError || profileError || dayError;
  const weight = weightDraft?.profileId === selectedId && weightDraft.date === date
    ? weightDraft.value
    : day?.weightKg == null ? '' : formatWeightKg(day.weightKg);

  async function createProfile() {
    setError('');
    try {
      const profile = await createDiaryProfile(name);
      setName('');
      reloadProfiles(profile.id);
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not create the profile.');
    }
  }

  async function saveWeight() {
    if (!selectedId) return;
    setError('');
    const parsed = Number(weight);
    if (!Number.isFinite(parsed)) {
      setError('Enter a valid weight in kilograms.');
      return;
    }
    try {
      await setDiaryWeight(selectedId, date, parsed, day?.weightVersion ?? null);
      setWeightDraft(null);
      reloadDay();
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not save the weight.');
    }
  }

  async function removeWeight() {
    const version = day?.weightVersion;
    if (!selectedId || version == null) return;
    const confirmed = await confirm({
      title: 'Delete this weight record?',
      message: 'This removes the actual measurement for the selected date.',
      confirmLabel: 'Delete weight',
      tone: 'danger',
    });
    if (!confirmed) return;

    setError('');
    try {
      await deleteDiaryWeight(selectedId, date, version);
      setWeightDraft({ profileId: selectedId, date, value: '' });
      reloadDay();
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not delete the weight.');
    }
  }

  const activeProfiles = profiles.filter((profile) => profile.archivedAtUtc === null);
  const selected = profiles.find((profile) => profile.id === selectedId);
  const graphButton = selected && (
    <button ref={graphButtonRef} className="btn btn-secondary btn-responsive-icon" type="button"
      aria-label="View Graph" title="View Graph" aria-haspopup="dialog"
      onClick={() => setGraphProfile({ id: selected.id, name: toTitleCase(selected.displayName) })}>
      <ChartLine aria-hidden="true" />
      <span className="icon-button-label">View Graph</span>
    </button>
  );

  return (
    <>
      <PageTitle title="Food Diary" />
      <main className="app-main">
        <section className="app-page food-diary-page" aria-labelledby="food-diary-heading">
          <h1 id="food-diary-heading">Food Diary</h1>
          {error && <p role="alert">{error}</p>}
          {loading && <p role="status">Loading profiles…</p>}
          {!loading && profiles.length === 0 && (
            <div className="food-diary-section" role="status">
              <p>Create or restore a profile to start recording food and weight.</p>
              <div className="food-diary-form-row">
                <div className="food-diary-field">
                  <label htmlFor="new-profile">Profile name</label>
                  <input id="new-profile" value={name} onBlur={() => setName(toTitleCase(name))}
                    onChange={(event) => setName(event.target.value)} />
                </div>
                <button className="btn btn-primary" type="button" onClick={createProfile}
                  disabled={!name.trim()}>Create profile</button>
              </div>
            </div>
          )}
          {((!loading && profiles.length > 0) || managingPeople) && (
            <div className="food-diary-controls">
              <div className="food-diary-profile-controls">
              <div className="food-diary-form-row">
                <div className="food-diary-field">
                  <div className={`food-diary-profile-input-row${isMobile && selected ? ' has-graph-action' : ''}`}>
                    <div className="food-diary-profile-label">
                      <label htmlFor="diary-profile">Profile</label>
                      <button className="btn btn-link" type="button" aria-haspopup="dialog"
                        onClick={() => setManagingPeople(true)}>Manage</button>
                    </div>
                    <select id="diary-profile" className="dropdown" value={selectedId}
                      disabled={loading || activeProfiles.length === 0}
                      onChange={(event) => selectProfile(event.target.value)}>
                      {activeProfiles.length === 0 && <option value="">No active people</option>}
                      {activeProfiles.map((profile) => (
                        <option key={profile.id} value={profile.id}>{toTitleCase(profile.displayName)}</option>
                      ))}
                    </select>
                    {isMobile && graphButton}
                  </div>
                </div>
                {activeProfiles.length > 0 && <DiaryDateSelector date={date} onChange={setDate} />}
              </div>
              {activeProfiles.length > 0 && <div
                className={`food-diary-template-actions${!isMobile && selected ? ' has-graph-action' : ''}`}
                role="group" aria-label={isMobile ? 'Meal actions' : 'Diary actions'}>
                <button className="btn btn-primary" type="button" onClick={() => setMealDialog('create')}>Create Meal</button>
                <button className="btn btn-secondary" type="button" onClick={() => setMealDialog('manage')}>Edit Meals</button>
                {!isMobile && graphButton}
              </div>}
              {!isMobile && day && <DiaryCaloriesBanner meals={day.meals} />}
              </div>
              {!loading && selected?.archivedAtUtc === null && (
                <section className="food-diary-section" aria-label="Actual weight">
                  <h2 id="diary-weight-heading">Weight (kg)</h2>
                  <div className="food-diary-weight-content">
                    <div className="food-diary-form-row food-diary-weight-row">
                      <div className="food-diary-field">
                        <input id="diary-weight" type="number" min="0.1" max="200" step="0.1"
                          aria-labelledby="diary-weight-heading"
                          value={weight}
                          onChange={(event) => setWeightDraft({
                            profileId: selectedId,
                            date,
                            value: event.target.value,
                          })} />
                      </div>
                      <button className="btn btn-primary btn-responsive-icon" type="button"
                        aria-label="Save weight" title="Save weight" onClick={saveWeight}>
                        <Check aria-hidden="true" />
                        <span className="icon-button-label">Save weight</span>
                      </button>
                      {day?.weightVersion != null && (
                        <button className="btn btn-danger-secondary btn-responsive-icon" type="button"
                          aria-label="Delete weight" title="Delete weight" onClick={() => void removeWeight()}>
                          <Trash2 aria-hidden="true" />
                          <span className="icon-button-label">Delete weight</span>
                        </button>
                      )}
                    </div>
                    {day && (
                      <DiaryWeightAverages current={day.weightAverage} previous={day.previousWeightAverage} />
                    )}
                    {isMobile && day && <DiaryCaloriesBanner meals={day.meals} />}
                  </div>
                </section>
              )}
            </div>
          )}
          {!loading && profiles.length > 0 && activeProfiles.length === 0 && (
            <div className="warning-banner" role="status">
              <p>Create or restore a profile to start recording food and weight.</p>
            </div>
          )}
          {!loading && activeProfiles.length > 0 && (
            <>
              {day && day.meals.length === 0 && (
                <div className="warning-banner" role="status">
                  <p>No meals recorded for this date.</p>
                </div>
              )}
              {day && day.meals.length > 0 && <RecordedMeals meals={day.meals} onChanged={reloadDay} onEdit={setMealDialog} />}
              {selected?.archivedAtUtc === null && (
                <DiaryMealSection onOpen={() => setMealDialog('add')} />
              )}
            </>
          )}
        </section>
      </main>
      {managingPeople && (
        <DiaryPeopleModal profiles={profiles} loading={loading} loadError={profileError}
          onChanged={reloadProfiles} onClose={() => setManagingPeople(false)} />
      )}
      {mealDialog === 'manage' && <SavedMealsManager profileId={selectedId} date={date}
        onClose={() => setMealDialog(null)} />}
      {graphProfile && <DiaryGraphModal profileId={graphProfile.id} profileName={graphProfile.name} returnFocusRef={graphButtonRef}
        onClose={() => setGraphProfile(null)} />}
      {(mealDialog === 'add' || mealDialog === 'create' || editingMeal) && <DiaryMealComposer
        profileId={selectedId} date={date} templateMode={mealDialog === 'create'}
        meal={editingMeal ?? undefined}
        onSaved={reloadDay} onClose={() => setMealDialog(null)} />}
      {confirmDialog}
    </>
  );
}

export default FoodDiaryPage;

import { useState } from 'react';
import PageTitle from '../../../shared/components/PageTitle';
import { Check, Trash2 } from '../../../shared/components/icons';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { getAucklandToday } from '../../grocery-list/models/groceryDate';
import { formatWeightKg } from '../models/weightDisplay';
import {
  createDiaryProfile,
  deleteDiaryMeal,
  deleteDiaryWeight,
  renameDiaryProfile,
  setDiaryProfileArchived,
  setDiaryWeight,
  type DiaryProfile,
  DiaryApiError,
} from '../services/diaryApi';
import { useDiaryDay, useDiaryProfiles } from '../hooks/useDiaryData';
import DiaryMealSection from '../components/DiaryMealSection';

interface FoodDiaryPageProps {
  userId: string;
}

function FoodDiaryPage({ userId }: FoodDiaryPageProps) {
  const preferenceKey = `recipe-app:food-diary:selected-profile:${userId}`;
  const { profiles, selectedId, loading, error: profileError, selectProfile, reloadProfiles } =
    useDiaryProfiles(preferenceKey);
  const [date, setDate] = useState(getAucklandToday);
  const { day, error: dayError, reloadDay } = useDiaryDay(selectedId, date);
  const [name, setName] = useState('');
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

  async function renameProfile(profile: DiaryProfile) {
    const nextName = window.prompt('Profile name', profile.displayName);
    if (!nextName) return;
    setError('');
    try {
      await renameDiaryProfile(profile.id, nextName, profile.version);
      reloadProfiles(profile.id);
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not rename the profile.');
    }
  }

  async function changeArchive(profile: DiaryProfile) {
    setError('');
    const archived = profile.archivedAtUtc !== null;
    try {
      await setDiaryProfileArchived(profile.id, !archived);
      reloadProfiles(profile.id);
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not update the profile.');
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
          {!loading && activeProfiles.length > 0 && (
            <>
              <div className="food-diary-form-row">
                <div className="food-diary-field">
                  <label htmlFor="diary-profile">Profile</label>
                  <select id="diary-profile" className="dropdown" value={selectedId}
                    onChange={(event) => selectProfile(event.target.value)}>
                    {activeProfiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>{toTitleCase(profile.displayName)}</option>
                    ))}
                  </select>
                </div>
                <div className="food-diary-field">
                  <label htmlFor="diary-date">Date</label>
                  <input id="diary-date" type="date" max={getAucklandToday()}
                    value={date} onChange={(event) => setDate(event.target.value)} />
                </div>
              </div>
              {selected?.archivedAtUtc === null && (
                <section className="food-diary-section" aria-label="Actual weight">
                  <h2>Weight</h2>
                  <div className="food-diary-form-row food-diary-weight-row">
                    <div className="food-diary-field">
                      <label htmlFor="diary-weight">Weight (kg)</label>
                      <input id="diary-weight" type="number" min="0.1" max="200" step="0.1"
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
                  {day?.weightKg !== null && day?.weightKg !== undefined && (
                    <p>Actual measurement: {formatWeightKg(day.weightKg)} kg</p>
                  )}
                  {day && (
                    <p>
                      {day.weightAverage.averageKg === null
                        ? `Seven-day average: unavailable (${day.weightAverage.availableDays} of 7 days).`
                        : `Seven-day average: ${formatWeightKg(day.weightAverage.averageKg)} kg `
                          + `(${day.weightAverage.availableDays} of 7 days, `
                          + `${day.weightAverage.estimatedDays} estimated).`}
                    </p>
                  )}
                </section>
              )}
              {day && day.meals.length === 0 && <p role="status">No meals recorded for this date.</p>}
              {day && day.meals.length > 0 && (
                <section className="food-diary-section" aria-label="Recorded meals">
                  {day.meals.map((meal) => (
                    <article className="food-diary-meal" key={meal.id}>
                      <div className="food-diary-meal-heading">
                        <h2>{meal.mealNumber}. {meal.localTime}</h2>
                        <button className="btn btn-danger-secondary" type="button"
                          onClick={async () => {
                            const confirmed = await confirm({
                              title: 'Delete this meal?',
                              message: 'This removes the meal and all of its entries.',
                              confirmLabel: 'Delete meal',
                              tone: 'danger',
                            });
                            if (!confirmed) return;
                            setError('');
                            try {
                              await deleteDiaryMeal(meal.id);
                              reloadDay();
                            } catch (caught) {
                              setError(caught instanceof DiaryApiError
                                ? caught.message
                                : 'Could not delete the meal.');
                            }
                          }}>Delete meal</button>
                      </div>
                      <ul className="food-diary-entry-list">
                        {meal.entries.map((entry) => {
                          let kcal: number | null = null;
                          let kj: number | null = null;
                          if (entry.energySnapshotJson) {
                            try {
                              const snapshot = JSON.parse(entry.energySnapshotJson) as
                                { kcal?: number; kj?: number };
                              kcal = typeof snapshot.kcal === 'number' ? snapshot.kcal : null;
                              kj = typeof snapshot.kj === 'number' ? snapshot.kj : null;
                            } catch {
                              kcal = null;
                            }
                          }
                          return (
                            <li key={entry.id}>
                              <span>{toTitleCase(entry.displayDescription)}</span>
                              <span>
                                {kcal === null
                                  ? entry.completeness === 'Unknown'
                                    ? 'Energy unknown'
                                    : 'Known subtotal, incomplete'
                                  : `${kcal.toFixed(1)} kcal / ${kj?.toFixed(1) ?? '—'} kJ`}
                              </span>
                              {entry.completeness !== 'Complete' && (
                                <span>{entry.completeness}</span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </article>
                  ))}
                </section>
              )}
              {selected?.archivedAtUtc === null && (
                <DiaryMealSection key={`${userId}:${selected.id}:${date}`}
                  profileId={selected.id} profileName={selected.displayName} date={date} onSaved={reloadDay} />
              )}
            </>
          )}
          {!loading && profiles.length > 0 && (
            <section className="food-diary-section" aria-labelledby="manage-profiles-heading">
              <h2 id="manage-profiles-heading">Manage people</h2>
              <div className="food-diary-form-row">
                <div className="food-diary-field">
                  <label htmlFor="new-profile-name">Add person</label>
                  <input id="new-profile-name" value={name} onBlur={() => setName(toTitleCase(name))}
                    onChange={(event) => setName(event.target.value)} />
                </div>
                <button className="btn btn-secondary" type="button" onClick={createProfile}
                  disabled={!name.trim()}>Add person</button>
              </div>
              <ul className="food-diary-profiles">
                {profiles.map((profile) => (
                  <li key={profile.id}>
                    <span>{toTitleCase(profile.displayName)}
                      {profile.archivedAtUtc ? ' (Archived)' : ''}</span>
                    <div className="food-diary-profile-actions">
                      <button className="btn btn-secondary" type="button" onClick={() => void renameProfile(profile)}>Rename</button>
                      <button className="btn btn-secondary" type="button" onClick={() => void changeArchive(profile)}>
                        {profile.archivedAtUtc ? 'Restore' : 'Archive'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>
      </main>
      {confirmDialog}
    </>
  );
}

export default FoodDiaryPage;

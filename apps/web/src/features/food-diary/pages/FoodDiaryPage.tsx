import { useEffect, useState } from 'react';
import PageTitle from '../../../shared/components/PageTitle';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { getAucklandToday } from '../../grocery-list/models/groceryDate';
import {
  createDiaryProfile,
  getDiaryDay,
  listDiaryProfiles,
  renameDiaryProfile,
  setDiaryProfileArchived,
  setDiaryWeight,
  type DiaryProfile,
  type DiaryDay,
  DiaryApiError,
} from '../services/diaryApi';

interface FoodDiaryPageProps {
  userId: string;
}

function FoodDiaryPage({ userId }: FoodDiaryPageProps) {
  const preferenceKey = `recipe-app:food-diary:selected-profile:${userId}`;
  const [profiles, setProfiles] = useState<DiaryProfile[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [date, setDate] = useState(getAucklandToday);
  const [day, setDay] = useState<DiaryDay | null>(null);
  const [name, setName] = useState('');
  const [weight, setWeight] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function reloadProfiles(preferredId?: string) {
    setLoading(true);
    setError('');
    try {
      const result = await listDiaryProfiles(true);
      setProfiles(result);
      const remembered = preferredId ?? window.localStorage.getItem(preferenceKey);
      const active = result.filter((profile) => profile.archivedAtUtc === null);
      const rememberedActive = active.find((profile) => profile.id === remembered);
      setSelectedId(rememberedActive?.id ?? active[0]?.id ?? '');
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not load profiles.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reloadProfiles();
  }, [preferenceKey]);

  useEffect(() => {
    if (!selectedId) {
      setDay(null);
      return;
    }
    void getDiaryDay(selectedId, date)
      .then(setDay)
      .catch((caught) => setError(caught instanceof DiaryApiError ? caught.message : 'Could not load the diary.'));
  }, [selectedId, date]);

  function selectProfile(id: string) {
    setSelectedId(id);
    window.localStorage.setItem(preferenceKey, id);
  }

  async function createProfile() {
    try {
      const profile = await createDiaryProfile(name);
      setName('');
      await reloadProfiles(profile.id);
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not create the profile.');
    }
  }

  async function renameProfile(profile: DiaryProfile) {
    const nextName = window.prompt('Profile name', profile.displayName);
    if (!nextName) return;
    try {
      await renameDiaryProfile(profile.id, nextName, profile.version);
      await reloadProfiles(profile.id);
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not rename the profile.');
    }
  }

  async function changeArchive(profile: DiaryProfile) {
    const archived = profile.archivedAtUtc !== null;
    try {
      await setDiaryProfileArchived(profile.id, !archived);
      await reloadProfiles(profile.id);
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not update the profile.');
    }
  }

  async function saveWeight() {
    if (!selectedId) return;
    const parsed = Number(weight);
    if (!Number.isFinite(parsed)) {
      setError('Enter a valid weight in kilograms.');
      return;
    }
    try {
      await setDiaryWeight(selectedId, date, parsed, day?.weightVersion ?? null);
      setWeight('');
      setDay(await getDiaryDay(selectedId, date));
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not save the weight.');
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
                  <div className="food-diary-form-row">
                    <div className="food-diary-field">
                      <label htmlFor="diary-weight">Weight (kg)</label>
                      <input id="diary-weight" type="number" min="0.001" max="999.999" step="0.001"
                        value={weight} onChange={(event) => setWeight(event.target.value)} />
                    </div>
                    <button className="btn btn-primary" type="button" onClick={saveWeight}>Save weight</button>
                  </div>
                  {day?.weightKg !== null && day?.weightKg !== undefined && (
                    <p>{day.weightKg.toFixed(3)} kg</p>
                  )}
                </section>
              )}
              {day && day.meals.length === 0 && <p role="status">No meals recorded for this date.</p>}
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
    </>
  );
}

export default FoodDiaryPage;

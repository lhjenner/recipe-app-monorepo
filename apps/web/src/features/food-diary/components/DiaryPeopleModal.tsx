import { useState } from 'react';
import ModalContainer from '../../../shared/components/ModalContainer';
import { toTitleCase } from '../../../shared/utils/titleCase';
import {
  createDiaryProfile,
  DiaryApiError,
  renameDiaryProfile,
  setDiaryProfileArchived,
  type DiaryProfile,
} from '../services/diaryApi';

interface DiaryPeopleModalProps {
  profiles: DiaryProfile[];
  loading: boolean;
  loadError: string;
  onChanged: (preferredId?: string) => void;
  onClose: () => void;
}

export default function DiaryPeopleModal({
  profiles, loading, loadError, onChanged, onClose,
}: DiaryPeopleModalProps) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ profile: DiaryProfile; name: string } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const locked = saving || loading;

  async function addPerson() {
    setError('');
    setSaving(true);
    try {
      const profile = await createDiaryProfile(toTitleCase(name));
      setName('');
      onChanged(profile.id);
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not create the profile.');
    } finally {
      setSaving(false);
    }
  }

  async function saveName() {
    if (!editing) return;
    setError('');
    setSaving(true);
    try {
      await renameDiaryProfile(editing.profile.id, toTitleCase(editing.name), editing.profile.version);
      setEditing(null);
      onChanged(editing.profile.id);
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not rename the profile.');
    } finally {
      setSaving(false);
    }
  }

  async function changeArchive(profile: DiaryProfile) {
    setError('');
    setSaving(true);
    try {
      await setDiaryProfileArchived(profile.id, profile.archivedAtUtc === null);
      onChanged(profile.id);
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not update the profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalContainer labelledBy="manage-people-heading" className="food-diary-people-dialog"
      initialFocusSelector="#new-profile-name" locked={locked} onClose={onClose}>
      <div className="food-diary-section">
        <h2 id="manage-people-heading">Manage people</h2>
        {(error || loadError) && <p role="alert">{error || loadError}</p>}
        {loading && <p role="status">Loading profiles…</p>}
        <fieldset className="food-diary-people-fields" disabled={locked} aria-label="People management">
          <form className="food-diary-form-row" onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() && !locked) void addPerson();
          }}>
            <div className="food-diary-field">
              <label htmlFor="new-profile-name">Add person</label>
              <input id="new-profile-name" value={name} onBlur={() => setName(toTitleCase(name))}
                onChange={(event) => setName(event.target.value)} />
            </div>
            <button className="btn btn-primary" type="submit" disabled={!name.trim()}>Add person</button>
          </form>
          <ul className="food-diary-profiles">
            {profiles.map((profile) => (
              <li key={profile.id}>
                {editing?.profile.id === profile.id ? (
                  <form className="food-diary-form-row" onSubmit={(event) => {
                    event.preventDefault();
                    if (editing.name.trim() && !locked) void saveName();
                  }}>
                    <div className="food-diary-field">
                      <label htmlFor="rename-profile-name">Person name</label>
                      <input id="rename-profile-name" autoFocus value={editing.name}
                        onBlur={() => setEditing({ ...editing, name: toTitleCase(editing.name) })}
                        onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
                    </div>
                    <div className="food-diary-profile-actions">
                      <button className="btn btn-primary" type="submit"
                        disabled={!editing.name.trim()}>Save name</button>
                      <button className="btn btn-secondary" type="button"
                        onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  </form>
                ) : (
                  <>
                    <span>{toTitleCase(profile.displayName)}
                      {profile.archivedAtUtc ? ' (Archived)' : ''}</span>
                    <div className="food-diary-profile-actions">
                      <button className="btn btn-secondary" type="button" onClick={() => {
                        setError('');
                        setEditing({ profile, name: toTitleCase(profile.displayName) });
                      }}>Rename</button>
                      <button className={`btn ${profile.archivedAtUtc
                        ? 'btn-secondary' : 'btn-danger-secondary'}`}
                        type="button" onClick={() => void changeArchive(profile)}>
                        {profile.archivedAtUtc ? 'Restore' : 'Archive'}
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </fieldset>
        <div className="food-diary-meal-actions">
          <button className="btn btn-secondary" type="button" disabled={locked} onClick={onClose}>Close</button>
        </div>
      </div>
    </ModalContainer>
  );
}

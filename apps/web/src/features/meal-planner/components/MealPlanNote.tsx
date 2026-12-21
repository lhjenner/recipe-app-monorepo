import { useState } from 'react';
import type { DragEvent } from 'react';

interface Props {
  date: string;
  note: string | null;
  version: number | null;
  onSave: (date: string, note: string | null, version: number | null) => Promise<void>;
  onDragStart?: (event: DragEvent<HTMLButtonElement>) => void;
}

export default function MealPlanNote({ date, note, version, onSave, onDragStart }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(nextNote: string | null) {
    setSaving(true);
    setError('');
    try {
      await onSave(date, nextNote, version);
      setEditing(false);
      setDraft(nextNote ?? '');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Could not save this note. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <section className="meal-planner-note drop-zone" data-meal-drop-note={date} aria-label="Day note">
        <h3>Note</h3>
        {note && (
          <button
            type="button"
            className="drag-handle drag-handle-outline meal-planner-note-drag-handle"
            data-planner-drag="note"
            draggable
            aria-label="Drag day note"
            title="Drag day note"
            onDragStart={onDragStart}
          />
        )}
        {note ? <div className="warning-banner">{note}</div> : <p className="meal-planner-empty">No note</p>}
        {note ? (
          <div className="meal-planner-note-actions">
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => {
                setDraft(note);
                setError('');
                setEditing(true);
              }}
            >
              Edit note
            </button>
            <button className="btn btn-danger-secondary" type="button" onClick={() => void save(null)} disabled={saving}>
              Remove note
            </button>
          </div>
        ) : (
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => {
              setDraft('');
              setError('');
              setEditing(true);
            }}
          >
            Add note
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }

  return (
    <section className="meal-planner-note" aria-label="Day note">
      <h3>{note ? 'Edit note' : 'Add note'}</h3>
      <label>
        <span>Note</span>
        <textarea value={draft} onChange={(event) => setDraft(event.currentTarget.value)} disabled={saving} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="meal-planner-note-actions">
        <button className="btn btn-primary" type="button" onClick={() => void save(draft)} disabled={saving}>
          {saving ? 'Saving…' : 'Save note'}
        </button>
        <button
          className="btn btn-danger-secondary"
          type="button"
          onClick={() => {
            setDraft(note ?? '');
            setError('');
            setEditing(false);
          }}
          disabled={saving}
        >
          Cancel
        </button>
      </div>
    </section>
  );
}

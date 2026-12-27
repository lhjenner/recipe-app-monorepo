import { Settings } from 'lucide-react';
import { useState } from 'react';
import ModalContainer from '../shared/components/ModalContainer';
import type { Appearance } from './useAppearance';

interface SettingsControlProps {
  appearance: Appearance;
  error: string;
  onSave: (appearance: Appearance) => boolean;
}

export default function SettingsControl({ appearance, error, onSave }: SettingsControlProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Appearance>(appearance);

  return (
    <>
      <button className="settings-trigger" type="button" aria-label="Settings" onClick={() => {
        setDraft(appearance);
        setOpen(true);
      }}>
        <Settings aria-hidden="true" size={20} />
      </button>
      {open && (
        <ModalContainer labelledBy="settings-heading" className="confirm-dialog"
          initialFocusSelector="#settings-appearance" locked={false} onClose={() => setOpen(false)}>
          <form className="confirm-dialog-body settings-form" onSubmit={(event) => {
            event.preventDefault();
            if (onSave(draft)) setOpen(false);
          }}>
            <h2 className="confirm-dialog-title" id="settings-heading">Settings</h2>
            <label htmlFor="settings-appearance">Appearance</label>
            <select id="settings-appearance" value={draft} onChange={(event) => {
              const value = event.currentTarget.value;
              if (value === 'light' || value === 'dark') setDraft(value);
            }}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
            <p className="confirm-dialog-message">Saved in this browser only.</p>
            {error && <p role="alert">{error}</p>}
            <div className="confirm-dialog-actions">
              <button className="btn btn-primary" type="submit">Save</button>
              <button className="btn btn-danger-secondary" type="button" onClick={() => setOpen(false)}>Cancel</button>
            </div>
          </form>
        </ModalContainer>
      )}
    </>
  );
}

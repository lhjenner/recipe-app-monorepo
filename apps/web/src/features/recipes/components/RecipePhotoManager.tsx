import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ImagePlus, Trash2 } from '../../../shared/components/icons';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';
import RecipePhotoCropDialog from './RecipePhotoCropDialog';
import '../styles/recipe-photo.css';

interface RecipePhotoManagerProps {
  hasPhoto: boolean;
  recipeName: string;
  busy?: boolean;
  image?: ReactNode;
  onUpload: (file: Blob) => void | Promise<void>;
  onRemove: () => void | Promise<void>;
}

function RecipePhotoManager({
  hasPhoto,
  recipeName,
  busy = false,
  image,
  onUpload,
  onRemove,
}: RecipePhotoManagerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const { confirm, confirmDialog } = useConfirmDialog();

  useEffect(() => () => {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  }, [sourceUrl]);

  function chooseFile() {
    inputRef.current?.click();
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Unsupported photo type. Choose a JPEG, PNG or WebP image.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('The photo is too large. Choose an image that is 15 MB or less.');
      return;
    }
    const nextUrl = URL.createObjectURL(file);
    setSourceUrl(nextUrl);
  }

  async function removePhoto() {
    if (!await confirm({
      title: `Remove photo for ${recipeName}?`,
      message: 'The saved photo will be removed.',
      confirmLabel: 'Remove photo',
      tone: 'danger',
    })) return;
    await onRemove();
  }

  return (
    <div className={`recipe-photo-manager${image ? ' recipe-photo-manager--image' : ''}`}>
      <input
        ref={inputRef}
        className="recipe-photo-file"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture={image ? undefined : 'environment'}
        onChange={onFile}
        aria-label={`Choose photo for ${recipeName}`}
        tabIndex={-1}
        disabled={busy}
      />
      {image ? (
        <div className="recipe-photo-image">
          {image}
          <button
            className="recipe-photo-image-select"
            type="button"
            disabled={busy}
            onClick={chooseFile}
            aria-label={hasPhoto ? 'Replace photo' : 'Add photo'}
          >
            <ImagePlus
              className={hasPhoto ? 'recipe-photo-image-replace' : 'recipe-photo-image-add'}
              aria-hidden="true"
            />
          </button>
          {hasPhoto && (
            <button
              className="recipe-photo-image-remove"
              type="button"
              disabled={busy}
              onClick={() => void removePhoto()}
              aria-label="Remove photo"
            >
              <Trash2 aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <div className="recipe-photo-actions">
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={chooseFile}>
            {hasPhoto ? 'Replace photo' : 'Add photo'}
          </button>
          {hasPhoto && (
            <button className="btn btn-danger-secondary" type="button" disabled={busy} onClick={() => void removePhoto()}>
              Remove photo
            </button>
          )}
        </div>
      )}
      {error && <p className="recipe-photo-error" role="alert">{error}</p>}

      {sourceUrl && (
        <RecipePhotoCropDialog
          sourceUrl={sourceUrl}
          busy={busy}
          onCancel={() => setSourceUrl(null)}
          onUse={(blob) => {
            void onUpload(blob);
            setSourceUrl(null);
          }}
        />
      )}
      {confirmDialog}
    </div>
  );
}

export default RecipePhotoManager;

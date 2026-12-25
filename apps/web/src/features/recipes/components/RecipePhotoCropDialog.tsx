import { useId, useRef, useState } from 'react';
import { ReactCrop, type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import ModalContainer from '../../../shared/components/ModalContainer';

interface RecipePhotoCropDialogProps {
  sourceUrl: string;
  busy: boolean;
  onCancel: () => void;
  onUse: (image: Blob) => void;
}

function RecipePhotoCropDialog({ sourceUrl, busy, onCancel, onUse }: RecipePhotoCropDialogProps) {
  const titleId = useId();
  const imageRef = useRef<HTMLImageElement>(null);
  const [crop, setCrop] = useState<PercentCrop>({ unit: '%', x: 10, y: 10, width: 80, height: 80 });
  const [ready, setReady] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  function applyCrop() {
    const image = imageRef.current;
    if (!image || !ready || crop.width <= 0 || crop.height <= 0) return;

    const left = Math.max(0, Math.floor(image.naturalWidth * crop.x / 100));
    const top = Math.max(0, Math.floor(image.naturalHeight * crop.y / 100));
    const right = Math.min(image.naturalWidth, Math.ceil(image.naturalWidth * (crop.x + crop.width) / 100));
    const bottom = Math.min(image.naturalHeight, Math.ceil(image.naturalHeight * (crop.y + crop.height) / 100));
    const canvas = document.createElement('canvas');
    canvas.width = right - left;
    canvas.height = bottom - top;
    if (canvas.width <= 0 || canvas.height <= 0) {
      setError('Select an area of the photo before continuing.');
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      setError('The photo could not be cropped in this browser.');
      return;
    }
    context.drawImage(image, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    setProcessing(true);
    canvas.toBlob((blob) => {
      setProcessing(false);
      if (!blob) {
        setError('The photo could not be prepared. Please try again.');
        return;
      }
      onUse(blob);
    }, 'image/jpeg', 0.92);
  }

  return (
    <ModalContainer
      labelledBy={titleId}
      className="recipe-photo-crop"
      initialFocusSelector=".ReactCrop__crop-selection"
      locked={busy || processing}
      onClose={onCancel}
    >
      <h2 id={titleId}>Crop recipe photo</h2>
      <p>Drag the selection to move it, or drag its handles to resize. Use arrow keys when focused.</p>
      <div className="recipe-photo-crop-preview">
        <ReactCrop
          crop={crop}
          onChange={(_pixels, percentage) => setCrop(percentage)}
          keepSelection
          disabled={busy || processing}
        >
          <img
            ref={imageRef}
            src={sourceUrl}
            alt="Photo preview"
            onLoad={() => setReady(true)}
            onError={() => setError('The photo could not be read. Choose another JPEG, PNG or WebP image.')}
          />
        </ReactCrop>
      </div>
      {error && <p className="recipe-photo-error" role="alert">{error}</p>}
      <div className="recipe-authoring-actions">
        <button
          className="btn btn-primary"
          type="button"
          disabled={busy || processing || !ready || crop.width <= 0 || crop.height <= 0}
          onClick={applyCrop}
        >
          Use cropped photo
        </button>
        <button className="btn btn-danger-secondary" type="button" disabled={busy || processing} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </ModalContainer>
  );
}

export default RecipePhotoCropDialog;

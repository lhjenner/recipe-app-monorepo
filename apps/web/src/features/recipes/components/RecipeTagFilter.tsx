import { useEffect, useId, useRef, useState } from 'react';
import { toTitleCase } from '../../../shared/utils/titleCase';

interface Props {
  options: string[];
  selected: string[];
  onChange: (tags: string[]) => void;
}

export default function RecipeTagFilter({ options, selected, onChange }: Props) {
  const labelId = useId();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !detailsRef.current?.contains(event.target) && detailsRef.current) {
        detailsRef.current.open = false;
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    <div className="recipe-tag-filter">
      <span id={labelId}>Tags</span>
      <details
        ref={detailsRef}
        onToggle={(event) => setOpen(event.currentTarget.open)}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
            event.currentTarget.open = false;
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && detailsRef.current?.open) {
            detailsRef.current.open = false;
            detailsRef.current.querySelector('summary')?.focus();
          }
        }}
      >
        <summary role="button" aria-labelledby={labelId} aria-expanded={open}>
          {selected.length ? `${selected.length} selected` : 'All tags'}
        </summary>
        <div className="recipe-tag-options" role="group" aria-labelledby={labelId}>
          {options.length === 0 && <span>No tags available</span>}
          {options.map((tag) => (
            <label key={tag}>
              <input
                type="checkbox"
                checked={selected.includes(tag)}
                onChange={(event) => onChange(event.currentTarget.checked
                  ? [...selected, tag]
                  : selected.filter((item) => item !== tag))}
              />
              {toTitleCase(tag)}
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}

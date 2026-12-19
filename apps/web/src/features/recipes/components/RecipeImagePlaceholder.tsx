import { CookingPot } from 'lucide-react';

interface Props {
  compact?: boolean;
  label?: string;
}

export default function RecipeImagePlaceholder({
  compact = false,
  label = 'No recipe image',
}: Props) {
  return (
    <div
      className={`recipe-image-placeholder${compact ? ' recipe-image-placeholder--compact' : ''}`}
      role="img"
      aria-label={label}
    >
      <span className="recipe-image-placeholder-icon" aria-hidden="true">
        <CookingPot strokeWidth={1.6} />
      </span>
      {!compact && <span className="recipe-image-placeholder-caption">No recipe image</span>}
    </div>
  );
}

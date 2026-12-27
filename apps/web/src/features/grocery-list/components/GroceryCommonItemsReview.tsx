import GroceryDuplicateReviewPanel from './GroceryDuplicateReviewPanel';
import type { useCommonItemActions } from '../hooks/useCommonItemActions';

interface GroceryCommonItemsReviewProps {
  actions: ReturnType<typeof useCommonItemActions>;
  locked: boolean;
  onSubmit: (skippedItemIds: string[]) => void;
  onClose: () => void;
}

function GroceryCommonItemsReview({ actions, locked, onSubmit, onClose }: GroceryCommonItemsReviewProps) {
  const review = actions.review;
  if (!review) return null;

  const visibleDuplicates = review.duplicates.filter((item) =>
    !review.skippedItemIds.includes(review.command.items[item.entryIndex].id));
  const otherCount = review.command.items.length - review.duplicates.length;
  return (
    <GroceryDuplicateReviewPanel
      reviews={visibleDuplicates}
      otherCount={otherCount}
      removedCount={review.skippedItemIds.length}
      locked={locked}
      error={actions.error?.duplicateReviews.length
        ? null
        : actions.error?.message ?? null}
      canRetry={actions.canRetry}
      onRemove={(entryIndex) => {
        const itemId = review.command.items[entryIndex].id;
        actions.setReview({
          ...review,
          skippedItemIds: [...new Set([...review.skippedItemIds, itemId])],
        });
      }}
      onConfirm={() => onSubmit(review.skippedItemIds)}
      onSkip={() => onSubmit(review.duplicates.map((item) =>
        review.command.items[item.entryIndex].id))}
      onCancel={onClose}
      onBack={actions.closeReview}
      onRetry={actions.retry}
    />
  );
}

export default GroceryCommonItemsReview;

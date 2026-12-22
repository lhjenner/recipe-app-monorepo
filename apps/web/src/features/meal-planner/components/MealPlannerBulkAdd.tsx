import { useMemo } from 'react';
import ConfirmDialog from '../../../shared/components/ConfirmDialog';
import { Check } from '../../../shared/components/icons';
import ModalContainer from '../../../shared/components/ModalContainer';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { formatCalendarDate } from '../models/mealPlannerDates';
import type { BulkOperation, BulkResult } from '../models/mealPlannerBulkAdd';
import type { MealPlannerRange } from '../services/mealPlannerApi';
import { useMealPlannerBulkAdd } from '../hooks/useMealPlannerBulkAdd';
import MealPlannerBulkAddReviewList from './MealPlannerBulkAddReviewList';

interface Props {
  start: string;
  range: MealPlannerRange | null;
}

function outcomeFor(results: BulkResult[], occurrenceId: string): BulkResult | undefined {
  return results.find((result) => result.occurrenceId === occurrenceId);
}

function AddedIndicator() {
  return (
    <span className="meal-planner-bulk-add-success" role="img" aria-label="Added to Grocery List">
      <Check aria-hidden="true" size={16} strokeWidth={3} />
    </span>
  );
}

function renderProgress(operation: BulkOperation) {
  return (
    <progress
      className="meal-planner-bulk-add-progress"
      aria-label="Recipe addition progress"
      aria-valuetext={`${operation.index} of ${operation.items.length} planned recipes processed`}
      value={operation.index}
      max={operation.items.length}
    />
  );
}

export default function MealPlannerBulkAdd({ start, range }: Props) {
  const bulkAdd = useMealPlannerBulkAdd(start, range);
  const operation = bulkAdd.operation;
  const locked = bulkAdd.isLoading || bulkAdd.isProcessing || bulkAdd.isSubmitting || bulkAdd.canRetry;
  const duplicateMessage = useMemo(() => (
    <div>
      <p>These planned occurrences may add another recipe&apos;s worth to your Grocery List:</p>
      <ul className="meal-planner-bulk-add-results">
        {operation?.duplicates.map((duplicate) => (
          <li key={duplicate.occurrenceId}>
            <strong>{toTitleCase(duplicate.recipeName)}</strong>
            {' — '}{formatCalendarDate(duplicate.date)} {duplicate.mealType}
            {' — '}{duplicate.reason === 'already-on-list'
              ? 'Already on the Grocery List'
              : 'Repeated in this week'}
          </li>
        ))}
      </ul>
    </div>
  ), [operation?.duplicates]);
  const duplicateReview = bulkAdd.stage === 'duplicates' && (
    <ConfirmDialog
      open
      title="Some recipes are already on the Grocery List"
      message={duplicateMessage}
      confirmLabel="Confirm and continue"
      cancelLabel="Back to review"
      disabled={bulkAdd.isLoading || bulkAdd.isProcessing}
      onConfirm={bulkAdd.confirmDuplicates}
      onCancel={bulkAdd.backToSelection}
    />
  );

  function renderSelection() {
    if (!operation) return null;
    return (
      <>
        <header className="grocery-entry-heading">
          <div>
            <h2 id="meal-planner-bulk-add-heading">Add Recipes to Grocery List</h2>
            <p>Remove any planned occurrence you don&apos;t want to add.</p>
          </div>
        </header>
        {bulkAdd.error && <p role="alert">{bulkAdd.error}</p>}
        {bulkAdd.isLoading && <p role="status">Checking recipes and the Grocery List…</p>}
        <MealPlannerBulkAddReviewList
          items={operation.items}
          index={operation.index}
          results={operation.results}
          duplicates={operation.duplicates}
          isLoading={bulkAdd.isLoading}
          onRemove={bulkAdd.removeSelectedOccurrence}
        />
        {operation.items.length === operation.index && (
          <p role="status">No recipes remain selected to add.</p>
        )}
        <div className="grocery-entry-actions confirmation-actions">
          <button
            className="btn btn-primary"
            type="button"
            onClick={bulkAdd.addSelectedRecipes}
            disabled={locked || operation.items.length === operation.index}
          >
            {bulkAdd.isLoading ? 'Checking…' : operation.results.length ? 'Continue adding' : 'Add to Grocery List'}
          </button>
          <button
            className="btn btn-danger-secondary"
            type="button"
            onClick={bulkAdd.cancelSelection}
            disabled={locked}
            autoFocus
          >
            {operation.results.length ? 'Stop adding' : 'Cancel'}
          </button>
        </div>
      </>
    );
  }

  function renderProcessing() {
    if (!operation) return null;
    return (
      <>
        <header className="grocery-entry-heading">
          <div>
            <h2 id="meal-planner-bulk-add-heading">Adding recipes to Grocery List</h2>
            <p>Added recipes remain on your list if another occurrence fails.</p>
          </div>
        </header>
        {bulkAdd.error && <p role="alert">{bulkAdd.error}</p>}
        {bulkAdd.canRetry && (
          <p role="status">
            The outcome is unknown. Retry the original command before continuing.
            <button
              className="btn btn-secondary"
              type="button"
              onClick={bulkAdd.retryOriginalCommand}
              disabled={bulkAdd.isSubmitting}
            >
              Retry original command
            </button>
          </p>
        )}
        <ul className="meal-planner-bulk-add-results">
          {operation.items.map((item) => {
            const result = outcomeFor(operation.results, item.id);
            return (
              <li className="meal-planner-bulk-add-outcome" key={item.id}>
                <strong>{toTitleCase(item.name)}</strong>
                {result?.outcome === 'added'
                  ? <AddedIndicator />
                  : result && <span>{result.outcome.charAt(0).toUpperCase() + result.outcome.slice(1)}</span>}
                {result?.outcome !== 'added' && result?.reason && <span>{result.reason}</span>}
              </li>
            );
          })}
        </ul>
        <div className="grocery-entry-actions confirmation-actions">
          {!bulkAdd.canRetry && !locked && (
            <>
              <button className="btn btn-primary" type="button" onClick={bulkAdd.continueProcessing}>
                {bulkAdd.error ? 'Retry this recipe' : 'Continue adding'}
              </button>
              {bulkAdd.error && (
                <button className="btn btn-secondary" type="button" onClick={bulkAdd.skipCurrent}>
                  Skip this recipe
                </button>
              )}
            </>
          )}
          <button
            className="btn btn-danger-secondary"
            type="button"
            onClick={bulkAdd.stopRemaining}
            disabled={locked}
          >
            Stop adding
          </button>
          {renderProgress(operation)}
        </div>
      </>
    );
  }

  function renderSummary() {
    if (!operation) return null;
    return (
      <>
        <header className="grocery-entry-heading">
          <div>
            <h2 id="meal-planner-bulk-add-heading">Grocery List Results</h2>
            <p>Successful additions remain on your Grocery List.</p>
          </div>
        </header>
        <ul className="meal-planner-bulk-add-results">
          {operation.results.map((result, index) => (
            <li className="meal-planner-bulk-add-outcome" key={`${result.occurrenceId}:${index}`}>
              <strong>{toTitleCase(result.recipeName)}</strong>
              {result.outcome === 'added'
                ? <AddedIndicator />
                : <span>{result.outcome.charAt(0).toUpperCase() + result.outcome.slice(1)}</span>}
              {result.reason && <span>{result.reason}</span>}
            </li>
          ))}
        </ul>
        <div className="grocery-entry-actions confirmation-actions">
          <button className="btn btn-primary" type="button" onClick={bulkAdd.closeSummary} autoFocus>
            Done
          </button>
          {renderProgress(operation)}
        </div>
      </>
    );
  }

  const showsSelection = bulkAdd.stage === 'selection' || bulkAdd.stage === 'checking';
  const showsDialog = bulkAdd.stage !== 'idle' && bulkAdd.stage !== 'duplicates';

  return (
    <div className="meal-planner-bulk-add-control">
      <button
        type="button"
        className="btn btn-primary meal-planner-bulk-add"
        onClick={bulkAdd.startBulkAdd}
        disabled={!range || range.from !== start || bulkAdd.stage !== 'idle'}
      >
        Add all to Grocery List
      </button>
      {bulkAdd.emptyMessage && <p role="status">{bulkAdd.emptyMessage}</p>}
      {bulkAdd.error && bulkAdd.stage === 'idle' && <p role="alert">{bulkAdd.error}</p>}
      {duplicateReview}
      {showsDialog && (
        <ModalContainer
          labelledBy="meal-planner-bulk-add-heading"
          className="grocery-entry-dialog"
          initialFocusSelector="button"
          locked={showsSelection ? bulkAdd.isLoading : locked}
          onClose={showsSelection ? bulkAdd.cancelSelection : bulkAdd.stopRemaining}
        >
          {showsSelection
            ? renderSelection()
            : bulkAdd.stage === 'summary'
              ? renderSummary()
              : renderProcessing()}
        </ModalContainer>
      )}
    </div>
  );
}

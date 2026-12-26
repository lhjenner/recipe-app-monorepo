import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { matchPath, useBlocker, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import type { AppShellOutletContext } from '../../../app/AppShell';
import PageTitle from '../../../shared/components/PageTitle';
import ConfirmDialog from '../../../shared/components/ConfirmDialog';
import IconButton from '../../../shared/components/IconButton';
import { Plus, Trash2 } from '../../../shared/components/icons';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import { setContainerDragImage } from '../../../shared/hooks/useDragContainerPreview';
import LookupTypeahead from '../../ingredients/components/LookupTypeahead';
import { getIngredientList, type LookupValue } from '../../ingredients/services/ingredientsApi';
import { toTitleCase } from '../../../shared/utils/titleCase';
import {
  getRecipeIngredientReturnResult,
  type RecipeIngredientReturnTarget,
} from '../../../shared/utils/recipeIngredientReturn';
import AutoExpandingInstructions from '../components/AutoExpandingInstructions';
import RecipePhotoManager from '../components/RecipePhotoManager';
import RecipeEditorPhoto from '../components/RecipeEditorPhoto';
import RecipeItemActions from '../components/RecipeItemActions';
import { useRecipePointerDrag } from '../hooks/useRecipePointerDrag';
import { getRecipeDropTarget, useRecipeDropFeedback, type RecipeDrag, type RecipeDropTarget } from '../hooks/useRecipeDropFeedback';
import { moveItem, moveItemToStep, reorderSteps } from '../recipeAuthoringOrdering';
import {
  createRecipe,
  deleteRecipeImage,
  getRecipeAuthoringOptions,
  getRecipeEdit,
  uploadRecipeImage,
  updateRecipe,
  type RecipeEdit,
  type RecipeStepItemKind,
  type RecipeWriteItem,
  type RecipeWriteStep,
} from '../services/recipesApi';
import '../styles/recipe-authoring.css';

interface EditorForm {
  name: string;
  sourceText: string;
  sourceUrl: string;
  servingsText: string;
  prepTimeText: string;
  cookTimeText: string;
  tags: string[];
  steps: RecipeWriteStep[];
  version: number;
}

function blankIngredient(): RecipeWriteItem {
  return {
    id: null, position: 0, kind: 'ingredient', ingredientId: null,
    text: '', quantityText: null, unitText: null, notesText: null,
  };
}

function blankStep(): RecipeWriteStep {
  return { id: null, position: 0, instructions: '', items: [blankIngredient()] };
}

function blankForm(): EditorForm {
  return {
    name: '', sourceText: '', sourceUrl: '', servingsText: '',
    prepTimeText: '', cookTimeText: '', tags: [], steps: [blankStep()], version: 0,
  };
}

function fromEdit(recipe: RecipeEdit): EditorForm {
  return {
    name: recipe.name,
    sourceText: recipe.sourceText ?? '',
    sourceUrl: recipe.sourceUrl ?? '',
    servingsText: recipe.servingsText ?? '',
    prepTimeText: recipe.prepTimeText ?? '',
    cookTimeText: recipe.cookTimeText ?? '',
    tags: [...recipe.tags].sort((a, b) => a.position - b.position).map((tag) => tag.text),
    steps: [...recipe.steps].sort((a, b) => a.position - b.position).map((step) => ({
      id: step.id,
      position: step.position,
      instructions: step.instructions,
      items: step.items.length === 0 ? [blankIngredient()] : [...step.items].sort((a, b) => a.position - b.position).map((item) => ({
        id: item.id,
        position: item.position,
        kind: item.kind,
        ingredientId: item.ingredientId,
        text: item.text,
        quantityText: item.quantityText,
        unitText: item.unitText,
        notesText: item.notesText,
      })),
    })),
    version: recipe.version,
  };
}

function normalizeForm(form: EditorForm): EditorForm {
  return {
    ...form,
    name: form.name.trim(),
    tags: form.tags.map((tag) => tag.trim()).filter(Boolean),
    steps: form.steps.map((step, stepPosition) => ({
      ...step,
      position: stepPosition,
      instructions: step.instructions,
      items: step.items.map((item, itemPosition) => ({ ...item, position: itemPosition })),
    })),
  };
}

function applyIngredientReturn(
  form: EditorForm,
  target: RecipeIngredientReturnTarget,
  created: { id?: string; name?: string } | null,
): EditorForm {
  if (!created?.id || !created.name) {
    return form;
  }
  return {
    ...form,
    steps: form.steps.map((step, stepIndex) => {
      if (stepIndex !== target.stepPosition && step.position !== target.stepPosition) {
        return step;
      }
      return {
        ...step,
        items: step.items.map((item, itemIndex) => {
          const matchesLocation = itemIndex === target.itemPosition
            || item.position === target.itemPosition;
          const matchesIdentity = target.itemId ? item.id === target.itemId : matchesLocation;
          if (!matchesIdentity) {
            return item;
          }
          return {
            ...item,
            ingredientId: created.id!,
            text: created.name!,
          };
        }),
      };
    }),
  };
}

function RecipeEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const isMobile = useIsMobile();
  const location = useLocation();
  const navigate = useNavigate();
  const { logoutRequested, confirmLogout, cancelLogout } = useOutletContext<AppShellOutletContext>();
  const [form, setForm] = useState<EditorForm>(blankForm);
  const [baseline, setBaseline] = useState(blankForm);
  const [tagOptions, setTagOptions] = useState<LookupValue[]>([]);
  const [sourceOptions, setSourceOptions] = useState<LookupValue[]>([]);
  const [unitOptions, setUnitOptions] = useState<string[]>([]);
  const [ingredientOptions, setIngredientOptions] = useState<LookupValue[]>([]);
  const [pendingTag, setPendingTag] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [emptyStepReview, setEmptyStepReview] = useState(false);
  const [saveOnLeave, setSaveOnLeave] = useState(false);
  const [recoveryOffer, setRecoveryOffer] = useState<{ form: EditorForm; pendingTag: string } | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [hasImage, setHasImage] = useState(false);
  const [draftReturnTo, setDraftReturnTo] = useState('/recipes');
  const [dragging, setDragging] = useState<RecipeDrag | null>(null);
  const { target: dropTarget, completed: dropComplete, updateTarget, setCompleted } = useRecipeDropFeedback();
  const [announcement, setAnnouncement] = useState('');
  const allowNavigation = useRef(false);
  const draftKey = `recipe-authoring:${id ?? 'new'}`;
  const originState = (location.state as { returnTo?: string } | null)?.returnTo;
  const addReturnTo = originState ?? draftReturnTo;
  const ingredientReturnResult = getRecipeIngredientReturnResult(location.state);

  useEffect(() => () => {
    if (pendingPhoto) URL.revokeObjectURL(pendingPhoto.url);
  }, [pendingPhoto]);

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(baseline)
      || Boolean(pendingTag.trim())
      || pendingPhoto !== null
      || photoRemoved,
    [form, baseline, pendingTag, pendingPhoto, photoRemoved],
  );

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => !allowNavigation.current
      && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      getRecipeAuthoringOptions(controller.signal),
      getIngredientList({ search: '', page: 1, pageSize: 100, archived: false }, controller.signal),
      isEdit && id ? getRecipeEdit(id, controller.signal) : Promise.resolve(null),
    ])
      .then(([options, ingredients, edit]) => {
        setTagOptions(options.tags.map((name: string, index: number) => ({ id: `tag-${index}`, name })));
        setSourceOptions(options.sources.map((name, index) => ({ id: `source-${index}`, name })));
        setUnitOptions(options.units);
        const nextIngredientOptions = ingredients.items.map((ingredient: { id: string; name: string }) => ({
          id: ingredient.id,
          name: ingredient.name,
        }));
        if (ingredientReturnResult?.status === 'created'
          && ingredientReturnResult.ingredientId
          && ingredientReturnResult.ingredientName
          && !nextIngredientOptions.some((option) => option.id === ingredientReturnResult.ingredientId)) {
          nextIngredientOptions.push({
            id: ingredientReturnResult.ingredientId,
            name: ingredientReturnResult.ingredientName,
          });
        }
        setIngredientOptions(nextIngredientOptions);

        const next = edit ? fromEdit(edit) : blankForm();
        setBaseline(next);
        setForm(next);
        setHasImage(edit?.hasImage ?? false);

        const stored = sessionStorage.getItem(draftKey);
        if (stored) {
          try {
            const parsed = JSON.parse(stored) as { form?: EditorForm; pendingTag?: string; addReturnTo?: string };
            if (parsed.form) {
              const parsedForm: EditorForm = {
                ...parsed.form,
                steps: parsed.form.steps.map((step) => ({
                  ...step,
                  items: step.items.length === 0 ? [blankIngredient()] : step.items,
                })),
              };
              if (parsed.addReturnTo) {
                setDraftReturnTo(parsed.addReturnTo);
              }
              if (ingredientReturnResult) {
                const returnedForm = applyIngredientReturn(
                  parsedForm,
                  ingredientReturnResult.target,
                  ingredientReturnResult.status === 'created'
                    ? {
                      id: ingredientReturnResult.ingredientId,
                      name: ingredientReturnResult.ingredientName,
                    }
                    : null,
                );
                setForm(returnedForm);
                setPendingTag(parsed.pendingTag ?? '');
                if (ingredientReturnResult.status === 'failure') {
                  setSaveError(ingredientReturnResult.message ?? 'Ingredient creation failed. The recipe draft was preserved.');
                } else if (ingredientReturnResult.status === 'cancelled') {
                  setAnnouncement('Ingredient creation cancelled. The recipe draft was preserved.');
                }
              } else {
                setRecoveryOffer({
                  form: parsedForm,
                  pendingTag: parsed.pendingTag ?? '',
                });
              }
            }
          } catch {
            sessionStorage.removeItem(draftKey);
          }
        } else if (ingredientReturnResult) {
          setForm(applyIngredientReturn(
            next,
            ingredientReturnResult.target,
            ingredientReturnResult.status === 'created'
              ? {
                id: ingredientReturnResult.ingredientId,
                name: ingredientReturnResult.ingredientName,
              }
              : null,
          ));
          if (ingredientReturnResult.status === 'failure') {
            setSaveError(ingredientReturnResult.message ?? 'Ingredient creation failed. The recipe draft was preserved.');
          } else if (ingredientReturnResult.status === 'cancelled') {
            setAnnouncement('Ingredient creation cancelled. The recipe draft was preserved.');
          }
        }
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load the recipe form.');
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [id, isEdit, draftKey]);

  useEffect(() => {
    if (loading || recoveryOffer) {
      return;
    }
    if (dirty) {
      sessionStorage.setItem(draftKey, JSON.stringify({
        form,
        pendingTag,
        addReturnTo,
        timestamp: Date.now(),
      }));
    } else {
      sessionStorage.removeItem(draftKey);
    }
  }, [dirty, form, pendingTag, loading, recoveryOffer, draftKey, addReturnTo]);

  function updateField<K extends keyof EditorForm>(key: K, value: EditorForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function addTag(value: string) {
    const tag = value.trim();
    if (tag) {
      setForm((current) => ({ ...current, tags: [...current.tags, tag] }));
    }
    setPendingTag('');
  }

  function addStep(afterPosition?: number) {
    setForm((current) => {
      const nextStep = blankStep();
      const steps = [...current.steps];
      const insertAt = afterPosition === undefined ? steps.length : afterPosition + 1;
      steps.splice(insertAt, 0, nextStep);
      return {
        ...current,
        steps: steps.map((step, position) => ({ ...step, position })),
      };
    });
  }

  function deleteStep(position: number) {
    setForm((current) => ({
      ...current,
      steps: current.steps
        .filter((step) => step.position !== position)
        .map((step, nextPosition) => ({ ...step, position: nextPosition })),
    }));
  }

  function updateStep(stepPosition: number, patch: Partial<RecipeWriteStep>) {
    setForm((current) => ({
      ...current,
      steps: current.steps.map((step) => step.position === stepPosition
        ? { ...step, ...patch }
        : step),
    }));
  }

  function addItem(stepPosition: number, itemPosition: number, kind: Exclude<RecipeStepItemKind, 'note'>) {
    setForm((current) => ({
      ...current,
      steps: current.steps.map((step) => {
        if (step.position !== stepPosition) return step;
        const nextItem: RecipeWriteItem = {
          id: null,
          position: itemPosition + 1,
          kind,
          ingredientId: null,
          text: '',
          quantityText: null,
          unitText: null,
          notesText: null,
        };
        const items = [...step.items];
        items.splice(itemPosition + 1, 0, nextItem);
        return { ...step, items: items.map((item, position) => ({ ...item, position })) };
      }),
    }));
  }

  function updateItem(
    stepPosition: number,
    itemPosition: number,
    patch: Partial<RecipeWriteItem>,
  ) {
    setForm((current) => ({
      ...current,
      steps: current.steps.map((step) => step.position !== stepPosition
        ? step
        : {
          ...step,
          items: step.items.map((item) => item.position === itemPosition
            ? { ...item, ...patch }
            : item),
        }),
    }));
  }

  function deleteItem(stepPosition: number, itemPosition: number) {
    setForm((current) => ({
      ...current,
      steps: current.steps.map((step) => step.position !== stepPosition || step.items.length <= 1
        ? step
        : {
          ...step,
          items: step.items
            .filter((item) => item.position !== itemPosition)
            .map((item, position) => ({ ...item, position })),
        }),
    }));
  }

  function createIngredientFromItem(stepPosition: number, itemPosition: number) {
    const item = form.steps.find((step) => step.position === stepPosition)
      ?.items.find((candidate) => candidate.position === itemPosition);
    sessionStorage.setItem(draftKey, JSON.stringify({
      form,
      pendingTag,
      addReturnTo,
      timestamp: Date.now(),
    }));
    allowNavigation.current = true;
    navigate('/ingredient-maintenance/new', {
      state: {
        recipeIngredientReturn: {
          returnTo: `${location.pathname}${location.search}${location.hash}`,
          stepPosition,
          itemPosition,
          itemId: item?.id ?? null,
        } satisfies RecipeIngredientReturnTarget,
      },
    });
    allowNavigation.current = false;
  }

  function moveStep(stepPosition: number, destinationPosition: number) {
    setForm((current) => {
      const nextSteps = reorderSteps(current.steps, stepPosition, destinationPosition);
      return { ...current, steps: nextSteps };
    });
    setAnnouncement(`Step ${stepPosition + 1} moved to position ${destinationPosition + 1}.`);
  }

  function moveItemWithinStep(stepPosition: number, itemPosition: number, destinationPosition: number) {
    setForm((current) => ({
      ...current,
      steps: moveItem(current.steps, stepPosition, itemPosition, stepPosition, destinationPosition),
    }));
    setAnnouncement(`Item ${itemPosition + 1} moved in Step ${stepPosition + 1}.`);
  }

  function moveItemToAdjacentStep(stepPosition: number, itemPosition: number, destinationStepPosition: number) {
    setForm((current) => ({
      ...current,
      steps: moveItemToStep(current.steps, stepPosition, itemPosition, destinationStepPosition),
    }));
    setAnnouncement(`Item ${itemPosition + 1} moved to Step ${destinationStepPosition + 1}.`);
  }

  function startStepDrag(event: DragEvent<HTMLButtonElement>, stepPosition: number) {
    const payload = { kind: 'step' as const, stepPosition };
    setContainerDragImage(event, '.recipe-authoring-step-container');
    setCompleted(null);
    updateTarget(null);
    setDragging(payload);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-recipe-authoring', JSON.stringify(payload));
  }

  function startItemDrag(event: DragEvent<HTMLButtonElement>, stepPosition: number, itemPosition: number) {
    event.stopPropagation();
    const payload = { kind: 'item' as const, stepPosition, itemPosition };
    setContainerDragImage(event, '.recipe-authoring-item');
    setCompleted(null);
    updateTarget(null);
    setDragging(payload);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-recipe-authoring', JSON.stringify(payload));
  }

  function finishDrag() {
    setDragging(null);
    updateTarget(null);
  }

  function applyDrop(payload: RecipeDrag, target: RecipeDropTarget) {
    if (payload.kind === 'step' && target.kind === 'step') {
      moveStep(payload.stepPosition, target.stepPosition);
      setCompleted({ kind: 'step', stepPosition: target.stepPosition });
    } else if (payload.kind === 'item' && target.kind !== 'step') {
      const destinationStep = form.steps.find((step) => step.position === target.stepPosition)!;
      const insertionPosition = target.kind === 'append'
        ? destinationStep.items.length
        : target.itemPosition + (target.edge === 'after' ? 1 : 0);
      const finalPosition = insertionPosition
        - (payload.stepPosition === target.stepPosition && payload.itemPosition < insertionPosition ? 1 : 0);
      setForm((current) => ({
        ...current,
        steps: moveItem(current.steps, payload.stepPosition, payload.itemPosition, target.stepPosition, insertionPosition),
      }));
      setAnnouncement(`Item moved to position ${finalPosition + 1} in Step ${target.stepPosition + 1}.`);
      setCompleted({ kind: 'item', stepPosition: target.stepPosition, itemPosition: finalPosition });
    }
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    const target = dragging && getRecipeDropTarget(
      event.target instanceof Element ? event.target : null, event.clientY, dragging, form.steps,
    );
    updateTarget(target);
    if (target) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    if (dragging) {
      const target = getRecipeDropTarget(
        event.target instanceof Element ? event.target : null, event.clientY, dragging, form.steps,
      );
      if (target) applyDrop(dragging, target);
    }
    finishDrag();
  }

  const pointerDrag = useRecipePointerDrag({
    isMobile,
    steps: form.steps,
    onStart: (payload) => {
      setCompleted(null);
      updateTarget(null);
      setDragging(payload);
    },
    onTarget: updateTarget,
    onDrop: applyDrop,
    onFinish: finishDrag,
  });

  function itemDragHandle(
    stepPosition: number,
    itemPosition: number,
    stepIndex: number,
    itemIndex: number,
  ) {
    return (
      <button
        type="button"
        className="drag-handle drag-handle-outline recipe-authoring-drag-handle"
        draggable={!isMobile}
        aria-label={`Drag item ${itemIndex + 1} in Step ${stepIndex + 1}`}
        title={`Drag item ${itemIndex + 1} in Step ${stepIndex + 1}`}
        onDragStart={(event) => startItemDrag(event, stepPosition, itemPosition)}
        onDragEnd={finishDrag}
        onPointerDown={(event) => pointerDrag.start(
          event,
          { kind: 'item', stepPosition, itemPosition },
        )}
        onPointerMove={pointerDrag.move}
        onPointerUp={pointerDrag.end}
        onPointerCancel={pointerDrag.cancel}
        onLostPointerCapture={pointerDrag.cancel}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (itemPosition > 0) moveItemWithinStep(stepPosition, itemPosition, itemPosition - 1);
          } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (itemPosition < form.steps.find((step) => step.position === stepPosition)!.items.length - 1) {
              moveItemWithinStep(stepPosition, itemPosition, itemPosition + 2);
            }
          } else if (event.key === 'ArrowLeft' && stepPosition > 0) {
            event.preventDefault();
            moveItemToAdjacentStep(stepPosition, itemPosition, stepPosition - 1);
          } else if (event.key === 'ArrowRight' && stepPosition < form.steps.length - 1) {
            event.preventDefault();
            moveItemToAdjacentStep(stepPosition, itemPosition, stepPosition + 1);
          }
        }}
      />
    );
  }

  function isEmptyStep(step: RecipeWriteStep): boolean {
    if (step.instructions.trim()) return false;
    return step.items.every((item) => !(
      item.text.trim()
      || item.quantityText?.trim()
      || item.unitText?.trim()
      || item.notesText?.trim()
      || (item.kind === 'ingredient' && item.ingredientId)
    ));
  }

  async function persist(saveAndContinue: boolean, removeEmptySteps = false, leaving = false) {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError('');
    setFieldErrors({});
    let nextForm = normalizeForm({
      ...form,
      tags: pendingTag.trim() ? [...form.tags, pendingTag] : form.tags,
    });
    if (removeEmptySteps) {
      nextForm = normalizeForm({
        ...nextForm,
        steps: nextForm.steps.filter((step) => !isEmptyStep(step)),
      });
    }
    const request = {
      name: nextForm.name,
      sourceText: nextForm.sourceText.trim() || null,
      sourceUrl: nextForm.sourceUrl.trim() || null,
      servingsText: nextForm.servingsText.trim() || null,
      prepTimeText: nextForm.prepTimeText.trim() || null,
      cookTimeText: nextForm.cookTimeText.trim() || null,
      tags: nextForm.tags.map((text, position) => ({ position, text })),
      steps: nextForm.steps.map((step) => ({
        id: step.id,
        position: step.position,
        instructions: step.instructions,
        items: step.items
          .filter((item) => item.kind !== 'ingredient'
            || item.ingredientId
            || item.text.trim()
            || item.quantityText?.trim()
            || item.unitText?.trim()
            || item.notesText?.trim())
          .map((item, position) => ({
            ...item,
            position,
            text: item.text,
            quantityText: item.quantityText?.trim() || null,
            unitText: item.unitText?.trim() || null,
            notesText: item.notesText?.trim() || null,
          })),
      })),
      ...(isEdit ? { version: nextForm.version } : {}),
    };
    try {
      const saved = isEdit && id
        ? await updateRecipe(id, request)
        : await createRecipe(request);
      let savedVersion = saved.version;
      if (pendingPhoto) {
        try {
          const imageResult = await uploadRecipeImage(saved.id, saved.version, pendingPhoto.blob);
          setPendingPhoto(null);
          setPhotoRemoved(false);
          setHasImage(true);
          savedVersion = imageResult.version;
        } catch (error) {
          const detail = error instanceof Error ? ` ${error.message}` : '';
          setSaveError(`The recipe was saved, but the photo change may not have been.${detail} Open the saved recipe to check its photo before retrying.`);
          return;
        }
      } else if (photoRemoved) {
        try {
          const imageResult = await deleteRecipeImage(saved.id, saved.version);
          setPhotoRemoved(false);
          setHasImage(false);
          savedVersion = imageResult.version;
        } catch (error) {
          const detail = error instanceof Error ? ` ${error.message}` : '';
          setSaveError(`The recipe was saved, but the photo change may not have been.${detail} Open the saved recipe to check its photo before retrying.`);
          return;
        }
      }
      const savedSource = saved.sourceText;
      if (savedSource && !sourceOptions.some((source) => source.name === savedSource)) {
        setSourceOptions((current) => [...current, { id: savedSource, name: savedSource }]);
      }
      sessionStorage.removeItem(draftKey);
      const savedForm = { ...fromEdit(saved), version: savedVersion };
      setForm(savedForm);
      setBaseline(savedForm);
      setPendingTag('');
      setEmptyStepReview(false);
      setSaveOnLeave(false);
      if (leaving) {
        await finishLeaving();
        return;
      }
      if (saveAndContinue && isEdit) {
        return;
      }
      allowNavigation.current = true;
      if (saveAndContinue) {
        navigate(`/recipes/${saved.id}/edit`, { replace: true });
      } else {
        navigate(`/recipes/${saved.id}`, { replace: true });
      }
      allowNavigation.current = false;
    } catch (error: unknown) {
      if (leaving) {
        cancelPendingNavigation();
        setEmptyStepReview(false);
        setSaveOnLeave(false);
      }
      if (error instanceof Error) {
        setSaveError(error.message);
        if ('fieldErrors' in error && typeof error.fieldErrors === 'object') {
          setFieldErrors(error.fieldErrors as Record<string, string[]>);
        }
      } else {
        setSaveError('Unable to save the recipe. Please try again.');
      }
    } finally {
      setIsSaving(false);
    }
  }

  function save(normalSave: boolean) {
    if (!normalSave) {
      void persist(true);
      return;
    }
    if (form.steps.some(isEmptyStep)) {
      setEmptyStepReview(true);
      return;
    }
    void persist(false);
  }

  function saveBeforeLeaving() {
    if (recoveryOffer) {
      cancelPendingNavigation();
      setSaveError('Restore or discard the recovered draft before saving.');
      return;
    }
    if (form.steps.some(isEmptyStep)) {
      setSaveOnLeave(true);
      setEmptyStepReview(true);
      return;
    }
    void persist(false, false, true);
  }

  function cancelPendingNavigation() {
    if (blocker.state === 'blocked') blocker.reset();
    if (logoutRequested) cancelLogout();
  }

  async function finishLeaving() {
    if (logoutRequested) {
      allowNavigation.current = true;
      if (await confirmLogout()) {
        sessionStorage.removeItem(draftKey);
      } else {
        allowNavigation.current = false;
      }
    } else if (blocker.state === 'blocked') {
      sessionStorage.removeItem(draftKey);
      blocker.proceed();
    }
  }

  async function leaveWithoutSaving() {
    setIsSaving(true);
    try {
      await finishLeaving();
    } finally {
      setIsSaving(false);
    }
  }

  function cancel() {
    const originPath = addReturnTo.split(/[?#]/, 1)[0];
    const addCancelTarget = matchPath('/recipes/:id/edit', originPath) ? '/home' : addReturnTo;
    navigate(isEdit && id ? `/recipes/${id}` : addCancelTarget);
  }

  function restoreDraft() {
    if (recoveryOffer) {
      setForm(recoveryOffer.form);
      setPendingTag(recoveryOffer.pendingTag);
      setRecoveryOffer(null);
    }
  }

  function discardDraft() {
    sessionStorage.removeItem(draftKey);
    setRecoveryOffer(null);
  }

  const metadataFields = {
    name: (
      <div className="recipe-authoring-field recipe-authoring-name" key="name">
        <label htmlFor="recipe-name">Recipe name</label>
        <input
          id="recipe-name"
          value={form.name}
          maxLength={200}
          onChange={(event) => updateField('name', event.currentTarget.value)}
          onBlur={() => updateField('name', toTitleCase(form.name.trim()))}
          aria-invalid={Boolean(fieldErrors.Name)}
        />
      </div>
    ),
    servings: (
      <label className="recipe-authoring-field recipe-authoring-servings" key="servings">
        <span>Servings</span>
        <input value={form.servingsText} onChange={(event) => updateField('servingsText', event.currentTarget.value)} />
      </label>
    ),
    source: (
      <div className="recipe-authoring-source" key="source">
        <LookupTypeahead
          accessibleLabel="Source"
          label="Source"
          options={sourceOptions}
          value={form.sourceText}
          maxLength={4000}
          formatValue={(value) => value}
          onChange={(_id, value) => updateField('sourceText', value)}
        />
      </div>
    ),
    tags: (
      <div className="recipe-authoring-tags" key="tags">
        <LookupTypeahead
          accessibleLabel="Recipe tag"
          label="Tags"
          options={tagOptions}
          value={pendingTag}
          selectedId={null}
          formatValue={(value) => value}
          onChange={(optionId, value) => {
            if (optionId) {
              addTag(value);
            } else {
              setPendingTag(value);
            }
          }}
          onCommit={addTag}
        />
      </div>
    ),
    selectedTags: form.tags.length > 0 ? (
      <div className="recipe-authoring-tag-list" aria-label="Recipe tags" key="selectedTags">
        {form.tags.map((tag, position) => (
          <span className="recipe-tag recipe-authoring-tag" key={`${tag}-${position}`}>
            {tag}
            <button type="button" aria-label={`Remove tag ${tag}`} onClick={() => updateField(
              'tags',
              form.tags.filter((_, index) => index !== position),
            )}>×</button>
          </span>
        ))}
      </div>
    ) : null,
    sourceUrl: (
      <label className="recipe-authoring-field recipe-authoring-source-url" key="sourceUrl">
        <span>Source URL</span>
        <input type="url" value={form.sourceUrl} onChange={(event) => updateField('sourceUrl', event.currentTarget.value)} />
      </label>
    ),
    prepTime: (
      <label className="recipe-authoring-field recipe-authoring-prep-time" key="prepTime">
        <span>Prep time</span>
        <input value={form.prepTimeText} onChange={(event) => updateField('prepTimeText', event.currentTarget.value)} />
      </label>
    ),
    cookTime: (
      <label className="recipe-authoring-field recipe-authoring-cook-time" key="cookTime">
        <span>Cook time</span>
        <input value={form.cookTimeText} onChange={(event) => updateField('cookTimeText', event.currentTarget.value)} />
      </label>
    ),
  };
  const metadataOrder: (keyof typeof metadataFields)[] = isMobile
    ? ['name', 'selectedTags', 'servings', 'tags', 'prepTime', 'cookTime', 'source', 'sourceUrl']
    : ['name', 'servings', 'prepTime', 'cookTime', 'tags', 'source', 'sourceUrl', 'selectedTags'];

  return (
    <>
      <PageTitle title={isEdit ? 'Edit Recipe' : 'Add Recipe'} />
      <main className="app-main">
        <section className="app-page recipe-authoring" aria-labelledby="recipe-authoring-heading">
          <h1 id="recipe-authoring-heading">{isEdit ? 'Edit Recipe' : 'Add Recipe'}</h1>
          {loading && <p role="status">Loading recipe form…</p>}
          {loadError && <div className="recipe-authoring-error" role="alert"><p>{loadError}</p></div>}

          {recoveryOffer && (
            <div className="recipe-draft-recovery" role="alert">
              <p>Unsaved recipe changes are available from this tab.</p>
              <div className="recipe-authoring-actions">
                <button className="btn btn-primary" type="button" onClick={restoreDraft}>Restore draft</button>
                <button className="btn btn-danger-secondary" type="button" onClick={discardDraft}>Discard draft</button>
              </div>
            </div>
          )}

          {!loading && !loadError && (
            <form onSubmit={(event) => { event.preventDefault(); save(true); }}>
              <div className="recipe-authoring-announcement" role="status" aria-live="polite">
                {announcement}
              </div>
              {(saveError || Object.keys(fieldErrors).length > 0) && (
                <div className="recipe-authoring-error" role="alert">
                  {saveError && <p>{saveError}</p>}
                  {Object.entries(fieldErrors).map(([field, errors]) => (
                    <p key={field}>{field}: {errors.join(' ')}</p>
                  ))}
                  {saveError.toLowerCase().includes('changed elsewhere') && (
                    <button type="button" className="btn btn-secondary" onClick={() => {
                      if (id) {
                        setLoading(true);
                        void getRecipeEdit(id).then((recipe) => {
                          const next = fromEdit(recipe);
                          setForm(next);
                          setBaseline(next);
                          setSaveError('');
                          setFieldErrors({});
                          setLoading(false);
                        }).catch((error: unknown) => {
                          setSaveError(error instanceof Error ? error.message : 'Unable to reload.');
                          setLoading(false);
                        });
                      }
                    }}>Reload latest</button>
                  )}
                </div>
              )}

              {emptyStepReview && (
                <div className="recipe-empty-step-review" role="alert" aria-live="polite">
                  <h2>Empty steps found</h2>
                  <p>Choose how to save the empty Steps.</p>
                  <div className="recipe-authoring-actions">
                    <button className="btn btn-primary" type="button" disabled={isSaving} onClick={() => void persist(false, true, saveOnLeave)}>
                      Save and remove empty Steps
                    </button>
                    <button className="btn btn-secondary" type="button" disabled={isSaving} onClick={() => void persist(false, false, saveOnLeave)}>
                      Save and keep empty Steps
                    </button>
                    <button className="btn btn-danger-secondary" type="button" disabled={isSaving} onClick={() => {
                      setEmptyStepReview(false);
                      if (saveOnLeave) cancelPendingNavigation();
                      setSaveOnLeave(false);
                    }}>
                      Return to editing
                    </button>
                  </div>
                </div>
              )}

              <div className="recipe-authoring-overview">
                <div className="recipe-authoring-grid">
                  {metadataOrder.map((field) => metadataFields[field])}
                </div>
                <RecipePhotoManager
                  hasPhoto={pendingPhoto !== null || (hasImage && !photoRemoved)}
                  recipeName={form.name.trim() || 'recipe'}
                  busy={isSaving}
                  image={<RecipeEditorPhoto
                    pendingPhotoUrl={pendingPhoto?.url ?? null}
                    savedId={hasImage && !photoRemoved ? id ?? null : null}
                    recipeName={form.name.trim() || 'recipe'}
                  />}
                  onUpload={(file) => {
                    setPendingPhoto({ blob: file, url: URL.createObjectURL(file) });
                    setPhotoRemoved(false);
                    setAnnouncement('Photo prepared. Save the recipe to commit it.');
                  }}
                  onRemove={() => {
                    setPendingPhoto(null);
                    setPhotoRemoved(hasImage);
                    setAnnouncement(hasImage
                      ? 'Photo removal prepared. Save the recipe to commit it.'
                      : 'Photo removal prepared.');
                  }}
                />
              </div>

              <fieldset className="recipe-authoring-steps">
                <legend>Steps</legend>
                {form.steps.length === 0 && (
                  <button className="btn btn-secondary" type="button" onClick={() => addStep()}>
                    Add Step
                  </button>
                )}
                {form.steps.map((step, stepIndex) => {
                  const instructions = (
                    <label className="recipe-authoring-field recipe-authoring-instructions" key="instructions">
                      <strong>Instructions</strong>
                      <AutoExpandingInstructions
                        value={step.instructions}
                        onChange={(value) => updateStep(step.position, { instructions: value })}
                      />
                    </label>
                  );
                  const ingredients = (
                    <div className="recipe-authoring-step-ingredients" key="ingredients">
                      <strong>Ingredients</strong>
                      <div className="recipe-authoring-items" aria-label={`Items in step ${stepIndex + 1}`}>
                        {dragging?.kind === 'item' && step.items.length === 0 && (
                          <div
                            className="recipe-authoring-empty-dropzone drop-zone"
                            data-recipe-drop-step={step.position}
                            data-recipe-drop-empty
                            data-drop-indicator={dropTarget?.kind === 'append'
                              && dropTarget.stepPosition === step.position ? 'empty' : undefined}
                          >
                            Drop an Item here
                          </div>
                        )}
                        {step.items.map((item, itemIndex) => {
                          const actions = (
                            <RecipeItemActions
                              onAddIngredient={() => addItem(step.position, item.position, 'ingredient')}
                              onAddHeading={() => addItem(step.position, item.position, 'heading')}
                              onDelete={() => deleteItem(step.position, item.position)}
                              deleteDisabled={step.items.length === 1}
                            />
                          );
                          return (
                          <div
                            className="recipe-authoring-item drop-zone"
                            key={item.id ?? `new-item-${itemIndex}`}
                            data-recipe-drop-step={step.position}
                            data-recipe-drop-item={item.position}
                            data-dragging={dragging?.kind === 'item' && dragging.stepPosition === step.position
                              && dragging.itemPosition === item.position ? 'true' : undefined}
                            data-drop-indicator={dropTarget?.kind === 'item'
                              && dropTarget.stepPosition === step.position
                              && dropTarget.itemPosition === item.position ? dropTarget.edge : undefined}
                            data-drop-complete={dropComplete?.kind === 'item'
                              && dropComplete.stepPosition === step.position
                              && dropComplete.itemPosition === item.position ? 'true' : undefined}
                          >
                            {item.kind !== 'ingredient' && (
                              <div className="recipe-authoring-item-header">
                                <strong>{item.kind === 'heading' ? 'Heading' : 'Note'}</strong>
                                {itemDragHandle(step.position, item.position, stepIndex, itemIndex)}
                              </div>
                            )}
                            {item.kind === 'ingredient' ? (
                              <div className="recipe-authoring-item-grid">
                                {itemDragHandle(step.position, item.position, stepIndex, itemIndex)}
                                <LookupTypeahead
                                  accessibleLabel={`Ingredient for item ${itemIndex + 1} in step ${stepIndex + 1}`}
                                  label="Ingredient"
                                  options={ingredientOptions}
                                  value={item.ingredientId
                                    ? toTitleCase(ingredientOptions.find((option) => option.id === item.ingredientId)?.name ?? item.text)
                                    : item.text}
                                  selectedId={item.ingredientId}
                                  onChange={(ingredientId, name) => updateItem(step.position, item.position, {
                                    ingredientId,
                                    text: name,
                                  })}
                                  onNavigateCreate={() => createIngredientFromItem(step.position, item.position)}
                                />
                                <label className="recipe-authoring-field recipe-authoring-item-quantity">
                                  <span>Quantity</span>
                                  <input value={item.quantityText ?? ''} onChange={(event) => updateItem(step.position, item.position, { quantityText: event.currentTarget.value })} />
                                </label>
                                <label className="recipe-authoring-field recipe-authoring-item-unit">
                                  <span>Unit</span>
                                  <select value={item.unitText ?? ''} onChange={(event) => updateItem(step.position, item.position, { unitText: event.currentTarget.value || null })}>
                                    <option value="">(none)</option>
                                    {unitOptions.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                                  </select>
                                </label>
                                <div className="recipe-authoring-item-notes-row">
                                  <label className="recipe-authoring-field recipe-authoring-item-notes">
                                    <span>Notes</span>
                                    <input value={item.notesText ?? ''} onChange={(event) => updateItem(step.position, item.position, { notesText: event.currentTarget.value })} />
                                  </label>
                                  {actions}
                                </div>
                              </div>
                            ) : (
                              <>
                                <label className={`recipe-authoring-field${item.kind === 'heading' ? ' recipe-authoring-heading-field' : ''}`}>
                                  {item.kind === 'note' && <span>Note text</span>}
                                  <input aria-label={item.kind === 'heading' ? 'Heading text' : undefined} value={item.text} onChange={(event) => updateItem(step.position, item.position, { text: event.currentTarget.value })} />
                                </label>
                                {actions}
                              </>
                            )}
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                  return (
                    <div
                      className="recipe-authoring-step-container drop-zone-container"
                      key={step.id ?? `new-step-${stepIndex}`}
                      data-recipe-drop-step={step.position}
                      data-dragging={dragging?.kind === 'step' && dragging.stepPosition === step.position ? 'true' : undefined}
                      data-drop-indicator={dropTarget?.kind === 'step'
                        && dropTarget.stepPosition === step.position ? 'step' : undefined}
                      data-drop-complete={dropComplete?.kind === 'step'
                        && dropComplete.stepPosition === step.position ? 'true' : undefined}
                      onDragOver={handleDragOver}
                      onDragLeave={(event) => {
                        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                          updateTarget(null);
                        }
                      }}
                      onDrop={handleDrop}
                    >
                      <button
                        type="button"
                        className="drag-handle recipe-authoring-drag-handle recipe-authoring-step-handle"
                        draggable={!isMobile}
                        aria-label={`Drag Step ${stepIndex + 1}`}
                        onDragStart={(event) => startStepDrag(event, step.position)}
                        onDragEnd={finishDrag}
                        onPointerDown={(event) => pointerDrag.start(
                          event,
                          { kind: 'step', stepPosition: step.position },
                        )}
                        onPointerMove={pointerDrag.move}
                        onPointerUp={pointerDrag.end}
                        onPointerCancel={pointerDrag.cancel}
                        onLostPointerCapture={pointerDrag.cancel}
                        onKeyDown={(event) => {
                          if (event.key === 'ArrowUp' && step.position > 0) {
                            event.preventDefault();
                            moveStep(step.position, step.position - 1);
                          } else if (event.key === 'ArrowDown' && step.position < form.steps.length - 1) {
                            event.preventDefault();
                            moveStep(step.position, step.position + 1);
                          }
                        }}
                      />
                      <details className="recipe-authoring-step drop-zone" open>
                        <summary className="accordion-header"><span>Step {stepIndex + 1}</span></summary>
                        <div className="recipe-authoring-step-body">
                          {ingredients}
                          {instructions}
                        </div>
                      </details>
                      <div className="recipe-authoring-step-actions">
                        <IconButton
                          label="Add step"
                          tooltip="Add step"
                          icon={<Plus aria-hidden="true" />}
                          variant="btn-secondary"
                          disabled={false}
                          onClick={() => addStep(step.position)}
                        />
                        <IconButton
                          label="Delete step"
                          tooltip="Delete step"
                          icon={<Trash2 aria-hidden="true" />}
                          variant="btn-danger-secondary"
                          disabled={false}
                          onClick={() => deleteStep(step.position)}
                        />
                      </div>
                    </div>
                  );
                })}
              </fieldset>

              <div className="recipe-authoring-actions recipe-authoring-save-actions">
                <button className="btn btn-primary" type="submit" disabled={isSaving}>
                  {isSaving ? 'Saving…' : 'Save'}
                </button>
                <button className="btn btn-secondary" type="button" disabled={isSaving} onClick={() => save(false)}>
                  Save and continue editing
                </button>
                <button className="btn btn-danger-secondary" type="button" disabled={isSaving} onClick={cancel}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>
      </main>
      {(blocker.state === 'blocked' || logoutRequested) && !saveOnLeave && (
        <ConfirmDialog
          open
          title={dirty || recoveryOffer ? 'Save changes before leaving?' : 'Leave recipe editor?'}
          message={dirty || recoveryOffer
            ? 'Save your changes before leaving, or discard them.'
            : 'Are you sure you want to leave the recipe editor?'}
          confirmLabel={dirty || recoveryOffer ? 'Save changes' : 'Leave'}
          disabled={isSaving}
          alternativeAction={dirty || recoveryOffer
            ? { label: 'Discard changes', onClick: () => void leaveWithoutSaving() }
            : undefined}
          onConfirm={dirty || recoveryOffer ? saveBeforeLeaving : () => void leaveWithoutSaving()}
          onCancel={cancelPendingNavigation}
        />
      )}
    </>
  );
}

export default RecipeEditorPage;


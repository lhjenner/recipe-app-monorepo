import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { LookupValue } from '../services/ingredientsApi';
import { toTitleCase } from '../../../shared/utils/titleCase';

interface LookupTypeaheadProps {
  label?: string;
  accessibleLabel: string;
  options: LookupValue[];
  value: string;
  // When controlled, only choosing an option selects it; typing clears the selection.
  selectedId?: string | null;
  maxLength?: number;
  disabled?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  formatValue?: (value: string) => string;
  onChange: (id: string | null, name: string) => void;
  onCommit?: (value: string) => void;
  onCreate?: (name: string) => Promise<LookupValue>;
  onNavigateCreate?: () => void;
}

function normalize(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function LookupTypeahead({
  label,
  accessibleLabel,
  options,
  value,
  selectedId,
  maxLength,
  disabled = false,
  inputRef: providedInputRef,
  formatValue = toTitleCase,
  onChange,
  onCommit,
  onCreate,
  onNavigateCreate,
}: LookupTypeaheadProps) {
  const inputId = useId();
  const listId = useId();
  const internalInputRef = useRef<HTMLInputElement>(null);
  const inputRef = providedInputRef ?? internalInputRef;
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const query = normalize(value);
  const selected = options.find((option) => selectedId === undefined
    ? normalize(option.name) === query
    : option.id === selectedId);
  const visibleOptions = showAll || !query
    ? options
    : options.filter((option) => normalize(option.name).includes(query));
  const createOffset = onNavigateCreate ? 1 : 0;
  const expanded = isOpen && !disabled && (visibleOptions.length > 0 || createOffset > 0);
  const optionId = (index: number) => `${listId}-option-${index}`;

  useEffect(() => {
    if (expanded && activeIndex >= 0) {
      document.getElementById(optionId(activeIndex))?.scrollIntoView?.({ block: 'nearest' });
    }
  });

  function open() {
    // Opening from the chevron or keyboard lists everything, like a native select.
    setShowAll(true);
    setActiveIndex(selected ? options.indexOf(selected) + createOffset : -1);
    setIsOpen(true);
  }

  function choose(option: LookupValue) {
    onChange(option.id, formatValue(option.name));
    setIsOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!expanded) {
        open();
      } else {
        setActiveIndex((index) => Math.min(index + 1, visibleOptions.length + createOffset - 1));
      }
    } else if (event.key === 'ArrowUp' && expanded) {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && expanded && activeIndex >= 0) {
      event.preventDefault();
      if (onNavigateCreate && activeIndex === 0) {
        onNavigateCreate();
      } else {
        choose(visibleOptions[activeIndex - createOffset]);
      }
    } else if (event.key === 'Enter' && onCommit && value.trim()) {
      event.preventDefault();
      onCommit(formatValue(value));
      setIsOpen(false);
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      setIsOpen(false);
    }
  }

  async function createOption() {
    if (!onCreate) {
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      const created = await onCreate(value.trim().replace(/\s+/g, ' '));
      onChange(created.id, toTitleCase(created.name));
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to create this option.');
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div className="ingredient-lookup-field">
      <div className="ingredient-lookup-control">
        {label && <label htmlFor={inputId}>{label}</label>}
        <div className="combobox">
          <input
            ref={inputRef}
            id={inputId}
            className="combobox-input"
            role="combobox"
            aria-label={accessibleLabel}
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls={expanded ? listId : undefined}
            aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
            autoComplete="off"
            disabled={disabled}
            value={value}
            maxLength={maxLength}
            onClick={() => {
              if (!isOpen) {
                open();
              }
            }}
            onKeyDown={onKeyDown}
            onChange={(event) => {
              const nextValue = event.currentTarget.value;
              const match = selectedId === undefined
                ? options.find((option) => normalize(option.name) === normalize(nextValue))
                : undefined;
              onChange(match?.id ?? null, nextValue);
              setShowAll(false);
              setActiveIndex(-1);
              setIsOpen(true);
            }}
            onBlur={() => {
              setIsOpen(false);
              const formatted = formatValue(value);
              if (formatted !== value) {
                onChange(selected?.id ?? null, formatted);
              }
              onCommit?.(formatted);
            }}
          />
          <button
            type="button"
            className="combobox-toggle"
            tabIndex={-1}
            aria-label={`Show ${accessibleLabel} options`}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (expanded) {
                setIsOpen(false);
              } else {
                inputRef.current?.focus();
                open();
              }
            }}
          />
          {expanded && (
            <ul id={listId} className="combobox-listbox" role="listbox" aria-label={accessibleLabel}>
              {onNavigateCreate && (
                <li
                  id={optionId(0)}
                  className={activeIndex === 0
                    ? 'combobox-option combobox-option-create is-active'
                    : 'combobox-option combobox-option-create'}
                  role="option"
                  aria-selected={false}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(0)}
                  onClick={onNavigateCreate}
                >
                  New Ingredient
                </li>
              )}
              {visibleOptions.map((option, index) => (
                <li
                  id={optionId(index + createOffset)}
                  key={option.id}
                  className={index + createOffset === activeIndex ? 'combobox-option is-active' : 'combobox-option'}
                  role="option"
                  aria-selected={option.id === selected?.id}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index + createOffset)}
                  onClick={() => choose(option)}
                >
                  {formatValue(option.name)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {onCreate && !disabled && !selected && value.trim() && (
        <button type="button" onClick={() => void createOption()} disabled={isCreating}>
          {isCreating ? 'Creating…' : `Create '${value.trim()}'`}
        </button>
      )}
      {error && <span className="ingredient-field-error" role="alert">{error}</span>}
    </div>
  );
}

export default LookupTypeahead;

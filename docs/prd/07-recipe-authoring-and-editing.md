# PRD 07: Recipe Authoring & Editing

## Status & Traceability

- Status: Draft; confirmed planning decisions and implementation recommendations are distinguished below.
- Epic: [#111 - Recipe Authoring & Editing (PRD07)](https://github.com/lhjenner/recipe-app-monorepo/issues/111).
- Implementation stories: [#112 (S1)](https://github.com/lhjenner/recipe-app-monorepo/issues/112), [#113 (S2)](https://github.com/lhjenner/recipe-app-monorepo/issues/113), [#114 (S3)](https://github.com/lhjenner/recipe-app-monorepo/issues/114), [#116 (S4)](https://github.com/lhjenner/recipe-app-monorepo/issues/116), [#115 (S5)](https://github.com/lhjenner/recipe-app-monorepo/issues/115), and [#117 (S6)](https://github.com/lhjenner/recipe-app-monorepo/issues/117). All are native sub-issues of #111 and are included in the Recipe App project.
- Project: [Recipe App](https://github.com/users/lhjenner/projects/1); the epic and all six stories are included.
- PRD pull request: To be linked when created.
- Depends on: [PRD01 - Authentication & Login](./01-authentication-and-login.md), [PRD02 - App Shell & Navigation](./02-app-shell-and-navigation.md), [PRD03 - Ingredient Maintenance](./03-ingredient-maintenance.md), and [PRD04 - Recipe Foundation & Browsing](./04-recipe-foundation-and-browsing.md).
- Related: [PRD05 - Grocery List & Purchase History](./05-grocery-list-and-purchase-history.md) and [PRD06 - Food Diary & Weight Tracking](./06-food-diary-and-weight-tracking.md), which consume Recipe and Ingredient identities.
- Each implementation issue and pull request must identify the acceptance criteria it implements or verifies.
- This PRD supersedes PRD04's read-only authoring non-goal. It does not authorize recipe image uploads, production provisioning, or changes to the legacy application.

## 1. Overview & Problem Statement

Users can browse Recipes but cannot create or correct them in the rewritten application. Recipes currently come from a legacy import, and small mistakes in names, metadata, ingredients, or step order cannot be fixed where the recipes are viewed and used.

PRD07 adds authenticated Recipe creation and editing using the existing Recipe aggregate. The authoring experience must retain the structured recipe model: ordered Steps, ordered Ingredient/Heading/Note items, and separate step instructions. This structure is used by the recipe view, Grocery List, and nutrition settings; it must not be flattened into unlinked text.

Recipe editing also introduces a data-authority concern: future legacy imports must not silently overwrite a Recipe that a user has changed in the app. Imported Recipes that have not been edited remain eligible for the existing reviewed import workflow.

## 2. Scope, Goals & Non-Goals

### In scope

- Create an active Recipe from the existing Add Recipe destination.
- Edit an active Recipe from its view page.
- Share the authoring form and validation between create and edit while keeping the flows distinct.
- Edit the fields already represented by Recipe View: name, source text and URL, servings, prep time, cook time, ordered tags, ordered Steps, their ordered Items, and instructions.
- Add Ingredient items by selecting an existing active Ingredient or by creating one through the full Ingredient Maintenance editor.
- Preserve the recipe draft and return to the correct Ingredient item after creating an Ingredient on the maintenance route.
- Reorder whole Steps; reorder Ingredient, Heading, and Note items within a Step; move Ingredient items between Steps.
- Save changes atomically with owner checks and optimistic concurrency.
- Protect an imported Recipe from legacy re-import updates after a user makes an app-side Recipe content change.
- Navigate to the Recipe view after a successful create or edit.
- Responsive Edit button placement and accessible drag-handle ordering.

### Non-goals

- Uploading, replacing, deleting, cropping, or otherwise managing Recipe images. Existing image associations must survive Recipe edits unchanged.
- Archive, restore, delete, duplicate, or browse-archived Recipe workflows.
- Editing Recipe import provenance or changing the existing import source data.
- Creating global Ingredient, Tag, or Recipe category catalogues.
- Recipe nutrition calculation changes. Existing nutrition settings remain separate; this PRD requires Recipe edits to preserve their integrity.
- Offline authoring, server-side autosave, multi-user sharing, or changes to authentication.

### Goals

1. Let users create a useful Recipe without requiring more than a name.
2. Make existing Recipe details editable without losing structured Ingredient references or ordering.
3. Make step and Ingredient ordering practical on touch devices and accessible without dragging.
4. Preserve draft input through validation failures and the Ingredient Maintenance detour.
5. Prevent app edits from being silently replaced by future legacy imports.

## 3. Verified Repository Baseline

These are current implementation observations, not claims that Recipe authoring already exists.

| Surface | Verified behavior / implication |
|---|---|
| [Recipe routes](../../apps/web/src/app/App.tsx) and [navigation](../../apps/web/src/app/navigation.ts) | `/recipes/new` is an existing Add Recipe destination, `/recipes/:id` renders Recipe View, and Ingredient Maintenance has dedicated create/edit routes. Add an edit route without capturing `/recipes/archived`. |
| [Recipe model](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Recipe.cs), [RecipeStepItem](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/RecipeStepItem.cs), and [read DTOs](../../apps/api/src/RecipeApp.Api/Recipes/RecipeReadResponses.cs) | Recipe metadata, ordered Tags, Steps, typed Items, and an optional Image already exist. Ingredient Items require real Ingredient references; Heading and Note Items have no Ingredient reference. |
| [Recipe item configuration](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Configurations/RecipeStepItemConfiguration.cs) and [RecipeStep configuration](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Configurations/RecipeStepConfiguration.cs) | Owner-bearing composite foreign keys, nonnegative positions, and unique parent/position pairs enforce aggregate ownership and ordering. The schema permits repeated Ingredient references. |
| [Recipe configuration](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Configurations/RecipeConfiguration.cs) | Recipe names are not unique per owner; identity is the Recipe ID. `Version` uses PostgreSQL `xmin`. |
| [Recipe API](../../apps/api/src/RecipeApp.Api/Controllers/RecipesController.cs) and [web API client](../../apps/web/src/features/recipes/services/recipesApi.ts) | Recipe endpoints currently support reads and nutrition-settings updates only. Add validated write contracts and client schemas; the existing detail DTO omits Step/Item IDs, so edit needs a dedicated DTO that includes child IDs and a concurrency version. |
| [Ingredient Maintenance](../../apps/web/src/features/ingredients/pages/IngredientEditorPage.tsx) and [Ingredient API](../../apps/api/src/RecipeApp.Api/Controllers/IngredientsController.cs) | Full Ingredient creation already exists, including its broader category, nutrition, serving, grocery, supermarket, and product-link fields. Reuse this route and API rather than building a reduced competing Ingredient editor. |
| [Recipe nutrition settings](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/RecipeNutritionSetting.cs) and [source fingerprint](../../apps/api/src/RecipeApp.Api/Recipes/RecipeNutritionSourceFingerprint.cs) | Nutrition resolutions are tied to Recipe Item IDs and source fingerprints. Stable Item IDs are needed when Items move or reorder; edits to fingerprinted source fields must be detected as stale by the existing nutrition workflow. |
| [Recipe import writer](../../tools/FirestoreMigration/RecipeImportWriter.cs) and [PRD04](./04-recipe-foundation-and-browsing.md) | Approved import updates replace the imported Recipe aggregate. Add an explicit app-edit protection marker and make the import preview/apply paths respect it. |
| [Recipe detail page](../../apps/web/src/features/recipes/pages/RecipeDetailPage.tsx) and [Recipe detail styles](../../apps/web/src/features/recipes/styles/recipe-detail.css) | Recipe View already provides the Back to recipes row, Recipe name, metadata, tags, image, and Steps. Add Edit in the responsive locations defined below. |

## 4. Product Decisions

### Confirmed during planning

| ID | Decision |
|---|---|
| D1 | Add and edit are distinct flows that share authoring controls and validation. |
| D2 | The first release includes core Recipe authoring and full Ingredient creation from the Recipe form. Image management, archive/delete, and duplication are out of scope. |
| D3 | The editor follows the existing structured model: each Step has its own instructions and an ordered list of Ingredient, Heading, and Note Items. |
| D4 | A Recipe name is the only required content. Recipes may be saved with no Steps or Ingredient Items. |
| D5 | `DateAddedAtUtc` is set automatically for a newly created Recipe and is not displayed in the authoring form. Editing an existing Recipe preserves its current value. |
| D6 | Users may create and edit Recipes with duplicate names. Recipe identity is its GUID, not its name. |
| D7 | Reordering a Step moves the whole Step, including its instructions and all Items. Ingredient, Heading, and Note Items can be reordered within and moved between Steps. |
| D8 | A moved Ingredient Item retains its Ingredient reference, quantity, unit, notes, and stable Item ID. The same Ingredient may appear on multiple lines, including within one Recipe. |
| D9 | Provide Save and Save and continue editing. Save writes the Recipe and navigates to Recipe View. Save and continue editing writes the Recipe and leaves the authoring page open; after the first create it continues editing the created Recipe rather than creating another. |
| D10 | On mobile and desktop, Recipe tags appear above the actions, with Edit to the left of Add to Grocery List. |
| D11 | Creating an Ingredient opens the full Ingredient Maintenance editor on its dedicated route. Returning to the Recipe form preserves its draft and selects the newly created Ingredient in the initiating Item. |
| D12 | Future legacy imports remain supported. After an app-side Recipe content edit, the entire imported Recipe is protected from later source updates; imports must report it as skipped/conflicted, not merge or overwrite it. Untouched imported Recipes remain eligible for reviewed updates. |
| D13 | Step containers are accordions, expanded by default. Each Step has its own Add step and Delete step actions at the top-right. Adding from a Step inserts the new Step immediately below it. |
| D14 | Cancel Add returns to the page from which the user opened Add Recipe, except that an Edit Recipe origin returns to Home. Cancel Edit returns to the Recipe View from which that Recipe was edited. |
| D15 | A Step may contain Ingredient/Heading/Note Items without instructions, instructions without Items, or both. Neither content type requires the other. |
| D16 | Tags use suggestions from existing Recipe tags, but a user may enter a value that is not suggested. Once saved, that value is available as a suggestion on a later authoring session. |
| D17 | The Ingredient Item unit field is a native dropdown populated with distinct unit values already used by the signed-in user's Recipes. |
| D18 | Nutrition-settings-only changes do not set the app-edit protection marker. |
| D19 | A normal Save that encounters empty Steps warns the user and offers Save and remove empty Steps, Save and keep empty Steps, or Return to editing. Save and continue editing does not show this warning. |

### Implementation recommendations for draft review

| ID | Recommendation |
|---|---|
| P1 | Treat blank or whitespace-only name as invalid; trim the stored name, derive `NormalizedName` using existing normalization, and display/edit the Recipe name with the shared `toTitleCase` helper. Reapply title case on blur, not per keystroke. |
| P2 | Store entered tags as ordered free-form values. Trim values and omit blanks while preserving order; do not title-case or deduplicate them. A newly entered tag becomes a suggestion after a successful save. |
| P3 | Do not persist blank placeholder Item rows. A Step is considered empty when its instructions and all of its Items are blank. A Step left empty by moving its last Item remains in the draft until explicitly deleted or handled by the normal Save warning. |
| P4 | Disable duplicate submission while a request is pending, preserve user input on failure, and prompt before discarding a dirty form. Use the shared `ConfirmDialog` for destructive Step deletion and discard confirmation. |
| P5 | Provide drag handles that work with mouse, touch, and keyboard, with clear drop targets and screen-reader status announcements. Do not provide separate Move up/Move down buttons. |
| P6 | On any actual Recipe-content change, set a persistent `UserEditedAtUtc` marker once. An unchanged/no-op save and nutrition-settings-only changes do not mark the Recipe. The marker is not cleared by later Recipe edits. |
| P7 | Use the existing source-link safety behavior: if a source URL is provided, allow only absolute HTTP(S) URLs without embedded credentials. Invalid URLs receive field-level validation rather than being rendered as links. |
| P8 | Recipe View shows the current image during edit, if present, but the edit payload omits image fields and cannot change the image association. |
| P9 | Retain an unsaved draft across a page refresh using per-tab `sessionStorage`, keyed by the authenticated user and Recipe/new-draft identity. Offer recovery after refresh, retain the original Recipe version and Add return destination, and clear the draft after successful persistence, Cancel, or sign-out. Do not persist auth tokens or make drafts cross-device/server-side. |

## 5. User Stories

- As a user, I want to add a Recipe so that my own recipes are available in the app.
- As a user, I want to edit a Recipe from its view page so that I can correct mistakes where I notice them.
- As a user, I want each Step to retain ordered Ingredient, Heading, and Note Items plus instructions so that the saved Recipe remains readable and useful to Grocery List and nutrition features.
- As a user, I want to reorder Steps and their contents so that the Recipe follows the method I intend.
- As a user, I want to move an Ingredient line to a different Step so that I can correct where it is used without re-entering its details.
- As a user, I want to create a missing Ingredient from the Recipe form and return to my draft so that authoring does not lose my work.
- As a user, I want a successful save to open Recipe View so that I can review the result and spot mistakes.
- As a user, I want app edits protected from future source imports so that my corrections are not silently undone.

## 6. Authoring Experience

### Add and edit routes

- `/recipes/new` renders the create form with one empty Step and an empty Ingredient placeholder. It does not create a database record until Save succeeds.
- `/recipes/:id/edit` renders the edit form for an active Recipe. It loads current Recipe data and the Recipe concurrency version. Invalid IDs and inaccessible, archived, or missing Recipes show an explicit not-found state.
- Recipe View provides an Edit link/button to the left of Add to Grocery List, below any tags, on mobile and desktop.
- Add and edit use the same form controls and validation, with distinct page titles and submit labels.
- Cancel from Add returns to the captured internal page from which Add Recipe was opened, or to Home if it was opened from an Edit Recipe page. If `/recipes/new` is opened directly without a return location, fall back to `/recipes`.
- Cancel from Edit returns to `/recipes/{id}` for the Recipe being edited, regardless of how the edit route was opened.
- Save writes the Recipe and navigates to `/recipes/{id}`. Save and continue editing writes the Recipe and remains on the authoring page.
- If Save and continue editing creates a Recipe, switch the current form session to editing that returned Recipe ID/version (and replace the URL with `/recipes/{id}/edit`) so later saves update rather than create duplicates. After either save action, retain list navigation state for a later return to Recipe List.
- Before Cancel, another route change, or sign-out, a dirty form offers Save changes, Cancel, or Discard changes; a clean form asks for confirmation before leaving. Saving follows the usual validation and empty-Step review before continuing to the requested destination. The Ingredient Maintenance detour and its return are not Recipe cancellations and must preserve the draft.

### Fields and content

- Recipe name is required. Duplicate names are allowed.
- Source text, source URL, servings, prep time, and cook time are optional text fields. Do not parse servings or time strings into numeric values in this PRD.
- Source uses the shared typeahead, suggests distinct nonblank sources from the signed-in user's Recipes (including archived Recipes), and accepts new free-form values. Saved sources become suggestions.
- Date Added is set on creation and retained as backend information, not displayed in Recipe View or editing. It is not the database creation or update timestamp.
- Tags are an ordered list of free-form text values with type-ahead suggestions from the signed-in user's existing Recipe tags. Use the shared `LookupTypeahead`; choosing a suggestion adds it immediately, and free text is added on Enter or blur. Values not in the suggestions are accepted and, after a successful save, included in future suggestions.
- Show Source and Tags side by side on desktop and mobile. On desktop, Source URL, prep time, and cook time share a row.
- A Step has an editable instructions field and an ordered list of Items. An Item is Ingredient, Heading, or Note.
- The editor adds Ingredient and Heading Items, but not new Note Items; users can put general notes in instructions. Existing Note Items remain editable and are preserved when saving.
- Each Item has Add ingredient, Add heading, and Delete item actions below its fields. Add actions insert directly after that Item; Delete item is disabled when it is the Step's only Item.
- On desktop, align the Ingredients and Instructions columns with the accordion header's outer edges and the Instructions field's top border with the first Item's input; use the shared input border color on desktop and mobile.
- Show one Ingredients heading per Step, not within each Ingredient Item. On mobile, show Ingredient and Heading Items before Instructions, align their input edges with the accordion header's outer edges, and use matching Instructions and Ingredients heading styles.
- A Step may contain only Items, only instructions, or both. Empty Steps are handled by the Save behavior below, not by requiring an Item/instructions pairing.
- Ingredient Items select an Ingredient and may include quantity text, unit text, and notes. Unit is a native `<select>` with a blank option and distinct unit values found on the signed-in user's existing Recipes. Heading/Note Items have editable text and may also retain optional quantity, unit, or notes as supported by the model.
- Ingredient Item references are real same-owner Ingredient IDs. The UI excludes archived Ingredients from new selections; existing archived references remain visible and are preserved unless the user explicitly changes/removes them.
- Each Step is an accordion, expanded by default, with a reusable primary-colour header. Its top-right icon buttons have accessible Add step and Delete step labels and remain operable when the accordion is collapsed. Adding the first Step when none exist uses a standalone Add Step action.
- New Steps and loaded Steps with no Items display one blank Ingredient placeholder. Blank placeholder Items are omitted from writes and do not make a Step nonempty.
- Accordion toggles and Step actions are separate accessible controls; action buttons are not nested inside the accordion toggle.
- Users may add, remove, and edit Steps and Items. Add step inserts immediately after the Step whose action was used and expands the new Step. Removal of populated content is explicit, never a side effect of reordering.
- Existing Recipe images are preserved without an upload, replace, or remove control.

### Ordering and movement

- Dragging a Step changes its position as a whole; its instructions, Items, and IDs move with it.
- Within or between Steps, Ingredient, Heading, and Note Items can be dragged to a new position. Each Item carries its complete value and stable ID.
- Highlight valid Step targets and show an insertion marker above or below an Item while dragging with mouse or touch. The Step container and gaps are not Item targets; a Step with no Items presents a dedicated Item drop area during a drag. After a successful drop, briefly highlight the moved content; respect reduced-motion preferences and clear feedback on cancellation.
- A moved Item is placed between the destination Step's Items. The source Step remains; the destination Step's instructions remain unchanged.
- Reordering and cross-Step movement are draft changes until the user saves. A save persists normalized contiguous positions in one atomic aggregate update.
- Drag handles support keyboard interaction and must not interfere with normal touch scrolling. Separate Move up/Move down buttons are not provided.
- Mobile drag handles use pointer gestures for both touch and mouse emulation, show a floating content label, and scroll near viewport edges while held. Cancelled gestures clear the preview without moving content; ordinary scrolling outside handles remains available.
- Until the drag handles are implemented in [#116](https://github.com/lhjenner/recipe-app-monorepo/issues/116), the authoring form does not provide reordering controls.

### Empty Step review on Save

- An empty Step has no nonblank instructions and no nonblank Item content. Placeholder Item rows do not make a Step nonempty.
- Save and continue editing persists the current Step collection, including empty Steps, and leaves the user in the form.
- Normal Save detects empty Steps before writing and presents three explicit choices:
  1. **Save and remove empty Steps:** remove all empty Steps and save the remaining Recipe.
  2. **Save and keep empty Steps:** save the Recipe with those Steps unchanged.
  3. **Return to editing:** do not save or remove anything.
- Present this as an accessible inline save-review warning with all three clearly labelled actions; the user must choose before any write occurs.
- The warning is not shown when no empty Steps exist. A failed save does not discard the selected choice or user input.

### Draft recovery

- Recommend retaining unsaved authoring input across page refresh in the current tab. This protects long Recipes without creating a server-side draft feature.
- Store only the form draft, origin/return destination, base Recipe version, owner key, and draft timestamp in per-tab `sessionStorage`; never store authentication credentials.
- After refresh, offer to restore or discard the draft. For an edit, restore the original base version so a later save still receives normal concurrency protection.
- Clear the stored draft after a successful Save or Save and continue editing, confirmed Cancel/discard, or sign-out. A save-and-continue response becomes the new server-backed edit state.
- Draft recovery is not cross-device, cross-browser, offline synchronization, or persistence after the tab session ends.

### Creating an Ingredient from a Recipe

- An Ingredient Item's dropdown offers New Ingredient as its first option, including when the list is filtered.
- The action navigates to the existing full Ingredient Maintenance create route and retains the current Recipe draft, including metadata, unsaved changes, ordering, and the initiating Item location.
- On successful Ingredient creation, return to the Recipe form and select the new Ingredient in that Item.
- If Ingredient creation fails or is cancelled, return to the Recipe draft without losing it. Do not insert a partially created or unlinked Ingredient Item.
- Existing Ingredient Maintenance validation, uniqueness, title-case, category, serving, nutrition, grocery, store-mapping, product-link, and concurrency behavior remains authoritative.

### Save, cancel, and errors

- Create and edit provide explicit Save and Save and continue editing actions. Both write to the database; the first navigates to Recipe View and the second remains in the editor.
- Field validation errors are shown beside the relevant field and do not clear the form.
- Network, API, and concurrency failures are surfaced explicitly; user input remains available to retry or copy.
- Navigating away from a dirty form offers to save, keep editing, or discard changes. A clean form also requires confirmation. These prompts use the shared confirmation dialog.
- A stale Recipe version returns a conflict. The UI explains that the Recipe changed elsewhere and offers a reload of the latest version; it must not silently overwrite either version.

## 7. Technical Requirements & Data Schema

### Persistence and aggregate updates

- Use the existing `Recipe`, `RecipeTag`, `RecipeStep`, and `RecipeStepItem` entities and existing `AppDbContext`; add only fields needed for authoring/import protection.
- Add nullable `Recipe.UserEditedAtUtc` (or an equivalent explicit, migration-backed marker) to distinguish app-edited imported Recipes from untouched imported Recipes. Existing and newly imported Recipes begin unmarked; app-created Recipes have `LegacyId = null` and are not matched by source imports.
- A user edit updates the whole Recipe aggregate atomically. Parent and child changes, order positions, timestamps, and version checks succeed together or roll back together.
- Update the parent Recipe's `UpdatedAtUtc` whenever any aggregate content changes so the parent `xmin` version changes for child-only edits and reorder operations.
- Preserve IDs for existing Steps and Items when edited, moved, or reordered. Create new GUIDs for new children. Explicitly removed children are deleted. Reject submitted child IDs that do not belong to the target Recipe and owner.
- Recipe names are trimmed and normalized server-side. Do not add a unique-name constraint.
- `DateAddedAtUtc` is set from the server clock on create and cannot be changed by an edit request.
- Owner identity, `LegacyId`, archive state, import provenance, image association, nutrition-setting ownership, audit timestamps, and version are server-controlled; clients cannot assign them.
- Recipe images and nutrition settings are not included in the edit aggregate payload. Recipe writes must not clear, replace, or reset them.
- When a fingerprinted Ingredient Item field changes, existing Recipe nutrition source fingerprints must continue to detect stale resolutions. Stable IDs preserve unaffected resolutions; deleting an Item removes its dependent resolution through the existing relationship.
- Use an EF Core migration for the app-edit marker and any other schema changes. Do not use production raw SQL scripts.

### Suggested API surface

All routes require authentication, use the authenticated owner's scope, and use request/response DTOs rather than exposing EF entities.

| Method / route | Purpose |
|---|---|
| `POST /api/recipes` | Create a Recipe; return `201 Created` with the created Recipe and Location for Recipe View. |
| `GET /api/recipes/{id}` | Continue returning Recipe View data. |
| `GET /api/recipes/{id}/edit` | Return the active Recipe's editable fields, stable Step/Item IDs, and opaque concurrency version. |
| `GET /api/recipes/authoring-options` | Return distinct persisted Tag and Source suggestions and unit values for the authenticated owner's Recipes, including archived Recipes. |
| `PUT /api/recipes/{id}` | Update editable Recipe fields and the complete ordered Tag/Step/Item collections atomically, requiring the current Recipe version. |

- The write request contains only client-editable fields: Recipe metadata, ordered Tags, ordered Steps, and ordered Items. Existing child IDs identify records to preserve; omitted existing child IDs represent explicit removal.
- The authoring-options response is owner-scoped. Newly saved free-form Tags and Sources become suggestions on subsequent requests; unit values are the distinct nonblank `UnitText` values already present in that owner's Recipe Items.
- `IngredientId` is required for Ingredient Items and null for Heading/Note Items. Enforce the Item-kind/Ingredient relationship in request validation and retain database constraints.
- A create request cannot supply a Recipe ID, OwnerUserId, LegacyId, date-added value, archive state, image, import provenance, nutrition settings, audit timestamp, or version.
- An update request cannot change Recipe identity, owner, LegacyId, DateAddedAtUtc, archive state, image, provenance, or nutrition settings.
- Use `400` field-level Problem Details for invalid input, `401` when unauthenticated, `404` for missing/inaccessible Recipes or Ingredients, `409` for stale versions or conflicting child identities, and `201`/`200` for successful create/update.
- Propagate cancellation tokens through asynchronous I/O. Keep controller, validation/application, persistence, and DTO mapping responsibilities separate.
- Validate API requests and responses at the web boundary with Zod; use the shared authenticated API client and typed recipe services/hooks.

### Legacy import protection

- A Recipe content update that changes app-editable data sets `UserEditedAtUtc` once in the same transaction. Later app edits do not clear it.
- Updates to Recipe nutrition settings/resolutions alone do not set `UserEditedAtUtc`.
- The migration preview must identify changed imported Recipes with this marker as protected and must not offer them as ordinary approved replacements.
- If source data differs for a protected Recipe, report a skipped/protected outcome and enough identity/context for an operator to investigate. Do not update Recipe data, child rows, image association, or import provenance.
- Recheck the protection marker inside the import write transaction after preview. A concurrent app edit between preview and apply must make the import fail/re-preview or skip that Recipe; it must never overwrite the newly edited aggregate.
- Untouched imported Recipes continue through the existing complete-diff and explicit-approval process.
- The import report and tests must distinguish unchanged, proposed update, approved update, declined update, and protected app-edited Recipe outcomes.

## 8. Acceptance Criteria

Test types: Unit = focused xUnit/FluentAssertions or Vitest tests; BDD = Reqnroll against isolated PostgreSQL; E2E = Playwright using accessible roles or stable test IDs.

| ID | Given | When | Then | Test Type |
|---|---|---|---|---|
| AC-01 | An authenticated user opens `/recipes/new` | The Add Recipe destination is selected | A blank create form appears; no Recipe is persisted before a successful Save | E2E + BDD |
| AC-02 | A user submits a new Recipe with only a valid name | The create request succeeds | A Recipe with no Steps/Items is created, has `LegacyId = null`, receives server Date Added, and returns `201` with its detail location | BDD |
| AC-03 | A user submits a blank or whitespace-only name | Save is attempted | A field-level validation error appears; no Recipe or child rows are persisted | Unit + BDD + E2E |
| AC-04 | Two Recipes under one owner have the same name | Both are created or renamed | Both remain addressable by distinct IDs; no uniqueness conflict is introduced | BDD |
| AC-05 | A Recipe has source metadata, tags, Steps, typed Items, and instructions | It is edited and saved | All supported fields and list ordering persist and display correctly; source text is not flattened into instructions | BDD + E2E |
| AC-06 | A user opens an active Recipe's Edit action | The page is displayed on mobile or desktop | The form loads current values, stable Step/Item IDs, and version; Edit is left of Add to Grocery List, below any tags | BDD + E2E |
| AC-07 | A Recipe has multiple Steps, each with instructions and Items | The user drags a Step to a new position and saves | The whole Step, its Item order, instructions, and stable IDs move together; Recipe View shows the new order after reload | Unit + BDD + E2E |
| AC-08 | A Step contains Ingredient, Heading, and Note Items | The user reorders Items within the Step and saves | Every Item kind can be reordered; Item contents, references, and IDs remain attached to their Items | Unit + BDD + E2E |
| AC-09 | An Ingredient Item has quantity, unit, notes, and an Ingredient reference | It is dragged to another Step and saved | The complete Item moves to the chosen position; the source Step remains and destination instructions/other Items are unchanged | Unit + BDD + E2E |
| AC-10 | The same Ingredient is used in multiple stages of a Recipe | The user adds another line referencing it | Both Ingredient Items are saved as separate ordered entries with independent quantity/unit/notes | BDD + E2E |
| AC-11 | A Heading or Note is in a Step | The user drags it to another Step | It moves as a complete Item to the selected position, retaining its type, text, optional quantity/unit/notes, and stable ID | Unit + BDD + E2E |
| AC-12 | A Recipe contains an existing archived Ingredient reference | The Recipe is opened for edit without changing that line | The archived reference remains visible and is preserved; archived Ingredients are not offered as new selections | BDD + E2E |
| AC-13 | A user starts creating an Ingredient from an Ingredient Item | The full Ingredient Maintenance editor opens, then creation succeeds | Returning to the Recipe editor restores the entire draft and selects the new Ingredient in the initiating Item | E2E |
| AC-14 | Ingredient creation fails or is cancelled during Recipe authoring | The user returns to the Recipe form | The Recipe draft and initiating Item remain; no incomplete Ingredient reference is submitted | Unit + E2E |
| AC-15 | A Recipe already has an image and nutrition settings | Its editable fields are changed and saved | Image association and nutrition settings remain unchanged; Recipe authoring cannot upload, remove, or replace the image | BDD + E2E |
| AC-16 | A Recipe has a Date Added value | It is edited, or a new Recipe is created | Existing Date Added is not client-editable or changed by edits; new Recipes receive a server-generated value | BDD + E2E |
| AC-17 | A Recipe name is entered in mixed case | The user leaves the name field and saves | The form applies the shared title-case behavior on blur; the saved/displayed value matches what the user sees | Unit + E2E |
| AC-18 | A create or edit form is valid | The user selects Save or Save and continue editing | Both actions persist; Save navigates to Recipe View, while Save and continue editing stays open and subsequent saves update the same Recipe | BDD + E2E |
| AC-19 | A user leaves an Add or Edit form | The user attempts to navigate away or cancel | A clean form requires confirmation; a dirty form offers save, cancel, or discard. Cancelling Add returns to its origin except that an Edit origin returns to Home; cancelling Edit returns to Recipe View. Dismissing the confirmation retains the form and draft | E2E |
| AC-20 | Another client changes a Recipe after the edit form loads | The stale form is saved | The API returns `409`; the UI explains the conflict, preserves the user's input, and offers reload without silently overwriting the newer version | BDD + E2E |
| AC-21 | A user submits a Step/Item ID belonging to another Recipe or owner | The update is attempted | The request is rejected and no foreign data is read, changed, or attached | BDD |
| AC-22 | A Recipe edit changes a nutrition-fingerprinted Item field | The Recipe is saved and nutrition settings are reloaded | The existing nutrition workflow identifies stale source resolutions; unchanged Item IDs and valid resolutions are preserved | Unit + BDD |
| AC-23 | An imported Recipe has not been edited in the app | A future source import proposes a change | The Recipe continues through the reviewed full-diff approval flow | BDD |
| AC-24 | An imported Recipe has been changed in the app and source data later differs | Import preview/apply runs | The Recipe is reported protected/skipped; Recipe content, child IDs, image, and provenance are not changed | BDD |
| AC-25 | An app edit occurs after import preview but before import apply | The stale import plan is applied | The write rechecks protection and does not overwrite the app edit; it fails/re-previews or reports a protected skip | BDD |
| AC-26 | A mouse, touch, keyboard-only, or screen-reader user reorders content | They use the drag handles | The same Step and Item ordering/movement operations are available, changes are announced, and dragging does not prevent normal page scrolling | Unit + E2E |
| AC-27 | A request has invalid Item kinds/references, positions, field values, or inaccessible IDs | Save is attempted | Field-level errors are surfaced and no partial aggregate update is persisted | Unit + BDD + E2E |
| AC-28 | A user edits a Recipe, then reloads Recipe View | The page loads | Saved metadata and ordering persist; list navigation returns to the originating list context | BDD + E2E |
| AC-29 | A Recipe form has one or more Steps | It opens, then the user adds a Step from a particular Step or deletes a Step | All accordions start expanded; Add step inserts immediately after the source Step; each Step has its own accessible top-right add/delete actions; the no-Step state offers Add Step | E2E |
| AC-30 | A Step has only Ingredient Items, only instructions, or both | It is saved and reloaded | Each form is valid and persists as entered; neither Items nor instructions are required when the other is present | Unit + BDD + E2E |
| AC-31 | A user types a Tag not in the suggestions | The Recipe is saved and authoring options are loaded again | The new Tag is accepted and appears as a suggestion for the same owner on a later authoring session | BDD + E2E |
| AC-32 | The signed-in owner has Recipe Item unit values | An Ingredient Item's unit control opens | It is a native dropdown containing distinct nonblank unit values from that owner's Recipes, with no values from another owner | BDD + E2E |
| AC-33 | A normal Save includes one or more empty Steps | The user chooses remove, keep, or return | The warning offers all three choices; remove saves without empty Steps, keep saves them, and return leaves the draft unchanged; Save and continue editing does not show the warning | Unit + BDD + E2E |
| AC-34 | A user has unsaved Recipe form changes | The page is refreshed | The editor offers to restore the current user's draft; restoring retains values, Add return destination, and edit base version, while discarding returns to the server version or blank Add form | Unit + E2E |

## 9. Edge Cases & Failure Scenarios

- **Invalid or missing Recipe ID:** show a not-found state; do not render an empty edit form that could be mistaken for a new Recipe.
- **Wrong owner, archived Recipe, or missing Ingredient:** return the repository-standard not-found/validation response without disclosing another owner's data.
- **Repeated Ingredient lines:** keep each line independent. Do not collapse, merge quantities, or remove duplicates.
- **Moving the last Item from a Step:** keep the Step. Do not auto-delete it; deletion is a separate explicit action.
- **Changing Step or Item order:** positions remain nonnegative and unique per parent. Persist all changed positions atomically.
- **Removing a Step or Item:** require an explicit user action. A removed nutrition-resolved Item must not leave a dangling resolution.
- **Stale Recipe version:** return conflict and preserve client input. Do not silently retry a full aggregate replacement using the latest version.
- **Ingredient creation route return:** preserve the complete current draft and the initiating Item even if the maintenance editor validation fails or the user cancels.
- **Import/app-edit race:** a plan reviewed before the app edit must not be allowed to overwrite the newly protected Recipe.
- **Image preservation:** omission or malformed image data in a write request must never clear the current image.
- **Network/API failure:** display an alert, retain form state, and allow retry. A successful response is required before navigating to Recipe View.
- **Touch drag versus scrolling:** drag handles and targets must avoid capturing ordinary page scroll gestures.
- **Nutrition settings:** edits to an Ingredient reference, quantity, unit, text, or notes must follow existing source fingerprint behavior. Deleting a Recipe Item removes its dependent resolution; unrelated Recipe settings are not reset.
- **No production data or secrets in tests:** use synthetic Recipes and Ingredients, isolated PostgreSQL for component tests, and existing frontend test fixtures.

## 10. Suggested Implementation Slices & Verification

| Slice | Issue | Deliverable | Principal ACs / prerequisites |
|---|---|---|---|
| S1: Aggregate write API | [#112](https://github.com/lhjenner/recipe-app-monorepo/issues/112) | DTOs, validation, owner-scoped create/update service, transactions, parent version changes, stable child IDs, EF migration | AC-02-05, AC-12, AC-15-17, AC-20-22, AC-27, AC-31-32; existing Recipe persistence/read service |
| S2: Import protection | [#113](https://github.com/lhjenner/recipe-app-monorepo/issues/113) | Persist app-edit marker; update preview, target fingerprint, apply revalidation, and reports for protected Recipes | AC-23-25; S1 and current FirestoreMigration recipe import |
| S3: Shared authoring form | [#114](https://github.com/lhjenner/recipe-app-monorepo/issues/114) | Add/edit routes, metadata/lookups/tags/steps/items, accordions, save modes, empty-Step review, draft recovery, cancel/navigation, typed API client validation | AC-01-06, AC-12, AC-16-20, AC-27-34; S1 |
| S4: Ordering interactions | [#116](https://github.com/lhjenner/recipe-app-monorepo/issues/116) | Step and Item drag/drop, cross-Step movement for all Item types, touch and keyboard handle interaction, announcements | AC-07-11, AC-26, AC-29; S3 |
| S5: Ingredient creation integration | [#115](https://github.com/lhjenner/recipe-app-monorepo/issues/115) | Navigate to full Ingredient Maintenance and return with the draft/selection intact | AC-12-14; S3 |
| S6: End-to-end verification | [#117](https://github.com/lhjenner/recipe-app-monorepo/issues/117) | Full create/edit/reorder/ingredient-creation journeys, Recipe View layout, image/nutrition preservation, importer safety | All applicable ACs; S1-S5 |

### Test strategy

- Follow the repository's test-first practice: add focused failing tests for the write contract, aggregate behavior, stable IDs, ordering, concurrency, and import protection before implementation.
- Use xUnit with FluentAssertions for validation and aggregate logic, and Reqnroll with isolated PostgreSQL for owner constraints, transactions, `xmin`, and importer behavior.
- Use Vitest for form state, item/step movement, ID retention, and accessible control behavior where isolated tests are valuable.
- Use Playwright for primary create/edit journeys, Ingredient creation round-trip, responsive Edit placement, post-save navigation, drag/touch/keyboard interaction, and error/conflict behavior. Use accessible roles or stable test IDs; do not use arbitrary sleeps.
- Verify existing Recipe View, Grocery List recipe addition, Recipe nutrition settings, Ingredient Maintenance, and recipe import tests remain behaviorally correct.
- Documentation-only PRD changes do not require application builds or tests. Implementation completion requires all acceptance criteria, EF migration validation, and updated GitHub traceability.

## 11. Risks, Assumptions & Open Decisions

- **Import protection scope:** confirmed for app-side Recipe content edits. Nutrition-settings-only changes do not set the protection marker.
- **Protected import reconciliation:** protected Recipes are not automatically merged. An operator may need a later explicit reconciliation workflow if source corrections should be applied.
- **Empty Step behavior:** preserving a Step left empty after moving its last Item and the three-choice warning on normal Save are confirmed. Omitting blank placeholder Item rows remains an implementation recommendation (P3).
- **Tag normalization:** free-form lookup suggestions and accepting unsuggested values are confirmed. Trimming blank values without title casing or deduplicating is a recommendation (P2).
- **Field limits and URL validation:** define request limits consistently across API and UI during implementation; source URL validation should follow the existing safe-link behavior.
- **Draft durability:** retaining the draft across refresh is recommended (P9) using current-tab `sessionStorage`; it is not a server-side or cross-device draft.
- **Drag/drop library:** implementation should first check existing dependencies and browser support; do not add a dependency unless the existing stack cannot meet touch, keyboard, and accessibility requirements.
- **Child identity:** preserving Step and Item IDs is required for nutrition settings and future references. Full-aggregate replacement that regenerates all child IDs is not acceptable.
- **Implementation traceability:** create/link the GitHub epic and stories before implementation and associate each story/PR with the ACs it delivers.

# PRD 09: Recipe List, Favourites, Archive & Photos

## Status & Traceability

- Status: Draft. Product decisions are confirmed; implementation details and HEIC feasibility remain to be worked out.
- Epic: [#137 - Recipe List, favourites, archive and photos](https://github.com/lhjenner/recipe-app-monorepo/issues/137).
- Implementation stories: [#138 (S1)](https://github.com/lhjenner/recipe-app-monorepo/issues/138), [#139 (S2)](https://github.com/lhjenner/recipe-app-monorepo/issues/139), [#140 (S3)](https://github.com/lhjenner/recipe-app-monorepo/issues/140), [#141 (S4)](https://github.com/lhjenner/recipe-app-monorepo/issues/141), [#142 (S5)](https://github.com/lhjenner/recipe-app-monorepo/issues/142), and [#143 (S6)](https://github.com/lhjenner/recipe-app-monorepo/issues/143). All are native sub-issues of #137 and are in the [Recipe App project](https://github.com/users/lhjenner/projects/1).
- PRD pull request: [#144 - Publish Recipe List PRD](https://github.com/lhjenner/recipe-app-monorepo/pull/144). Each implementation issue and pull request should reference this PRD and its acceptance criteria.
- S3 implementation pull request: [#147 - Recipe favourites](https://github.com/lhjenner/recipe-app-monorepo/pull/147).
- Depends on [PRD01 - Authentication](./01-authentication-and-login.md), [PRD02 - App Shell](./02-app-shell-and-navigation.md), [PRD04 - Recipe Foundation & Browsing](./04-recipe-foundation-and-browsing.md), and [PRD07 - Recipe Authoring & Editing](./07-recipe-authoring-and-editing.md).
- Related: [PRD05 - Grocery List](./05-grocery-list-and-purchase-history.md) and [PRD08 - Meal Planner](./08-meal-planner.md).
- This PRD extends the scope of PRD04 and PRD07 to cover list enhancements, archive/restore, archived editing, and image management. Their earlier non-goals apply to those releases, not this feature.

## 1. Overview & Problem Statement

The current Recipe List is a paginated list of names. It is difficult to recognize recipes visually, narrow a collection by source or tags, find favourites, or manage recipes that are no longer wanted in the active list. Recipe photos can be displayed but not managed in the app.

Provide a desktop list/grid choice, a mobile grid, richer recipe summaries, filtering and sorting, favourites, archiving and restoration, and one manageable photo per recipe. Archive and photo management belong in this PRD but should be delivered as separately traceable implementation stories.

## 2. Scope & Goals

### In scope

- Desktop list and grid; mobile single-column grid.
- Search across the full active collection; source and tag filters; four sort orders; favourites-only toggle.
- Persistent favourites, archive/restore from the list and Recipe View, and an Archived Recipes page.
- Read and edit archived recipes, including their photo.
- Add, crop, replace, and remove one recipe photo from Add, Edit, and Recipe View.
- Owner isolation, accessible interactions, safe storage cleanup, loading/error states, and integration with existing recipe workflows.

### Out of scope

- Calorie badges on cards, despite their appearance in the legacy screenshot; this is a future enhancement.
- Multiple photos, galleries, image rotation, recipe hard deletion, or bulk actions.
- Sorting, filtering, search, favourites, and user-facing pagination on Archived Recipes.
- Offline synchronisation or changes to the legacy application.

## 3. User Stories

- As a user, I want to switch between list and grid views so that I can browse recipes in the format I prefer.
- As a user, I want photos, sources, and tags on recipe summaries so that I can recognise recipes quickly.
- As a user, I want to search, filter, and sort my recipes so that I can find a recipe across my entire collection.
- As a user, I want to mark favourites and show only favourites so that my preferred recipes are easy to find.
- As a user, I want to archive and restore recipes so that I can keep the active list relevant without losing recipes.
- As a user, I want to add, crop, replace, or remove a recipe photo so that its image remains useful and current.

## 4. Verified Baseline

| Surface | Current behaviour and implications |
|---|---|
| [Recipe List](../../apps/web/src/features/recipes/pages/RecipeListPage.tsx) and [list parameters](../../apps/web/src/features/recipes/hooks/useRecipeListParams.ts) | Active recipes are displayed by name, 25 per page. Name/ingredient search and page are reflected in the URL. |
| [Recipe read service](../../apps/api/src/RecipeApp.Api/Recipes/RecipeReadService.cs) | Search and one tag are evaluated on the server before pagination. Results currently sort by normalized name and ID; the summary contains only ID, name, and image URL. Active-only reads exclude archived detail. |
| [Recipe](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Recipe.cs) and [write service](../../apps/api/src/RecipeApp.Api/Recipes/RecipeWriteService.cs) | Recipes have an `IsArchived` flag and nullable `DateAddedAtUtc`; newly created recipes receive a date. Existing edit reads exclude archived recipes. |
| [Recipe Image](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/RecipeImage.cs) and [image service](../../apps/api/src/RecipeApp.Api/Images/RecipeImageReadService.cs) | A recipe has at most one image. PostgreSQL stores its association and metadata; bytes are in private object storage. The current image read excludes archived recipes. |
| [Storage adapter](../../apps/api/src/RecipeApp.Api/Infrastructure/Storage/S3PrivateObjectStorage.cs) and [backup notes](../../tools/RecipeBackup/AUTOMATION.md) | The application has a private S3-compatible storage boundary; a Neon development image bucket is documented. This is not proof of current data contents or production provisioning. |
| [Navigation](../../apps/web/src/app/navigation.ts) | Archived Recipes already has a navigation destination; the app uses a 700px mobile breakpoint. |
| [Meal Planner](../../docs/prd/08-meal-planner.md) | Its documented behaviour retains existing planned archived recipes, marks them archived, and prevents their addition to the Grocery List. |

## 5. Confirmed Product Decisions

### List, grid, search, and sort

1. Desktop defaults to List and offers a segmented control or equivalent to switch to Grid. Add Recipe, the search box, and the view switch sit together in that order on the same row. Store the desktop choice in `localStorage` on that device/browser, not as a user-account preference.
   When Add Recipe is out of view, a floating Add Recipe action is available on desktop and mobile and preserves the current list location.
2. Mobile shows Grid only, one card per row, at the existing breakpoint of 700px or less. Mobile must not overwrite the remembered desktop choice.
3. List rows show a small photo thumbnail next to the recipe title, plus Source, Tags, favourites, and Archive controls. Existing list pagination remains 25 recipes per page.
4. Grid cards show a larger thumbnail, title, source, tags, a favourite star, and an Archive action. Clicking the card opens Recipe View; action controls perform their action instead.
5. The supplied legacy screenshot is the visual reference: a horizontal card with a photo on the left, title/source and tag badges on the right, and a star at the top right. Add Archive; omit the screenshot's calorie badge for now. Adapt the number of desktop columns to the available width.
6. Grid loads the first 50 recipes on desktop and the first 25 on mobile, then loads subsequent batches of the same size as the user scrolls. Search applies to all matching recipes, not just loaded cards.
7. Allow one source selection, including **No source**, and multiple selected tags. Recipes must match all selected tags. Combine source, tags, search, and favourites-only with AND. No special no-tags filter is needed.
8. Sort by name A-Z, name Z-A, date added oldest-newest, or date added newest-oldest. Default to A-Z. Remember the chosen sort in device/browser `localStorage`. Recipes without a date added appear last in either date order.
9. Preserve search and filters when returning from Recipe View or refreshing, without separately remembering them across unrelated future visits. **Clear Filters** resets source, tags, and favourites-only; it does not clear search or reset the selected sort.
10. Use the existing recipe photo placeholder when a photo is missing. Omit missing source and tags.

### Favourites and archive

11. A star adds/removes an active recipe from favourites on the list, grid, and Recipe View. Save star changes immediately without confirmation. A toggle switches between all active recipes and favourites only.
12. Archive and restore require confirmation. Archiving removes the recipe from favourites and from the active list; archived recipes appear on Archived Recipes. Restoring does not re-favourite the recipe.
13. Archived Recipes uses the active List view's rows on desktop and Grid cards on mobile, with Restore instead of Archive and no favourite control. It is A-Z with no user-facing pagination, search, filters, or sort controls. Restoring from this page leaves the user on the Archived Recipes page.
14. Recipe View shows Archive for active recipes and Restore for archived recipes. Archived recipes can be opened and edited. After confirming an action from Recipe View, stay on the page and switch the action to the appropriate new state. On mobile, these actions, editing, favourites, and grocery actions are in a three-dot menu beside the recipe title; unavailable grocery removal is disabled. A Back to Recipes button appears beneath the title alongside an equally sized Original Recipe button when a valid source exists.
15. Archiving preserves existing Meal Planner entries and Grocery List contributions. Exclude archived recipes from new Meal Planner selections and prevent new Grocery List additions until restored; retain and identify existing planned occurrences.

### Photos

16. Each recipe has at most one photo. Photo management is available on Recipe Add, Edit, and View. On Recipe View, activating the photo or placeholder opens photo selection; hover or keyboard focus dims either and reveals replace and removal icons for an existing photo or an add icon for a placeholder. The icons remain visible on touch devices.
17. Desktop users select a file; mobile users can select a file or use the camera. Provide a freely adjustable rectangular crop over the photo, with movable and resizable handles usable by mouse, touch, or keyboard; do not provide rotation. Removing a photo requires confirmation; replacing one does not require an additional confirmation beyond its cancellable selection/crop dialog.
18. Accept JPEG, PNG, and WebP files up to 15 MB. Investigate HEIC support for phone photos; HEIC is not a confirmed supported format until feasibility is established.
19. On Add/Edit, show the current or staged photo (or placeholder) beside the recipe fields on desktop and below them on mobile. Photo changes take effect when the recipe form is saved; cancelling leaves the saved recipe and photo unchanged. On Recipe View, a photo action can save immediately.
20. Continue using Neon private object storage. When a photo is replaced or removed, delete the old photo from storage as well as removing or updating its database association; do not merely hide it in the UI.

## 6. Implementation Recommendations

- Preserve search and filters in the URL so return navigation and refresh retain them, without introducing a separate cross-visit or cross-device preference. View and sort remain device/browser-local preferences.
- Treat blank source as No source; keep tag and source matching case-insensitive.
- Investigate HEIC decoding and mobile capture compatibility before promising support. If unsupported, identify the accepted formats clearly and report an actionable error.
- Determine bounded image dimensions and pixel counts during implementation; the confirmed upload size limit is 15 MB.

## 7. Functional Requirements

### Browsing and filtering

- Search by recipe name or Ingredient name, preserving existing matching behaviour. Apply search, filters, favourites, and sorting on the full owner-scoped collection before selecting a page/batch.
- Present distinct, owner-scoped source/tag choices with case-insensitive matching. Treat blank source as No source; do not create new global source/tag catalogues.
- Require every selected tag, in addition to the selected source, search, and favourites-only conditions. Clear Filters resets source, tags, and favourites-only, leaving search and sort unchanged.
- Update results and counts when criteria change; reset pagination or loaded batches to the start. Report empty, loading, failure, and retry states distinctly.
- Keep a stable secondary ordering by recipe ID when names or dates tie. For scrolling, avoid duplicate concurrent loads and duplicate cards; handle collection changes and failed next-batch loads without silently losing already displayed cards. Provide an accessible way to load/retry more results without relying exclusively on scrolling.
- On a screen-width transition, retain the current desktop preference and reload/reconcile the relevant pagination or batch size without duplicate results. Preserve search and filters on return and refresh.
- Render names with the shared title-case helper. Do not change stored names or rely on CSS casing.

### Favourites, archive, and navigation

- Persist each user's favourite state with the recipe, independently of local display preferences. Favourite state and archive state must remain consistent under concurrent updates; archiving and clearing a favourite are one database operation.
- The archive/restore implementation uses `Recipe.SetArchived` and saves the recipe with its concurrency version; archiving clears the favourite in that same save, while restoring leaves it cleared.
- Only the owner may read or change the recipe, its state, or its image. Archived recipes must be addressable by the owner through archived list, detail, edit, and image reads; they remain absent from the active list.
- Confirmation dialogs use the shared `ConfirmDialog`: confirm first, Cancel second, with initial focus on Cancel. Give icon-only actions accessible names and stop their clicks from opening the card.
- After successful archive/restore, update the affected list and show the actual state. If an action fails or encounters a conflict, keep or reload the authoritative state and explain the error.
- Preserve existing grocery contributions and planned occurrences when archiving. Keep planned archived recipes visible with an archive indication, exclude them from new planner selection, and block new Grocery List additions until restored.

### Photo management

- Select or capture an image, preview and crop it before committing. Cancelling selection/cropping leaves the current photo unchanged. Add/Edit stages changes until the recipe is saved; cancelling the form must not alter a saved photo. Recipe View can save photo actions immediately.
- Validate decoded content, type, byte size, dimensions, and pixel count on the server. Do not trust a filename or browser-provided MIME type. Show actionable errors for unsupported, corrupt, oversized, unavailable, or failed uploads.
- Keep the object private and serve it through the authenticated owner-checked image endpoint. Reuse the existing storage adapter and metadata model where practical; do not put image bytes or storage credentials in client code or database rows.
- Database and object storage are not a single transaction. Stage a replacement under a new object key; only switch the association after validation and successful upload. Preserve the existing photo if staging or association fails. Record and retry cleanup of unreferenced staged and superseded objects, and prevent cleanup from deleting a currently referenced object.
- On removal or replacement, clear/change the database association and delete the superseded object from the active bucket. If deletion is delayed or fails, report the actual state and retain durable retry/reconciliation information; do not claim the old object was deleted. Recovery backups or storage history are separate from the active photo and follow their existing retention policy.
- Invalidate image caches after a successful change so list cards and Recipe View show the current photo. Preserve unrelated recipe content, child identities, nutrition settings, and import provenance; make image changes safe against later imports.

## 8. Suggested Technical Requirements & Data Schema

- Extend the recipe summary DTO with source text, ordered tags, favourite state, and the authenticated image URL; return typed, runtime-validated responses.
- Extend the list query for one source (including an unambiguous no-source value), multiple tags, favourites-only, sort and pagination/batches. Validate parameters and apply ownership and active/archive status before counting and paging.
- Add owner-scoped favourite persistence, preferably a boolean on `Recipe` when one owner controls each recipe. Use EF Core migrations and existing optimistic concurrency conventions; never expose entity models directly.
- Suggested endpoints: extend `GET /api/recipes`; provide owner-scoped archived listing and archived detail/edit support; add explicit favourite, archive, and restore mutations; extend `/api/recipes/{id}/image` for validated upload/replacement and deletion. Final request/response shapes and version/precondition handling belong in implementation stories.
- Add a durable, owner/storage-scoped image cleanup record or equivalent recoverable mechanism. Make cleanup idempotent and reference-checked; handle uncertain commits and competing updates before deleting.
- Recipe creation plus a staged image must not leave a visible orphan recipe or lose a valid draft on failure. Photo changes made in Add/Edit commit with the form's Save/Cancel experience.
- Preserve the existing private S3-compatible storage integration. [Neon Object Storage documentation](https://neon.com/docs/storage/overview) describes its object storage separately from PostgreSQL; verify the configured target and limits before implementation rather than assuming production resources exist.
- Use standard HTTP status codes and Problem Details, propagate cancellation, and enforce authorization and concurrency in the API. Test with synthetic images and isolated/fake storage.

## 9. Acceptance Criteria

| ID | Given | When | Then | Test Type |
|---|---|---|---|---|
| AC-01 | Desktop has no stored view | Recipe List opens | List is selected; switching views persists on that browser/device | Unit, E2E |
| AC-02 | Desktop Grid is selected | The screen becomes 700px or narrower and later desktop | Mobile shows one card per row without a view switch; the remembered desktop choice returns | E2E |
| AC-03 | Recipes have photos, sources, and tags | List or Grid is displayed | List has a small thumbnail, title, source, tags, star and Archive; Grid has the larger legacy-style card, star and Archive, without calories | E2E |
| AC-04 | A grid card is visible | Its non-action area or an action is activated | The card opens Recipe View; star/archive performs only its own action | E2E |
| AC-05 | More than 25 recipes match | Desktop List is viewed | Existing 25-item pagination works across all matching recipes | BDD, E2E |
| AC-06 | More than 50 desktop or 25 mobile recipes match | Grid is opened and scrolled | The first 50/25 and subsequent batches of 50/25 are loaded, without duplicate cards | BDD, E2E |
| AC-07 | A matching recipe is beyond loaded cards | The user searches for its name or Ingredient | It appears in matching results without first loading its original batch | BDD, E2E |
| AC-08 | Recipes have different sources, tags, and missing source | Source and multiple tag filters are used | One source or No source can be selected; matches have all selected tags and satisfy all other active criteria | BDD, E2E |
| AC-09 | Recipes have different names and dates, including missing dates | Each sort is selected | Results use the selected direction and date-added field; undated recipes are last in both date orders; A-Z is the default and the selected sort persists locally | Unit, BDD, E2E |
| AC-10 | Active recipes include favourites | A list/grid or Recipe View star and favourites-only toggle are used | Star changes save immediately without confirmation and only matching favourites appear when requested | BDD, E2E |
| AC-11 | A favourited active recipe is archived after confirmation | The action succeeds | It disappears from the active list, loses favourite status, and appears in Archived Recipes | BDD, E2E |
| AC-12 | Archive or Restore confirmation is shown | The user cancels or confirms | Cancel changes nothing; confirm performs the requested operation and errors are reported | BDD, E2E |
| AC-13 | Archived recipes exist | Archived Recipes is opened | Desktop rows and mobile grid cards are A-Z, show Restore rather than Archive, omit stars, and have no search/filter/sort/pagination controls | BDD, E2E |
| AC-14 | An archived recipe is restored | The operation succeeds | It disappears from Archived Recipes, the active list includes it unfavourited, and the user remains on Archived Recipes | BDD, E2E |
| AC-15 | An active or archived recipe is opened | Recipe View is displayed and archive/restore is confirmed | The user stays on Recipe View, the action switches to the new state, and archived recipes can be edited and saved | BDD, E2E |
| AC-16 | A recipe is created, edited, or viewed | The user selects/captures and crops a valid photo | One photo is saved and displayed in Recipe View and summaries; desktop and mobile offer their specified input modes | BDD, E2E |
| AC-17 | A recipe has a photo | The user cancels replacement or removal | The original association and photo remain unchanged | BDD, E2E |
| AC-18 | A recipe has a photo | Replacement or confirmed removal succeeds | The old association is changed/removed and the old active-storage object is deleted; the current UI shows the new photo or no photo | BDD, E2E |
| AC-19 | Upload, database write, object deletion, or network access fails | A photo operation is attempted | The user sees the true outcome, a valid previous photo is not lost on failed replacement, and any needed cleanup can be reconciled or retried | Unit, BDD, E2E |
| AC-20 | A recipe belongs to another user | A list, detail, image, edit, favourite, archive or restore operation is attempted | No data or mutation is exposed across owners | BDD |
| AC-21 | Concurrent changes affect recipe state or image | A stale action is submitted | A conflict is handled explicitly without overwriting newer changes or deleting a referenced image | Unit, BDD |
| AC-22 | A recipe has related planner or grocery data | It is archived | Existing planned occurrences and grocery contributions remain; new planner selection and grocery additions are blocked until restoration | BDD, E2E |
| AC-23 | There are no results or loading fails | The list or a later batch is requested | The UI distinguishes empty/loading/error states and provides an appropriate retry without discarding already loaded results | E2E |
| AC-24 | Source, tags, favourites-only, search, and a non-default sort are active | Clear Filters is selected | Source, tags, and favourites-only reset; search and sort remain unchanged and results update | BDD, E2E |
| AC-25 | Search and filters are active | The user opens a recipe and returns or refreshes the list | The same search and filters remain applied | E2E |
| AC-26 | A recipe lacks a photo, source, or tags | Its list/grid summary is displayed | The existing photo placeholder appears when needed; missing source/tags are omitted | E2E |
| AC-27 | A user changes or removes a photo in Add/Edit | The form is cancelled or saved | Cancel preserves the saved recipe/photo; Save commits the requested change with the recipe | BDD, E2E |
| AC-28 | A photo is chosen for upload | The user crops it or submits an unsupported or oversized file | The crop is a freely adjustable rectangle; JPEG, PNG and WebP up to 15 MB are accepted, and unsupported or oversized files produce an actionable error | Unit, BDD, E2E |
| AC-29 | Recipe List on mobile or desktop | Add Recipe scrolls out of view or returns | A floating Add Recipe action appears only while the original is out of view and preserves the list location when returning | E2E |

## 10. Edge Cases & Failure Scenarios

- **Missing dates:** Imported recipes can have no date; show them last in both date orders rather than silently using the migration/import date.
- **No photo or failed image read:** Use the existing placeholder for an absent photo; distinguish it from a storage failure and allow retry on failure.
- **Interrupted photo operation:** Keep a truthful distinction between association saved and old object cleanup pending; reconcile interrupted or uncertain operations without deleting another live reference.
- **Unsupported mobile camera or image format:** Surface an actionable alternative/error; do not imply that every device supports camera capture.
- **Stale local preferences:** Handle invalid/unavailable `localStorage` safely using the specified defaults. Local storage is browser-profile/device specific, not account-wide.
- **Archive races and lists:** Reset/reconcile affected pages and batches after state changes; never offer a favourite action for an archived recipe.
- **Unsaved form:** Cropping, form validation, navigation, and failed saves must not unexpectedly discard a recipe draft or alter the saved photo.
- **Empty archive:** Show a clear empty state; loading failures must not look like an empty archive.

## 11. Proposed Implementation Slices

| Slice | Issue | Scope | Relevant criteria |
|---|---|---|---|
| S1 | [#138](https://github.com/lhjenner/recipe-app-monorepo/issues/138) | Owner-scoped list contracts, filters, sorts, summaries, and deterministic paging | AC-05-09, AC-20, AC-23-24 |
| S2 | [#139](https://github.com/lhjenner/recipe-app-monorepo/issues/139) | Responsive list/grid, screenshot-inspired cards, local preferences, incremental loading | AC-01-07, AC-23-26 |
| S3 | [#140](https://github.com/lhjenner/recipe-app-monorepo/issues/140) | Favourite persistence and active-list controls | AC-10-11, AC-20-21 |
| S4 | [#141](https://github.com/lhjenner/recipe-app-monorepo/issues/141) | Archive/restore, archived listing, archived detail/edit/image access and integrations | AC-11-15, AC-20-22 |
| S5 | [#142](https://github.com/lhjenner/recipe-app-monorepo/issues/142) | Photo selection/cropping, private storage writes, cleanup and form integration | AC-16-21, AC-27-28 |
| S6 | [#143](https://github.com/lhjenner/recipe-app-monorepo/issues/143) | Cross-feature regression and end-to-end verification | All applicable criteria |

S2 depends on the relevant S1 contracts; S4 depends on S3's favourite-clearing contract. Photo work can progress independently once the image contract is agreed. Link implementation pull requests when created.

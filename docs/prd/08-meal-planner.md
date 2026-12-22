# PRD 08: Meal Planner

## Status & Traceability

- Status: Draft; confirmed product decisions and recommendations requiring review are distinguished below.
- Epic: [#123 - Meal Planner](https://github.com/lhjenner/recipe-app-monorepo/issues/123).
- Implementation stories: [#126 (S1)](https://github.com/lhjenner/recipe-app-monorepo/issues/126), [#125 (S2)](https://github.com/lhjenner/recipe-app-monorepo/issues/125), [#124 (S3)](https://github.com/lhjenner/recipe-app-monorepo/issues/124), [#127 (S4)](https://github.com/lhjenner/recipe-app-monorepo/issues/127), [#128 (S5)](https://github.com/lhjenner/recipe-app-monorepo/issues/128), and [#132 (S6 - Lunch planning)](https://github.com/lhjenner/recipe-app-monorepo/issues/132). All are native sub-issues of #123 and are included in the Recipe App project.
- Project: [Recipe App](https://github.com/users/lhjenner/projects/1); the epic and all six stories are included.
- PRD pull request: [#129 - Add Meal Planner PRD](https://github.com/lhjenner/recipe-app-monorepo/pull/129).
- Depends on: [PRD01 - Authentication & Login](./01-authentication-and-login.md), [PRD02 - App Shell & Navigation](./02-app-shell-and-navigation.md), [PRD04 - Recipe Foundation & Browsing](./04-recipe-foundation-and-browsing.md), [PRD05 - Grocery List & Purchase History](./05-grocery-list-and-purchase-history.md), and [PRD07 - Recipe Authoring & Editing](./07-recipe-authoring-and-editing.md).
- Each implementation issue and pull request should link this PRD and identify the acceptance criteria it addresses.
- This PRD defines a new Meal Planner integration; PRD05's Meal Planner non-goal applies to PRD05 itself.
- The legacy planner screenshot is a visual reference, not a requirement to reproduce its implementation or include its recipe-scaling control.

## 1. Overview & Problem Statement

Users need to plan lunches and dinners by calendar date, see a whole shopping week at a glance, rearrange meals and notes, and add planned recipe ingredients to their ongoing Grocery List. Their shopping day determines which weekday starts the displayed week.

The Meal Planner presents seven ordered day cards. Each date can hold multiple lunch recipes, multiple dinner recipes, and one shared note. Users can swap whole days' contents or swap individual recipes or notes while the calendar dates remain fixed. Plans persist for the signed-in user and remain associated with their dates even if their preferred week-start day changes.

## 2. Scope, Goals & Non-Goals

### In scope

- Open on the current week; select a week by its displayed start/end range or use previous/next navigation.
- A per-user week-start preference, defaulting to Saturday.
- Seven chronologically ordered day cards; a desktop 3/3/1 layout and a single mobile column.
- Current-day highlighting, expandable/collapsible cards, automatic current-week defaults, and an obvious indication when a day has a note.
- Lunch and dinner recipes selected from existing recipes, including multiple occurrences of the same recipe in either meal.
- One editable note per calendar day, with no product-defined length limit.
- Mouse and touch drag-and-drop for whole-day contents, individual recipes, and notes.
- Per-recipe and selected-week Grocery List additions using the existing recipe addition rules.
- Clear the selected week after confirmation.
- Owner-scoped persistence, error reporting, conflict handling, and online use across devices.

### Non-goals

- Breakfast, other meal types, servings, or recipe quantity scaling.
- The 0.5x/1x/2x control: this is future work dependent on recipe quantity scaling.
- Offline edits or synchronizing unsaved offline changes.
- Changing dates by moving the cards themselves; their calendar order never changes.
- Automatically removing Grocery List contributions when a meal is moved or removed. Clearing a selected week may remove only the Grocery List contributions attributed to its planned occurrences, and only when the user explicitly chooses that option.
- Keyboard-accessible move/swap controls in this first release, as explicitly requested. This leaves drag-and-drop unavailable to keyboard-only users; revisit in a future accessibility release.
- Importing legacy planner data or modifying the legacy application.

### Goals

1. Make a shopping week's lunches, dinners, and notes easy to scan and rearrange.
2. Keep planning tied to actual dates, independently of the chosen week boundary.
3. Reuse existing Grocery List safeguards and preserve successful additions when another recipe cannot be added.
4. Make the current day and notes readily visible on desktop and mobile.

## 3. Verified Repository Baseline

| Surface | Current behavior and implication |
|---|---|
| [Application routes](../../apps/web/src/app/App.tsx) and [navigation](../../apps/web/src/app/navigation.ts) | `/meal-planner` is an authenticated stub. Replace the stub while retaining the existing navigation item and 700 px mobile breakpoint. |
| [Grocery List controller](../../apps/api/src/RecipeApp.Api/Controllers/GroceryListController.cs) | Recipe preview and addition endpoints already exist; the planner must integrate with them rather than create a separate ingredient-consolidation path. |
| [Grocery recipe preview](../../apps/api/src/RecipeApp.Api/Grocery/GroceryRecipePreviewService.cs) and [recipe addition](../../apps/api/src/RecipeApp.Api/Grocery/GroceryRecipeAdditionService.cs) | Preview supplies recipe/list versions, ingredient fingerprint, eligible and excluded items, and repeat status. Addition validates these, requires repeat confirmation when appropriate, and rejects archived or unavailable recipes. |
| [Recipe grocery actions](../../apps/web/src/features/recipes/components/RecipeGroceryActions.tsx) | The existing recipe flow presents a review and a distinct repeat-add prompt. Reuse its behavior and shared implementation where appropriate. |
| [PRD05](./05-grocery-list-and-purchase-history.md) | The Grocery List is ongoing, not a separate list per week; recipe contributions, exclusions, consolidation, concurrency, and safe retries already have defined behavior. |

## 4. Product Decisions

### Confirmed

| ID | Decision |
|---|---|
| D1 | Open on the current week. Display the selected week's start and end as `DD/MM/YYYY - DD/MM/YYYY`, with `(Current)` when it contains today. The selector offers week ranges, as illustrated in the supplied screenshot. |
| D2 | The week starts on Saturday by default. Users can choose another weekday in the first release; existing meals and notes stay on their calendar dates. |
| D3 | Each date has separate lunch and dinner collections, each with any number of selected recipe occurrences, and one note shared by the date. The same recipe may appear more than once in either collection or across dates. Notes have no product-defined length limit for now. |
| D4 | An empty lunch or dinner area has a clickable placeholder for adding an existing recipe. Each planned recipe shows its name, a small photo thumbnail, and unobtrusive add-to-Grocery-List and remove-from-planner buttons. |
| D5 | Dragging a day container onto another day swaps the two days' entire Lunch and Dinner recipe collections and notes. Dates and weekday headers remain in order. |
| D6 | Dragging an individual Lunch or Dinner recipe onto another recipe swaps those occurrences and meal placements only; dragging a note onto another note swaps those notes only. Other contents remain in place. |
| D7 | Clear requires confirmation and removes recipes and notes from the selected week only. If linked Grocery List contributions exist, the user may explicitly choose to remove only contributions from planner occurrences in that selected week or leave them. |
| D8 | Review the selected week's Lunch and Dinner recipe occurrences before adding them at full recipe quantity, in date order with Lunch before Dinner. Show repeat warnings in that review; adding the selected occurrences requires no separate repeat confirmation. |
| D9 | Use New Zealand time (`Pacific/Auckland`) for today. Highlight today's card and update the highlight and automatic collapse defaults at Auckland midnight. |
| D10 | Desktop has three cards in each of the first two rows and one in the third. If today is in the second row, the first row defaults collapsed; if in the third, the first two default collapsed. On mobile, cards stack vertically and days before today default collapsed. |
| D11 | Cards are expandable/collapsible. Desktop cards in a row expand or collapse together, while each card shows its own accordion chevron. Mobile cards operate individually. |
| D12 | Planned archived recipes remain visible, with an archive indicator. When a recipe cannot be added to the Grocery List, show a warning with the reason and a suggested solution when appropriate. |
| D13 | Plans and the preference persist per signed-in user across devices; past weeks are retained. Offline editing is out of scope. |
| D14 | Keyboard-accessible move/swap controls are deferred. |

### Recommendations requiring product review

| ID | Recommendation |
|---|---|
| P2 | A week not containing today initially shows every row/card expanded. On opening or selecting a week, apply the relevant defaults; manual toggles override them until another week is selected or Auckland midnight occurs. At midnight recalculate defaults without switching the selected week. |
| P3 | When changing week start, retain the first date of the currently displayed week as an anchor and display the new week containing it. Save the preference before changing the view; on failure retain the previous preference and view. |
| P4 | Use a scrollable range selector with past and future week choices, consistent with the screenshot, plus previous/next buttons. Do not impose an arbitrary product limit on navigating weeks; expose practical date-range validation. |

### Confirmed decisions from recommendations

| ID | Decision |
|---|---|
| P1 | Dropping a recipe onto an empty lunch or dinner area moves that occurrence there, including across meal types; dropping a note onto an empty note area moves the note. The source becomes empty. Recipes can also be swapped with another recipe occurrence on the same day, including across meal types. |
| P5 | Each planned occurrence has a stable ID and last-known recipe name. Show the latest available recipe name/photo; if unavailable, keep a clearly marked, removable occurrence using its last-known name and explain that Grocery List addition is unavailable. Do not imply inaccessible recipe details can be retrieved. |
| P6 | Review selected-week grocery additions together, with repeat warnings and the option to exclude occurrences. Process the remaining occurrences one at a time in visible date order, with Lunch before Dinner within each date and recipes in visible order, without another repeat prompt. Report added, skipped, and failed outcomes individually while continuing. |
| P7 | Clearing a week first identifies Grocery List contributions attributable to the selected week's planned recipe occurrences. If any exist, inform the user and offer to remove those contributions or leave them. Removing them affects only those occurrence-attributed contributions; contributions from other weeks or other sources remain. Canceling leaves planner and Grocery List unchanged. |
| P8 | Expansion state is transient UI state, not a cross-device preference. Show a note indicator even when its card is collapsed. This is the initial behavior and may be revisited after the UI is available for review. |

## 5. User Stories

- As a user, I want to choose a week and my shopping-day start so that the planner matches my shopping routine.
- As a user, I want to see today's lunch, dinner, and note highlighted so that I can quickly find what matters now.
- As a user, I want multiple lunch and dinner recipes per day so that I can plan each meal collection.
- As a user, I want to plan lunch recipes separately from dinner so that I can see both meals for each date.
- As a user, I want to add a daily note so that I can record information unrelated to any one recipe.
- As a user, I want to swap whole days or individual recipes and notes so that I can change plans without re-entering them.
- As a user, I want to add one planned recipe or the whole week to my Grocery List so that I can shop for the meals I intend to make.
- As a user, I want to clear only the selected week so that I can start that week's plan again without losing other plans.
- As a user, I want plans available across my devices so that I can update and consult them wherever I am signed in.

## 6. Experience & Behavior

### Week navigation and calendar dates

- On opening the planner, calculate the seven-day week containing today's Auckland date, starting on the saved weekday or Saturday if no preference exists.
- Previous and next navigate exactly one displayed week at a time. The range selector presents selectable week ranges and identifies the current one with `(Current)`; selecting a range loads that week. Format dates as `DD/MM/YYYY`, including across month and year boundaries.
- A week is seven consecutive calendar dates, inclusive. Changing the start weekday changes grouping only: no recipes or notes are copied, moved, or deleted.
- Store dates as calendar dates, not UTC instants. Derive today and the next midnight in `Pacific/Auckland`, accounting for daylight-saving changes. Refresh the current date and defaults after the page resumes from a suspended/background state.
- Preserve the selected date range when midnight passes; update which week is labeled current and which visible card is today. Recommendations P2 and P3 specify draft behavior for collapse resets and preference changes.

### Cards and notes

- Render date and weekday in chronological order. Desktop uses three columns and 3/3/1 rows; mobile at or below the existing breakpoint uses one column. Do not show empty extra day cards in the final row.
- Highlight today's card only when its date is displayed. The note indicator must be distinguishable without relying on color alone, including while collapsed.
- The chevron on each desktop card reflects the shared state of its row; activating a card's accordion control toggles the row. On mobile the control toggles that card only. Accordion controls expose their expanded state and remain keyboard operable; the deferred keyboard scope is specifically for move/swap.
- The screenshot illustrates the layout, chevrons, current-day treatment, highlighted note, and unobtrusive controls; exact styling need not match. Use existing theme, shared dropdown conventions, and title-case display helper for recipe names.
- A user can create, edit, and remove the day's single shared note without altering either meal's recipes. No product-defined text length limit is imposed; show explicit errors rather than silently truncating input.
- Expandable cards provide distinct Lunch and Dinner sections, each with an add-recipe placeholder when empty and an add action when populated. Use the existing-recipe selection flow for either section; do not create or edit recipes here.
- Show a small photo thumbnail and an appropriate placeholder when no image is available. Preserve archived planned recipes, identify their archive status with text or an accessible icon, and allow removal from the planner. New recipe selection should offer active recipes; existing archived entries remain visible.

### Drag and drop

- Day-container drag swaps all lunch and dinner recipe occurrences and the shared note between source and destination dates in one atomic operation. The dates and labels do not move. A card's accordion, add, grocery, and remove controls must remain separately operable from its drag target.
- Recipe drag swaps the specific source occurrence with the targeted destination occurrence, including across lunch and dinner. Dropping on an empty lunch or dinner area moves the occurrence and leaves its source empty; swapping two recipe occurrences on the same day is allowed (P1). Other recipes and the shared notes remain unchanged. Preserve occurrence identity and multiplicity, even when both refer to the same recipe.
- Note drag swaps only the two dates' note values. Dropping a note onto an empty note area moves it and leaves its source empty (P1). Recipes remain unchanged.
- Provide visible drag handles and targets usable with mouse and touch. Invalid, canceled, or failed drops do not lose or duplicate contents; display a failure rather than pretending the swap succeeded.

### Grocery List integration

- Per-recipe addition and bulk addition for lunch or dinner use existing grocery preview/addition eligibility, exclusions, version/fingerprint checks, and contribution consolidation. A full recipe means one normal unscaled addition, not a promise that every ingredient is eligible or a change to existing purchase-quantity rules.
- The individual recipe flow retains its repeat-add confirmation. In bulk review, identify recipes already on the Grocery List and repeated selected occurrences; adding the reviewed selection authorizes those additions without a separate repeat prompt. Do not silently deduplicate planned occurrences.
- Bulk add concerns lunch and dinner recipes in the selected week only. Allow the user to exclude occurrences in the review, then process the remaining occurrences in visible day order, with lunch before dinner within each date and recipes in visible order. Report each outcome and continue (P6).
- If an archived recipe, missing recipe, missing required reference, recipe with no eligible ingredients, or changed/stale data prevents addition, report the affected occurrence and a truthful reason when known. Suggest a relevant recovery action when available, such as restoring an archived recipe, reviewing changed data, or editing its ingredients; never disclose another user's data.
- A canceled review, failed addition, or unavailable recipe must not be reported as added. Earlier successful additions remain on the Grocery List; retries must not add them a second time inadvertently. Moving or removing a planner entry does not reverse grocery contributions. Clearing a week identifies contributions attributed to occurrences in that selected week and offers to remove only those contributions or leave them; contributions from other weeks and other sources remain (P7).

### Clear selected week

- Clear opens the shared destructive confirmation dialog, with initial focus on Cancel. Confirm/clear appears first and Cancel second at the bottom left.
- Before clearing, identify outstanding Grocery List contributions linked to recipe occurrences in the selected week. If any exist, tell the user and offer to clear the planner while either removing those linked contributions or leaving the Grocery List unchanged. Do not remove contributions linked to occurrences outside the selected week or unrelated Grocery List entries (P7).
- On confirmation, remove all lunch and dinner recipe occurrences and notes for the seven selected dates atomically. If the user also chose Grocery List removal, remove only the selected-week occurrence-attributed contributions in the same transaction. Preserve all other dates, the week-start preference, and unrelated Grocery List contributions. Canceling or a failed operation leaves both planner and Grocery List unchanged.

## 7. Technical Requirements & Suggested Data Schema

The following is a suggested implementation contract, not an instruction to expose persistence entities as API models.

- Replace the protected `/meal-planner` stub with a dedicated feature page. Use typed API DTOs and runtime validation at API boundaries.
- Persist an owner-scoped week-start preference as a weekday enum, defaulting to Saturday when no preference has been saved.
- Persist planner content by owner and `DateOnly`, rather than a fixed week ID. A suggested day record has owner ID, calendar date, optional note, and concurrency version, with a unique owner/date constraint.
- Store each planned recipe occurrence separately with a stable occurrence ID, owner, day reference/date, meal type (`Lunch` or `Dinner`), recipe reference, display order within that meal, and last-known name. Permit repeated recipe IDs in the same meal and across meals on the same day. Migrate existing occurrences as `Dinner`. Validate new Recipe references against the authenticated owner, and retain the reference and snapshot if the Recipe later becomes unavailable. Recipe additions from the planner retain the originating occurrence ID so a selected-week clear can target only those contributions.
- If recipe deletion is supported later, define reference/deletion behavior so missing recipes do not silently erase the plan; preserve only appropriate owner-visible snapshot data. Do not assume archive means deletion.
- Add EF Core migrations for persistent changes. Keep writes in services with cancellation tokens and request/response DTOs. Return validation errors and conflicts as Problem Details.
- Suggested owner-authorized endpoints: read a date range; read/update week-start preference; add/remove a recipe occurrence with its meal type; set/clear a daily note; atomically swap days, recipes (including across meal types), or notes; and atomically clear a date range representing the selected week. Exact route names and payloads are implementation decisions.
- Require expected versions for affected days or an equivalent concurrency token. A two-day swap and week clear must be transactional and detect changes to every affected date, including initially empty dates; do not overwrite concurrent edits. A selected-week clear that also removes linked Grocery List contributions is atomic across both domains and checks the Grocery List version. Return an explicit conflict and refresh/review path.
- Use the existing grocery command IDs, preview versions, and receipt/replay semantics for each recipe occurrence. A bulk workflow needs distinct stable command IDs per intended occurrence and safe handling of uncertain outcomes; a changed command or reviewed payload must not reuse an incompatible ID. Persist or otherwise recover operation progress as needed to avoid re-adding successful occurrences after a retry.
- Use the existing Grocery List removal rules/service for explicitly selected, occurrence-attributed contributions. Do not bypass Grocery List quantity, consolidation, ownership, or concurrency rules.

## 8. Acceptance Criteria

Test Type: Unit includes frontend/backend unit tests, BDD means Reqnroll API scenarios, and E2E means Playwright. P1 and P5-P8 are confirmed; P2-P4 remain provisional.

| ID | Given | When | Then | Test Type |
|---|---|---|---|---|
| AC-01 | A signed-in user has no saved preference | The planner opens | It displays the Auckland current week from Saturday through Friday, with the inclusive range and `(Current)` | Unit, BDD, E2E |
| AC-02 | Any selected week | Previous or next is activated, or a range is selected | The chosen consecutive seven-date week and its formatted start/end appear, including across month/year boundaries | Unit, E2E |
| AC-03 | Existing plans and notes | The week-start preference is changed and the planner is reopened on another device | The preference persists and all content remains on its original calendar dates | Unit, BDD, E2E |
| AC-04 | A current-week view on desktop | Today is in the second or third row | Earlier rows are collapsed by default, today's card is highlighted, and each card shows a chevron reflecting its row state | Unit, E2E |
| AC-05 | The planner on mobile | The current week opens | Seven cards appear vertically, prior days are collapsed by default, and today is highlighted | Unit, E2E |
| AC-06 | A desktop row or mobile card | Its accordion control is activated | The entire desktop row or only that mobile card toggles, and the chevron and accessible expanded state update | Unit, E2E |
| AC-07 | The selected week is visible as Auckland midnight passes or the page resumes afterward | Today is recalculated | Current labels and highlighting reflect the new date, default collapse states update, and the selected week is not silently changed | Unit, E2E |
| AC-08 | A lunch or dinner section without recipes | The user activates its placeholder and selects an active recipe | The recipe appears in that meal section with its name, thumbnail or placeholder, and grocery/remove actions | BDD, E2E |
| AC-09 | A lunch or dinner section with recipes | The user adds another recipe or another occurrence of the same recipe | Both occurrences are retained independently in that meal section and persist after reload | BDD, E2E |
| AC-10 | A day with or without a note | The user creates, edits, or removes its single note | Only that note changes; a nonempty note has a visible indicator even when collapsed (P8) | BDD, E2E |
| AC-11 | Two days with lunch and dinner recipes and notes | One day container is dropped on the other | Their complete contents swap atomically; dates, weekdays, and other days remain unchanged | BDD, E2E |
| AC-12 | Two days each contain recipes and notes | One recipe is dropped on a specific recipe on the other day, possibly in a different meal | Only those two recipe occurrences swap, including their meal placements; other recipes and notes are unchanged | BDD, E2E |
| AC-13 | Two days have notes and recipes | One note is dropped on the other note | Only the two notes swap; all recipes remain on their original days | BDD, E2E |
| AC-14 | A recipe or note and an empty matching destination, or two recipe occurrences on the same day | The user drops the item there | The recipe/note moves to the empty target, leaving its source empty; same-day recipe occurrences swap without changing unrelated contents (P1) | BDD, E2E |
| AC-15 | Two clients have stale and current versions of the same affected day | The stale client attempts a swap or clear | The operation fails as a conflict without partially modifying either day or losing the newer edit | BDD |
| AC-16 | The selected week has planner entries and some occurrence-attributed Grocery List contributions; another week or source also has grocery contributions | The user clears the week and chooses whether to remove matching Grocery List contributions | The user is informed; remove affects only contributions attributed to occurrences in the selected week, leave preserves Grocery List data, and cancel/failure changes neither planner nor Grocery List | BDD, E2E |
| AC-17 | A planned active recipe with eligible ingredients | The user adds it to the Grocery List | The existing preview/review and addition rules apply; the planned occurrence remains in place | BDD, E2E |
| AC-18 | A selected week contains repeated lunch or dinner recipe occurrences | The user reviews warnings and adds the selected occurrences | Each selected occurrence produces one unscaled addition in visible date order, with lunch before dinner for each date, subject to existing eligibility and consolidation; no separate repeat confirmation is shown | BDD, E2E |
| AC-19 | A bulk operation includes successful, skipped, and unavailable Lunch or Dinner occurrences | The operation completes or resumes safely | It processes visible date order with Lunch before Dinner and visible recipe order within each meal, identifies each outcome, retains successful grocery additions, and does not duplicate them on retry (P6) | BDD, E2E |
| AC-20 | A planned recipe is archived or unavailable | The planner is viewed and grocery addition is attempted | The entry remains identifiable and removable, archive state is indicated when known, and failure shows a reason and appropriate recovery suggestion when available (P5) | BDD, E2E |
| AC-21 | A write fails or the network is unavailable | The user makes a planner change | The UI reports failure, does not present it as saved, and preserves recoverable user input | Unit, E2E |
| AC-22 | Two authenticated users | Either reads or mutates planner content | Only that user's preference and plans are accessible; inaccessible resources are not disclosed | BDD |
| AC-23 | A week without today or a user changing the week-start preference | Defaults and the new range are calculated | Expansion and anchor behavior follow P2 and P3, respectively, if accepted | Unit, E2E |
| AC-24 | The first release of the planner | A user views recipe actions | There is no 0.5x/1x/2x scaling control; Grocery List additions use the recipe's normal quantity | E2E |
| AC-25 | A date card is expanded | The user views or adds recipes | Distinct Lunch and Dinner containers are shown; each accepts multiple and repeated recipe occurrences with the same selection, display, archive, grocery, and removal behavior; the date retains one shared note | Unit, BDD, E2E |
| AC-26 | A lunch or dinner recipe occurrence and an empty opposite-meal target, or a recipe occurrence in the opposite meal | The user drags the occurrence to that target | An empty target moves the occurrence; a populated target swaps the two occurrences and their meal placements; unrelated occurrences and the date note remain unchanged | BDD, E2E |
| AC-27 | A user has dinner occurrences persisted before lunch support is deployed | The meal-type migration runs | Existing occurrences remain intact and are assigned to Dinner; notes, occurrence identities, and grocery attribution are preserved | Unit, BDD |
| AC-28 | A selected week has lunch and dinner occurrences | The user adds recipes to the Grocery List or clears the week | Bulk addition processes both meals in date/lunch-before-dinner order; clearing removes both meal collections and the shared notes, with existing selected-week Grocery List safeguards unchanged | BDD, E2E |

## 9. Edge Cases & Failure Scenarios

- **Month/year boundaries and daylight saving:** Calculate using calendar dates and the Auckland timezone, not fixed 24-hour assumptions for local midnight.
- **Empty dates:** A day may have no recipes, no note, or both. Swapping/clearing must handle absent records without losing a concurrent insertion.
- **Duplicate recipes:** Occurrences have distinct identities. The bulk review warns about outstanding Grocery List contributions and repeated selected occurrences; the individual recipe flow retains its repeat confirmation.
- **Meal type:** A recipe occurrence belongs to exactly one of Lunch or Dinner. Moving it across meals changes its meal placement without changing its identity or Grocery List attribution; repeated recipes in either meal remain separate occurrences.
- **Archived or missing recipes:** Keep existing entries visible. Grocery addition can fail even when the planner entry is visible; do not claim a missing or unauthorized recipe is merely archived.
- **Recipe changes between review and addition:** Surface the existing stale-data conflict and require a fresh review; do not add from an old preview.
- **Partial bulk results and uncertain responses:** Do not roll back earlier successful independent additions or repeat them silently. Report status per occurrence and use existing idempotent command receipts for retry/recovery.
- **Concurrent devices:** Conflicting planner edits, swaps, preference changes, and clears must be detected and explained; a client must not overwrite more recent work without review.
- **Network errors:** Keep unsaved note input available for retry, signal failed writes and stale state, and do not queue offline edits as if they were saved.
- **Empty week clear or bulk add:** Do not invent a successful grocery addition; present an appropriate empty state. No other week or list is changed.
- **Missing image or note:** Show a thumbnail placeholder or empty note affordance without treating either as a failure.

## 10. Future Work

- Add a per-recipe dropdown for `0.5x`, `1x` (default), and `2x` Grocery List quantities only after recipe quantity scaling is available on Recipe View. Define scaling, rounding, unresolved quantities, and bulk behavior in that future work; it is not part of this release.
- Add keyboard-accessible move/swap controls to address the explicitly deferred accessibility gap.

## 11. Open Product Decisions

P2-P4 remain open: non-current-week collapse defaults and resets, the week-start change anchor, and the range selector's navigation choices. P8 is the confirmed initial expansion-state behavior and may be revisited after the planner UI is available for review.

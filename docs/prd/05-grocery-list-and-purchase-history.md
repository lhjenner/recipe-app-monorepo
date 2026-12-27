# PRD 05: Grocery List & Purchase History

## Status & Traceability

- Status: Draft; product decisions confirmed during planning, with remaining recommendations identified below.
- Epic: [#73 - Grocery List & Purchase History](https://github.com/lhjenner/recipe-app-monorepo/issues/73).
- Implementation issues: [#74](https://github.com/lhjenner/recipe-app-monorepo/issues/74), [#75](https://github.com/lhjenner/recipe-app-monorepo/issues/75), [#76](https://github.com/lhjenner/recipe-app-monorepo/issues/76), [#77](https://github.com/lhjenner/recipe-app-monorepo/issues/77), [#78](https://github.com/lhjenner/recipe-app-monorepo/issues/78), [#79](https://github.com/lhjenner/recipe-app-monorepo/issues/79), [#89](https://github.com/lhjenner/recipe-app-monorepo/issues/89), and [#90](https://github.com/lhjenner/recipe-app-monorepo/issues/90). Pull requests will be linked when created.
- Depends on: [PRD01 - Authentication & Login](./01-authentication-and-login.md), [PRD02 - App Shell & Navigation](./02-app-shell-and-navigation.md), [PRD03 - Ingredient Maintenance](./03-ingredient-maintenance.md), and [PRD04 - Recipe Foundation & Browsing](./04-recipe-foundation-and-browsing.md).
- Each implementation issue and PR must link this PRD and identify its applicable acceptance criteria.
- This document does not authorize production provisioning, legacy-data writes, changes to the old application, or implementation before the draft decisions are reviewed.

## 1. Overview & Problem Statement

Users need one ongoing grocery list for both planned shops and occasional supermarket visits. They add ingredients from existing Recipes or enter items manually, sometimes buying only part of what is needed. A weekly-list lifecycle would force users to define artificial shopping boundaries.

The legacy app supports this ongoing workflow, but stores the list as a document-wide array, separates compatible units into different lines, and conflates recipe requirements with purchase quantities. Users also delete bought items to keep the screen clear, losing information that could later help compare intended purchases with supermarket orders or deliveries.

PRD05 introduces a durable, user-owned Grocery List with compatible-unit consolidation and purchase-event history. Purchased items leave the default outstanding view automatically; undo restores the purchased quantity without erasing history. Saving a manual item as a permanent Ingredient remains an explicit, optional action, consistently supported for single and batch entry.

This is not Recipe authoring, nutritional calculation, a supermarket checkout system, or a delivery-verification feature. The locally running API may write to persistent local PostgreSQL during development; a hosted production database is not a prerequisite for implementing this feature.

## 2. Scope, Goals & Non-Goals

### In scope

- One ongoing Grocery List per authenticated owner, initially empty.
- Add an active existing Recipe's eligible Ingredient items, retaining source contributions.
- Confirm intentional repeat addition while that Recipe still contributes outstanding items.
- Show contributing Recipes in a collapsed Grocery List accordion and allow whole-Recipe removal.
- Add and edit manual items, with or without a linked Ingredient.
- Maintain persistent Common Items and Pending Items and add chosen entries to the Grocery List.
- Optional save-as-Ingredient per manual item, consistently for single and batch entry.
- Prompted master-Ingredient department updates for the currently selected supermarket when editing a Grocery Item linked by Ingredient ID.
- Consolidate compatible requirements using NZ measures: teaspoon 5 ml, tablespoon 15 ml, cup 250 ml.
- Keep weight-based and count-based requirements for the same Ingredient on separate lines; prompt before manually adding a duplicate outstanding item.
- Separate recipe requirements from an explicit purchase quantity and purchase unit.
- Store-based department grouping, including unmapped and not-stocked states.
- Whole-line purchases, automatic hiding, completed-item visibility, date-filtered history and undo.
- Explicit removal/cancellation without falsely recording a purchase.
- Ownership, optimistic concurrency, atomic writes, safe command retries, and accessible responsive UI.
- Automatic polling while the Grocery List is visible, with change notices and explicit stale/offline states.
- An initially empty, persistent list without importing legacy Grocery List data; explicit database-authority/cutover guidance.

### Goals

1. Make the outstanding list useful on a phone during a supermarket visit.
2. Preserve purchase history without requiring named lists, weekly closure or checkout sessions.
3. Consolidate safe quantities without inventing density, pack sizes or meanings for ambiguous text.
4. Keep ad-hoc shopping items separate from the reusable Ingredient catalogue unless the user chooses otherwise.
5. Prevent lost updates and duplicate purchases/additions during concurrent use or uncertain network outcomes.
6. Preserve enough source and event information for later nutrition and online-cart features.

### Non-goals

- Recipe creation, editing, duplication, archive/restore controls or image authoring.
- Legacy Common/Pending data migration or changes to the legacy application.
- Woolworths extension adaptation, cart automation, stock checks, product-price comparison or website access.
- Online orders, payments, delivery reconciliation, substitutions, receipts, costs or purchase-session management.
- Multiple named grocery lists, weekly list archives, account sharing beyond existing authentication, or public lists.
- Food Diary, calories, nutrient aggregation, ingredient density tables, piece weights or ingredient-specific volume-to-mass conversion.
- Automatic pack-size selection, grams-to-pack calculation, recipe scaling or serving adjustment.
- Meal Planner integration, offline writes, live push synchronization or a new realtime provider.
- Automatic reconciliation of simultaneous legacy and new-app edits, or treating Firestore as a PostgreSQL restore source.
- Legacy Grocery List import, including legacy completed-item state and purchase history.
- Production database/application provisioning or changes to selected storage providers.

## 3. Current Implementation & Legacy Evidence

Repository paths below reflect the current feature-folder layout, rather than older paths retained in previous PRDs.

| Surface | Confirmed behavior / implication |
|---|---|
| [Application routes](../../apps/web/src/app/App.tsx) and [navigation](../../apps/web/src/app/navigation.ts) | `/grocery-list` is an authenticated stub. Replace it and add history routing without changing menu order or making other stubs functional. Reuse the 700 px breakpoint. |
| [Recipe aggregate](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Recipe.cs) and [RecipeStepItem](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/RecipeStepItem.cs) | Recipes, Steps and items have stable GUIDs. Items distinguish Ingredient, Heading and Note. Quantities and units remain text; interpretation must not rewrite them. |
| [Ingredient write service](../../apps/api/src/RecipeApp.Api/Ingredients/IngredientWriteService.cs) and [write requests](../../apps/api/src/RecipeApp.Api/Ingredients/IngredientWriteRequests.cs) | Existing validation, owner checks and concurrency must be reused. The current service owns its database context; combined Grocery/Ingredient writes require a shared transaction boundary, not sequential HTTP requests. |
| [Shared title-case helper](../../apps/web/src/shared/utils/titleCase.ts) and [LookupTypeahead](../../apps/web/src/features/ingredients/components/LookupTypeahead.tsx) | Reuse these for names and Ingredient lookup. Extract genuinely shared placement if needed; do not duplicate casing or introduce a different dropdown. |
| [Ingredient migration contract](./03-ingredient-maintenance.md#firestore-migration-standalone-temporary-tool) and [Recipe repeat-import contract](./04-recipe-foundation-and-browsing.md#apply-and-repeat-behavior) | Changed matched records require approval; absent destination records are retained. Imports are not three-way merges. App-authored data requires a deliberate authority/cutover policy. |

The legacy repository at `C:\projects\recipe-catalog` was inspected read-only during planning. No exports, credentials or real user data are copied into this document. Source paths are evidence locations, not dependencies of the replacement app:

| Legacy source path | Confirmed behavior |
|---|---|
| `src/pages/grocery-list/hooks/useGroceryData.ts` | One `users/{uid}/meta/groceryList` document contains an items array; realtime subscription; several edits/removals overwrite the full array. |
| `src/pages/grocery-list/hooks/useModalManagement.ts` and `src/components/ingredient-edit-modal/hooks/utils/ingredientFormUtils.ts` | Main manual-entry flow defaults catalogue saving off; single entry can create an Ingredient. Editing a linked item deliberately updates its master Ingredient. PRD05 preserves prompted department updates, limited to the currently selected supermarket. |
| `src/components/ingredient-edit-modal/hooks/useMultiIngredientSubmission.ts` | Legacy batch entry disables catalogue saving; inconsistent with single entry. PRD05 replaces this limitation with independently selectable catalogue saving and expandable Category/Departments fields per row. |
| `src/pages/recipe/utils/groceryListHelpers.ts` and `src/pages/grocery-list/utils/groceryMerging.ts` | Recipe requirements are parsed, filtered and merged; matching includes the exact unit. Name patterns and legacy `invalid` flags exclude items. Countable/continuous heuristics influence purchase quantity. |
| `src/pages/grocery-list/types/grocery.ts` | Item `id` is an optional Ingredient ID, not a reliable unique grocery-line ID. Sources reference legacy Recipe IDs. |
| `extension/inject.js` and `functions/src/api/markItemsPurchased.ts` | Cart success is reported by ingredient name and marks matching items purchased; no replacement extension work is implied by this PRD. |
| `tests/e2e/features/groceryList.feature` | Mostly commented scenario notes; not evidence of active behavioral coverage. |

PRD05 preserves agreed workflows, not legacy implementation shortcuts. Legacy current-list, Common/Pending or shopping-history data has not been inventoried for migration.

## 4. Product Decisions

### Confirmed during planning

| ID | Decision | Rationale |
|---|---|---|
| D1 | One ongoing list with purchase-event history from the first release. | Shopping is not reliably weekly or completed in one trip. |
| D2 | Purchased items hide automatically; expose completed items, date-filterable history and undo. | Keep the screen clear without deleting evidence of purchases. No midnight reset. |
| D3 | Marking an item purchased records its entire outstanding line quantity; there is no partial-purchase action. Purchase quantities may be adjusted below Recipe requirements while remaining positive. | A purchased item may contain multiple Recipe units; preserve requirements and explicit whole-line purchase history independently. |
| D4 | Manual entry always adds to the Grocery List; catalogue saving defaults off and is explicit per item in both single and batch entry. | Ad-hoc items must not silently become Ingredients. |
| D5 | Apply NZ teaspoon/tablespoon/cup measures and consolidate compatible units. | Resolve the agreed spoon/cup duplication problem without needing ingredient densities. |
| D6 | Ask before adding another Recipe's worth while the same Recipe contributes outstanding items. | Distinguish intentional repetition from an accidental click. |
| D7 | Core Grocery List, optional Ingredient saving, Common Items and Pending Items are in scope; the extension remains deferred. | Reusable and deferred shopping items complement the ongoing list without requiring extension work. |
| D8 | In the future extension, confirmed cart addition counts as purchased in app behavior, with its event origin recorded as OnlineCart. | Preserve the user's chosen behavior without presenting cart success as evidence of payment or delivery. PRD05 creates only manual-purchase events. |
| D9 | A successful Pending addition promotes the selected entries to the Grocery List and removes those entries from Pending. A future cart attempt happens after promotion; cart failures leave demand outstanding, not Pending. | Adding expresses a decision to buy; an unsuccessful or skipped promotion must leave Pending unchanged. |
| D10 | When editing a Grocery Item linked by Ingredient ID, the only editable master-Ingredient field is its department for the supermarket currently selected on the Grocery List. Prompt before saving that change to the same Ingredient. Shopping-only edits do not prompt or update the catalogue. | Correct the current shop's department without exposing Ingredient name, category, other stores or other catalogue fields for editing. |

### Reviewed recommendations

| ID | Recommendation | Boundary |
|---|---|---|
| P1 | Consolidate by linked Ingredient identity plus compatible dimension; unlinked items use normalized name plus dimension. Keep count/container labels distinct. | Do not silently link ad-hoc names to Ingredients or equate a tin with a piece. |
| P2 | Automatically update purchase quantities for countable Recipe contributions. Measured requirements default to one pack/item, not a calculated pack quantity; adding another measured Recipe does not add another pack automatically. | No per-Ingredient purchase-target confirmation when adding/removing a Recipe. No guessed pack contents or automatic volume-to-weight conversion; keep shopping quantities separate from measured requirements. |
| P3 | In batch entry, up to 10 items; names follow the existing 200-character rule; editable shopping notes allow up to 250 characters. Editable purchase quantities must be greater than zero and at most 9,999, regardless of Ingredient or purchase unit; measured quantities allow decimals. | Apply the same input limit in API and UI. This does not cap Recipe requirement totals, truncate consolidated/restored demand or rewrite existing Recipe notes. |
| P4 | Display timestamps and interpret history/completed dates, including "today", in New Zealand time (`Pacific/Auckland`), regardless of browser timezone. Completed/history default to today with an explicit all-dates option. | Store UTC instants internally; derive UTC query boundaries from Auckland calendar dates using daylight-saving rules. Dates affect visibility, never retention or undo eligibility. |
| P5 | The first visit shows an empty list; no legacy Grocery List import is needed. Added items, purchases and history persist across navigation, reloads and API/database restarts. | Empty startup is not a reset-on-navigation policy. Never overwrite new-app data with a legacy export. |
| P6 | Automatically poll every 15 seconds while the Grocery List page is visible. Pause when hidden/backgrounded or the phone is locked; fetch immediately on returning, then resume. Mutation responses refresh affected views. | No user refresh is required to discover changes. Preserve dirty forms, announce changes and expose failed checks/staleness. Browsers may suspend execution; no guarantee of locked/background polling or delivery within 15 seconds plus network time. |

P1-P6 are accepted. Consolidation and Undo may produce outstanding demand above 9,999; preserve it exactly rather than rejecting or truncating those operations. Display such totals with an explanation of the editable input limit. The limit applies to user-entered quantities, not the whole-line purchase action that records an existing outstanding balance.

## 5. User Stories

- As a user, I want one ongoing grocery list so that I can shop whenever necessary without closing a weekly list.
- As a user, I want to add a Recipe's eligible ingredients so that I do not have to enter them individually.
- As a user, I want compatible amounts of the same Ingredient consolidated so that teaspoons and tablespoons do not become duplicate shopping lines.
- As a user, I want recipe requirements and purchase quantities shown separately so that I can decide how many packs or how much produce to buy.
- As a user, I want each consolidated item to show its Recipe and manual contributions so that adding or removing a Recipe automatically updates countable shopping quantities without losing my manual additions.
- As a user, I want to see and remove contributing Recipes from the Grocery List so that I can change my shopping plans in one place.
- As a user, I want to add ad-hoc items without creating Ingredients so that occasional purchases do not clutter my catalogue.
- As a user, I want to maintain frequently purchased Common Items and add selected quantities so that I do not have to re-enter them each week.
- As a user, I want to keep items I will need soon in Pending and move them to the Grocery List when I am ready to buy them.
- As a user, I want to save selected single or batch items as Ingredients so that I can reuse them later.
- As a user, I want to correct a linked Ingredient's department for the currently selected supermarket from the Grocery List with confirmation so that future shops use the corrected department.
- As a user, I want store-based grouping so that I can find items efficiently while shopping.
- As a user, I want bought items to disappear from the outstanding view so that I can concentrate on what remains.
- As a user, I want to mark an entire grocery line purchased so that it disappears from the outstanding list and is recorded in history.
- As a user, I want to undo a purchase so that changing my mind at checkout restores the outstanding item.
- As a user, I want dated purchase history so that I can review what I recorded as bought without confusing it with delivery evidence.
- As a user, I want updates from another device to appear automatically while I shop so that I notice newly added items without refreshing the page.
- As a migration operator, I want a documented authority decision so that legacy imports cannot silently overwrite new-app shopping or Ingredient changes.

## 6. Quantity Interpretation & Consolidation

### Preserve source; interpret conservatively

- Preserve each contribution's original quantity, unit and notes text, Recipe/Step/item IDs, and Recipe-name snapshot. Do not write normalized quantities back to Recipes or migration provenance.
- Retain Recipe ingredient notes as source evidence, but omit them from the Grocery List source breakdown because they describe preparation rather than purchasing. Keep shopping notes and outstanding manual addition notes visible.
- Parse only complete supported numeric expressions: positive integers, decimals, simple fractions and mixed fractions. Do not use prefix parsing that turns `1-2` into `1` or `2 heaped` into `2`.
- Recognize case-insensitive, explicitly enumerated aliases for mass (`g`, `gram(s)`, `kg`, `kilogram(s)`), volume (`ml`, `millilitre(s)`, `l`, `litre(s)`, `tsp`, `teaspoon(s)`, `tbsp`, `tablespoon(s)`, `cup(s)`), and counts/container labels.
- Normalize mass to grams and volume to millilitres using decimal arithmetic. NZ teaspoon = 5 ml, tablespoon = 15 ml, cup = 250 ml; kilogram = 1,000 g and litre = 1,000 ml.
- Teaspoons, tablespoons and cups are volume measures whether the Ingredient is liquid or dry. Millilitres represent recipe volume, not mass: `250 ml flour` is not `250 g flour`, and `10 ml cinnamon` is not `10 g cinnamon`.
- Ingredient identity plus dimension determines safe consolidation. For counts, keep the canonical count/container label in the key; an unlabelled piece and a tin are not interchangeable.
- A produce Ingredient required by count and by weight has separate visible Grocery Item lines, even when both share the same Ingredient ID. Each line retains its own requirements, purchase quantity/unit, Recipe sources and purchase history; never infer a piece weight to merge them.
- Ranges, unknown units, ambiguous embedded units, heaped/packed measures, zero/negative source quantities, blank quantities and "to taste" remain unresolved contributions with the original text visible. They never silently become zero, one, or a validated physical quantity.
- If a recipe explicitly indicates another measurement standard, do not reinterpret it as NZ: retain it unresolved for review. The UI states the NZ assumption for ordinary unqualified cup/spoon units.
- No mass/volume conversion, ingredient density, piece weight, volume nutrition calculation or unit guessing from a product URL. A volume requirement can be shown beside a separately confirmed purchase target in grams or kilograms, but the system must not imply that the values are equivalent or calculate one from the other.
- Unknown units may share an Ingredient display grouping, but not a numeric total. Keep unresolved lines/contributions distinguishable and visibly excluded from any known total.

### Examples and required outputs

| Given contributions for the same linked Ingredient | Consolidated requirement | Purchase implication |
|---|---|---|
| `1 tbsp` and `2 tsp` | `25 ml`, with both original contributions accessible | User chooses packs/items or an explicit measured purchase; no assumed pack size. |
| `2 tbsp` and `1 tsp` | `35 ml` | Same rule; no Ingredient density required. |
| `1 cup` and `50 ml` | `300 ml` under the NZ assumption | A standard is stated, not silently inferred from nationality or recipe source. |
| `0.5 kg` and `250 g` | `750 g` | No grams-to-packs conversion. |
| `1/2 tsp` and `1 1/2 tsp` | `10 ml` | No intermediate whole-number rounding. |
| `1 tsp cinnamon` and `1 cup cinnamon` | `255 ml` volume requirement | Cinnamon is dry, but both source measures are volume. This does not mean 255 g; the user chooses the amount/package to buy by mass. |
| `1 cup flour` | `250 ml` volume requirement | Not 250 g. No ingredient-specific gram estimate is made; show the original volume and the separately adjustable purchase quantity. |
| `2 tins` and `1 tin` | `3 tin` in the canonical numeric model; user-facing pluralization is grammatical | Purchase count automatically becomes 3 tins, subject to recorded purchases and manual adjustments. |
| Recipe X: `2 onions`; Recipe Y: `1 onion`; manual increment: `1 onion` | One line; Recipe X contributes 2, Recipe Y 1, manual 1 | Purchase count is 4; removing both Recipes automatically leaves the manual 1 onion. |
| Recipe: `1 packet tofu`; manual increment: `1 packet` | One tofu line with separate Recipe and manual contributions | Purchase count is 2 packets; removing the Recipe leaves 1 manual packet. |
| A measured flour Recipe suggests `1 bag`; manual increment: `1 bag` | One flour line with one Recipe-driven suggested bag and one manual bag | Removing the last flour Recipe removes its suggestion and leaves 1 manual bag. If another flour Recipe remains, the single Recipe-driven suggestion remains. |
| Recipe X: `5 mushrooms`; Recipe Y: `250 g mushrooms` | Two mushroom lines: count `5` and mass `250 g` | Keep each line's purchase quantity and Recipe sources separate; do not convert pieces to grams. |
| `1 tbsp` and `20 g` | Separate `15 ml` and `20 g` requirements | Cannot consolidate across dimensions without Ingredient-specific information. |
| `1-2 tsp` and `1 tbsp` | Unresolved `1-2 tsp` plus known `15 ml` | No false complete numeric total. |

### Requirements are not purchase quantities

- A Grocery Item exposes known requirements and unresolved contributions separately from `OutstandingPurchaseQuantity` and `PurchaseUnit`.
- Recipe volume and mass totals remain distinct requirements. If an Ingredient is normally bought by mass, a volume-based Recipe does not supply enough information to calculate its gram amount; display both concepts separately and let the user adjust what to buy.
- For compatible countable Ingredients and countable packages, default the Recipe-driven purchase quantity to the rounded-up aggregate Recipe count. When contributions change, apply the change in that aggregate to the current Recipe-driven purchase target, retaining a minimum of one while Recipe demand remains and preserving separately stored manual and restored demand. Do not prompt once per Ingredient.
- For new Recipe additions, a supported positive numeric quantity with a blank unit means a generic item count, using the existing `item` count label. Preserve the original blank unit and notes. Invalid or ambiguous numeric expressions remain unresolved, and existing contribution snapshots are not reinterpreted; remove and re-add a Recipe to apply this rule to older demand.
- Increasing the displayed purchase amount manually records the increment as manual demand on the same line. Removing Recipe contributions removes only their demand and preserves manual demand; show both Recipe attribution and the manual amount. A compatible manual tofu packet and Recipe tofu packet are not separate visible lines.
- Purchase quantity decreases remove manual demand first and may then reduce the Recipe-driven or restored target below the Recipe count, without changing requirements or source attribution. Both buttons and direct edits require a positive purchase quantity; remove the line to cancel its demand. A generic item does not specify package contents.
- A measured Recipe requirement defaults to one pack/item, not a guarantee of sufficiency. Show the requirement separately from the adjustable purchase quantity without a suggestion warning. Adding further measured Recipe contributions consolidates requirements but does not automatically add one pack per Recipe. Retain manual increments separately. Never calculate pack counts or mass from physical volume without the necessary conversion and pack information.
- Do not apply a past completed shopping occurrence's purchases as credit against a genuinely new later Recipe/manual addition. Preserve event history and distinguish the new demand from the completed occurrence.
- When the final measured Recipe contributing to a line is removed, automatically remove its outstanding Recipe-driven target, preserving any manually added packs. If another measured Recipe still contributes to that line, keep the current Recipe-driven target. Do not invent a pack-to-volume conversion or delete purchase history; a measured Recipe amount cannot establish a numeric minimum in packs or weight without a conversion.
- Purchase units support explicit count labels and measured grams/millilitres. All purchase amounts are numeric; ad-hoc descriptive requirements can coexist with an explicitly chosen purchase target.
- Purchase events consume the outstanding purchase target, not an inferred fraction of Recipe requirements. Buying one of two packs does not prove that half the recipe's grams were obtained.
- Do not change a line's purchase unit while it has purchase history; create a separate line for a different purchase unit.
- Requirements remain source evidence; completion means the chosen shopping target was recorded purchased, not proof of precise ingredient mass, calorie intake or delivery.
- Store decimal values without float accumulation. Round converted Recipe mass and volume to two decimal places, with midpoint values rounded up. Preserve exact Recipe count fractions for aggregate purchase calculations, then round the combined count up to whole items. Reject positive quantities that would round to zero and values outside the supported range.

## 7. Technical Requirements & Data Schema

### Aggregate and identities

Extend the existing `AppDbContext` through EF Core migrations, with one entity configuration per entity. Use GUID v7 application-assigned IDs. Do not expose entities or provenance through public DTOs.

| Entity | Suggested fields / relationships | Required invariant |
|---|---|---|
| GroceryList | `Id`, `OwnerUserId`, UTC created/updated times, `Version` | One per owner via unique index; creation is concurrency-safe. Every command updates the list version, including child/event writes. |
| GroceryItem | `Id`, `GroceryListId`, `OwnerUserId`, optional `IngredientId`, name/normalized-name snapshot, optional note and ad-hoc store mapping, consolidation dimension/count label, `PurchaseUnit`, `OutstandingPurchaseQuantity`, state, UTC audit times | Stable line ID distinct from Ingredient ID. Nonnegative outstanding quantity; removed/completed rows retained when referenced by history. No automatic catalogue writes. |
| GroceryContribution | `Id`, `GroceryItemId`, `OwnerUserId`, origin Manual/Recipe, optional `RecipeAdditionId`, original text fields, interpreted decimal amount/dimension or unresolved reason, source name/IDs snapshot, manual purchase increment where applicable, outstanding/completed/cancelled state | Keep manual and each Recipe's demand separately attributable on one compatible visible line. Source data survives later Recipe/Ingredient changes. A contribution is not a purchase. |
| GroceryRecipeAddition | `Id`, `GroceryListId`, `OwnerUserId`, `RecipeId`, Recipe name/version snapshot, UTC added time | Distinguish intentional repeated additions; never collapse them into an overwritable map keyed only by Recipe ID. |
| GroceryPurchaseEvent | `Id`, `GroceryListId`, `GroceryItemId`, `OwnerUserId`, positive quantity, purchase unit, UTC occurred time, name/note/store/source snapshots, origin, optional `ReversesEventId` | Append-only purchase or reversal. Reversal references exactly one same-owner purchase and is unique for that purchase. PRD05 writes manual origin only. |
| GroceryCommandReceipt | Owner/list, command UUID, command type/request fingerprint, committed result identities/version | Persist with the business transaction. A repeated identical command has one effect; same UUID with different content is a conflict. Not a generic event bus. |
| Saved shopping item | `Id`, `OwnerUserId`, kind Common/Pending, optional `IngredientId`, name/normalized-name snapshot, positive quantity, UTC audit times, version | Persistent, owner-scoped entries; prevent duplicate normalized names within each kind, independently of Ingredient linkage. Common and Pending are separate collections. |

The implementation may simplify physical columns or use owned values, but must preserve these identities, ownership constraints and observable invariants. Choose and document decimal precision/scale during S1, with fixtures covering every example in section 6 and the accepted limits.

**S1 quantity and command contract:** Store interpreted amounts and purchase quantities as PostgreSQL `numeric(28,9)` / .NET `decimal`. Numeric source expressions allow positive integers, decimals, simple fractions and mixed fractions; decimal input has at most nine significant fractional places. Convert Recipe mass to `g` and volume to `ml`, then round each converted measurement to two decimal places, with midpoint values rounded up (`1/3 cup` becomes `83.33 ml`). Reject positive amounts that would round to zero, invalid inputs and values outside the supported range. Store count approximations at nine decimal places but use original exact fractions when combining Recipe counts before rounding up the purchase quantity. Existing outstanding entries are not automatically reinterpreted; the new rules apply when Recipes are added. The explicit count labels are `piece`, `item`, `whole`, `clove`, `bunch`, `tin`, `can`, `packet`, `pack`, `bag`, `jar`, `bottle`, `box`, `slice`, `sprig`, `leaf`, `bulb`, `head`, `stalk`, `stick`, `fillet`, `breast`, `egg`, `onion`, `mushroom`, `potato`, `tomato`, `apple`, `banana`, `carrot`, and `pepper`; only each listed singular/plural pair canonicalizes together, and different labels remain separate. User-entered purchase quantities are positive and at most 9,999, with whole counts and up to nine measured decimal places. Manual batches contain 1-10 rows, names are limited to 200 characters, and notes to 250 characters. Command receipts are unique by owner/list/command UUID and persist a SHA-256 request fingerprint and committed result with the command transaction; a retry with a different fingerprint is a conflict.

### Ownership and integrity

- Use the existing current-user service; filter before joins, counting, grouping or history access.
- Enforce same-owner references for Ingredients, Recipes, list children and reversal targets at application and database-integrity boundaries. Use the repository's owner-aware FK pattern.
- Archived Ingredients remain readable in existing lines/history; hide them from new-Ingredient pickers. Grocery-excluded Ingredients cannot be newly selected for a linked grocery addition.
- History snapshots remain unchanged after an Ingredient rename, archive, mapping change or later Recipe import. Current outstanding display may resolve the latest Ingredient name/store mapping without rewriting history.
- Purchases record the linked Ingredient's current name and selected store's current name at purchase time; reversals retain those snapshots. Earlier test events without a stored store name display the current store name without rewriting the append-only events.
- No destructive cascade from Recipe/Ingredient changes into Grocery history. Referenced rows cannot be hard-deleted through incidental maintenance.
- Use normalized-name rules from Ingredient Maintenance for unlinked identity and lookup. A name match does not substitute for a linked Ingredient FK.
- Prevent duplicate active consolidation keys under concurrency. Reuse a completed line only where identity and purchase unit agree; retain distinct purchase events and Recipe-addition identities.
- Index owner/list/state lookups, Ingredient and Recipe references, owner/history UTC date plus event ID, and reversal/command uniqueness. Avoid per-item database queries.
- Enforce saved-item name uniqueness per owner and collection, including concurrent creates; linked and ad-hoc entries with the same normalized name cannot coexist in the same collection. This duplicate check does not link an ad-hoc item to an Ingredient or change Grocery List consolidation identity. The same name may exist once in each collection. Surface later rename/eligibility conflicts for review rather than silently merging or discarding entries.

### Purchase-event semantics

- Purchase command appends an immutable event for the entire reviewed outstanding line quantity and completes the line in one transaction; the line remains available to history but hidden by default.
- Completion retires that line's current outstanding contribution associations. Record the affected contribution IDs in the event snapshot. Later manual/new-Recipe additions do not reactivate old completed associations, so an unrelated re-addition cannot trigger a false repeat-Recipe warning.
- Explicit removal cancels only outstanding demand; it appends no purchase. Existing purchases remain visible and reversible.
- Undo appends a compensating reversal and restores exactly the purchased quantity in one transaction. It does not erase the purchase or recreate previously cancelled unrelated demand.
- Undo restores source associations affected by that event only, and only where they have not subsequently been explicitly cancelled. The restored shopping quantity remains valid even when its Recipe association was separately cancelled; retain historical attribution without resurrecting cancelled Recipe demand.
- Restored purchase quantity is tracked separately from subsequent Recipe suggestions, so recalculation does not erase it or count restored associations twice. Existing outstanding test data from Undo operations made before this tracking was added is not reconstructed by the migration.
- If the original line was removed, explicitly explain that undo will reopen that line for the reversed quantity. Do not merge by name or silently resurrect its whole old target.
- A changed/cancelled source Recipe does not make a recorded purchase vanish. New purchases of the same item are separate events even on the same date.
- Record selected store when supplied. An unknown store stays absent, not guessed from grouping state or product URLs.
- A future OnlineCart event must remain distinguishable from an in-person recorded purchase. Neither event represents an independently verified delivery.

## 8. Application Workflows

### Add a Recipe

1. Offer "Add to Grocery List" on active Recipe View. Show a separate "Remove from Grocery List" button beside it only when this Recipe contributes outstanding demand; stack the buttons with consistent spacing on mobile. Removal requires adjacent Confirm/Cancel actions, with Cancel styled like the Remove button, and preserves other Recipe demand, manual additions and purchase history. Preserve read-only recipe content and current cooking-progress state; no Recipe save occurs.
2. Server resolves same-owner active Recipe and eligible current Ingredient references. Include only typed Ingredient items not marked `ExcludeFromGroceryList`; skip Heading and Note, without legacy name-pattern filtering.
3. Archived linked Ingredients may contribute from an existing Recipe, with an explicit archived indication. Cross-owner/missing references block the whole command rather than silently dropping requirements.
4. Present included, excluded and unresolved contributions and consolidation without requiring a separate purchase-target decision for each Ingredient. Put Included items behind an "Included (count)" accordion, collapsed when the grocery review modal opens, with keyboard-accessible expansion and adjacent add/Cancel actions outside the accordion, using the shared confirmation-action styling. Show Ingredient names and original quantities/units, omitting cooking notes from the grocery review modal while retaining review warnings. A Recipe with no eligible items shows an explicit no-items message and performs no addition.
5. If the Recipe contributes any outstanding line through an uncancelled addition, Add opens only a repeat warning with adjacent Confirm/Cancel actions, not the Ingredient review or a removal action. Style Cancel like the Remove from Grocery List button. Cancelling leaves everything unchanged. Intentional confirmation creates a distinct addition.
6. Commit the source Recipe/list versions, a fingerprint of all referenced Ingredient versions (including excluded Ingredients), and any required repeat decision atomically; automatically recalculate compatible countable purchase quantities. A stale reviewed list, Recipe or Ingredient requires a fresh review, not per-Ingredient confirmation. An uncertain command outcome retains the original payload for a serialized retry; known client rejections require correction or fresh review.
7. Show a success notice and link to Grocery List. Once previous demand is completed/cancelled, adding again creates new outstanding demand without rewriting purchase history.

On Recipe View, highlight every Ingredient row whose linked Ingredient ID appears on an outstanding Grocery Item, regardless of source Recipe, manual origin, or requirement dimension. Use an "On Grocery List" text indicator as well as color; this is a shopping reminder, not an inventory assertion. Completed/cancelled Grocery Items and unlinked/name-only matches do not highlight. Refresh grocery status after successful add/remove commands and when the window regains focus; failed reads show a retryable error rather than silently claiming no demand. Recipe detail responses expose nullable linked Ingredient IDs for this matching.

Below the Grocery List store selector, show a prominently formatted, keyboard-accessible, initially collapsed "Recipes on Grocery List" accordion when outstanding Recipe contributions exist. List each source Recipe once, with a link and a Remove action. Exclude completed or cancelled demand. Confirming removal cancels all outstanding contributions for that Recipe and recalculates affected quantities without prompting per item; cancelling makes no changes. Preserve other Recipes, manual demand and purchase history. For measured quantities, remove the outstanding Recipe-driven pack suggestion only when its final contributing Recipe is removed; keep manually added packs and never derive pack subtraction from Recipe grams or volume. On an uncertain failure, allow retry of the same command and prevent other list changes until its outcome is resolved; a conflict requires refreshing the list.

### Manual single and batch entry

- Support Ingredient lookup and ad-hoc text; each row has a note and positive product quantity. Do not ask for a purchase unit: newly entered manual rows use a generic internal `item` unit, while the selected product URL determines its package when the browser extension adds it to a cart. Existing and Recipe-derived units remain unchanged.
- On desktop, display Name beside Quantity and Note beside the equally wide Remove row button. On mobile, display full-width Name and Note fields on separate rows, with Quantity beside Remove row below. Quantity remains directly editable and has increment/decrement buttons bounded to 1-9,999; decrement is disabled at 1.
- The Name field uses the shared typeahead to display matching Ingredients automatically while typing and narrow suggestions as the text changes. Selecting a suggestion links it; leaving text unselected creates an ad-hoc item, even for an exact name match. Editing a selected name clears the link. Creating a master Ingredient remains an explicit checkbox choice, not an inline typeahead action.
- Show a small circular badge inside the Name field when linked, before the dropdown arrow, with a primary-green tick on a pale-green background using shared colour tokens and the tooltip/accessibility label "Linked to existing Ingredient". Do not offer an ad-hoc override for a selected Ingredient; editing its name clears the link and badge.
- When a manual Add matches an existing outstanding line under the Ingredient/name and compatible-unit rules, open a separate review dialog above the Add dialog before committing. Show each matching item's name and its new total and unit on the following line. Confirm increments the selected matches; when other rows do not match, also explain they will be added and offer an action to skip every duplicate while adding the other rows. If the batch contains only duplicates, Cancel closes both dialogs without adding anything. A duplicate from a Recipe or earlier manual addition receives the same review.
- For multiple matches, allow the user to remove individual duplicate rows from the review; removed rows are not submitted. Hide the Remove action when one match remains. Continue to show and add any non-duplicate rows when confirming or skipping the remaining matches. On mobile, stack the review actions vertically at equal width. On desktop, place Confirm full-width above equal-width Back to editing and Cancel/Skip actions.
- Add and Edit dialogs contain keyboard focus, focus an initial field, support Escape when no command is pending, and restore focus to the trigger on close. The Add dialog places its primary action before Add row and Cancel. Escape, backdrop dismissal or Back to editing in the duplicate review closes only that review and preserves the unchanged Add draft without saving.
- After an ambiguous Add or Edit failure, retain and offer replay of the exact submitted command, including versions and duplicate/department approval. Lock draft changes, version/store review and closing until the outcome is resolved; polling must not alter the retry payload. Known request rejections unlock the retained draft for correction.
- If an Ingredient has multiple outstanding lines, identify their units and prompt against the compatible line; count-based mushrooms and weight-based mushrooms remain separate. Do not select or merge an incompatible line merely because its name or Ingredient ID matches.
- Apply duplicate review to matches against outstanding Grocery List lines, not matches solely between draft rows. Reject matching rows within one batch with a validation message so the user can edit or remove a row. Submit the selected rows atomically, remapping review indexes after exclusions; never create Ingredients or other side effects for skipped rows. Recheck duplicate targets, quantities and list version at commit. A changed target or newly introduced duplicate returns a conflict requiring fresh review; after an uncertain result retry the identical selected command, and never apply an already committed command twice.
- Use one single/batch entry modal, starting with one row. A keyboard-accessible "Add row" button with a plus icon appends a row; rows can be removed without clearing the remaining inputs, subject to the reviewed batch limit.
- Show an unchecked "Save to master ingredient list" checkbox per new unlinked row. Each checkbox operates independently; single and batch submit use the same validation and transaction policy.
- Checking a row's checkbox expands that row's Category and Departments fields within the modal. Both are optional and use the existing shared lookup/mapping controls. Unchecked new rows do not display these fields. Unchecking excludes any previously entered catalogue values from validation and saving; hidden values must not create Category, Department or Ingredient records.
- Selecting an existing Ingredient replaces the new-Ingredient checkbox with a clear linked-Ingredient indication, avoiding duplicate creation. It does not expose the new-Ingredient Category/Departments fields for editing that Ingredient. Editing a linked Grocery Item uses the selected-supermarket department workflow below.
- Selecting an active Ingredient links it; matching text alone does not. Display an existing same-owner match as a choice instead of silently changing identity.
- A checked row creates the minimal valid Ingredient using existing defaults and validation; optional category/store mapping values reuse existing catalogue rules. Rich nutrition/product-link editing remains in Ingredient Maintenance.
- A concurrent active-name collision returns `409` with an explicit select-existing action; an archived collision exposes the existing restore workflow. No automatic restore, overwrite or field merge.
- Batch rows with the same normalized new Ingredient name may explicitly share one creation if their catalogue fields agree; contradictory fields are validation errors. Never arbitrarily choose one row.
- All selected Ingredient creations and Grocery additions commit together. Do not call the current standalone Ingredient endpoint and then attempt the Grocery write.
- Editing a Grocery Item linked by Ingredient ID exposes only its department for the currently selected supermarket as an editable master-Ingredient field, separately from shopping-only fields such as note, purchase quantity and purchase unit. Ingredient name, category, other supermarkets' departments, nutrition and product links are not editable here; use Ingredient Maintenance for those changes. An ad-hoc item may still have an item-local department. This restriction does not remove Category/Departments fields when explicitly creating a new Ingredient.
- Label the department field and confirmation with the selected supermarket. Bind the edit to that store's stable ID; if the selection changes while editing, require fresh review for the newly selected store rather than applying the old value to it. If no supermarket is selected, do not permit master-department editing.
- If that department changes, show a before/after prompt explaining that updating the master Ingredient changes its department for this supermarket wherever it is used. Offer "Update master Ingredient", "Discard department change and save shopping changes", and Cancel. Do not silently discard the change or imply that a declined change was saved locally.
- Approval updates the same linked Ingredient's selected-store mapping by Ingredient/store IDs, never by name or by creating a replacement Ingredient. Reuse Ingredient Maintenance department validation, ownership and optimistic concurrency. Include the loaded Ingredient version as well as the list version; a conflict preserves the draft and requires renewed review.
- When reviewing newer list or store data, rebase untouched quantity, note and department fields onto the latest values. If the user and another device changed the same field differently, show both values and require a choice for each conflict; invalidate the choices if the list, Ingredient version or selected store changes again.
- Commit the approved department update and shopping edits in one transaction. Preserve name, category, other stores' mappings, nutrition, product links and all other unrelated Ingredient fields. Shopping-only edits bypass the prompt and leave the master Ingredient unchanged. History snapshots and original Recipe contribution text remain unchanged in every branch.
- Show duplicate consolidation and source contributions; adding or removing a Recipe must not require per-Ingredient purchase-quantity confirmation. Keep entered data on validation/concurrency/network errors and require explicit review for identity changes.

### Common Items and Pending Items

- Provide separate Common Items and Pending Items buttons on the Grocery List, each opening an accessible modal. Both begin empty for each owner; persist entries and their quantities across modal closure, navigation, reload and restart. No legacy import or automatic weekly reset.
- Each modal provides Ingredient typeahead and ad-hoc text entry, using the existing manual-entry rules: selecting an active eligible Ingredient links it; unselected text remains ad-hoc and never creates a master Ingredient implicitly. Prevent duplicate names within that collection, case-insensitively using the existing normalized-name rules, and show an explicit message. Adding or removing an entry from one collection does not alter the other.
- Each entry has a checkbox, a directly editable quantity with increment/decrement controls, and an item-specific accessible Delete action. Default new quantities to 1; reuse manual entry's whole-number 1-9,999 limits. Quantity changes are saved in both collections; Pending entries that remain after a cancelled, skipped or failed promotion retain their quantities.
- Enable Add Selected only when at least one entry is selected. Adding Common entries leaves them and their saved quantities in Common, including after a purchase. Pending also offers Add All, enabled whenever at least one Pending entry exists, independent of selection. Successfully added Pending entries are removed; skipped, cancelled or failed entries remain. Show the number of Pending entries, not the sum of quantities, in a badge on its button; hide the badge at zero.
- Treat chosen entries as manual Grocery demand with generic `item` purchase units, preserving linked/ad-hoc identity and existing compatible-line rules. Reuse the existing duplicate review before adding an item already outstanding, including confirm, skip, cancel, changed-target review and source attribution. Never silently increment an existing line or create an Ingredient. Entries are not purchased by promotion.
- Add Selected and Add All must support the entire chosen collection, not silently truncate it or inherit the manual form's 10-row UI limit. Review all affected duplicates before committing; the accepted set commits atomically. Where the user skips duplicate rows, only accepted entries commit and only successfully promoted Pending entries are removed. A cancellation or failed command changes neither the Grocery List nor the saved collections.
- Save Pending removal and Grocery additions in the same transaction, with owner checks, reviewed versions and a durable command receipt. On an uncertain outcome retry the exact command and do not submit other conflicting changes until resolved; replay cannot add twice or remove additional entries. A conflict requires fresh review; never claim an unconfirmed success. Common additions use the same safe addition/retry behavior without deleting Common entries.
- Revalidate linked Ingredients at promotion; archived, excluded, missing or other-owner references cannot silently become ad-hoc entries. Explain blocked entries and preserve them for correction or deletion. Keep modal selections and entered data on validation, conflict or network errors; preserve dirty input during automatic refresh and require review of concurrent changes.
- On the visible Grocery List, refresh saved collections and Pending badge alongside relevant mutations and existing lifecycle-aware polling; show stale/error status if checks fail. Do not overwrite dirty modal state or expose another owner's entries. Reuse shared focus management, keyboard, title-case and dropdown conventions.

### Shopping, removal and undo

- Default view contains only outstanding, noncancelled lines. Selecting "Mark purchased" immediately records the entire outstanding line without a confirmation dialog; no partial-purchase option is offered. Quantity adjustments do not create purchase events and can be lower than Recipe requirements.
- Completed lines hide immediately after confirmed success; show a separate accessible, four-second purchase snackbar for each item with immediate Undo. Pause its timer while hovered, keyboard-focused, or while Undo is disabled awaiting synchronization; purchase history continues to require Undo confirmation. Do not optimistically claim success before the server confirms it.
- "Show completed" exposes completed rows/events for the selected date scope.
- History lists purchases and reversals with effective/reversed state, amount/unit, item snapshot, store and origin. Server-side paging and date filters; default today, selectable all dates. Reversals outside a date range must still determine the original event's current reversed state.
- Restore exactly one event with Undo, even after midnight or a later purchase. Repeated undo has no additional effect.
- "Remove item" and "Clear outstanding list" are cancellation actions with confirmation, not purchases. Neither clears history. Do not introduce a destructive "clear history" action.
- Bind item-removal confirmation to the list version reviewed when the prompt opened, prevent repeated submissions, and retain the original command for retry after an ambiguous failure, even if a refresh no longer displays the item. Place Remove item before Cancel and initially focus Cancel. Block other grocery mutations until that uncertain outcome is resolved; known request rejections clear the retry. Cancelling the prompt sends no command.

## 9. API Contracts

All routes require authentication, DTOs, cancellation propagation and centralized RFC 7807 Problem Details. Route names are proposed; settle exact request/response types in S1 before implementation.

| Method | Route | Purpose / success |
|---|---|---|
| `GET` | `/api/grocery-list?includeCompleted=false&from=&to=` | Owner's list/version, outstanding items, requirement/source details and selected completed scope; `200` with empty state if never used. Date filters affect completed visibility, not outstanding items. Read does not create rows. |
| `POST` | `/api/grocery-list/items` | Atomic single/batch addition and optional Ingredient creation; `201` with `Location` and result/list version. |
| `PUT` | `/api/grocery-list/items/{id}` | Save shopping edits and an explicitly approved linked-Ingredient department change for the selected supermarket atomically using reviewed list/Ingredient versions; `200` with updated result/versions. |
| `DELETE` | `/api/grocery-list/items/{id}` | Cancel outstanding demand without deleting historical records; `204`. |
| `DELETE` | `/api/grocery-list/items` | Explicitly confirmed cancellation of all outstanding items, requiring list version; `204`. |
| `POST` | `/api/grocery-list/recipe-preview` | Read-only eligible Recipe/target preview with source/list versions; `200`; no rows or side effects. |
| `POST` | `/api/grocery-list/recipe-additions` | Commit Recipe addition and required repeat decision; automatically recalculate compatible quantities; `201` with addition identity/version. |
| `POST` | `/api/grocery-list/recipe-additions/{id}/cancel` | Cancel the addition's outstanding contributions and recalculate countable demand; preserve manual demand, history and other sources; `200`. |
| `POST` | `/api/grocery-list/items/{id}/purchases` | Purchase the entire reviewed outstanding line with its expected quantity/unit and version; `201` with event identity/version. |
| `GET` | `/api/grocery-list/purchase-history` | Paged date-filtered events, snapshots and reversal state; `200`. |
| `POST` | `/api/grocery-list/purchase-history/{id}/reverse` | Append one reversal/restore quantity; `201` first time; `200` for an already-reversed purchase with its existing reversal. |
| `GET`, `POST`, `PUT`, `DELETE` | `/api/grocery-list/common-items` and `/api/grocery-list/pending-items` (with item IDs for individual updates/deletes) | Owner-scoped reads and management of saved entries and quantities; empty reads do not create data. |
| `POST` | `/api/grocery-list/common-items/add` and `/api/grocery-list/pending-items/add` | Reviewed atomic addition of selected entries; Pending promotion also removes only successfully added entries. Apply command receipt and version rules. |

- Use GUID-constrained identifiers. Unknown/other-owner IDs return indistinguishable `404`; anonymous returns `401`.
- Invalid quantities, units, dates, limits, null store-mapping entries and conflicting batch fields return `400` with field errors. Stale versions, changed Recipe preview, repeat intent missing and catalogue-name collisions return `409` with specific recoverable details.
- Every mutation carries a command UUID; updates/purchases/removals carry the reviewed list version. For DELETE use explicit request headers rather than relying on a request body.
- Linked-Ingredient updates require explicit department-update approval, the linked Ingredient ID/version, the reviewed selected supermarket's store ID and the proposed department. The edit contract allows only that store's department update, not a full Ingredient replacement or other catalogue changes; reject attempts to update disallowed fields or additional store mappings with `400`. Omitted department updates leave the Ingredient unchanged. Stale Ingredient/list versions return `409` and roll back the combined edit; invalid or other-owner department references return `400`. The client must bind the store ID to its reviewed selection; the server validates ownership and the store/department references without relying on browser state.
- Shopping-only ad-hoc edits preserve both original mapping IDs unless the department is explicitly changed. Reviewing a change to no selected store leaves shopping edits available without permitting master-department edits. Every confirmation save rechecks list, Ingredient and selected-store review state.
- Item update and cancellation command fingerprints include the target item ID. Replaying a command against another item returns `409`, not the original target's successful result.
- Check a committed identical command receipt before rejecting its originally supplied stale version. Replay returns its recorded result and does not repeat mutations; UI reloads the current list. Overlapping identical retries also return the committed result after the losing transaction rolls back. Different content with the same UUID returns `409`.
- Client retries an uncertain request with the same UUID and identical payload; genuinely new user intent uses a new UUID. Explicitly surface an uncertain outcome rather than reporting a false failure/success.
- Require the expected full outstanding quantity and unit with a purchase command; reject a stale value with `409` and reject an attempt to purchase a smaller amount with `400`. This prevents a concurrent quantity change from silently changing the submitted purchase; a committed identical command retry still returns its receipt.
- History page defaults to 1 and page size 25, allowed 1-100; stable order UTC occurred time descending then event GUID. Invalid filters return `400`; expose total count.
- History uses an inclusive start and exclusive end UTC instant, derived from chosen `Pacific/Auckland` calendar dates using the offsets applicable on those dates. Do not use the device timezone, a fixed NZ offset or assume a day is always 24 hours. Queries include events in range; their reversal state is evaluated across all dates.
- No API accepts an arbitrary owner, trusts client recipe contents, accesses supermarket websites or marks purchases by ingredient name.

## 10. Web Requirements

- Replace `/grocery-list`; add `/grocery-list/history` under the existing shell. Document titles use existing conventions; preserve menu ordering and all deferred stubs.
- Put new UI under `apps/web/src/features/grocery-list/`, with typed services, Zod boundary schemas and dedicated hooks. Reuse shared API client, errors, title-case helper, dropdowns, pagination and responsive layout.
- Desktop grouping/list and mobile cards expose the same essential actions. Use the existing 700 px breakpoint and shared spacing; do not create a second global stylesheet or monolithic component.
- Mobile department/group headings use the same muted background and text colour tokens as desktop group headings, with padded section headers to distinguish groups.
- Department/group headings are keyboard-accessible accordion toggles on desktop and mobile. Start expanded and allow multiple groups open independently; preserve the open/closed state when switching between desktop and mobile layouts.
- Provide a floating action with Add items and Common items: always visible on mobile, and on desktop visible when the Add items button is out of view. Its background matches the Recipes on Grocery List container in each theme.
- Fixed choices use native selects; Ingredient typeahead uses shared `LookupTypeahead`. Accessible labels, focus management, keyboard actions, and error/status announcements.
- Group by selected store's department: Produce first, other departments alphabetically with numbers compared numerically, then Uncategorised and Not stocked here. Within each group, sort by title-cased name with a stable item-ID tie-break. Persist selected seeded store locally; no additional store-management screen.
- Resolve current linked mappings for display. Unmapped/ad-hoc-without-mapping items show "Uncategorised"; not stocked remains explicitly visible as "Not stocked here", not silently hidden or purchased.
- Clearly label requirement totals, unresolved source text, outstanding purchase quantity and purchase-origin/history state.
- The To buy column and mobile cards reuse the Add Item quantity stepper: display the quantity only, without a purchase-unit suffix, and save each increment/decrement immediately without opening Edit. Preserve units, notes and department mappings internally. Keep quantities positive and at most 9,999, and serialize updates until the authoritative list refreshes. Surface failures; ambiguous network retries reuse the exact command rather than applying another increment.
- Mobile cards omit the visible "To buy" label and place the quantity stepper on the left and Edit/Remove on the right of one compact row, retaining item-specific accessible labels. All controls share the same height, the increment/decrement buttons are square, and the number field has a compact fixed width suitable for three-digit quantities rather than stretching into available space. Desktop keeps the To buy column and reserves room for Edit and Remove side by side whether sources are open or closed.
- Aggregate totals that include manual demand use a neutral "Requirement" label, not a Recipe-only label. Outstanding lines total only outstanding contributions; completed/cancelled source evidence remains available without inflating new demand.
- Keep the Requirements and sources column a stable width when sources expand or collapse. For items with Recipe contributions, use the Requirement line to toggle the source breakdown, retaining both Recipe and manual source evidence on mixed items. Show the Requirement line only when both a numeric amount and unit are available; otherwise use a Sources toggle for those items, without a "No numeric total" placeholder. Manual-only Grocery Items have no toggle, including those linked to master Ingredients. Display distinct outstanding manual contribution notes separately from the line note, excluding cancelled contributions and duplicate note text.
- Recipe-source details combine compatible quantities from the same Recipe across steps and repeat additions, without mixing contribution states. Keep the original unit when shared; use the canonical unit for mixed compatible units. Show unresolved entries separately and retain original source evidence in storage. Users can open the existing Recipe View; an archived/unavailable Recipe does not remove its snapshot or historical contribution.
- Name display/edit values use shared title case on load/blur, not every keystroke; do not rewrite stored legacy names in bulk.
- Provide distinct never-used/empty, all-completed, no-filter-results, loading and error/retry states. Preserve outstanding screen content and drafts during failed writes.
- Poll the authoritative Grocery List read endpoint every 15 seconds while its page is visible; do not require manual refresh to discover another device's changes. Use cancellable reads without overlapping requests or stale responses overwriting newer mutation results.
- Pause polling on document visibility becoming hidden (including normal phone lock/background behavior), route exit, logout or account change. On visibility return, page restoration or reconnection, perform an immediate read and restart the interval without duplicate timers. Page focus may trigger the same deduplicated refresh. A browser can suspend a page before notification; no background execution guarantee is required.
- Apply incoming changes automatically to the nonedited list and show a brief accessible "Grocery list updated" snackbar when displayed data changes, not on every unchanged poll. Preserve scroll/focus where practical. Do not overwrite or reset an open dirty form; show that newer data is available and require fresh review/version validation before applying conflicting edits.
- Change notices include list identity and completed-count changes that affect empty/completed presentation, but not version-only changes. Reconnection aborts and retires a pending read before starting the authoritative refresh; late responses cannot replace its result.
- Show the last successful check and a visible "Unable to check for updates" indication after failed checks. Keep the last known list readable but do not imply it is current; retry at the polling interval while visible and immediately on reconnection. A browser online event alone does not establish synchronization: clear stale/error state only after a successful authoritative read.
- Clear owner-scoped state and stop polling on logout/account change; existing session-expiry routing remains authoritative. No polling of inactive feature routes or claim of instantaneous Firestore-style synchronization.
- Show completed/history date scope and purchase units plainly. Never label manual/OnlineCart history as confirmed delivered goods.

## 11. Legacy Migration, Database Authority & Cutover

This feature does not depend on a live production database or an actual-data import. Automated tests seed synthetic data into isolated PostgreSQL; local development uses the existing persistent Docker database.

Before production usage:

1. Start the new Grocery List empty without importing legacy current demand, completions or purchase history. The user can enter the small current list manually; keep real data outside Git and ordinary logs.
2. Decide the authoritative application for Recipes, Ingredients and shopping data during transition. No ongoing dual-write/three-way-merge system is introduced.
3. Rehearse final Ingredient/Recipe import, same-owner references and PostgreSQL backup/restore. Existing import approvals can replace authored fields; they do not infer which application's change should win.
4. Verify that Grocery additions and purchase history persist across reloads, navigation and API/database restarts. Do not confuse an initially empty list with disposable shopping data.
5. Do not manufacture historical purchases from legacy completion flags. PRD05 history starts with purchases actually recorded in the new application.
6. No legacy import may silently clear, replace or reinterpret new-app outstanding items, events or reversals. Preview conflicts and require an explicit migration policy.
7. Stop legacy edits for final cutover, verify restored database and existing image associations, then switch actual usage. Hosting alone does not solve authority conflicts.

Common and Pending start empty without legacy migration; their subsequent entries and quantities persist. Extension readiness is not a prerequisite to local PRD05 acceptance. Tool removal and final legacy retirement remain gated by all required downstream migrations described in earlier PRDs.

## 12. Edge Cases & Failure Scenarios

| Scenario | Required behavior |
|---|---|
| Two devices purchase the same outstanding quantity | One reviewed mutation wins; the other returns `409`, with no negative outstanding value or duplicate effective purchase. |
| Response lost after commit | Identical UUID retry returns the committed result; no duplicate Ingredients, additions or events. |
| Second Recipe click after preview changes | Refresh and reconfirm; no blind duplicate addition or automatic approval. |
| Unsupported source expression | Retain original text and unresolved reason; do not fabricate a numeric total. Allow adjustment of the default purchase quantity without a per-Ingredient confirmation step. |
| Ingredient archived/excluded after selection | Revalidate eligibility before commit; preserve existing demand/history and explain any blocked new addition. |
| Purchase undone after explicit item removal | Explain reopening; restore only that event's quantity, not cancelled unrelated demand. |
| Completed purchase and later addition of the same item | Preserve the completed event separately from new demand; undo affects only the selected purchase and must not credit it against new demand. |
| Reversal occurs tomorrow | Original purchase still displays as reversed when viewing yesterday; no date-based lockout. |
| One batch row invalid or Ingredient insert races | Roll back the complete command; preserve all input, identify rows/conflicts explicitly. |
| Manual duplicate appears or changes on another device during confirmation | Reject the stale command and show the updated quantity for fresh review; do not silently increment or commit part of a batch. |
| Recipe/import changes existing Steps | Shopping uses recorded contributions, not positional live reconciliation. Require new preview for a new addition; do not rewrite existing demand/history. |
| API/database unavailable or quota failure | Explicit standard errors and logging; no success-shaped fallback or locally claimed committed purchase. |
| Offline while shopping | Display unavailable/failed-save state; no queued offline mutations or claim of synchronization. |
| Another device edits the list while it remains open | Next successful visible-page poll applies changes and announces them; dirty forms are preserved and conflicts require review. |
| Phone locks or page is backgrounded | Polling pauses when hidden/suspended; immediately fetch on return before resuming the interval, without accumulating duplicate timers. |
| Poll fails or an older response arrives late | Display stale/error state and retain readable data; no stale response replaces newer committed state or silently resets an edit. |
| A saved item duplicates an entry in the same collection, including differing casing or linkage | Reject it with an explicit message; do not silently link, merge or change an existing entry. The other collection is independent. |
| A selected saved item duplicates outstanding Grocery demand | Use the existing duplicate review; skipping or cancelling leaves the corresponding saved entry unchanged. |
| A Pending promotion is interrupted or another device changes a reviewed entry | Roll back on failure, or replay the identical receipt after an uncertain result; stale review requires refresh. Never remove an entry without its confirmed Grocery addition. |

## 13. Acceptance Criteria

Unit = xUnit/FluentAssertions for backend and Vitest for frontend; BDD = Reqnroll against isolated PostgreSQL; E2E = Playwright. Shared criteria may require evidence at multiple layers.

### Foundation, ownership and quantities

| ID | Given | When | Then | Test Type |
|---|---|---|---|---|
| AC-01 | An owner without a list | They read it, then issue concurrent first additions | Read returns an empty view without writes; exactly one persistent list exists after accepted commands | BDD |
| AC-02 | Two owners and anonymous requests | List/item/source/history routes or linked references are accessed | Anonymous returns 401; other-owner resources return 404; cross-owner links cannot commit or disclose data | BDD |
| AC-03 | Two Recipes reference one Ingredient as 1 tbsp and 2 tsp | Reviewed additions commit under NZ measures | One volume requirement totals exactly 25 ml; both original texts and source identities remain available; source Recipes are unchanged | Unit + BDD + E2E |
| AC-04 | The numeric examples in section 6, including mixed fractions | Quantities consolidate | Outputs are 35 ml, 300 ml, 750 g, 10 ml and 3 canonical tins respectively; Recipe measurements round half up to two decimals after conversion, while Recipe count fractions are combined exactly before rounding up the purchase count | Unit + BDD |
| AC-05 | Same Ingredient in mass, volume, different count labels and unresolved expressions | Additions are previewed/committed | Incompatible requirements stay separate; unresolved text is visible and excluded from known totals; no density/pack assumptions occur | Unit + BDD + E2E |
| AC-06 | Range, embedded, heaped, blank, zero/negative, invalid fraction or known non-NZ source units | Interpreter runs | Explicit unresolved results preserve text; no prefix parsing, divide-by-zero, silent zero/one or NZ reinterpretation | Unit |
| AC-07 | Linked and unlinked items with equal names and compatible units | Consolidation runs | Linked identity uses Ingredient GUID; unlinked uses normalized name; no silent catalogue linking; concurrent active keys do not duplicate | Unit + BDD |
| AC-08 | A 45 ml requirement and existing purchase target | Another measured Recipe is added | Requirement and purchase target remain separate without a suggestion warning; manual demand is distinguished in sources, and amounts consolidate without per-Ingredient confirmation or automatic extra pack; 45 ml never means 45 packs | Unit + BDD + E2E |
| AC-09 | Purchase inputs of 0, negative values, 9,999 and values above 9,999 across count/measured units, plus supported measured decimals | API and UI validate, or consolidation/Undo exceeds the input limit | Entered quantities must be greater than zero and at most 9,999; measured decimals retain supported precision; requirement totals and consolidated/restored demand are not capped or truncated; above-limit outstanding balances remain visible and purchasable as a whole line without permitting above-limit edited input | Unit + BDD |

### Recipes and manual entry

| ID | Given | When | Then | Test Type |
|---|---|---|---|---|
| AC-10 | Active Recipe with Ingredient, Heading, Note and grocery-excluded entries | Added through Recipe View | Only eligible typed Ingredient entries contribute; exclusions are explained; no name regex filtering, Recipe writes or cooking-progress reset | BDD + E2E |
| AC-11 | Existing Recipe references an archived Ingredient, or has no eligible items | Preview opens | Archived source is visibly retained; zero-eligible preview explains no addition and writes nothing | BDD + E2E |
| AC-12 | A Recipe already contributes outstanding items | User clicks Add and cancels or confirms the repeat-warning dialog | Only a warning and Confirm/Cancel are shown, without Ingredient review or removal; cancellation changes nothing; confirmation creates a distinct addition and reviewed demand, retaining prior history | BDD + E2E |
| AC-53 | A Recipe contributes outstanding demand | User clicks the separate Remove from Grocery List button on Recipe View and cancels or confirms | Cancel makes no changes; Confirm removes only this Recipe's outstanding contributions; the button disappears when none remain, while other Recipe/manual demand and purchase history remain | Unit + E2E |
| AC-54 | A linked Ingredient is outstanding from any Recipe or manual addition | User views a Recipe using that Ingredient, including repeated uses across steps | Every matching Ingredient row is highlighted with an On Grocery List indicator; completed/cancelled lines and unlinked name-only matches are not highlighted; another Recipe's demand alone does not enable removal | Unit + E2E |
| AC-55 | Outstanding items include repeated contributions from a Recipe alongside other Recipe and manual demand | User expands the initially collapsed Grocery List Recipe accordion below the store selector and cancels or confirms removal | Each outstanding source Recipe appears once; cancel changes nothing; confirm removes all its outstanding contributions and recalculates quantities while preserving other demand and purchase history | Unit + BDD + E2E |
| AC-13 | Prior Recipe demand is completed/cancelled and its old line is later reused manually | Recipe is added again | New demand is created without a false repeat-outstanding warning or alteration of old events; manual reuse did not reactivate old Recipe associations | BDD |
| AC-14 | Recipe, list, or any referenced Ingredient changes after preview | Commit is attempted | 409 requires fresh review; no unreviewed source, eligibility or target applies | BDD + E2E |
| AC-15 | Recipe X contributes 2 onions, Recipe Y 1 and manual increment 1 | Both Recipe additions are removed | One line shows 4 with source attribution before removal and 1 manual onion afterwards; quantity changes automatically without per-Ingredient confirmation | Unit + BDD + E2E |
| AC-43 | A Recipe contributes 1 tofu packet and the user increments the same item by 1 | Recipe is removed | One tofu line shows 2 packets with separate Recipe/manual contributions; removing the Recipe leaves 1 manual packet | Unit + BDD + E2E |
| AC-44 | Recipe X contributes 2 onions and Recipe Y 1; the whole line was purchased, then a later new onion demand was added | Recipe X's completed addition is no longer outstanding | Prior purchase remains in history and is not applied as credit against the later demand | Unit + BDD |
| AC-45 | One Recipe contributes 5 mushrooms by count and another 250 g of the same linked Ingredient | Both Recipes are added | Two visible lines retain their respective units, purchase quantities and Recipe sources; no count-to-weight conversion or automatic merge occurs | Unit + BDD + E2E |
| AC-46 | Onions are already outstanding from a Recipe or previous manual addition | User manually adds more onions | A separate review displays the item name and resulting quantity; confirming increments the compatible line with manual attribution; Cancel closes both dialogs without writing; Escape returns to the intact draft | Unit + BDD + E2E |
| AC-47 | A batch contains existing duplicates and non-duplicates, or the list changes during review | User selects or skips duplicates, returns to editing, or retries | Selected duplicates and non-duplicates commit atomically; skipped duplicates do not commit; same-draft duplicate rows fail validation; stale/new duplicates require fresh review; an identical committed command retry has no second effect | Unit + BDD + E2E |
| AC-48 | Count and weight mushroom lines are both outstanding | User manually adds mushrooms in a compatible unit | The prompt identifies the matching line and its unit; confirming updates only that line; incompatible lines remain separate | BDD + E2E |
| AC-49 | Recipes contribute 3 onions and a manual increment adds 1 | User decreases the purchase amount with buttons or direct entry | It can decrease from 4 to 1, removing manual demand first; Recipe requirements and sources remain unchanged, and zero is rejected | BDD + E2E |
| AC-50 | A Recipe contributes 3 dates and the user wants to buy 1 item | User decreases the target to 1, then adds a Recipe requiring 2 dates | The target becomes 3 while the requirements total 5; removing either Recipe retains at least 1 while another remains, without changing Recipe data or recording a purchase | BDD |
| AC-51 | A measured flour Recipe contributes an unverified suggestion of 1 bag and the user manually adds 1 bag | The final flour Recipe is removed | The Recipe-driven suggestion is removed automatically; the manual bag remains on the same line, with no fabricated volume-to-pack conversion or deletion of purchase history | Unit + BDD + E2E |
| AC-52 | Two Recipes contribute measured flour requirements with one shared suggested bag and a manual bag | One Recipe is removed, then the other | Removing the first retains the one Recipe-driven suggestion and manual bag; removing the last removes only the outstanding suggestion and retains the manual bag, without per-item prompts | Unit + BDD + E2E |
| AC-16 | One or several new manual items | Saved with catalogue choices unchecked | Grocery additions commit, no Ingredients are created, and defaults/notes/identity follow the same single/batch rules | BDD + E2E |
| AC-17 | Single and batch rows explicitly opt into catalogue saving | User adds/removes rows, toggles individual checkboxes and submits | Only checked new rows expand optional Category/Departments fields; unchecking hides and excludes their catalogue values from validation and persistence; existing selections show linked status instead of a creation checkbox; valid submission creates selected Ingredients and Grocery items atomically, unchecked new rows stay ad-hoc, and failed saves retain all remaining row inputs with field errors | Unit + BDD + E2E |
| AC-18 | Batch rows share a normalized catalogue name | Fields agree or conflict | Agreed explicit creation uses one Ingredient; contradictory values return row errors and zero command writes | Unit + BDD |
| AC-19 | Concurrent active/archived catalogue-name collision or stale linkage | Save is attempted | 409/validation explains select-existing/restore/reload as appropriate; no silent update, restore or partial batch | BDD + E2E |
| AC-20 | A Grocery Item linked by Ingredient ID is edited with a selected supermarket | User changes its department and approves, declines or cancels the prompt | Only the selected supermarket's master department is editable; approval saves that mapping and shopping edits atomically; decline explicitly discards the department change and saves shopping edits only; Cancel retains the draft without writes; shopping-only edits do not prompt; name/category/other stores and history/source snapshots remain unchanged | Unit + BDD + E2E |
| AC-40 | A linked department edit reviewed at list/Ingredient versions and selected store, including absent/changed store selection or disallowed catalogue fields | Selection changes, concurrent writes occur, or an invalid request/save fails | No master edit without a selected store; changed selection requires fresh review; disallowed fields/additional store edits/invalid references return 400; stale versions return 409; failures write nothing and retain the draft; unrelated master fields remain intact and identical replay cannot apply twice | Unit + BDD + E2E |

### Purchases, cancellation and history

| ID | Given | When | Then | Test Type |
|---|---|---|---|---|
| AC-21 | Three outstanding tins | Mark purchased is selected | One event records all three tins atomically, outstanding becomes zero, item hides and success notice offers Undo | BDD + E2E |
| AC-22 | Three outstanding tins | The user attempts to purchase fewer than the whole line | No partial-purchase control is offered; an API request for a smaller amount returns 400 and records no event | Unit + BDD + E2E |
| AC-23 | A purchase request has zero, negative, wrong-unit, excessive or stale expected quantity | Submitted | 400/409 as appropriate; no event, no negative remainder and no changed source requirements | Unit + BDD |
| AC-24 | Whole-line purchases across several dates | Completed/history scope changes | Outstanding default remains uncluttered; date scope is visible; all-dates is available; no midnight loss/reset | BDD + E2E |
| AC-25 | A purchase, later additions and optionally removed original line | User selects Undo from the purchase snackbar, or reviews and confirms Undo from purchase history | Exactly one compensating event restores only purchased quantity; original purchase/snapshot survives; unrelated cancelled demand is not restored | Unit + BDD + E2E |
| AC-26 | Purchase reversed outside its original date range | Original date history is viewed or Undo repeated | Purchase shows reversed state; repeated undo does not restore twice or erase events | BDD |
| AC-27 | Outstanding and completed items | User removes one or clears outstanding list | Confirmation cancels outstanding demand only; no fabricated purchase and no history deletion | BDD + E2E |
| AC-28 | Ingredient/Recipe/store metadata changes after purchase | History and outstanding list load | History retains original snapshots; current display can resolve latest names/mappings without rewriting events | BDD |
| AC-29 | Purchases around Auckland midnight/daylight-saving transitions and a browser in another timezone | Dates display and chosen NZ dates become query boundaries | Display/default today use Pacific/Auckland; correct inclusive-start/exclusive-end UTC range and deterministic paging; no device-timezone, fixed-offset or 24-hour-day assumption | Unit + BDD + E2E |
| AC-30 | Two devices and a lost post-commit response | Concurrent/stale writes and identical UUID retries occur | Version conflict prevents lost updates; replay has one effect; changed payload under reused UUID returns 409 | BDD |
| AC-31 | A failure during catalogue/event/contribution persistence | Transaction fails | All command changes and receipt roll back; explicit error is shown/logged; entered data is retained | BDD + E2E |

### UI, regression and transition

| ID | Given | When | Then | Test Type |
|---|---|---|---|---|
| AC-32 | Mapped, unmapped, not-stocked and ad-hoc items | Seeded store selection changes | Produce appears first, other departments alphabetically with numbers compared numerically, then Uncategorised and Not stocked here; items remain sorted by name and selected store persists locally | Unit + BDD + E2E |
| AC-33 | Lowercase names and single/batch lookup fields | Viewed, edited and blurred | Shared title case and dropdowns apply without per-keystroke rewriting or bulk stored-data changes | Unit + E2E |
| AC-34 | 375 px and 1280 px viewports with keyboard navigation | Primary workflows run | Add Recipe/manual, quantity review, whole-line purchase, completed/history and Undo are accessible with equivalent essential behavior | E2E |
| AC-35 | Loading, empty, all-completed, no-results, failed read/write and expired session | Views/actions run | Distinct states and explicit retry/session handling; no false committed success, lost dirty form on refresh or owner-state leakage | Unit + E2E |
| AC-36 | Existing auth, navigation, Ingredient maintenance, Recipe browsing/images and migration tests | PRD05 integrates | Intended existing behavior remains; only Grocery stub and explicit Add to grocery action change; deferred destinations stay stubs | BDD + E2E |
| AC-37 | Synthetic seeded Recipe/Ingredient and isolated PostgreSQL | End-to-end add/shop/whole-line purchase/undo/reload journey runs | Persistent counts, totals, source identities and history match requirements without mocked mutation APIs or real personal data | BDD + E2E |
| AC-38 | An owner first opens Grocery List and then adds items/records purchases | They navigate away, reload and restart API/database | Initial list is empty without legacy import; subsequently recorded outstanding items, purchases and history persist; authority/cutover guidance preserves new-app data | BDD + E2E |
| AC-39 | Existing persistent development data | Database migrations and focused regression run | Existing Ingredient/Recipe IDs, text, provenance and images are preserved; no Firestore or provider change is required to develop PRD05 | BDD |
| AC-41 | A visible list and changes made from a second device | A 15-second polling interval elapses and its read succeeds | Updates appear automatically with a change notice; unchanged reads do not announce changes; no overlapping reads, stale-response rollback or dirty-form overwrite | Unit + BDD + E2E |
| AC-42 | Polling page becomes hidden, restored, disconnected, reconnected or exits/logs out | Lifecycle and connectivity events occur | Hidden/exited polling stops; return/reconnection fetches immediately and resumes one interval only while visible; failed checks show stale state/last success; only a successful read clears that state; expired sessions stop owner-scoped polling | Unit + E2E |
| AC-65 | Grocery List on mobile or desktop | The user scrolls or opens a floating action | The action offers Add items and Common items and respects disabled states; it is always visible on mobile, and on desktop appears when Add items is out of view and disappears when it returns | E2E |

### Common and Pending Items

| ID | Given | When | Then | Test Type |
|---|---|---|---|---|
| AC-56 | A new owner opens Common and Pending | They add an active eligible Ingredient and an ad-hoc item in either modal | Both collections start empty, each entry has the chosen identity and quantity 1, no Ingredient is created implicitly, and entries/quantities persist across navigation, reload and restart without legacy import | BDD + E2E |
| AC-57 | A Common or Pending entry exists | The user attempts the same normalized name in that collection, including different casing or linkage, or concurrent creates race | The duplicate is rejected with a clear message and one entry remains; the other collection may independently contain that name | Unit + BDD + E2E |
| AC-58 | Common entries have saved quantities | The user edits a quantity, selects entries and chooses Add Selected | Selected quantities become manual Grocery demand after any duplicate review; Common entries and quantities remain for later shops, unselected entries are unchanged, and Add Selected is disabled with no selection | Unit + BDD + E2E |
| AC-59 | Pending has selected and unselected entries with quantities | The user chooses Add Selected or Add All with no selection | Only successfully added entries are removed from Pending; unselected or skipped entries and their quantities remain; Add All works without selection and is disabled only when Pending is empty | Unit + BDD + E2E |
| AC-60 | Pending has zero, one or several entries with differing quantities | Entries are added, deleted or promoted | The button badge displays the entry count and hides at zero, including after authoritative refresh; it does not sum quantities | Unit + E2E |
| AC-61 | A saved entry matches outstanding Grocery demand or a reviewed target changes | The user confirms, skips, cancels or retries a reviewed addition | The existing duplicate workflow applies, compatible confirmed demand receives manual attribution, skipped/cancelled entries remain unchanged, and stale targets require fresh review without partial writes | Unit + BDD + E2E |
| AC-62 | A selection contains more than 10 saved entries or a promotion response is lost | Add Selected/Add All commits or the identical command is retried | All accepted entries commit atomically without truncation; Pending removals and additions commit together; replay has one effect and failure leaves both collections and Grocery demand unchanged | BDD + E2E |
| AC-63 | Two owners, a changed linked Ingredient, a failed read/write or concurrent changes | Saved items are read, edited or promoted | Owner boundaries and eligibility are enforced, errors and stale state are visible, dirty modal input is preserved, and no silent linking, data loss or false success occurs | Unit + BDD + E2E |
| AC-64 | Common and Pending modals at mobile and desktop sizes | The user uses keyboard selection, quantity controls, delete, Add Selected and Add All | Controls have accessible item-specific labels and focus behavior; quantities obey 1-9,999; deletion affects only the chosen saved entry, not Grocery demand or the other collection | Unit + E2E |

## 14. Implementation Slices, Tests & Definition of Done

### Issues and prerequisites

| Slice | Issue / scope | Acceptance evidence | Prerequisites |
|---|---|---|---|
| S1 | [#74 - Grocery aggregate, quantity contracts and persistence foundation](https://github.com/lhjenner/recipe-app-monorepo/issues/74) | Implement accepted P1-P6 decisions and uniform purchase-input limits without truncating aggregation/Undo; failing numeric/identity/history-invariant tests; precise DTO/decimal contracts; EF migrations, ownership keys, version/receipt rules; AC-01/02/03-09/25/26/30/39 foundation | PRD03, PRD04 |
| S2 | [#75 - Owner-scoped reads, store grouping and responsive outstanding view](https://github.com/lhjenner/recipe-app-monorepo/issues/75) | Empty/loading/error states, shared controls, NZ date handling, lifecycle-aware visible-page polling and stale/change notices; AC-02/24/28/29/32-35/41/42 read coverage | S1 |
| S3 | [#76 - Atomic manual single/batch additions, optional Ingredient creation and prompted selected-store department editing](https://github.com/lhjenner/recipe-app-monorepo/issues/76) | Transaction-bound reuse of existing validation/persistence; duplicate-increment review, adjustable purchase targets, department-only update prompt, selected-store binding, dual-version checks and rollback handling; AC-07/08/09/16-20/30/31/40/46-50 | S1 |
| S4 | [#77 - Recipe additions, source attribution and automatic quantity recalculation](https://github.com/lhjenner/recipe-app-monorepo/issues/77) | Typed eligibility, source snapshots, separate count/weight lines, manual/count contributions and source cancellation including measured-item suggestions without per-item quantity prompts; AC-03-15/30/31/43-45/51/52 | S1, S3 purchase-target contracts |
| S5 | [#78 - Whole-line purchases, cancellation, history and Undo](https://github.com/lhjenner/recipe-app-monorepo/issues/78) | Immutable events/reversals, date scopes, completed view, safe retries; AC-21-31/35 | S1, S3 |
| S6 | [#79 - Integrated UI journeys, regressions and transition guidance](https://github.com/lhjenner/recipe-app-monorepo/issues/79) | Wire S3-S5 to S2; synthetic real-API E2E, accessibility, persistence reload, documented start-empty/cutover policy; AC-34-39/41/42 plus cross-slice coverage | S2, S3, S4, S5 |
| S7 | [#89 - Common Items: owner-scoped saved entries, modal and reviewed Grocery additions](https://github.com/lhjenner/recipe-app-monorepo/issues/89) | AC-56-58/61-64 as applicable to Common | S1, S2, S3 |
| S8 | [#90 - Pending Items: owner-scoped saved entries, modal, badge and atomic promotion](https://github.com/lhjenner/recipe-app-monorepo/issues/90) | AC-56/57/59-64 as applicable to Pending | S1, S2, S3 |

S2 and S3 may progress independently after S1 contracts; S4 and S5 can progress in parallel after S3's addition/target contracts. S7 and S8 may progress in parallel after their prerequisites, coordinating shared controls and addition contracts. None depends on production imports. Link implementation issues and PRs when created.

### Test strategy

- Write failing tests before implementation. Extend existing xUnit/FluentAssertions, Reqnroll, Vitest and Playwright projects; do not introduce another testing stack.
- Unit fixtures assert exact output shapes, decimals and unresolved reasons, not only that two rows became one. Include quantity examples, parsing rejection, canonical aliases and count-label separation.
- Reqnroll covers owner boundaries, real PostgreSQL constraints, transaction rollback, concurrent first list/name/add/purchase writes, stale previews and command replay.
- Model concurrency with separate contexts/devices; simulate response loss after a successful commit, not only failures before saving.
- Vitest covers typed boundaries, form retention, independent requirement/purchase presentation, Auckland date/DST boundaries, duplicate confirmation and completed/undo state. Use controlled timers for polling, visibility/reconnect events, nonoverlap and stale-response handling.
- Playwright verifies automatic second-device updates without manual refresh, preserved dirty forms and visible failed-check notices; test visibility lifecycle deterministically rather than claiming physical phone-lock coverage from a desktop browser.
- Playwright primary journeys use seeded API/database data, accessible selectors and auto-waiting, not arbitrary sleeps. Run desktop/mobile and purchase/undo reload paths.
- Retain focused Ingredient create/edit/import, Recipe import/read/image, authentication and navigation regressions for shared-context/service/UI changes. Existing CI must run the applicable lint/tests; no new cloud credentials are needed.

### Definition of done

- Draft recommendations are accepted or amended; all acceptance criteria have automated evidence or the explicitly identified manual review.
- Implementation issues and PRs link this PRD and applicable AC IDs; proposed issue placeholders are replaced accurately.
- New persistence is deployed through EF migrations; existing data and legacy source text remain intact.
- Same-owner integrity, exact compatible totals, explicit unresolved quantities and separate shopping targets are verified.
- Single/batch catalogue creation is consistent and atomic; existing linked Ingredients expose only the selected supermarket's department for prompted updates committed with shopping edits using list/Ingredient concurrency checks. Other master fields remain unchanged; unapproved master changes and partial-success batches are absent.
- Whole-line purchases, cancellation, immutable history, date views and Undo persist across reloads; retries/concurrency cannot duplicate effective changes.
- Docs explain local database authority, persistent empty startup without legacy-list import, NZ time, visible-page polling/staleness, retry/undo semantics and future OnlineCart meaning. No unreviewed production writes or scope creep.
- Components/classes remain within the project's 200-250-line guidance; shared helpers are reused and affected regressions pass.

## 15. Risks, Assumptions & Future Considerations

| Risk / future feature | Response |
|---|---|
| Recipes use different spoon/cup standards or ambiguous expressions | State NZ measures; keep explicit alternatives/unparseable values unresolved. Never silently reinterpret existing storage. |
| Grocery requirements are mistaken for purchase packs | Separate physical requirements, adjustable purchase quantities and purchase units; do not promise pack-size intelligence. |
| Grocery shopping or Food Diary needs grams for a volume-based Ingredient such as flour or cinnamon | Later research Ingredient-specific conversion records that retain source measure, Ingredient, preparation/packing assumptions, grams-per-measure, source/provenance and confidence/uncertainty. A cup's ml volume is not its gram weight; do not claim a sourced estimate is exact or convert in PRD05. Preserve original recipe measures and keep volume/mass totals separate now. |
| Purchased/history is mistaken for delivered/consumed | Manual events are user assertions; future OnlineCart origin means cart addition. Order/delivery/intake events require separate verified workflows. |
| Repeated additions lose per-Recipe identity | Retain distinct Recipe-addition and contribution IDs, not a dictionary keyed only by Recipe ID or child position. |
| Legacy import overwrites local authored Ingredients/Recipes | Define authority and final cutover explicitly; moving to a hosted database does not remove import conflict risk. |
| Future authoring changes Recipes already added to a list | Existing contributions remain snapshots; a future PRD must define explicit refresh/replacement rather than positional automatic reconciliation. |
| Common/Pending promotion and future cart workflow | Reuse stable item identities and commands. Pending demand promotes before any future cart attempt and stays outstanding if that attempt fails, per D9. |
| Future Woolworths integration | Separate PRD for scoped authentication, confirmed per-item outcomes, safe retries and website-compatible interaction. No promise to bypass website restrictions. |
| History retention increases storage | Measure actual usage; no silent pruning. A future retention/export decision must preserve user understanding and reversal semantics. |
| No offline writes or server-push updates | Visible-page 15-second polling, immediate return/reconnection reads and stale notices provide automatic updates without persistent push connections. Offline writes or server push require separately reviewed scope. |

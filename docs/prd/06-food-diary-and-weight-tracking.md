# PRD 06: Food Diary & Weight Tracking

## Status & Traceability

- Status: Draft; confirmed product decisions are distinguished from implementation recommendations below.
- Epic: [#94 - Food Diary & Weight Tracking (PRD06)](https://github.com/lhjenner/recipe-app-monorepo/issues/94).
- Implementation stories: [#95 (S1)](https://github.com/lhjenner/recipe-app-monorepo/issues/95), [#96 (S2)](https://github.com/lhjenner/recipe-app-monorepo/issues/96), [#97 (S3)](https://github.com/lhjenner/recipe-app-monorepo/issues/97), [#99 (S4)](https://github.com/lhjenner/recipe-app-monorepo/issues/99), [#98 (S5)](https://github.com/lhjenner/recipe-app-monorepo/issues/98), and [#100 (S6)](https://github.com/lhjenner/recipe-app-monorepo/issues/100). All are native sub-issues of #94.
- Project: [Recipe App](https://github.com/users/lhjenner/projects/1); the epic and all six stories are included. Pull requests: [#93 - PRD06 and S1 diary foundation](https://github.com/lhjenner/recipe-app-monorepo/pull/93), covering the S1 portions of AC-01-08, AC-25-26, AC-37 and AC-39; [#101 - saved-meal requirements](https://github.com/lhjenner/recipe-app-monorepo/pull/101), documenting AC-41-45 for S4. Full acceptance verification remains pending.
- Depends on: [PRD01 - Authentication & Login](./01-authentication-and-login.md), [PRD02 - App Shell & Navigation](./02-app-shell-and-navigation.md), [PRD03 - Ingredient Maintenance](./03-ingredient-maintenance.md), and [PRD04 - Recipe Foundation & Browsing](./04-recipe-foundation-and-browsing.md).
- Related: [PRD05 - Grocery List & Purchase History](./05-grocery-list-and-purchase-history.md), particularly its NZ quantity interpretation. Grocery purchases are not evidence of food consumed.
- Each implementation issue and PR must link this PRD and identify the acceptance criteria it implements or verifies.
- This PRD authorizes no production provisioning, legacy diary import, external AI data sharing or application implementation by itself.

## 1. Overview & Problem Statement

Users need to record food consumed and weight over time, including separate diaries for several people using one login. Entries must support existing Recipes, master-list Ingredients and free text for occasions such as dining out.

Energy calculations must be repeatable. A stored chocolate-bar serving must not produce a different estimate each time it is selected. Ingredients already hold nutrition per 100 g; the missing foundations are explicit serving weights, ingredient-specific conversions and structured recipe yields/quantities. Unknown energy must remain unknown rather than silently becoming zero.

PRD06 adds person-specific diaries, timed meals, trustworthy energy totals, daily weight records and an on-demand graph modal. It preserves the nutrition values used when food was logged so later catalogue edits cannot silently rewrite history.

## 2. Scope, Goals & Non-Goals

### In scope

- Multiple named diary profiles within one authenticated account, with a dropdown and nearby Add/manage people action.
- Per-profile, date-based food diaries containing timed meals and mixed Recipe, Ingredient and free-text entries.
- Named, account-wide saved meals in Food Diary for reusing a combination of Ingredients, Recipes and ad-hoc items without adding a Recipe to the Recipes list.
- Chronological meal numbering that adjusts automatically after additions, edits and removals.
- Ingredient entry by grams or recommended-serving multiplier; recipe entry by servings, including fractions.
- Ingredient serving metadata, average-item weights and explicit volume/count-to-mass conversions.
- Additive recipe nutrition settings sufficient to resolve recipe quantities and yield without rewriting imported text.
- Calories (kcal) and kilojoules (kJ), optional manual energy, visible incomplete totals and historical snapshots.
- One optional weight reading per profile per date, entered in kg, with historical editing and deletion.
- A View Graph button opening a modal for the selected profile, with separate Weight and Energy modes.
- Weight gap estimates and a seven-calendar-day rolling average; no energy average.
- Ownership isolation, validation, concurrency, reliable persistence and accessible responsive interaction.

### Non-goals

- Separate logins or permissions for people within an account, sharing between accounts, or a three-person limit.
- Multiple branded nutrition profiles or multiple recommended servings on one Ingredient. Distinct products may be separate master Ingredients, subject to existing name uniqueness.
- Recipe portions by finished weight, automatic cooked-yield estimation, general recipe authoring or modification of source recipe text.
- Macronutrient dashboards, calorie budgets, target weights, weight-loss goals, exercise tracking or medical advice.
- Photo attachments, menu/meal recognition, AI energy estimation or AI coaching in the initial release.
- Automated nutrition scraping, inferred densities, runtime AI food lookup or unverified generic-food seed values.
- Meal Planner integration, automatic logging from Grocery purchases, offline writes, legacy diary migration or production provisioning.

### Goals

1. Make routine logging practical with saved serving sizes and fractional portions.
2. Produce identical energy for identical saved inputs and show the source of each calculation.
3. Keep missing information visible without preventing a user from recording what they ate.
4. Preserve each person's history independently without introducing a second authentication system.
5. Show weight trends without presenting inferred readings as measurements.

## 3. Verified Repository Baseline

These are current implementation observations, not claims that diary functionality already exists.

| Surface | Verified behavior / implication |
|---|---|
| [Navigation](../../apps/web/src/app/navigation.ts) and [routes](../../apps/web/src/app/App.tsx) | `/food-diary` is an authenticated stub. Replace only this destination; preserve menu order and the existing 700 px responsive breakpoint. |
| [Ingredient](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Ingredient.cs) and [configuration](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Configurations/IngredientConfiguration.cs) | Nutrition is nullable per 100 g, with kcal energy, a source and update timestamp. There are no recommended-serving or density fields. Existing nutrition uses fixed-point decimals. |
| [Ingredient requests](../../apps/api/src/RecipeApp.Api/Ingredients/IngredientWriteRequests.cs) and [validator](../../apps/api/src/RecipeApp.Api/Ingredients/IngredientWriteValidator.cs) | Nutrition fields are optional; negative values and excessive precision are rejected. Extend the existing contract and maintenance flow rather than introducing a competing nutrition catalogue. |
| [Recipe](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Recipe.cs) and [PRD04](./04-recipe-foundation-and-browsing.md) | Yield is `ServingsText`; ingredient quantities/units are retained as text. Food Diary needs explicit numeric interpretation and a positive yield, not prefix parsing or an assumption that all recipes make one serving. |
| [QuantityInterpreter](../../apps/api/src/RecipeApp.Api/Grocery/QuantityInterpreter.cs), [unit catalogue](../../apps/api/src/RecipeApp.Api/Grocery/QuantityUnitCatalog.cs) and [exact quantities](../../apps/api/src/RecipeApp.Api/Grocery/ExactQuantityValue.cs) | Grocery supports conservative numeric parsing and NZ units. Its count fallback and recipe rounding are shopping-specific; reuse or extract safe parsing/unit primitives, not shopping purchase targets or prematurely rounded masses. |
| [AppDbContext](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/AppDbContext.cs), [Recipe configuration](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Configurations/RecipeConfiguration.cs) and [item configuration](../../apps/api/src/RecipeApp.Api/Infrastructure/Persistence/Configurations/RecipeStepItemConfiguration.cs) | Use the existing EF Core context, owner-bearing composite relationships and PostgreSQL `xmin` concurrency. No diary or weight entities currently exist. |
| [ModalContainer](../../apps/web/src/shared/components/ModalContainer.tsx), [title-case helper](../../apps/web/src/shared/utils/titleCase.ts), [dropdown styles](../../apps/web/src/styles/dropdowns.css) and [LookupTypeahead](../../apps/web/src/features/ingredients/components/LookupTypeahead.tsx) | Reuse the modal/focus behavior, shared name formatting, native fixed-list selects and existing type-ahead interaction. Do not introduce a new dropdown pattern or `<datalist>`. |

## 4. Product Decisions

### Confirmed during planning

| ID | Decision |
|---|---|
| D1 | Each login owns multiple simple diary profiles. Use a dropdown, remember the last selection on that device, provide Add/manage people nearby, and archive profiles without losing history. Three people is typical, not a cap. All profiles are accessible to the account. |
| D2 | A meal has a recorded time and one or more entries. Entries can mix Recipes, Ingredients and free text. Sort meals chronologically and derive Meal 1, Meal 2, etc.; inserting an 08:00 meal before an existing 12:00 meal renumbers lunch to Meal 2. |
| D3 | Keep Ingredient nutrition per 100 g. Add a recommended serving weight and description, e.g. 2 slices = 88 g. Log grams or a serving multiplier: 1.5 servings is 132 g. |
| D4 | Log Recipes using servings or fractions of servings. Defer weight-based Recipe portions. |
| D5 | One nutrition profile and recommended serving per master Ingredient initially. Use explicit stored conversion data, including average generic items, rather than obtaining a fresh estimate whenever an item is logged. |
| D6 | Free-text entries may omit energy or supply kcal/kJ; derive the other unit. Missing energy or conversions must not prevent logging, but entries and daily totals must visibly identify unknown or partial energy. |
| D7 | Historical entries retain the values recorded at the time. Source edits affect new entries only. Explicit corrections to existing diary entries are allowed. |
| D8 | Record one optional, editable/backdatable weight per profile/date in kg. Graph date ranges are 7, 30 and 90 days plus custom. |
| D9 | Hide graphs by default. View Graph opens a modal for the person selected at the time of the click. Buttons switch between Weight and Energy; never overlay weight and energy. Energy display supports kcal, kJ or both. |
| D10 | Only Weight has a rolling average, displayed both as an on-screen value and as a differently coloured graph line. There is no energy average. |
| D11 | For bounded missing-weight blocks, fill every missing date with the arithmetic midpoint of the actual readings immediately before and after the block. The same midpoint applies to every date in that block; this is not a stepped linear interpolation. Estimates are display/calculation values, not saved weigh-ins. |
| D12 | The weight average uses seven calendar days, including midpoint estimates. This supersedes the earlier idea of using the last seven recorded weigh-ins. Clearly distinguish estimates and do not extrapolate before the first or after the latest actual reading. |
| D13 | Defer photo-based energy estimation and diary-based weight-loss coaching. They require verified genuinely free usage and acceptable privacy; no provider, free allowance or custom training is assumed. |
| D14 | Include saved meals in the initial release. A named saved meal contains at least two items, is shared among diary profiles under one login and may combine master Ingredients, app Recipes and ad-hoc items. Logging it copies its saved amounts as separately editable diary entries; there is no whole-meal scaling requirement. Saved meals do not appear in the Recipes list. Changes to a template or a logged copy do not rewrite the other or previous history. |
| D15 | Actual weight input and storage use one decimal place and are limited to 200 kg. Weight values and rolling averages display to one decimal place; calculations retain precision and round midpoint ties away from zero. |

### Implementation recommendations for draft review

These fill details not explicitly settled during planning. For S5 (#98), P1, P4, P5 and P8 are accepted; P3 and P6 are accepted with the weight-specific terms in D15. P2, P7 and P9 remain recommendations, not confirmed product decisions.

| ID | Recommendation |
|---|---|
| P1 | Interpret diary dates, meal wall-clock times and "today" in `Pacific/Auckland`, consistent with PRD05. Store diary dates/times as explicit date/time values and audit timestamps in UTC; a meal time is a diary slot, not a uniquely identified UTC instant. |
| P2 | Start on today with the last active profile, or the first active profile if the saved selection is unavailable. With no active profiles, show a create/restore prompt rather than silently creating a person. Allow archived-profile history viewing but require restoration before new entries or edits. |
| P3 | Support positive decimal quantities and complete simple/mixed fractions for serving inputs. Reject malformed, negative, zero, overflowing or unrepresentable quantities explicitly. Match the existing three-decimal input precision for new serving weights, densities, decimal serving counts and manually entered energy; preserve greater precision in calculations. Weight precision and range follow D15. |
| P4 | Use a full calendar-window average where available. If fewer than seven weight values exist in the window, average only available actual/estimated values and retain the denominator in API/graph metadata. Diary comparison cards omit the denominator. If none exist, show no average. |
| P5 | Show the diary's weight-average field for the seven-day window ending on the selected diary date. In the graph, compute the same window for every plotted date with a weight value. Default the modal to Weight and the last 30 calendar days, including today. |
| P6 | Display energy to one decimal place and weight/weight averages to one decimal place, rounding midpoint ties away from zero. Calculate totals and averages before display rounding. Keep at least six decimal places in persisted calculated energy, with a single documented normalization boundary. |
| P7 | Use stable meal-ID ordering to break equal-time ties; do not merge equally timed meals automatically. Allow empty diary meals while composing, but require at least one entry before adding to the diary. Reusable saved-meal templates require at least two items, as confirmed for the saved-meal UI. |
| P8 | Restrict food/weight records to today or earlier; reject future dates. Require confirmation for destructive removals and preserve unsaved input on failed saves or navigation prompts. |
| P9 | Profile display names are required, whitespace-normalized, case-insensitively unique per owner and at most 200 characters. Free-text food descriptions are required and at most 200 characters. Use existing Ingredient name limits for serving descriptions. |

## 5. User Stories

- As a user, I want to select a person's diary so that food and weight records are not mixed with another person's.
- As a user, I want to add, rename and archive diary profiles so that one login can support my household without deleting history.
- As a user, I want to record timed meals and insert forgotten meals so that meal order reflects when I ate, not when I logged it.
- As a user, I want a meal to contain Recipes, individual Ingredients and free text so that I can describe what I actually ate.
- As a user, I want to save and reuse a named combination of foods in any of my diary profiles so that I can log a frequent meal without creating an app Recipe or re-entering each item.
- As a user, I want to log Ingredient grams, servings or units so that partial servings and fractional items are calculated consistently.
- As a user, I want to log fractional Recipe servings so that a larger or smaller portion has proportionate energy.
- As a user, I want a stored average banana or a saved chocolate-bar serving so that repeated logging does not invent different values.
- As a user, I want to record a meal even when I do not know its energy so that dining out does not leave my diary unusable.
- As a user, I want missing energy clearly identified so that I do not mistake a known subtotal for my complete daily intake.
- As a user, I want historical nutrition snapshots and deliberate correction controls so that changing an Ingredient does not silently alter past totals.
- As a user, I want to enter and correct daily weight so that I can track my own trend.
- As a user, I want graphs only when requested so that the normal diary view stays focused on logging.
- As a user, I want a seven-calendar-day weight average with clearly marked gap estimates so that missing weigh-ins do not create visual gaps or fabricated measurement records.

## 6. Nutrition, Servings & Calculation Rules

### 6.1 One canonical nutrition basis

- Retain `NutritionPer100g.EnergyKcal` as the canonical Ingredient energy basis; do not duplicate per-serving nutrition as a second editable source of truth.
- Use the exact conversion `1 kcal = 4.184 kJ`. "Calories" means dietary kilocalories, not small calories.
- The manual-entry UI accepts kcal or kJ and derives the other. Editing either makes that value authoritative; do not independently accept contradictory values in both units. The API carries one authoritative value/unit pair.
- Unknown energy is `null`, not zero. An explicitly known zero-energy Ingredient/entry is valid and must remain distinguishable from unknown.
- Use server-authoritative decimal/exact quantity calculation. Do not use rounded browser labels, floating-point accumulation, or repeated kcal/kJ round trips as calculation inputs.
- Ingredient energy: `grams consumed / 100 * kcal per 100 g`. Convert the resulting energy to kJ; sum unrounded values before presentation rounding.

### 6.2 Recommended servings and generic items

- An Ingredient may have one positive recommended-serving amount in edible grams or millilitres, with an optional descriptive label such as "2 slices", "50 g custard", "1 bar" or "1 average banana".
- The editor offers g and ml on desktop and mobile, retains separately entered amounts while switching, and saves only the selected unit. Grams per millilitre expands directly below the amount for ml; saving a volume without it requires confirmation and leaves volume-based nutrition unresolved until it is supplied.
- The ingredient editor labels count per serving as "Pieces per serve" and does not edit the descriptive serving label; existing labels are preserved on save. Egg, Onion, Banana and Avocado are not new count-unit choices, but previously saved values remain available on their ingredients.
- A serving multiplier converts through that saved amount; volume servings require grams per millilitre to calculate weight. Changing the multiplier does not change the stored per-100-g nutrition.
- Store optional structured count-per-serving and count-unit data when count conversion is needed. A label alone is not machine-readable: "2 slices = 88 g" needs a count of 2 and a slice unit to resolve a Recipe using 3 slices.
- Keep generic default/average weights on the owner-scoped Ingredient serving record, not in a second competing nutrition table. Record a source and identify average portions as estimates. Weights exclude inedible peel, stones or packaging unless the description explicitly states otherwise.
- Banana, onion and avocado are examples for the initial reference-data inventory, not permission to invent their kcal or average weights. Curate source-backed values and labels before including any seed/reference data; user-maintained values remain possible.
- Existing Ingredients start with serving/conversion metadata unknown. No blanket 100 g recommended serving, default density or guessed average item weight is backfilled.
- Without a serving amount or the density needed to convert it, gram-based logging still works when nutrition is known. A serving-based entry may be saved as unresolved, with a specific explanation.

### 6.3 Volume and count conversion

- Normalize compatible mass/volume units using NZ measures: kg = 1,000 g; litre = 1,000 ml; tsp = 5 ml; tbsp = 15 ml; cup = 250 ml.
- Volume becomes mass only through that Ingredient's explicit positive grams-per-ml value. Never assume 1 ml = 1 g, including milk, oil or dry Ingredients measured by volume.
- Count becomes mass only through a matching saved count/serving relationship or an explicit Recipe-line mass resolution. Do not equate slices, bars, tins, cloves or whole items.
- Thus 1 tbsp olive oil is 15 ml, then grams using the saved oil density, then energy using its per-100-g nutrition. Missing density produces unresolved energy, not an oil-specific heuristic.
- The diary entry UI offers grams, servings and units, including when editing items and saving/reusing meal templates. Units counts the Ingredient's saved count unit independently of serving size: consumed grams = units × recommended-serving grams ÷ count-per-serving, converting a volume serving to grams first. For example, 0.5 Units is half an average avocado, not half a recommended serving. A source-backed average edible item weight can be represented by a count of 1 and its gram weight without implying a suggested portion. Require an explicit saved count unit/count/weight relationship; do not assume one serving equals one item. Missing conversion or nutrition remains explicitly unknown. Unit counts must be positive, at most 100000, and exactly representable to three decimal places.
- Recipe conversion supports the recognized source units. A saved serving can describe a glass or other volume; its edible gram weight is resolved using grams per millilitre when available. This does not backfill reference data.
- Do not infer nutrition from ProductLink URLs, grocery purchase quantities, product names or unrelated Ingredients.

### 6.4 Recipe nutrition readiness

- Use an existing complete positive numeric `ServingsText` automatically for nutrition, including exactly representable simple/mixed fractions within the three-decimal, 100000-serving limits. The current source count takes precedence over separate nutrition yield settings and is not copied into a saved manual yield. Require a separate confirmed yield only when source servings are missing, ambiguous or unsupported; "serves 4-6" is not silently treated as 4. Source edits recalculate new results; stale manual interpretations remain invalid when the new source cannot be interpreted.
- For each real Ingredient item, resolve a supported positive quantity and unit conservatively, then convert to grams using the referenced Ingredient's data. Repeated Ingredient occurrences all contribute.
- Allow a focused nutrition-settings editor for numeric yield and explicit line quantity/unit or gram resolutions when source text is ambiguous. These settings are additive and reference stable Recipe/Step Item IDs; they do not enable general recipe editing or rewrite imported text/provenance.
- Blank or unknown units do not automatically mean one item. Ranges, "to taste", alternatives and conditional/optional lines require explicit resolution, including explicit exclusion where appropriate; do not silently omit them.
- Heading and Note items never contribute energy. `ExcludeFromGroceryList` does not exclude an Ingredient from nutrition; shopping eligibility is unrelated to consumption.
- Complete recipe energy is the sum of all included Ingredient-line energy. Entry energy is `recipe kcal / numeric recipe yield * servings consumed`.
- When some lines are unresolved but yield is known, retain the scaled known subtotal and unresolved-line reasons; the entry is partial. If yield is missing, no per-serving subtotal can be asserted: preserve the requested servings and mark energy unknown.
- A source quantity/Ingredient reference change invalidates any stale corresponding nutrition resolution for future calculations. Snapshot creation must not combine mismatched Recipe, yield and Ingredient revisions.
- Cooking does not automatically change retained energy or apply guessed water-loss, oil-absorption or nutrient-retention factors. Explicit line resolutions/exclusions must document the intended included quantity.

### 6.5 Manual values, completeness and historical corrections

- Free text can have no energy, a known zero, or one nonnegative manual energy value/unit pair. Keep the entered unit/value for traceability and derive canonical kcal.
- Permit an explicit manual total-energy override on an unresolved Recipe/Ingredient entry. Label it Manual/Estimated; it replaces, rather than adds to, that entry's known subtotal and must not update master nutrition.
- Each entry exposes its calculation basis, amount, source snapshot and completeness: Complete, Partial (known subtotal with unresolved components), or Unknown.
- Meal/day totals sum known energy but propagate missing-information status. If every entry is unknown, show Unknown, not "0 kcal". If there are no entries, show No entries, not confirmed zero intake.
- A day with recorded, fully known entries is complete only with respect to those entries; there is no "Day complete" action and no claim that unlogged food can be detected.
- Capture source name/ID, input amount/unit, serving/conversion data, recipe yield/line evidence, energy, source/estimate labels and calculation-version identifier in the entry snapshot.
- Source edits, archival and repeat imports never recalculate existing snapshots. An explicit Recalculate from current data action previews the change and requires confirmation.
- Editing only meal time/date or entry description preserves its energy snapshot. An explicit quantity correction uses the existing captured calculation basis; switching to current source data is a separate choice. An unscalable manual total must be reconfirmed or re-entered, not silently scaled.

### 6.6 Calculation examples

These are synthetic test fixtures, not nutritional claims or production seed values.

| Input | Expected result before display rounding |
|---|---|
| Custard: 120 kcal/100 g, recommended serving 50 g; consume 1 serving | 50 g; 60 kcal; 251.04 kJ |
| Toast: 200 kcal/100 g, 2 slices = 88 g; consume 1.5 servings | 132 g, equivalent to 3 slices; 264 kcal; 1,104.576 kJ |
| The same toast logged as 132 g instead | Exactly the same calculated energy as 1.5 servings |
| Recipe total 1,200 kcal, yield 4 servings; consume 1.5 servings | 450 kcal; 1,882.8 kJ |
| Free text with 418.4 kJ entered | 100 kcal; retain 418.4 kJ as the authoritative manual input |
| Meal with a known 100 kcal item and an unknown item | Known subtotal 100 kcal / 418.4 kJ; meal and day marked incomplete |

## 7. Diary & Graph Experience

### Diary and profile management

- Keep the selected person prominent in the dropdown and in record/edit dialogs. Profile records share their owner's Ingredient/Recipe catalogue, not each other's food or weight history.
- Account-scope device preferences so another login on the same browser cannot inherit the previous account's profile selection.
- Provide date navigation and a date picker; changing date/person prompts before discarding dirty input. Cancel superseded fetches and never render a late response under another person's heading.
- On mobile only, flank the date picker with accessible previous-day and next-day chevron buttons, using shared icons/styles. Step by calendar day and disable forward navigation on today.
- Meals show recorded time, derived meal number, entries, energy subtotal and any incompleteness warning. Change time/date, add/remove entries or remove the meal with the appropriate confirmation.
- Label recorded meal containers Meal 1, Meal 2, etc. Show their time as HH:mm in smaller, lighter-weight text. Display entry calories and the meal total rounded to whole calories; calculate the total from unrounded snapshots before rounding for display. Label incomplete totals as known subtotals, and show unknown energy rather than zero when no entry energy is known.
- On mobile, show Delete meal as the same shared trash icon used for Delete weight, retaining its accessible name, 44 px touch target and confirmation dialog. Keep the text button on desktop.
- Place Edit meal beside Delete meal for each recorded meal: a shared pencil icon on mobile and a text button on desktop. Open the existing entry composer in Edit Entry mode with the recorded time and all items/amounts/manual energy prefilled. Save changes updates the original meal atomically, including added or removed items; Cancel/Escape leaves it unchanged. Retain the draft on failure or conflict, refresh recorded meal/day totals after success, and never create a duplicate meal.
- Preserve unchanged entries' snapshots and IDs. Description-only edits retain energy; quantity corrections use captured Ingredient nutrition/conversion data or Recipe subtotal/yield/line evidence, even if the source is now archived. New entries or explicitly replaced sources use current valid data. Manual energy remains a total, not energy per unit; the item editor makes this explicit and Save item confirms the entered total.
- Unknown entries show one Unknown status in place of calories without repeating Energy unknown. Keep the meal-level unknown-energy warning.
- Choose Recipe/Ingredient with the shared lookup pattern. Display serving descriptions and calculated grams beside serving input so the conversion is inspectable before saving.
- Ingredient/Recipe data correction is an explicit action, not an incidental consequence of saving a diary entry.
- Adding a multi-entry meal is atomic; a failure must not save an unexplained subset. Existing meals support explicit individual entry changes.
- Keep new-meal fields out of the normal diary view. An Add Entry button opens an accessible modal for the selected person/date without displaying a person/date summary line. Initial focus goes to the modal heading rather than selecting the Time input; Tab reaches the form fields normally. Include meal time, food type, source/description, amounts and optional manual energy. Default time to the current Pacific/Auckland time (HH:mm) each time the modal opens, without overwriting manual edits. Cancel uses the shared danger-secondary style; Cancel or Escape closes without saving. Successful saving closes and refreshes the diary, while a failed save retains the modal draft.
- Provide Food Diary controls to create, select and edit named saved meals. For example, a breakfast template can contain 75 g oats, 30 g protein powder and 100 g peaches; selecting it copies those items and amounts into the selected person's meal.
- Place Create Meal and Edit Meals side-by-side beneath Profile/Date on desktop. On mobile, Create Meal and Edit Meals share an equal-width row spanning the available width; place the full-width Add Entry button below the recorded meals or empty-meals message. Edit Meals opens account-wide template management with editing and confirmed deletion.
- Use btn-primary for Create Meal on desktop and mobile. On desktop, match Create Meal's width and horizontal position to Profile, and Edit Meals to Date, using the same column gap as the selectors.
- Show the selected profile/date's total consumed calories in the shared blue information-banner styling: below Create/Edit Meal on desktop and below the weight averages on mobile. Keep the text on one line as "Total calories: n". Sum unrounded recorded snapshots before whole-calorie display rounding; show zero for an empty day and Unknown when all energy is unknown. When any entry has missing or incomplete calorie information, show an accessible warning button inside the banner on the right. Tapping, clicking or keyboard-activating it toggles an explanatory message beneath the total; retain a desktop hover tooltip and a mobile touch target of at least 44 px. On desktop, stretch the adjacent weight-average cards so their bottom edge aligns with the banner, including when its message is expanded. Do not show stale totals or substitute zero while a day is loading or failed.
- On desktop and mobile, Add Entry uses bottom-sticky positioning: remain in the normal layout below the diary when it fits, otherwise float within view above the viewport's bottom edge. Use a 16 px minimum offset, respecting the mobile safe-area inset, and retain normal-flow space so the final meal can be scrolled clear of the button.
- Add Meal offers a Saved meal food type and the shared type-ahead selector. Add item appends all template items and their saved amounts to the current draft without replacing existing items or changing its time. Each copied item can be edited independently before Add to diary.
- Save As Meal requires at least two items and prompts for a name. It saves a template only, keeping the Add Meal composer and its draft open for a separate Add to diary action. On desktop it sits between Add to diary and Cancel; on mobile it sits below Add item.
- Create Meal opens the same composer for mixed Ingredients, Recipes and free text, without Time or Add to diary. Successful template creation closes it. Editing a saved meal uses the composer to change its name and individual items, with version-checked updates; confirmed deletion also checks the current version.
- A saved meal is an account-owned template, not a diary record or an app Recipe. Each use creates independent entries that can be adjusted individually for that occasion, without changing the saved template or other profiles' history.
- Calculate and snapshot each copied entry using the same current source, manual-energy, completeness and validation rules as ordinary diary entries. Changes to a template or catalogue source affect future uses only; never silently recalculate previously logged snapshots.
- Missing, archived, inaccessible or incompatible source data must be surfaced during selection/logging; do not silently omit items, substitute another source or invent energy. Preserve the user's pending input and offer an explicit correction or cancellation. Valid source updates use the normal current-source calculation rules.
- Load ingredient and recipe choices using valid API page sizes (at most 100), following all catalogue pages so later items remain searchable. Cancel pending requests when the meal modal closes, and surface page-load failures instead of presenting an incomplete catalogue as complete.
- Display the manual energy unit's kcal option as calories on desktop and mobile, retaining kcal as its internal value. Label the diary submission action Add to diary to distinguish it from saving a reusable meal template. Order the modal actions Add to diary then Cancel (left to right), matching other editor modals.
- Recorded Food Diary meals display calories only for now, retaining both energy values in stored snapshots and allowing manual input in either unit. [Settings #107](https://github.com/lhjenner/recipe-app-monorepo/issues/107) tracks a future choice of either calories or kilojoules for Food Diary and individual Recipe nutrition; Ingredient Maintenance will always show both as master data. This interim diary-only display change leaves Recipe and Ingredient Maintenance presentation unchanged.
- Amount and Recipe servings start empty with a 1 placeholder on desktop and mobile. Require an explicit amount for ingredient/recipe entries; never submit the placeholder or convert an empty amount to zero. Clear the amount after adding an ingredient or recipe, but retain it if adding fails.
- Accept leading-decimal amounts such as .5 as 0.5 when adding or editing items, preserving positive-quantity and precision validation. After successfully activating Add item by mouse, touch or Enter, keep the current food type and return focus to its Ingredient/Recipe/Saved meal selector or free-text Description field.
- On mobile, place Amount on the left and Amount basis on the right in the meal modal. Place the manual energy value on the left and unit on the right beneath one Manual energy (optional) heading, with Add item below. Add to diary and Cancel share an equal-width row spanning the modal content width. Preserve accessible labels for both energy fields and retain the existing desktop labels and layout.
- Use danger-secondary controls to remove composed meal entries: the shared trash icon button with an accessible entry label on mobile, and a Remove text button on desktop. Pad rows so the controls do not touch row boundaries.
- Show each composed ingredient or recipe's entered quantity before saving: grams or servings on desktop between the name and Remove button. On mobile, show each item in an initially expanded accordion with quantity and delete icon beneath its name; collapsing hides those details. Free-text items have no invented quantity. Volume is not yet a supported input.
- Add/edit/delete the selected person's weight independently of meals; weight is not required to log food.
- Keep people management out of the permanent diary layout. A Manage link beside the Profile label on desktop and mobile opens the shared modal for Add, Rename, Archive and Restore. Align Manage with the right edge of the Profile dropdown, not the mobile graph button. Archive uses the shared danger-secondary button style; Restore remains non-destructive. Keep Manage available when all people are archived. Show mutation errors inside the modal, preserve failed drafts and prevent dismissal during saves.
- Display "No meals recorded for this date." using the shared warning banner when the selected day has no meals; remove it once a meal is recorded.
- Use Weight (kg) as the section heading and the weight input's accessible name on desktop and mobile, without repeating a separate visible field label or an Actual measurement line. The field shows the actual reading; keep the seven-day average separate.
- Show the seven-day windows ending on the selected date and the previous calendar date side by side, labelled 7-day average and Previous average. Their combined width matches the weight controls on desktop and the full container on mobile. Omit the "x of 7 days" text from these cards, retaining available-day counts in the API and visible estimate indicators; show Unavailable rather than zero for empty windows.
- On mobile, place Weight (kg), the weight input, Save (checkmark) and Delete (trash) icon buttons on one row. Match the heading's typography to desktop and use the same gaps as the Date picker row, shrinking the input to fill the remaining space; the complete row and comparison cards span the same width as Profile, Date and Add Entry. Reuse shared icons and icon styles, retain accessible button labels and touch targets, and keep text buttons on desktop.
- On desktop, place Profile, Date and the weight input with Save/Delete on the same row when space permits, with Weight (kg) styled like the Profile/Date labels and comparison cards below the weight controls. Allow wrapping on narrower desktop widths without overflow; preserve the mobile heading/input/icon row.
- On desktop, place Create Meal, Edit Meals and View Graph in one equal-width row spanning the Profile and Date controls. Keep the mobile graph icon beside Profile.
- Persist accepted records across navigation, reloads and API/database restarts. Expose loading, empty, save-failure, stale/conflict and retry states; no offline write queue.

### Graph modal

- Do not mount/show a chart by default. View Graph opens an accessible modal titled with the selected person's name and bound to that profile ID for its lifetime.
- On reopening, resolve the then-selected profile. Never reuse another profile's cached series without matching its ID. Closing restores focus to View Graph.
- Weight and Energy buttons switch modes within the same modal. Use explicit Close and Escape behavior, keyboard focus containment and a responsive layout.
- Provide 7/30/90-day inclusive date ranges and custom start/end dates. Reject reversed or invalid ranges explicitly. Custom Range toggles the controls without applying draft dates; after applying a valid range, collapse the controls. Animate both directions while respecting reduced-motion preferences.
- Energy offers kcal, kJ or both. In Both mode, represent the same energy once, with clearly labelled equivalent scales/readouts; do not sum units or plot two apparently independent intakes.
- Energy charts use daily known totals, mark partial days and show missing/no-entry days as absent rather than zero. Do not interpolate missing energy or show an energy-average line.
- Weight charts show actual readings, bounded-gap estimates and the rolling-average line. Use a visible legend, distinct marker/line styles and textual/tool-tip labels as well as different colours. Provide an accessible list of weight values and average details without a visible weight table.
- Keep real date spacing. A long missing interval is not compressed into adjacent recorded-day positions.

### Weight gap and average algorithm

1. Load actual readings for the selected profile. Include the nearest actual anchors outside the visible range when needed to bound a gap, and the six days before its start for rolling windows; the UI range must not truncate calculation context.
2. For each missing date strictly between consecutive actual readings, use `(previous actual kg + next actual kg) / 2`. For a multi-day gap, assign this same unrounded midpoint to every missing date. Do not use another estimate as an anchor.
3. Never synthesize readings outside the first/last actual dates. Estimated values are derived at read time or equivalently invalidated; they are not persisted as measurements.
4. For a date D, average available actual/estimated values in the inclusive window D-6 through D. The denominator is the number of available values, at most seven; never divide a partial window by seven.
5. Display the denominator and estimate contribution when relevant, including for a seven-day window containing estimates. Show no value if the window contains none. Plot an average only on dates with an actual/estimated weight value.
6. Editing, adding or deleting an actual reading recomputes affected gap blocks and average windows, including effects beyond the current viewport.

Example: readings across seven consecutive dates are `80, missing, missing, 79, 78, missing, 77` kg. The plotted daily values are `80, 79.5, 79.5, 79, 78, 77.5, 77`. The final average is `550.5 / 7 = 78.642857...` kg, displayed as 78.64 kg under P6. Three contributing days are estimates. This is a smoothed trend, not evidence that those weights were measured.

## 8. Technical Requirements & Data Schema

### Suggested entities and relationships

Names are recommendations; invariants are requirements. Use GUID identities and separate entity configurations in the existing `AppDbContext`.

| Entity / extension | Suggested data | Required invariants |
|---|---|---|
| DiaryProfile | ID, OwnerUserId, DisplayName, normalized name, archive timestamp, audit timestamps, Version | Owned by login, not a new auth user; archive preserves history. |
| DiaryMeal | ID, OwnerUserId, ProfileId, DiaryDate, LocalTime, audit timestamps, Version | Same-owner profile; chronological numbering is derived, never persisted as identity. |
| DiaryEntry | ID, OwnerUserId, MealId, Kind (Ingredient/Recipe/FreeText), source ID where applicable, display description, requested quantity/basis, energy/completeness, calculation snapshot, audit timestamps, Version | Kind/source consistency; same-owner Recipe/Ingredient; immutable snapshot except deliberate correction. Unknown energy is nullable. |
| SavedMeal / SavedMealItem | Owner-scoped named template, version/audit data, ordered item kind, source reference or free-text description, requested quantity/basis and optional manual energy | At least two items; case-insensitively unique name within one owner; not a Recipe or profile-owned history; same-owner source relationships; copied entries and snapshots are independent of later template changes. |
| WeightRecord | ID, OwnerUserId, ProfileId, Date, WeightKg, audit timestamps, Version | Unique profile/date; positive kg; actual measurements only. No stored midpoint or rolling-average rows. |
| Ingredient serving extension | IngredientId, recommended serving grams/label, optional count-per-serving and canonical count unit, optional grams-per-ml, serving/conversion source and average-portion indicator | Optional, owner-scoped via Ingredient; positive numeric values; count and unit must be supplied together with a serving mass. One default serving, not duplicated nutrition. |
| Recipe nutrition extension | RecipeId, optional positive numeric yield in servings, source revision/confirmation, Version | Use numeric ServingsText directly; a separate confirmed yield resolves missing or ambiguous source text without rewriting it. |
| Recipe line nutrition resolution | RecipeStepItemId, resolved amount/unit or explicit grams, explicit inclusion/exclusion with reason, source fingerprint, Version | Only real Ingredient items; no contradictory simultaneous mass/quantity overrides; changed source invalidates stale resolution. |

- Keep owner-bearing composite FKs through Profile -> Meal -> Entry and Profile -> Weight, and for linked Recipe/Ingredient references. Enforce ownership in application queries and the database, not just dropdown filtering.
- Enforce owner-bearing relationships from saved meals to their items and linked Ingredients/Recipes; another account cannot read, change or use a saved meal. Apply optimistic concurrency and atomic writes to template edits and use existing diary retry/snapshot safeguards when logging copies.
- Index profile/date/time meal reads and unique profile/date weights. Use optimistic concurrency (`xmin`) for editable records, including serving and recipe nutrition settings.
- Protect snapshots from source deletion; normal Ingredient/Recipe archival retains references. No new hard-delete source workflow is introduced.
- Use EF Core migrations for schema and any approved reference seeds. Do not rewrite existing ingredient nutrition, serving text or legacy provenance to populate missing metadata.
- Extend Ingredient read/write DTOs, runtime schemas and maintenance UI together. Retain validation, source labels and version checks. Serving changes update the Ingredient version/audit time without falsely claiming unchanged per-100-g nutrition was updated.
- Review repeat-import mappings so omitted new serving/yield fields are preserved, not reset. No automated cutover or bulk nutritional-data backfill is implied.
- Keep calculation snapshots structured and versioned, with enough precision to reproduce totals. Public DTOs expose useful calculation evidence, not raw migration provenance.

### Suggested API surface

All routes require authentication and use owner-scoped DTOs; identifiers in URLs never establish permission.

| Method / route | Purpose |
|---|---|
| `GET/POST /api/diary-profiles` | List or create profiles; explicit archived inclusion. |
| `PUT /api/diary-profiles/{id}` | Rename with concurrency. |
| `POST /api/diary-profiles/{id}/archive` and `/restore` | Change availability without deleting history. |
| `GET /api/diary-profiles/{id}/days/{date}` | Meals, entries, energy completeness, weight and weight-average summary for a date. |
| `POST /api/diary-profiles/{id}/meals` | Create timed meal and initial entries atomically. |
| `PUT/DELETE /api/diary-meals/{id}` | Edit time/date and optionally the full entry collection atomically, or remove a meal. |
| `POST /api/diary-meals/{id}/entries` | Add a Recipe, Ingredient or free-text entry. |
| `GET/POST /api/diary-saved-meals` and `PUT /api/diary-saved-meals/{id}` | List, create and edit owner-scoped saved-meal templates. Logging copies their items through the diary meal workflow. |
| `PUT/DELETE /api/diary-entries/{id}` | Deliberate correction or removal; distinguish snapshot-based amount correction from current-source recalculation. |
| `POST /api/diary-entries/{id}/recalculation-preview` | Preview a current-source replacement; confirmed save checks preview/source versions. |
| `PUT/DELETE /api/diary-profiles/{id}/weights/{date}` | Set, correct or remove one date's actual weight, with concurrency protection. |
| `GET /api/diary-profiles/{id}/graphs?mode={mode}&from=...&to=...` | Weight or Energy series, completeness/estimate markers and weight-average metadata. |
| `PUT /api/recipes/{id}/nutrition-settings` | Focused numeric yield/line-resolution updates, not general Recipe authoring. |

- Prefer standard `200`, `201` with Location and `204` success semantics as appropriate. Return `400` field-level Problem Details for invalid input, `401` when logged out, `404` for inaccessible/not-found resources and `409` for duplicate/concurrent/conflicting writes.
- Use centralized exception handling, async I/O and CancellationToken propagation. Keep controllers, application calculations and persistence separate.
- Validate API requests and responses at boundaries, including Zod schemas in the web client. Use typed services/hooks and local component state.
- A failed save must not look successful. Preserve input and surface actionable Problem Details. Prevent duplicate records on retry after an uncertain response using the repository's command-retry approach without coupling diary receipts to Grocery data.
- Create snapshots from a consistent set of source revisions; reject/retry explicitly if data changes during preview/commit. Concurrent edits must not silently overwrite measurements, meals or nutrition settings.
- A meal's version advances for any entry addition, update or deletion. A full meal PUT sends the current meal version and `entries: [{ id, entry }]`: existing entries use their IDs and versions, new entries use a null ID, and omitted existing entries are deleted. Omit the collection for a metadata-only update; an empty collection is invalid. Unchanged snapshots remain server-owned and cannot be replaced by client-supplied energy/calculation JSON.

## 9. Acceptance Criteria

Test types: Unit = xUnit/FluentAssertions for API calculations and Vitest where web behavior needs isolated tests; BDD = Reqnroll against isolated PostgreSQL; E2E = Playwright with role/test-ID selectors. For S5, P1/P4/P5/P8 and the amended P3/P6 terms in D15 are accepted; P2/P7/P9 remain draft recommendations pending review.

| ID | Given | When | Then | Test Type |
|---|---|---|---|---|
| AC-01 | A logged-out client | It requests any diary, weight, graph or nutrition-settings endpoint | It receives 401 and no data changes | BDD |
| AC-02 | Another account owns a profile, meal, entry, weight or source | A client reads, mutates, graphs or links it | Inaccessible resources return 404; foreign-owner source input returns field validation without disclosing data; no cross-owner rows are written | BDD |
| AC-03 | Multiple profiles under one login | A person is selected and records are saved | Food, weights and graphs are isolated by profile; the catalogue remains shared within that owner | BDD + E2E |
| AC-04 | No active profile, or a remembered profile no longer available | Food Diary opens | It offers create/restore, or selects the first active profile; it does not invent a person or leak another login's saved selection | Unit + E2E |
| AC-05 | At least four profiles | The user selects, renames, archives or restores one | The dropdown works without a three-person cap; archive retains history and blocks writes until restore | BDD + E2E |
| AC-06 | A 12:00 meal is Meal 1 | An 08:00 meal is added, then moved after lunch or removed | Meal numbering follows chronological order after each change; IDs and contents remain stable | Unit + BDD + E2E |
| AC-07 | Two meals with the same time | Meals are fetched repeatedly | They remain separate and have deterministic order | Unit + BDD |
| AC-08 | A new meal containing a Recipe, an Ingredient and free text | Saving succeeds or one part fails | All entries are saved atomically, or none are; mixed entry types render correctly | BDD + E2E |
| AC-09 | Custard fixture from section 6.6 | One serving or 50 g is logged | Both produce 60 kcal and 251.04 kJ before display rounding | Unit + BDD |
| AC-10 | Toast fixture with 2 slices = 88 g | 1.5 servings or 132 g is logged | Both produce 264 kcal / 1,104.576 kJ; UI exposes 132 g and the saved serving description | Unit + BDD + E2E |
| AC-11 | An Ingredient with known nutrition but no serving weight | Grams are entered, then a serving-based entry is attempted | Gram energy is calculated; serving-based energy is explicitly unresolved and may be saved without guessing | Unit + BDD + E2E |
| AC-12 | Recipe volume/count quantities | Supported conversion data is present or missing | NZ units and matching Ingredient conversions yield correct grams; missing density/count relationships remain unresolved; ml never defaults to grams | Unit + BDD |
| AC-13 | A saved average banana weight and source | The same serving is logged repeatedly | Energy is deterministic and average-portion provenance is visible; no external lookup occurs | Unit + BDD |
| AC-14 | A 1,200 kcal Recipe yielding four servings | 1.5 servings is logged | Entry energy is 450 kcal / 1,882.8 kJ | Unit + BDD + E2E |
| AC-15 | Recipe source has repeated Ingredients, Heading/Note items and a grocery-excluded Ingredient | Nutrition is calculated | Every included Ingredient occurrence contributes; headings/notes do not; grocery exclusion does not affect nutrition | Unit + BDD |
| AC-16 | Recipe yield is unknown, or source quantities are ambiguous/optional | The Recipe is logged | Requested servings are retained; unsupported assumptions are not made; missing yield gives unknown energy and unresolved lines with known yield give a partial subtotal | Unit + BDD |
| AC-17 | Text quantity/yield resolutions have been explicitly confirmed | A source quantity, unit, yield or Ingredient reference changes | Stale resolutions cannot be used silently for new snapshots; original source text/provenance remains unchanged | BDD |
| AC-18 | Free text with no energy, known zero, or 418.4 kJ | Saved | Unknown, zero and 100 kcal are distinguished; the other unit is derived and the authoritative input is retained | Unit + BDD + E2E |
| AC-19 | A partial entry with a known subtotal | A manual total-energy override is entered | The override replaces the subtotal, is labelled Manual/Estimated and leaves master nutrition unchanged | Unit + BDD + E2E |
| AC-20 | Complete, partial, all-unknown or no entries | Meal/day totals load in kcal/kJ/both | Known energy sums correctly; incomplete/unknown/no-entry states are distinct; missing energy is never disguised as zero | Unit + BDD + E2E |
| AC-21 | Fractional energy values across several entries | Totals and equivalent units are shown | Calculations use unrounded inputs, follow the documented precision/rounding boundary, and do not accumulate displayed-label rounding | Unit |
| AC-22 | A logged snapshot | Ingredient serving/nutrition, Recipe yield/name or source archive state changes | Existing entries and totals are unchanged; new entries use current valid data | BDD |
| AC-23 | An existing entry | Only its date/time/description is edited, or its amount is corrected | Descriptive edits preserve energy; amount corrections use the captured basis; manual totals require explicit reconfirmation | Unit + BDD |
| AC-24 | Recalculation preview differs from history | The user cancels or confirms it | Cancel preserves history; confirmation deliberately replaces the snapshot only if preview/source versions remain valid | BDD + E2E |
| AC-25 | A profile/date with or without a weight | Weight is entered, corrected or deleted | At most one actual reading exists for that date; changes persist independently of meals and other profiles | BDD + E2E |
| AC-26 | Invalid quantities, energy, kg, dates, names or conversion relationships | Saving is attempted | Required/positive/nonnegative, precision, length and consistency rules return field-level 400 errors; invalid data is not partially persisted | Unit + BDD + E2E |
| AC-27 | The diary first opens | No graph action is taken | No graph is displayed; View Graph is available for the selected profile | E2E |
| AC-28 | Profile A is selected | View Graph opens, closes, then reopens after selecting B | The modal title and series match A, then B; focus returns correctly and stale A responses cannot populate B | Unit + E2E |
| AC-29 | The graph modal is open | Weight/Energy, unit or date-range controls are used | Modes remain separate; 7/30/90/custom windows work; Energy has kcal/kJ/both and no average | E2E |
| AC-30 | Actual weights `80, missing, missing, 79, 78, missing, 77` | Weight series and final rolling average are requested | Values are `80, 79.5, 79.5, 79, 78, 77.5, 77`; final average is 550.5/7, displayed 78.64; three estimates are labelled | Unit + BDD + E2E |
| AC-31 | A bounded gap spans the viewport boundary | A narrower graph range is requested | External actual anchors and six-day lookback preserve the same in-range estimates/averages as a wider query | Unit + BDD |
| AC-32 | Fewer than seven available weight dates, or no values in a window | Average is shown | It uses only available values, reports the denominator/estimate count, or shows no average; unavailable values are not zero | Unit + BDD + E2E |
| AC-33 | Dates before the first or after the latest actual weight | A graph/summary is requested | No weight is extrapolated; estimates are never returned or stored as actual weigh-ins | Unit + BDD |
| AC-34 | A reading bounding a missing block | It is edited, added or deleted | Affected gap estimates and downstream averages recompute; saved actual-reading count changes only for the explicit measurement action | Unit + BDD |
| AC-35 | Complete, partial and unlogged energy days | An energy line graph is displayed | Partial totals are labelled, absent days are not interpolated/zero-filled, and Both mode shows equivalent units without double counting | Unit + E2E |
| AC-36 | A phone or keyboard/screen-reader user | Diary controls and graph modal are used | Layout is usable at the shared breakpoint; fixed-list selects, modal focus/Close/Escape and labelled non-colour data distinctions work; weight values have an accessible list and energy values have a table | E2E |
| AC-37 | A stale version, failed network response or retried creation | A save is attempted/retried | Conflicts are explicit, input is retained, no silent overwrite occurs and uncertain-response retries do not duplicate meals, entries or weights | BDD + E2E |
| AC-38 | Switching profile/date while requests are in flight | Older requests finish later | Only data matching the current selection is shown; dirty edits require a discard decision | Unit + E2E |
| AC-39 | Saved diary data and serving/nutrition settings | The page/API/database restarts or a repeat import runs | Accepted records persist; imports preserve new metadata absent from the source; no historical snapshot is silently recalculated | BDD |
| AC-40 | New diary screens and entry forms | Available actions and network traffic are inspected | There are no photo uploads, AI calls, automatic calorie targets or external transmission of diary/weight data | E2E |
| AC-41 | An account has Ingredients for oats, protein powder and peaches | The user creates a named saved meal containing 75 g, 30 g and 100 g respectively | The saved meal can be selected again from Food Diary, persists after reload, and does not appear in the Recipes list | BDD + E2E |
| AC-42 | A saved meal includes an Ingredient, an app Recipe and an ad-hoc item | The user logs it for a selected profile | Each item and saved amount is copied into that meal as an independent editable entry; manual/unknown energy and completeness follow normal entry rules | BDD + E2E |
| AC-43 | Two profiles share an account, and a different account exists | Each tries to use the first account's saved meal | Both owner profiles can use it independently; the other account cannot read, modify or use it | BDD + E2E |
| AC-44 | A saved meal has been logged | The user edits a copied item, edits the template, or changes a source | The template, other logged meals and their saved snapshots remain unchanged; future logging uses the current template and source data | BDD + E2E |
| AC-45 | A saved meal has invalid, inaccessible, archived or incompatible source data, or logging fails partway | The user tries to save or log it | The problem is explicit, input is retained, no item is silently omitted and no partial meal is persisted; retries do not duplicate entries | BDD + E2E |
| AC-46 | A recorded meal on desktop or mobile | Edit meal is selected and the prefilled entry composer is cancelled or saved | Text/pencil actions sit beside Delete; cancellation preserves the meal, while successful atomic saving updates the same meal and refreshes totals without duplication | BDD + E2E |

## 10. Edge Cases, Failure Scenarios & Privacy

- Unknown energy is a data-quality state, not a server error. Calculation overflow, invalid input and unavailable sources are explicit validation/conflict errors, never success-shaped fallback totals.
- Archived Ingredients/Recipes remain readable through historical snapshots but are not newly selectable in normal lookup. Archiving a profile does not archive the shared catalogue.
- A saved meal may reference a source that later becomes unavailable or incompatible; show the affected item and require an explicit resolution or cancellation before logging. Existing diary history remains readable.
- Equal meal times and date moves must not create unstable numbering. Renumbering requires no user edits to existing meal IDs.
- Failed source fetches are not proof that a source has no nutrition. Preserve pending input and offer retry; do not replace previously known values with null.
- A missing day is not zero consumption or zero body weight. Long bounded weight gaps are estimated under D11 without a hidden maximum-gap heuristic; visibly state the gap length and estimate contribution to averages.
- Rolling windows use calendar-date arithmetic, not seven 24-hour timestamp intervals. NZ daylight-saving transitions must not create duplicate/missing diary dates.
- When a requested graph has no data, show a person-specific empty state. A single measured weight remains a point, not an invented flat trend.
- Weight and food records are private user data. Do not put their contents in diagnostic logs, analytics events, URLs, external chart services or third-party AI calls. Chart query URLs may carry profile IDs and date ranges, not measurement/food contents.
- Use existing authentication and request protections; no public chart links or cross-account profile access. Store only a display name for a diary person, not unnecessary demographic/contact information.
- Initial implementation must not introduce AI credentials, external service subscriptions, billing or image storage for this feature.

## 11. Deferred AI Enhancements

Capture these as future product requirements, not initial acceptance criteria or claims that a general-purpose model already has permission to access the diary.

### Photo-based energy estimation

- Attach a menu photo, a meal photo or both to a chosen diary entry and request an energy estimate.
- Ask for confirmation of recognized food/portion assumptions before applying an estimate. Label uncertainty and retain the distinction between estimated and verified nutrition.
- Require explicit action to save an estimate or correct a diary entry; never silently update master Ingredients or historical totals.
- Design photo upload, retention/deletion, ownership and consent separately. No placeholder upload endpoints, buckets or attachment tables are required now.

### Diary-based weight-loss coaching

- On explicit request, review the selected person's day, previous day or chosen period and suggest practical dietary adjustments.
- Respect missing/partial energy, estimated portions and the difference between recorded food and complete intake. Do not claim diagnostic or medical certainty.
- Add goals/preferences only when designing this enhancement; no calorie restriction targets or weight-loss promises are implied by PRD06.
- Likely needs carefully scoped instructions and permission-controlled retrieval of diary context, not custom model training by default. Evaluate quality before deciding whether any training is necessary.
- Show the person/date range being shared and require informed permission before sending any diary, weight or image data to a provider. Sharing one profile never authorizes sharing another.
- Suggestions are advisory and cannot modify records without explicit confirmation.

### Free-use feasibility gate

- Both AI capabilities are conditional on verifying genuinely free usage, model/photo capabilities, request/token limits, regional availability and acceptable privacy/retention terms at design time.
- Trials, promotional credits and automatic paid overage are not an acceptable substitute. If no suitable free option exists, keep AI disabled/deferred; the diary remains fully functional.
- No provider, permanent free allowance, paid fallback, external model training or backend rewrite is selected by this PRD.

## 12. Suggested Implementation Slices & Verification

| Slice | Issue | Deliverable | Principal ACs / prerequisites |
|---|---|---|---|
| S1 | [#95](https://github.com/lhjenner/recipe-app-monorepo/issues/95) | Profiles, meal/entry/weight persistence, ownership and concurrency foundation | AC-01-08, 25-26, 37; existing authentication and EF patterns |
| S2 | [#96](https://github.com/lhjenner/recipe-app-monorepo/issues/96) | Ingredient serving/count/density metadata, maintenance DTO/UI extensions and verified reference-data approach | AC-09-13, 26, 39; existing Ingredient CRUD; independent of S1 |
| S3 | [#97](https://github.com/lhjenner/recipe-app-monorepo/issues/97) | Recipe nutrition settings, conservative resolution and reusable calculation primitives | AC-12, 14-17, 21; S2, existing Recipes; preserve Grocery behavior |
| S4 | [#99](https://github.com/lhjenner/recipe-app-monorepo/issues/99) | Complete diary logging UI, account-wide saved meals, manual energy, totals, snapshots and explicit correction/recalculation | AC-06-24, 37-39, 41-45; S1-S3 |
| S5 | [#98](https://github.com/lhjenner/recipe-app-monorepo/issues/98) | Actual weight CRUD and pure gap/rolling-average calculations | AC-25-26, 30-34; S1; independent of Recipe nutrition once profile contracts exist |
| S6 | [#100](https://github.com/lhjenner/recipe-app-monorepo/issues/100) | On-demand modal, energy/weight graphs, responsive accessibility and end-to-end journeys | AC-27-36, 38, 40; S4-S5 |

S3 implementation note: Recipe yield and explicit gram inputs accept positive values with at most three decimal places. Calculated energy is summed before normalization to six decimal places and displayed to one decimal place. Incomplete calculations are identified by an incomplete-information warning; imported serving text remains unchanged when a numeric yield is confirmed.

Recipe detail presentation ([#104](https://github.com/lhjenner/recipe-app-monorepo/issues/104)): "Nutrition per serving" is a collapsed-by-default accordion on mobile and desktop. When information is incomplete, its header displays a warning icon and the collapsed container uses the themed warning banner colours. Expanded content labels the energy line "Calories per serve", displaying both kcal and kJ or an explicit unavailable value. Missing information appears in a themed warning banner stating "Nutrition information is incomplete." Its "View missing information" button sits on the right on desktop and fills the available width below the warning on mobile, opening a modal listing affected Ingredient occurrences and their missing information, including stale resolutions or yield when applicable. The modal's missing information disclosure is initially open and can be collapsed independently of the "Edit nutrition settings" disclosure, which contains yield confirmation and detailed line editing; complete Recipes retain a settings button. The Recipe instructions must not be displaced by the full editor.

Blocking prerequisites are recorded natively on the GitHub stories. Each story reproduces its applicable acceptance criteria; shared criteria identify layer-specific responsibilities, not a claim that a foundation story completes the corresponding E2E behavior.

- Write focused failing calculation tests/BDD scenarios before implementation. Cover exact serving equivalence, unit conversion, unresolved nutrition, snapshot stability and the specified midpoint/calendar-average algorithm.
- Use xUnit/FluentAssertions and Reqnroll with isolated PostgreSQL for backend behavior; do not substitute an in-memory provider for ownership/concurrency constraints.
- Use Playwright for mixed-entry meals, saved-meal reuse across profiles, chronological renumbering, profile isolation, explicit partial totals, corrections and graph interaction. Use resilient role/test-ID selectors and no arbitrary sleeps.
- Reuse existing web test/build/lint tooling. If extracting quantity primitives from Grocery, run its directly affected tests and retain its purchase/consolidation semantics.
- Automated tests use synthetic people, food and measurements; no real diary, weight, photos, external AI or cloud credentials.
- Before completion, verify the numerical examples, out-of-range weight anchors, partial-window denominators, historical stability, error visibility and persistence against the acceptance criteria.
- Documentation-only PRD changes do not require application builds/tests. Keep the epic, story and eventual PR links current in Status & Traceability before claiming implementation delivery.

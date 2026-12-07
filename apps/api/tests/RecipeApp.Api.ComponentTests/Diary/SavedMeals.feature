Feature: Account-wide saved meals
  Saved meals reuse food amounts without creating Recipes or rewriting diary history.
  Covers PRD06 AC-41 through AC-45.

  Scenario: Persist a mixed saved meal outside the Recipe catalogue
    Given a logged in user
    And a saved meal containing an Ingredient, a Recipe and free text
    Then the mixed saved meal survives an API restart without adding a Recipe

  Scenario: Preserve fractional unit amounts through template reuse and diary edits
    Given a logged in user
    And a saved meal containing an Ingredient, a Recipe and free text
    Then fractional unit amounts survive template reuse and diary edits

  Scenario: Require two items and retain templates on invalid updates
    Given a logged in user
    And a saved meal containing an Ingredient, a Recipe and free text
    Then a single-item saved meal is rejected
    And an invalid saved meal update leaves all original items intact

  Scenario: Prevent stale edits and deletes
    Given a logged in user
    And a saved meal containing an Ingredient, a Recipe and free text
    Then updating a saved meal requires its current version
    And deleting a saved meal requires its current version

  Scenario: Roll back a failed replacement
    Given a logged in user
    And a saved meal containing an Ingredient, a Recipe and free text
    Then failing to insert replacement items rolls back the whole saved meal edit

  Scenario: Share templates between owner profiles without sharing diary snapshots
    Given a logged in user
    And a saved meal containing an Ingredient, a Recipe and free text
    Then two owner profiles can independently log the saved amounts
    And template and source edits leave logged snapshots unchanged
    And retrying the same diary command does not duplicate the copied meal

  Scenario: Reject unavailable sources without partial diary writes
    Given a logged in user
    And a saved meal containing an Ingredient, a Recipe and free text
    Then an archived saved meal Ingredient prevents logging without writing any items

  Scenario: Roll back copied diary entries when persisting the retry receipt fails
    Given a logged in user
    And a saved meal containing an Ingredient, a Recipe and free text
    Then failing to persist the diary retry receipt rolls back all copied entries

  Scenario: Isolate saved meals and source links by account
    Given a logged in user
    And a saved meal containing an Ingredient, a Recipe and free text
    Then another account cannot read edit delete or link the saved meal sources

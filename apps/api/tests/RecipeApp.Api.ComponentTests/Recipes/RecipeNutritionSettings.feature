Feature: Recipe nutrition settings
  As an authenticated recipe owner
  I want to confirm recipe yield and resolve ingredient lines
  So that fractional servings have explainable energy calculations

  Scenario: Confirm yield and explicitly exclude an optional line
    Given a logged in user
    And the user owns a recipe with an optional unresolved Ingredient
    When I request nutrition settings for that recipe
    Then the nutrition settings show preserved source and a partial line subtotal
    When I confirm the yield and explicitly exclude the optional line
    Then the saved nutrition settings show a complete per-serving calculation

  Scenario: Source changes invalidate a saved line resolution
    Given a logged in user
    And the user owns a recipe with an optional unresolved Ingredient
    When I save an explicit line resolution and change its source quantity
    Then the nutrition settings identify the stale resolution and use the new source quantity

  Scenario: Nutrition settings do not disclose another owner's recipe
    Given a logged in user
    And another user owns a recipe
    When I request nutrition settings for the other user's recipe
    Then the nutrition settings response is not found

  Scenario: Nutrition settings require authentication
    When I request nutrition settings without signing in
    Then the nutrition settings response is unauthorized

  Scenario: Use existing numeric serves without saving nutrition settings
    Given a logged in user
    And the user owns a recipe with an optional unresolved Ingredient
    And the recipe serving text is "4"
    When I request nutrition settings for that recipe
    Then nutrition uses the recipe serving count 4 with per-serving energy 25
    And no separate nutrition yield has been saved
    Given the recipe serving text is "8"
    When I request nutrition settings for that recipe
    Then nutrition uses the recipe serving count 8 with per-serving energy 12.5

  Scenario: Numeric source serves replace a previously confirmed ambiguous yield
    Given a logged in user
    And the user owns a recipe with an optional unresolved Ingredient
    When I request nutrition settings for that recipe
    And I confirm the yield and explicitly exclude the optional line
    Given the recipe serving text is "5"
    When I request nutrition settings for that recipe
    Then nutrition uses the recipe serving count 5 with per-serving energy 20
    Given the recipe serving text is "4-6"
    When I request nutrition settings for that recipe
    Then the saved nutrition settings show a complete per-serving calculation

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

Feature: Persistent Common grocery items
  As an authenticated user
  I want to save frequently purchased items
  So that I can add them to Grocery List without losing my saved collection

  Scenario: Common Items start empty and persist across an API restart
    Given a logged in user
    When I request Common Items
    Then Common Items are empty and the grocery list has not been created
    When I save Common item "Pinto beans" with quantity 3
    Then the Common item is created with the selected identity and quantity
    When the API restarts
    Then the saved Common item is returned after restart
    When I save Common item "PINTO BEANS" with quantity 1
    Then the Common item duplicate is rejected without adding another entry

  Scenario: Common promotion reviews duplicates and safely replays
    Given a logged in user
    When I save Common item "Oats" with quantity 2
    And I add an outstanding manual grocery item named "Oats" with quantity 1
    And I promote the saved Common item
    Then the Common promotion requests a duplicate review without changing grocery demand
    When I confirm the Common duplicate review
    Then the Common item is added as manual demand and remains saved
    When I replay the same Common promotion
    Then the Common promotion has no second effect

  Scenario: Common promotion supports more than ten saved entries
    Given a logged in user
    When I save eleven Common items
    And I promote all saved Common items
    Then all eleven Common items are added to the grocery list

  Scenario: Updating and deleting a Common entry does not change Grocery demand
    Given a logged in user
    When I save Common item "Cumin" with quantity 2
    And I add an outstanding manual grocery item named "Cumin" with quantity 1
    And I update the saved Common quantity to 5
    Then the saved Common quantity is 5
    When I delete the saved Common item
    Then the Common entry is deleted without changing grocery demand

  Scenario: Common Items are owner-scoped
    Given a logged in user
    And another owner has a Common item named "Private tea"
    When I request Common Items
    Then the other owner's Common item is not returned
    When I delete the other owner's Common item
    Then the Common item request is not found

  Scenario: Common items can link only eligible Ingredients explicitly selected
    Given a logged in user
    And the owner has an active eligible Ingredient named "Rolled oats"
    When I save Common item "Rolled oats" linked to that Ingredient
    Then the Common item retains the selected Ingredient identity

  Scenario: A linked Ingredient that becomes excluded cannot be promoted
    Given a logged in user
    And the owner has an active eligible Ingredient named "Rolled oats"
    When I save Common item "Rolled oats" linked to that Ingredient
    And the linked Ingredient becomes excluded from Grocery
    And I promote that linked Common item
    Then the ineligible Common promotion is rejected without changing either collection

  Scenario: Common item mutations safely replay and reject reused command IDs
    Given a logged in user
    When I create a Common item with a retryable command
    Then replaying the Common item create returns the original result
    When I update that Common item with a retryable command
    Then replaying the Common item update returns the committed quantity
    When I delete that Common item with a retryable command
    Then replaying the Common item delete leaves it deleted

  Scenario: Concurrent Common item names are unique regardless of casing
    Given a logged in user
    When two Common items with the same name are created concurrently
    Then one Common item is created and the other is rejected

  Scenario: Concurrent retries of a Common item update apply once
    Given a logged in user
    When the same Common quantity command is submitted concurrently
    Then both Common quantity requests return the same committed result

  Scenario: A stale Common selection cannot partially update the grocery list
    Given a logged in user
    When I promote a Common selection after one saved quantity changes
    Then the stale Common promotion is rejected with no partial changes

  Scenario: Skipping a duplicate does not change the skipped saved Common item
    Given a logged in user
    When I skip a duplicate during a Common promotion
    Then the skipped Common item retains its original quantity and version

  Scenario: Common quantities must stay within the allowed range
    Given a logged in user
    When I try to save Common items with invalid quantities
    Then those Common quantities are rejected and no entries are created

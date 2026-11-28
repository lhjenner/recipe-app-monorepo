Feature: Adjustable grocery purchase quantities
  Recipe requirements describe ingredients, not the contents of a purchase package.

  Scenario Outline: Recipe changes adjust an overridden count without losing its minimum
    Given a logged in user
    And three synthetic date Recipes
    When I add date Recipe "A"
    Then the date requirement is 3 and the purchase quantity is 3
    When I set the date purchase quantity to 1
    Then the date requirement is 3 and the purchase quantity is 1
    And the outstanding date Recipe sources are "A"
    When I add date Recipe "B"
    Then the date requirement is 5 and the purchase quantity is 3
    And the outstanding date Recipe sources are "A,B"
    When I set the date purchase quantity to <adjusted>
    And I remove date Recipe "<removed>"
    Then the date requirement is <remaining> and the purchase quantity is 1
    And the outstanding date Recipe sources are "<other>"
    When I add date Recipe "C"
    Then the date requirement is <withThird> and the purchase quantity is 4
    When I remove date Recipe "<other>"
    And I remove date Recipe "C"
    Then the synthetic date line is no longer outstanding

    Examples:
      | adjusted | removed | remaining | withThird | other |
      | 1        | A       | 2         | 5         | B     |
      | 2        | A       | 2         | 5         | B     |
      | 1        | B       | 3         | 6         | A     |
      | 2        | B       | 3         | 6         | A     |

  Scenario: Separate manual additions survive removal of the final Recipe
    Given a logged in user
    And three synthetic date Recipes
    When I add date Recipe "A"
    And I set the date purchase quantity to 1
    And I add one separate manual date item
    Then the date requirement is 3 and the purchase quantity is 2
    When I remove date Recipe "A"
    Then only one manual date item remains

  Scenario: Reducing a purchase target consumes manual demand before Recipe demand
    Given a logged in user
    And three synthetic date Recipes
    When I add date Recipe "A"
    And I add one separate manual date item
    Then the date requirement is 3 and the purchase quantity is 4
    When I set the date purchase quantity to 3
    And I set the date purchase quantity to 1
    Then the date requirement is 3 and the purchase quantity is 1
    And the outstanding date Recipe sources are "A"
    When I remove date Recipe "A"
    Then the synthetic date line is no longer outstanding

  Scenario: Count changes use exact aggregated fractions
    Given a logged in user
    And two fractional date Recipes
    When I add date Recipe "A"
    And I set the date purchase quantity to 1
    And I add date Recipe "B"
    Then the date requirement is 2 and the purchase quantity is 1
    When I remove date Recipe "A"
    And I remove date Recipe "B"
    Then the synthetic date line is no longer outstanding

  Scenario: A purchase quantity must stay positive
    Given a logged in user
    And three synthetic date Recipes
    When I add date Recipe "A"
    And I set the date purchase quantity to 1
    And I try to set the date purchase quantity to zero
    Then the date quantity update is rejected
    And the date requirement is 3 and the purchase quantity is 1

  Scenario: Purchasing and undoing an adjusted count preserves history and later demand
    Given a logged in user
    And three synthetic date Recipes
    When I add date Recipe "A"
    And I set the date purchase quantity to 1
    And I purchase the synthetic date line
    And I add date Recipe "B"
    And I undo the synthetic date purchase
    Then the date requirement is 5 and the purchase quantity is 3
    And the synthetic date history contains a purchase and reversal of 1
    When I set the date purchase quantity to 1
    Then the date requirement is 5 and the purchase quantity is 1
    When I add date Recipe "C"
    Then the date requirement is 8 and the purchase quantity is 4
    And the synthetic date history contains a purchase and reversal of 1

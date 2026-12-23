Feature: Recipe favourites
  Favourites belong to the recipe owner and use optimistic concurrency.

  Scenario: Favourite mutation requires authentication
    When I submit a favourite request without signing in
    Then the recipe list response is unauthorized

  Scenario: Favourite changes persist and combine with search, source and all tags
    Given a logged in user
    And the user owns active recipes tagged:
      | name        | tag              | source |
      | Quick Vegan | Vegetarian,Quick | Family |
      | Slow Vegan  | Vegetarian       | Family |
    When I favourite the recipe "Quick Vegan"
    Then the favourite response is successful
    When I request favourites matching "vegan" from "family" with tags "vegetarian,quick"
    Then the recipe list contains the names "Quick Vegan"
    When I request the favourite recipe detail
    Then the favourite recipe detail has favourite state true
    When I restart the API against the existing PostgreSQL database
    And I request the favourite recipe detail
    Then the favourite recipe detail has favourite state true

  Scenario: Stale favourite writes do not overwrite newer changes
    Given a logged in user
    And the user owns one active recipe named "Concurrent Recipe"
    When I capture the favourite version of "Concurrent Recipe"
    And the favourite recipe is changed concurrently
    And I submit the captured favourite version
    Then the favourite response is a conflict
    And the favourite recipe remains unfavourited

  Scenario: Other owners and archived recipes cannot be favourited
    Given a logged in user
    And another user owns an active recipe named "Other Recipe"
    And the user owns one archived recipe named "Archived Recipe"
    When I attempt to favourite inaccessible recipes
    Then all inaccessible favourite requests are not found

  Scenario: Favourite mutation requires a complete request
    Given a logged in user
    And the user owns one active recipe named "Invalid Request"
    When I submit a favourite request without a favourite value for "Invalid Request"
    Then the response is a 400 problem details response
    When I submit a favourite request without a version for "Invalid Request"
    Then the response is a 400 problem details response

  Scenario: Archiving clears favourites and restoring does not re-favourite
    Given a logged in user
    And the user owns one active recipe named "Archive Contract"
    When I favourite the recipe "Archive Contract"
    And the favourite recipe is archived and restored
    Then the favourite recipe remains unfavourited

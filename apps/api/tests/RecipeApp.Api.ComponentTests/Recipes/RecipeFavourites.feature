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

  Scenario: Archive and restore are owner-scoped versioned operations
    Given a logged in user
    And the user owns one active recipe named "API Archive"
    And another user owns an active recipe named "Other Archive"
    When I favourite the recipe "API Archive"
    And I archive the recipe "API Archive"
    Then the archive response removes the favourite and archives the recipe
    When I request the archived recipe list
    Then the archived recipe list contains "API Archive"
    When I request the active recipe list
    Then the active recipe list excludes "API Archive"
    When I restore the recipe "API Archive"
    Then the restore response restores the recipe without a favourite
    When I request the active recipe list
    Then the active recipe list contains "API Archive"
    When I attempt to archive "Other Archive"
    Then the archive operation is not found

  Scenario: A stale archive write is rejected
    Given a logged in user
    And the user owns one active recipe named "Stale Archive"
    When I capture the favourite version of "Stale Archive"
    And the favourite recipe is changed concurrently
    And I submit the stale archive version
    Then the archive response is a conflict
    And the stale recipe remains active

Feature: Private recipe image delivery
  Synthetic objects and isolated PostgreSQL verify private image delivery without cloud credentials.

  Scenario: An owner reads their private image
    Given a signed-in synthetic image owner with an active recipe image
    When the recipe image is requested
    Then the exact synthetic bytes and private image headers are returned

  Scenario: An owner reads their archived recipe image
    Given a signed-in synthetic image owner with an active recipe image
    And the image recipe is archived
    When the recipe image is requested
    Then the exact synthetic bytes and private image headers are returned

  Scenario: Another user cannot read an archived recipe image
    Given a signed-in synthetic image owner with an active recipe image
    And the image recipe is archived
    And the recipe image is inaccessible because it is another owner
    When the recipe image is requested
    Then the image response is 404 and storage has not been read

  Scenario Outline: Inaccessible images never reach storage
    Given a signed-in synthetic image owner with an active recipe image
    And the recipe image is inaccessible because it is <reason>
    When the recipe image is requested
    Then the image response is <status> and storage has not been read
    Examples:
      | reason        | status |
      | anonymous     | 401    |
      | another owner | 404    |
      | absent        | 404    |
      | missing       | 404    |

  Scenario: Conditional image requests still require authorization
    Given a signed-in synthetic image owner with an active recipe image
    When the recipe image is requested with its current ETag
    Then the image response is 304 with private image headers
    When the same conditional image request is made anonymously
    Then the anonymous conditional image request is unauthorized without storage access

  Scenario Outline: Storage failures are explicit
    Given a signed-in synthetic image owner with an active recipe image
    And synthetic image storage is <failure>
    When the recipe image is requested
    Then the image response is <status>
    And the image response is Problem Details
    Examples:
      | failure     | status |
      | unavailable | 503    |
      | missing     | 503    |
      | corrupt     | 503    |

  Scenario: An uncertain upload preserves the current photo and records recovery
    Given a signed-in synthetic image owner with an active recipe image
    And synthetic image storage loses the upload response after writing
    When the owner replaces the recipe photo
    Then the image response is 503
    And the original photo remains associated
    And the staged photo has a durable cleanup record

  Scenario: A new recipe and photo roll back together when upload outcome is uncertain
    Given a signed-in synthetic image owner with an active recipe image
    And synthetic image storage loses the upload response after writing
    When the owner creates a recipe and photo together
    Then the image response is 503
    And no recipe was created and the uncertain object is queued for cleanup

  Scenario: Failed deletion is retried without retaining the recipe photo association
    Given a signed-in synthetic image owner with an active recipe image
    And synthetic image storage fails deletion
    When the owner removes the recipe photo
    Then the photo removal succeeds with cleanup pending
    And a retry deletes the old object and clears its cleanup record

  Scenario: Cleanup batches translate retry backoff and delay retries
    Given an orphan photo cleanup has failed once
    When the cleanup batch is processed
    Then the photo cleanup attempt count is 1
    When the cleanup retry delay expires
    And the cleanup batch is processed
    Then the photo cleanup attempt count is 2
    When the cleanup batch is processed
    Then the photo cleanup attempt count is 2

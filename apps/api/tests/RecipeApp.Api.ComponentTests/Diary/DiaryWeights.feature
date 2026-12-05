Feature: Daily weight records and trend summaries
  As a diary profile owner
  I want to record actual weights and see a rolling trend
  So that estimates never become saved measurements

  Scenario: Create, correct, and delete an actual weight
    Given a logged in user
    And the user creates a profile for weight tracking
    When the user saves a weight of 80.1 kg
    Then one actual weight is saved for the selected date
    When the user corrects the saved weight to 80.2 kg
    Then the corrected weight is saved
    When the user deletes the saved weight
    Then the actual weight is deleted

  Scenario Outline: Reject invalid actual weight values
    Given a logged in user
    And the user creates a profile for weight tracking
    When the user saves an invalid weight of <weight> kg
    Then the weight request is rejected with a weight validation error

    Examples:
      | weight |
      | 0      |
      | 200.1  |
      | 80.12  |

  Scenario: Reject a future weight date
    Given a logged in user
    And the user creates a profile for weight tracking
    When the user saves a weight for a future date
    Then the weight request is rejected with a date validation error

  Scenario: Calculate a seven-calendar-day average including bounded gap estimates
    Given a logged in user
    And the user creates a profile for weight tracking
    When the user saves the seven-day sample weights
    Then the selected day returns the specified weight average and estimate count
    And changing a gap anchor recomputes the selected-day average

  Scenario: Compare consecutive seven-day windows
    Given a logged in user
    And the user creates a profile for weight tracking
    When the user saves eight days of comparison weights
    Then the current and previous averages use their respective seven-day windows

  Scenario: No weight history leaves both comparison averages unavailable
    Given a logged in user
    And the user creates a profile for weight tracking
    Then both weight comparison averages are unavailable

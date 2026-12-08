Feature: Editing recorded diary meals
  Editing a recorded meal is atomic and preserves unchanged historical snapshots.
  Covers PRD06 AC-23, AC-26, AC-37, AC-39 and AC-46.

  Scenario: Edit a mixed meal without rewriting unchanged snapshots
    Given a logged in user
    And a recorded mixed meal for editing
    Then editing the mixed meal preserves unchanged snapshots and persists all changes

  Scenario: Reject stale aggregate edits after entry changes
    Given a logged in user
    And a recorded mixed meal for editing
    Then entry additions updates and deletions invalidate an older meal edit

  Scenario: Correct captured amounts after source changes or archival
    Given a logged in user
    And a recorded mixed meal for editing
    Then quantity corrections use captured nutrition and description edits retain their energy

  Scenario: Reject invalid or unauthorized meal edits without partial writes
    Given a logged in user
    And a recorded mixed meal for editing
    Then invalid archived and foreign recorded meal edits leave the original intact

  Scenario: Roll back an edit that fails after database writes
    Given a logged in user
    And a recorded mixed meal for editing
    Then a failure after saving a recorded meal rolls back the whole edit

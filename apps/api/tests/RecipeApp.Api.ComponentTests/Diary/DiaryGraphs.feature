Feature: On-demand diary graphs
  As a diary profile owner
  I want graph data scoped to the selected person
  So that histories remain private and estimates are never saved as measurements

  Scenario: Weight graph uses bounded estimates without creating readings
    Given a logged in user
    When the user creates graph profiles and records sample weights
    Then the first profile graph contains the specified estimates
    And the second profile graph is empty
    And a narrow graph matches the wide graph's anchors and averages
    And the energy graph distinguishes partial, unknown, and unlogged days
    And reversed graph ranges are rejected explicitly
    And only the four actual weights are stored

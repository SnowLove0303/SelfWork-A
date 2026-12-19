# Spec Delta

## ADDED Requirements

### Requirement: Verifiable completion

The Docs AI agent SHALL NOT mark a tool-dependent turn completed solely because the model returned text. It SHALL require at least one successful tool outcome or proposal evidence before completion.

#### Scenario: Promise-only production response
- **WHEN** a tool-dependent model response contains no tool calls
- **THEN** the agent makes one corrective turn requiring tools
- **AND** if no tool succeeds, returns `COMPLETION_CONTRACT_VIOLATION`

#### Scenario: Plain question
- **WHEN** the turn is classified as Q&A and the model returns text without tools
- **THEN** the agent completes normally

### Requirement: Tool choice contract

The frontend and Rust gateway SHALL represent `auto`, `required`, a named function, or `none`, and SHALL preserve `auto` when unspecified.

#### Scenario: Corrective turn requests tools
- **WHEN** the agent makes its corrective model call
- **THEN** the provider payload contains `tool_choice: "required"`

#### Scenario: Legacy request
- **WHEN** no tool choice is supplied
- **THEN** the provider payload contains `tool_choice: "auto"`

### Requirement: Visible capability degradation

A `capability_degraded` event for `tools` SHALL be recorded on the assistant message. For a tool-dependent intent it SHALL prevent a successful completion claim.

#### Scenario: Tools degraded during production turn
- **WHEN** the provider rejects tools and the gateway retries without them
- **THEN** the assistant message records `degradedFeature: "tools"`
- **AND** the turn does not complete successfully without tool evidence

### Requirement: Minimal turn summary

Each completed or failed assistant turn SHALL persist a compact metadata summary without full prompt or document content.

#### Scenario: Persisted failed turn
- **WHEN** a production turn ends in a completion-contract error
- **THEN** the saved assistant message contains intent, tool counts, model, status, and error code in `turnSummary`

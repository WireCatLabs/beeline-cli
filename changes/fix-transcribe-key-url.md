### Added

- **`transcribe_url` names your own transcription service** for a profile, https or plain http only on this computer;
  unset, the address is the shared speech setting's, else the shared AI model's as before, else OpenAI's. Only the
  owner changes it, like `transcribe_engine` and `transcribe_model`. See
  [Transcription](../docs/configuration.md#transcription).
- **WireCat's shared speech setting applies to Beeline.** `wcat models speech set openai …` chooses the transcription
  service for every WireCat tool; each of `transcribe_engine`, `transcribe_model` and `transcribe_url` a profile leaves
  unset comes from it. A failure says whether the value came from the shared setting or the profile, and its fix works
  at that level.

### Fixed

- **A missing or refused transcription key names a command that changes nothing else**:
  `wcat models ai keys set <address>`, in place of `wcat models ai set openai …`, which also switched WireCat's shared
  AI model.

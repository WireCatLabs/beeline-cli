### Added

- **`meetings transcribe` can use your own transcription service.** `beeline <profile> config set transcribe_engine
  openai` sends each call's speech to OpenAI or to the OpenAI-compatible address of WireCat's shared AI model, with
  `transcribe_model` for its speech model; `local`, the default, keeps everything on this computer. The key is the one
  `wcat models ai set` keeps in the system keyring. It is the same setting Asterisk has; see
  [Settings](../docs/configuration.md#transcription).
- **A call that fails to transcribe says what to do.** Each `failed` entry now carries `engine` and `fix`: the
  service or local model that heard it, and the exact command that fixes the cause, or `null` when no command can. A
  refused key, no credit left, an unknown model or a service out of reach would refuse every call, so the run stops
  there with `stopped: true`, that call listed last. `transcribe_engine` and `transcribe_model` are the owner's: an
  agent that changes them is refused.

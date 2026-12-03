### Fixed

- **Uses `@wirecat/cli-core` 3.12.0 and `@wirecat/cli-base` 3.2.5.** The store moves to version 89, which adds
  notifications, so `beeline` keeps reading a store that another WireCat tool on 3.12.0 has already moved. A sync run
  by WireCat Desktop prints its progress, which Desktop shows.
- **A refused transcription key names a command that changes nothing else**: `wcat models ai keys set <address>`
  stores the key for that address and leaves WireCat's shared AI model as it is. It used to name
  `wcat models ai set openai …`, which also switched the shared AI model. See
  [Settings](../docs/configuration.md#transcription).

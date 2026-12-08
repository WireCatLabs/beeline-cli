### Changed — may break callers

- **`readonly` stops only a change of Beeline, which `beeline` never makes.** A sync, a recording download and a
  transcription run under `readonly` and through `beeline_read` over MCP; `beeline_write` refuses them and names
  `beeline_read`. `store migrate` stays a write, since it replaces the local store.

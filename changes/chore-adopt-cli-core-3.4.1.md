### Added

- **`beeline <profile> meetings sync --query <query>` and `meetings sync --meeting <id>`** keep what `meetings list
  <query>` and `meetings show <id>` read from Beeline, the way those commands kept it before. Neither moves the
  position a plain `meetings sync` reads on from. Built on @wirecat/cli-core 3.4.1 (was 3.4.0).

### Changed — may break callers

- **`meetings list` and `meetings show` no longer write to the store.** A call the store lacks is shown from
  Beeline's answer with `found_in: server`, and its `ref` and `id` are `null`. The answer names the `meetings sync`
  that keeps it.

### Changed — may break callers

- **Rename `BEELINE_*` to `WCBEELINE_*`.** From this release beeline reads only the `WCBEELINE_` names
  (`WCBEELINE_TOKEN`, `WCBEELINE_PROFILE`, `WCBEELINE_READ_ONLY`, `WCBEELINE_CONFIG_DIR`, `WCBEELINE_STATE_DIR`,
  `WCBEELINE_CACHE_DIR`, `WCBEELINE_NO_UPDATE_CHECK`, …); the old `BEELINE_*` names do nothing. Rename them in your
  shell profile, scripts, cron jobs and systemd units. Schedules saved before keep running. Restart a running
  `mcp serve` or one started with `mcp server start`.

### Fixed

- Built on @wirecat/cli-core 3.19.0 and @wirecat/cli-base 3.4.0 (were 3.18.0 and 3.3.1).

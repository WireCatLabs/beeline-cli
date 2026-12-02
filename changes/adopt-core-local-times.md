### Fixed

- **Times show in your own time zone, with the offset** (cli-core 3.9.0, was 3.6.1; cli-base 3.2.0, was 2.1.0). A call that started at 00:30
  in Madrid read as the day before in UTC. Text lines now print `2026-01-15 00:30 +01:00`, and a `--compact` row
  prints the whole date with its year, `2026-06-10 14:33 +02:00`, not `06-10 12:33`. A `--json` answer keeps every
  UTC field and adds `<field>_local` beside it, such as `started_at_local`, with the zone in `meta.timezone`.
- **`beeline --help` points agents to the skill right under the usage** and drops the 17-line "Works with" list for
  one `wcat search all` line and `wcat --help`. A search with more hits and no next page says
  `# more: change the words`, not `raise --limit`.

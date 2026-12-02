### Fixed

- **The agent skill sends searches to `wcat` first and gives the usual read in five steps.** It says
  `wcat search all` searches the calls together with mail, chats and notes, and keeps `beeline` for copying,
  transcribing and reading calls. It no longer points an agent at the whole `commands --json` tree.
- **`beeline --help` shows two searches among what you can do:** the week's calls by words, and what clients said.

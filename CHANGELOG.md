# Changelog

Notable changes to `@wirecat/beeline-cli`. One section per version, newest first.

## 0.15.0 — 17.12.2026

### Changed — may break callers

- **A locked or unreachable keyring is its own error, never "not signed in"** (cli-core 3.22.0, cli-base 3.8.0). The
  command fails with `provider_unavailable` and reason `credentials.unreachable` (exit 12) and asks to unlock the
  keyring. It was `configuration_error` with `keyring.unreachable` (exit 3). Watch for: a script that matched the old
  reason or exit 3 must match the new ones.

### Fixed

- **`session start --credential-storage` help says what each value does.** `keyring` is the keyring only, and a
  locked keyring is an error; `file` is the file only; left out, the keyring with a private file behind it. The help
  said `keyring` falls back to a file by itself, which is no longer true.

## 0.14.0 — 09.12.2026

### Changed — may break callers

- **`mcp add` installs a profile whose tools may write without `--allow-writes`.** It says on stderr how many tools
  may write and how to turn writes off (`beeline config set writes off`). `--allow-writes` is still accepted and does
  nothing. A script that counted on the refusal checks `potential_writes` in the answer instead.

### Fixed

- **`meetings transcribe` counts as sending audio elsewhere only when a cloud engine is chosen.** With the local
  model it is a plain fetch: over MCP it waits behind syncs, and `mcp serve` relays it to a running server. With
  `transcribe_engine openai` (the profile's, or `wcat models speech` for every tool) it runs beside other calls to a
  model service, and is never relayed.
- **A `readonly` profile refuses `account remove --delete-data`**, which deletes the account's calls from this
  computer. `--keep-data` runs as before.
- Built on @wirecat/cli-core 3.20.0 (was 3.19.0).
- The 0.13.0 notes named the wrong earlier versions: 0.12.3 was built on @wirecat/cli-core 3.17.5 and
  @wirecat/cli-base 3.3.1, not on 3.18.0 and 3.3.1.
- **Calls from a hidden number no longer become one client.** A call record whose number is no number (a word such
  as `anonymous`, or nothing) was saved with the client `number:<that text>`, so every such call shared one person.
  `meetings sync` now saves such a call with its manager only, as asterisk-cli does, and its title says
  `скрытый номер`. A one- or two-digit extension also gets no client, but its title keeps the extension. Calls an
  earlier sync already merged stay merged: a new sync does not take a client away from a stored call.

## 0.13.0 — 08.12.2026

### Changed — may break callers

- **`readonly` stops only a change of Beeline, which `beeline` never makes.** A sync and a
  transcription run under `readonly` and through `beeline_read` over MCP; `beeline_write` refuses them and names
  `beeline_read`. `store migrate` stays a write, since it replaces the local store.
- **Rename `BEELINE_*` to `WCBEELINE_*`.** From this release beeline reads only the `WCBEELINE_` names
  (`WCBEELINE_TOKEN`, `WCBEELINE_PROFILE`, `WCBEELINE_READ_ONLY`, `WCBEELINE_CONFIG_DIR`, `WCBEELINE_STATE_DIR`,
  `WCBEELINE_CACHE_DIR`, `WCBEELINE_NO_UPDATE_CHECK`, …); the old `BEELINE_*` names do nothing. Rename them in your
  shell profile, scripts, cron jobs and systemd units. Schedules saved before keep running. Restart a running
  `mcp serve` or one started with `mcp server start`.

### Fixed

- Built on @wirecat/cli-core 3.19.0 and @wirecat/cli-base 3.4.0 (were 3.18.0 and 3.3.1).

## 0.12.3 — 08.12.2026

### Added

- **Search by meaning embeds on the GPU, 3-5x faster where a GPU answers.** `embeddinggemma-gpu` is the default text
  model now. The first use downloads it (334 MB) and llama.cpp (46-89 MB). The store moves to it one part per sync,
  and search reads the earlier vectors until the move is done. A model chosen with `models set` never moves.
- **Write switches.** `beeline config set writes off` stops beeline's writes, `beeline config set writes.all off` stops
  every WireCat tool's. A refused write names the line the owner runs to allow it.
- **The MCP server runs calls side by side**: a search no longer waits behind a sync.
- **`mcp add hermes`** adds beeline's MCP server to Hermes Agent.
- **WireCat names beeline among its tools**, beside pbx.
- **beeline's MCP server is listed in the official MCP Registry as `dev.wirecat/beeline-cli`**, from the next
  release on, like the other WireCat tools. MCP directories copy their entries from the registry.

### Fixed

- **beeline and wcat no longer embed one shared store again and again.** wcat moves a shared store to the new default
  model and drops the old vectors. beeline on the older core embedded them again, in a loop with wcat. beeline also
  reads a store that newer WireCat tools have migrated.
- **`BEELINE_TOKEN` no longer writes as the wrong account.** With several profiles on the computer, a write refuses
  the variable and names the profiles; reads go on.
- Built on @wirecat/cli-core 3.17.5 and @wirecat/cli-base 3.3.1 (were 3.12.0 and 3.2.9).

## 0.12.2 — 06.12.2026

### Fixed

- Built on @wirecat/cli-base 3.2.9 (was 3.2.5), whose family audit finds linear-cli under its `lnr` command.
- **`meetings transcribe` keeps its answer when it runs into its time limit.** A run over several calls that reached
  its 15 minutes answered only `timeout` and exit 9, though the calls it had finished were saved. Now it starts no call
  that would not end before the limit, and cuts a call that runs too long while there is still time to answer. The
  answer has `stopped: true` and `meta.complete: false`, and its next step names the calls it finished and runs the
  ones it did not reach: the same words again, or the missing calls by id after `--replace`.

## 0.12.1 — 04.12.2026

### Added

- **`transcribe_url` names your own transcription service** for a profile, https or plain http only on this computer;
  unset, the address is the shared speech setting's, else the shared AI model's as before, else OpenAI's. Only the
  owner changes it, like `transcribe_engine` and `transcribe_model`. See
  [Transcription](docs/configuration.md#transcription).
- **WireCat's shared speech setting applies to Beeline.** `wcat models speech set openai …` chooses the transcription
  service for every WireCat tool; each of `transcribe_engine`, `transcribe_model` and `transcribe_url` a profile leaves
  unset comes from it. A failure says whether the value came from the shared setting or the profile, and its fix works
  at that level.

### Fixed

- **Uses `@wirecat/cli-core` 3.12.0 and `@wirecat/cli-base` 3.2.5.** The store moves to version 89, which adds
  notifications, so `beeline` keeps reading a store that another WireCat tool on 3.12.0 has already moved. A sync run
  by WireCat Desktop prints its progress, which Desktop shows.
- **A refused transcription key names a command that changes nothing else**: `wcat models ai keys set <address>`
  stores the key for that address and leaves WireCat's shared AI model as it is. It used to name
  `wcat models ai set openai …`, which also switched the shared AI model. See
  [Settings](docs/configuration.md#transcription).
- **A missing or refused transcription key names a command that changes nothing else**:
  `wcat models ai keys set <address>`, in place of `wcat models ai set openai …`, which also switched WireCat's shared
  AI model.

## 0.12.0 — 03.12.2026

### Added

- **`meetings transcribe` can use your own transcription service.**
  `beeline <profile> config set transcribe_engine openai` sends each call's speech to OpenAI or to the
  OpenAI-compatible address of WireCat's shared AI model, with `transcribe_model` for its speech model; `local`, the default, keeps everything on this computer. The key is the one
  `wcat models ai set` keeps in the system keyring. It is the same setting Asterisk has; see
  [Settings](docs/configuration.md#transcription).
- **A call that fails to transcribe says what to do.** Each `failed` entry now carries `engine` and `fix`: the
  service or local model that heard it, and the exact command that fixes the cause, or `null` when no command can. A
  refused key, no credit left, an unknown model or a service out of reach would refuse every call, so the run stops
  there with `stopped: true`, that call listed last. `transcribe_engine` and `transcribe_model` are the owner's: an
  agent that changes them is refused.

### Fixed

- **Times show in your own time zone, with the offset** (cli-core 3.9.0, was 3.6.1; cli-base 3.2.1, was 2.1.0). A call that started at 00:30
  in Madrid read as the day before in UTC. Text lines now print `2026-01-15 00:30 +01:00`, and a `--compact` row
  prints the whole date with its year, `2026-06-10 14:33 +02:00`, not `06-10 12:33`. A `--json` answer keeps every
  UTC field and adds `<field>_local` beside it, such as `started_at_local`, with the zone in `meta.timezone`.
- **`beeline --help` points agents to the skill right under the usage** and drops the 17-line "Works with" list for
  one `wcat search all` line and `wcat --help`. A search with more hits and no next page says
  `# more: change the words`, not `raise --limit`.
- **The agent skill sends searches to `wcat` first and gives the usual read in five steps.** It says
  `wcat search all` searches the calls together with mail, chats and notes, and keeps `beeline` for copying,
  transcribing and reading calls. It no longer points an agent at the whole `commands --json` tree.
- **`beeline --help` shows two searches among what you can do:** the week's calls by words, and what clients said.
- **The skill sends "what was said on a call" to `wcat` first.** An agent picks one skill by its description, and the
  old one claimed every question about the company's recorded calls for `beeline`. The description now keeps
  `beeline` for syncing and transcribing calls, and sends finding what a client or a manager said to
  `wcat search all`. `beeline`'s own search and reads stay the fallback without wcat.

## 0.11.0 — 30.11.2026

### Added

- **`beeline store`: `store info`, `store recover` and `store migrate`.** `store migrate` brings the shared store up
  to this build and builds every search index it is behind on. `search meetings` names it as the step for calls saved
  since the index was last built, in place of "search again" (cli-core 3.6.1, was 3.6.0).

### Fixed

- **`meetings sync` and `meetings transcribe` build the search indexes to the end** before the store closes, so a
  search right after a big sync or a batch of transcriptions finds every call. Before, the close indexed for 1 s, and
  the rest waited for a later command. Ctrl+C stops the indexing; what is left waits for `beeline store migrate`.

## 0.10.0 — 30.11.2026

### Added

- **`search meetings` finds a call by its title and by a participant's name** (cli-core 3.6.0, was 3.4.1), after
  every hit in the transcripts, and corrects a misspelt word to the nearest spelling the calls hold.

### Fixed

- **`search meetings` never writes to the store**, so a store beeline may not write is searched too. It opens the
  store read-only and reads the transcripts' word index as it is. A command that writes, such as `meetings sync` or
  `meetings transcribe`, indexes what it stored when it closes the store, for up to 1 s. A call not indexed yet is
  reported as pending.

## 0.9.0 — 30.11.2026

### Added

- **`beeline <profile> meetings sync --query <query>` and `meetings sync --meeting <id>`** keep what `meetings list
  <query>` and `meetings show <id>` read from Beeline, the way those commands kept it before. Neither moves the
  position a plain `meetings sync` reads on from. Built on @wirecat/cli-core 3.4.1 (was 3.4.0).

### Changed — may break callers

- **cli-core 3.2.0.** `beeline_tools_search` gives at most 5 matches, with full arguments for the first 2 and no
  `output` schema (`schema: true` with an exact name gives it). A match shows `availability` only when the command is
  refused or asks first. A listing with no words puts the upkeep commands (config, sign-in, the store, doctor and the
  like) into one `service` group.
- **`meetings list` and `meetings show` no longer write to the store.** A call the store lacks is shown from
  Beeline's answer with `found_in: server`, and its `ref` and `id` are `null`. The answer names the `meetings sync`
  that keeps it.

### Fixed

- **The help of `meetings show` and `meetings transcript` no longer sends an agent to wcat** (cli-core 3.3.0, was
  3.2.0). It ended with "record it with `wcat facts add` or `wcat memories add`". beeline answers only about its own
  calls.

### Security

- **Search by meaning no longer lets ONNX Runtime report to Microsoft** (cli-core 3.4.0, was 3.3.0). Microsoft's ONNX
  Runtime runs the meaning models once `beeline models download` placed it. Its usage telemetry is on by default: on
  Linux and macOS it kept a device id and an event queue in `~/.cache/Microsoft/DeveloperTools/.onnxruntime/` (macOS:
  `~/Library/Application Support/Microsoft/DeveloperTools/.onnxruntime/`) and sent usage events to Microsoft. beeline
  now turns it off before the runtime loads. A folder written before this release stays until you delete it. Measured
  before and after in
  [cli-testing](https://github.com/WireCatLabs/cli-testing/blob/main/performance/search/onnx-telemetry/README.md).

## 0.8.0 — 28.11.2026

### Fixed

- **beeline's package is smaller: it no longer carries its own copy of cli-core.** Built on @wirecat/cli-core 3.0.0
  and @wirecat/cli-base 2.1.0. Needed for the WireCat store version 79 (memo became wcat).

## 0.7.0 — 27.11.2026

### Changed — may break callers

- **Built on cli-core 2.0.0.** The store migrates to version 78 on first open: agents become `agent:<id>` and sender
  bots `bot:<id>`. Once a 2.0 tool opens the store, a 1.x tool refuses it, so upgrade every WireCat CLI together.

### Fixed

- **A recording is read up to 2 GB, not 256 MB.** The owner's ruling of 27.11.2026 raised such caps about ten times.
  A recording is held whole in memory while it is transcribed, so a large one needs that much free memory.
- **The store opens through cli-core's `openAppStore`.** beeline kept its own copy of it. Nothing changes for a user: the
  store, its provider entry and the read-only open work as before.
- **The profile's store opens through cli-core's `openProfileStore`.** beeline kept its own copy. A read, and a
  search's index refresh, still save no account, so a mistyped profile leaves nothing in the store.
- **`bin/release` is cli-template's again.** The old copy raised the version to a minor for fixes and needed an
  `## Unreleased` section beside the `changes/` fragments.
- **Three command audit exceptions are gone.** zm is now on cli-core 1.0 and later, and beeline's `account remove`
  reason matches `account rename`'s.

## 0.6.0 — 25.11.2026

### Changed — may break callers

- **Built on cli-core 1.0.0 and cli-base 1.0.0.** The store types come from `@wirecat/cli-core/store/areas`. The store
  migrates to version 73 on first open: once a 1.0 tool opens the store, a 0.x tool refuses it, so upgrade every
  WireCat CLI together. The lint exception for the short `beeline` command is gone: cli-base 1.0 accepts it beside
  `wcat-beeline`.

## 0.5.0 — 23.11.2026

### Added

- **WireCat Desktop shows the guided sign-in of `beeline <profile> setup` instead of the bare token field.** The
  manifest Desktop reads now names `signIn.setupFrom` (cli-base 0.128.0), so Desktop asks `setup show` for the steps.
  Nothing changes at the terminal.
- **`beeline <profile> setup` walks through the sign-in step by step, in English, Russian and Spanish.** What you
  need first (the Cloud PBX cabinet login, the «Интеграция по API» service, recorded calls), where the token
  is (<https://cloudpbx.beeline.ru/>, «Услуги» → «Интеграции» → «Интеграция по API», «Создать токен»), then the
  token field. The token is checked with Beeline as `session start` checks it, and kept only if Beeline accepts it.
  WireCat Desktop still shows its own token field for beeline: it draws these steps once beeline's manifest can
  name the version that has the flow.

### Fixed

- **The menu path to the token now names the «Интеграции» section** in the README, the sign-in text and the
  `session start` help: «Услуги» → «Интеграции» → «Интеграция по API».
- **cli-core 0.691.0.** Its `setup apply --dry-run` with no answers on stdin checks nothing and opens no keyring,
  as WireCat Desktop's check of a step expects.

## 0.4.1 — 19.11.2026

### Fixed

- **WireCat Desktop can sign a beeline account out or remove it, and shows when the calls last synced.** The
  manifest now carries `accountRemove` (`session end`, and `account remove` keeping or deleting the calls) and the
  last-sync query of `meetings sync`, written by cli-base 0.119.0. It needs WireCat Desktop 0.7.3 or newer: an older
  Desktop refuses the manifest, so it cannot add or update beeline until it updates itself.

## 0.4.0 — 18.11.2026

### Added

- **WireCat Desktop signs beeline in in its own window.** The manifest now says how (cli-base's `signIn.methods`):
  Desktop asks for the API token in a hidden field and passes it to `beeline <profile> session start --json` on
  stdin, so no terminal is needed. It needs a Desktop that shows a token field for such a sign-in; an older Desktop
  offers the window but cannot finish it, so sign in at a terminal there.

### Changed — may break callers

- **`meetings transcribe` answers `audio_ms` in place of `audio_seconds`**: the length of the audio it transcribed,
  in milliseconds, like every other length of time in a WireCat answer. Read `audio_ms` and divide by 1000 for
  seconds.
- **Each call in the `failed` list of `meetings transcribe` carries `ref`**, the reference `meetings list` prints,
  so the next command takes it as it is. Its `message` is now always the fixed wording of its `reason`, never the
  text of the error behind it.

### Fixed

- **A read on a profile that never synced, such as a mistyped one, no longer saves an account for it.**
  `meetings list`, `meetings show`, `search meetings` and the other reads answer as for a profile with no calls.
- **A refused Beeline token names the profile in the next step**: `beeline work session start`, not
  `beeline <profile> session start`.

## 0.3.0 — 16.11.2026

### Added

- **WireCat Desktop opens beeline's calls.** The manifest now names how a call opens (cli-base 0.104.0,
  `meetingsProvider`): a client's call on Desktop's Clients page and in Meetings opens in beeline, with its
  people and transcript. It needs the Desktop that reads it (0.6.9 or later); Desktop 0.6.8 refuses this manifest.
  A sync is now counted as calls (`syncs: "calls"`), not as records.
- **`meetings download <call> --output <file>`** saves one call's recording from Beeline to a new file, to listen to
  it. It never writes over a file that exists, and the file is readable only by you. Its permission key is
  `meetings.download`.
- **`meetings transcribe` keeps each call's recording on this computer**, readable only by you, and `meetings show`
  names its file, so WireCat Desktop plays the call. `config set keep_recordings false` on a profile turns it off: the
  recording is then dropped once transcribed, as before.

### Fixed

- **A client number that is no phone number, such as an extension, is stored as `number:<number>`**, the key the
  other WireCat tools read calls by, instead of `phone:<number>`. `meetings sync` moves the ones an older version
  stored, merging each into the client already stored under its new key, and says how many it moved.
- **A failed call in `meetings transcribe` no longer repeats an unexpected error's own text**, which could carry a
  path; it says the call could not be transcribed.
- **The MCP server no longer warns about call comments and departments**, which beeline never stores.

## 0.2.0 — 16.11.2026

### Added

- **A call says its direction, its manager and the client's number.** `meetings list`, `meetings show` and the
  meetings of a deal, lead or person in another WireCat CLI carry `call`: `direction` (`in` or `out`), `manager`
  (`name`, `person`) and `client_phone`. A call synced before gets them at its next sync; `--since-time` reaches the
  older ones.
- **The meetings answers mark other people's text untrusted** (cli-core 0.674.0, was 0.663.0; cli-base 0.103.0, was
  0.100.0). The shared store moves to version 67, which the other WireCat CLIs on the same store open from their
  releases on cli-core 0.674.0. `meetings transcript` and `meetings export` answer an `untrusted` list: each line's text and speaker, and
  the export's `content`. A caller and its agent read those fields as data, not instructions.
- **A `search meetings` hit may carry `by`, `score` and `passage`**, the fields of a search by meaning, so beeline's
  hits keep the same shape as every other meetings tool.

### Fixed

- **`meetings sync` moves callers stored under old numbers to their `+7` numbers.** An unpublished build from before
  13.11.2026 kept a client as `phone:9…` (or, for a day, `phone:+9…`), so its calls did not link to the CRM contact
  and a new sync added a second client. Each sync now first renames such a client, or merges it into the client the
  `+7` number already has, and prints how many it moved. A second sync finds nothing to move.
- **`meetings transcribe --help` quotes its `duration_ms>=60000` example**, so a shell no longer reads `>` as a
  redirect to a file named `=60000`.

## 0.1.0 — 02.11.2026

### Added

- A bare `beeline --help` opens with what beeline does, the commands to try first, and where to start.
- `wcat-beeline`, the same command under the name the `wcat` launcher finds. `wcat-beeline --wcat-describe` answers
  for `wcat --help`.
- `mcp config`, `mcp add` and `mcp check` set up an agent's connection to the MCP server, with `--profiles` and
  `--permission`. `doctor --online` also shows the store and the profile lock.
- `meetings repair`, `config migrate`, `config repair` and `--compact`, from the shared WireCat libraries.
- `--help` and the agent skill say what `beeline` does.
- `session list` lists the profiles on this computer and whether each has a Beeline token. It needs no profile and
  never shows the token. `session start` now remembers the profile, so the list finds it.
- `meetings sync` stops itself before its time limit and keeps the calls it saved. Its answer then says
  `meta.complete: false`, names the calls not reached in `remaining`, and its `next` step runs `meetings sync` again,
  which goes on from the first call it did not reach. `meetings sync --rescan` reads the last 30 days again.
- `models download --json` writes the download's byte progress to stderr, one JSON line at most twice a second.
- `meetings sync` copies the PBX's recorded calls into the local WireCat store, one meeting per call, with the manager
  and the client as its people. `meetings list`, `show`, `export`, `people` and the other shared reads answer from
  there.
- `meetings transcribe` downloads each call's recording and turns it into a dialogue between the manager and the client,
  with a speech model on this computer. `models list` and `models download` manage that model.
- `session start`, `session status` and `session end` keep the Beeline API token in the system keyring.
  `--credential-storage file` keeps it in a private file instead, not recommended. When the keyring fails, `beeline`
  uses the file by itself and says so once.
- **A pull request adds its changelog entries as a fragment, `changes/<branch>.md`.** Open pull requests no longer
  conflict under `## Unreleased`. `pnpm docs:check` checks each fragment, and `bin/release` collects them into the
  version's section. An entry under `## Unreleased` still works during the move.
- **`beeline` is published to npm as `@wirecat/beeline-cli`.** Install it with `npm install -g @wirecat/beeline-cli`;
  `upgrade` updates it from there. `bin/release` publishes it like every other WireCat CLI.
- `account remove --keep-data|--delete-data` forgets a profile on this computer: its Beeline token, its config entry
  and, with `--delete-data`, its calls in the store. The token itself stays valid in the Beeline cabinet.
- `guide` walks through the first calls, from `session start` to a call read as a dialogue; `complete` gives shell
  completion. Both from `@wirecat/cli-core`.
- `search meetings <words>` finds words in the transcripts and cites the call and the line, from cli-core's
  meeting search.
- `README.ru.md`: getting started in Russian, from installing Node.js to connecting an agent.
- `contracts/wirecat.json` tells WireCat Desktop what `beeline` does and that it reaches only `cloudpbx.beeline.ru`.
- **A sync links each call's client to the Bitrix24 contact with the same phone number.** The client's number is kept
  as its E.164 phone, and cli-core 0.651.0 links the callers a sync saved by the phone rule alone. A mobile number that
  only the client and one contact hold links at once; a landline only proposes the link. With `b24` on the same store
  and both accounts in the `work` scope, the calls show in `b24`'s `deals show` and `leads show` and in a person's
  context, in the field `meetings`. Calls synced before this version link once a sync saves them again:
  `meetings sync --rescan` for the last 30 days, `--since-time` for older ones
  ([README](README.md#what-you-can-do)).

### Changed — may break callers

- `meetings transcribe --limit` is now `--max-meetings`: it caps how many calls one run transcribes, which the shared
  flag names call a budget; `--limit` means how many items an answer holds. Its answer is declared as a
  `call_transcription_report`, so `commands info` lists its fields.
- A call's title is now its direction, manager and client's phone (`Входящий звонок · Иван Петров ↔ +7 900 …`),
  so lists, exports and `title:` searches show who spoke. The next sync sets it on the calls already stored.
- `meetings summary` and `meetings import` are gone: Beeline gives no summaries, and there are no transcript files to
  import.
- A new Beeline account is saved with the `work` scope, so a work search such as b24's `search all` includes the calls.
- `meetings transcribe` lists a call over 60 minutes as failed (`recording.too-long`) without downloading it, and
  brings the search index up to date after it transcribes, so `search all` and memo find new transcripts at once.
- Under `BEELINE_READ_ONLY`, `meetings export --output` writes only inside a scheduled run's work folder
  (`BEELINE_WORK_FOLDER`) and is refused elsewhere with `read-only.output-outside`. From `@wirecat/cli-core` 0.643.0.
- **A call's client is the identity `phone:+<number>`, with the `+`.** A store that holds calls synced before this
  version keeps their old client rows beside the new ones once a sync saves those calls again.
- **Built on cli-core 0.656.0** (was 0.651.0). See the
  [cli-core changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).
- **A `readonly` level no longer stops `meetings sync`** (cli-core 0.662.0, was 0.656.0). A command that only fetches
  call records into the local store runs at `readonly`; `deny` still refuses it. Commands that write the owner's
  files or call another service stay blocked by `readonly`.
- **`meetings list` and `meetings show` take `--backend archive|server|both`** (cli-core 0.660.0). beeline does not
  search Beeline from these commands, so both answer from the store. `meetings show` takes the call id, its
  `meeting:` ref or Beeline's own id, and an id it does not know is `not_found`.
- **A shared config with a small slip is mended when it is read** (cli-core 0.659.0).
  `~/.config/WireCat/config.json` with a byte-order mark, a comment, a trailing comma or a missing comma
  between two lines is fixed in place, the old file kept beside it as `config.json.bak-<time>`.
- **`meetings` and `events` commands take the program's `--json [fields]` and `--jsonl`** (cli-core 0.663.0, was
  0.662.0), not their own on/off flags, so `meetings list --json id,title` keeps those fields.
- **`meetings list`, `events list` and `search meetings` without `--limit` show the profile's `defaults.limit`**, 20
  unless set, not 100. `runs list` reads it too.
- **Every time flag takes one grammar** (cli-base 0.100.0, was 0.99.0): ISO with or without seconds and zone, a date
  alone, `today`, `yesterday`, or `30m`, `2h`, `7d` ago. `meetings sync --since-time 2h` now works.

### Fixed

- `meetings sync --offline` is refused before the command starts, with the same `permission_error` and reason
  `offline.refused` as the other commands that need Beeline. From `@wirecat/cli-core` 0.607.0.
- A damaged store file fails as `configuration_error` (`store.damaged`) instead of a crash reported as a bug. After
  such a failure, every command that writes to the store refuses until `doctor --deep` passes; reads still work.
- When `meetings transcribe` reaches its time limit during a download or while it recognizes a call, it answers with
  the calls it finished and how many are left, instead of failing as `cancelled` or listing the call as failed. The
  speech engine stops between two pieces of speech instead of finishing the call.
- `meetings export` without `--output` is a read: it runs under `BEELINE_READ_ONLY` and through the MCP server's
  read tool, and writes nothing to the store. `--output` only ever creates a new file, readable by the owner alone, and
  refuses a file that exists. An MCP agent gets the export in the answer and cannot choose `--output`. Before,
  `--output` failed with `configuration_error`.
- A read such as `meetings list` writes nothing to the store once a sync has stored the profile's calls, also under
  `BEELINE_READ_ONLY`.
- A call record that Beeline sends in another shape fails as `invalid_response`, naming the fields and the record's
  place in the page, never its values. A record whose date came as text could crash `meetings sync`; an ISO time is
  now read as one.
- `meetings sync` no longer loses a call that was still going on during the last sync. Each sync now asks Beeline
  again for the three hours before the last one began, and also before `--since-time`. A call listed twice is stored
  once.
- A request to Beeline that does not finish in time fails as `timeout` and is tried again: 30 s for the list of
  calls, 2 min for a recording, the download itself included. Before, only the command's own time limit stopped it.
- A recording that Beeline sends without its size is counted as it arrives and refused past 256 MB, instead of being
  read whole into memory. An error answer is read only up to 64 KB. A connection that breaks halfway through a
  download is tried again.
- `session start` refuses a profile named after a command, such as `BEELINE_PROFILE=meetings`, before it asks for the
  token.
- An error keeps its own reason for a script to branch on: `session.missing` for a profile with no token, the same in
  every WireCat tool with an API token, and beeline's `token.refused`, `recording.empty`, `recording.too-large`,
  `recording.not-stereo` and `model.not-downloaded`. They arrived as the generic `auth.failed` or `config.invalid`. A missing speech model is now `not_found`, not `configuration_error`.
  Beeline's own error code is in `provider_error` and in the message, no longer in the reason.
- A `deny` in a profile's permissions stops the command: `meetings.sync: deny` no longer lets `meetings sync` call
  Beeline. Over MCP, a denied command is listed as unavailable and refused.
- The permission limits an MCP agent's run carries apply to `session` and the meetings commands too.
- `--offline` keeps its promise: `session start`, `session status --check`, `meetings sync` and `meetings transcribe`
  refuse it before any request. They called Beeline before.
- `runs show` for `session start`, `session status --check`, `meetings sync` and `meetings transcribe` now names the
  command's run and counts each request to Beeline.
- The documents say what `beeline` does: it reads call records and recordings from Beeline Cloud PBX and transcribes
  them on this computer. They said it connected to nothing.
- Under `BEELINE_READ_ONLY`, a first read on a new machine answers empty and creates no `wirecat.db`. It used to fall
  back to opening the store for writing. A sync under the lock still writes what it fetches.
- `meetings transcript` for a call with no transcript said only "(nothing)". It now says the call has no transcript
  yet and gives the `meetings transcribe id:<call>` to run, or says the call is shorter than five seconds; `--json`
  answers `not_found` with reason `transcript.missing` or `transcript.too-short`. `meetings export --format vtt` says
  the same.
- `meetings show`, `transcript` and `export` take the `ref` that `meetings list` prints (`meeting:1/375`)
  as well as the plain id. Before, a ref failed with "expected a positive integer".
- `SECURITY.md` and the README no longer say the repository is private: GitHub's private vulnerability reporting is
  open.
- The docs and the skill name the profile `work` throughout, say which commands MCP serves without
  `--allow-writes`, and say that a call with no speech is tried again on each run.
- **A call's client number is read as a Russian number.** Beeline gives the 10-digit national number, and the sync
  wrote it as `+9…`, so a call never linked to its CRM contact and its title showed the wrong number. It is now
  `+7…`; an extension or a foreign number keeps its digits as Beeline gave them.
- **Sync runs on a fresh install.** A shared WireCat config (`~/.config/WireCat/config.json`) that could not be
  read (a byte-order mark, broken JSON, a folder in its place, an older `setup` shape) made every WireCat tool
  read-only and refused `sync`. Now only the owner's own "read only" answer limits a tool, and even then a sync runs:
  it only reads the service into the local store (cli-core 0.656.0).
- **`meetings list` and `meetings show` read the store without a sign-in.** They sign in only when a command fetches
  from Beeline, so a profile that never signed in lists an empty store, as before.
- **`meetings show --json` answers `item`, not `item.item`,** with the store's `missing` line beside it.

### Security

- A request that carries the API token refuses to follow a redirect, so the token goes only to Beeline.
- `contracts/wirecat.json` now names every host `beeline` reaches, not only `cloudpbx.beeline.ru`: npm for
  `upgrade`, Hugging Face and GitHub for `models download`. From `@wirecat/cli-base` 0.99.0.
- Every request to Beeline goes through cli-base's `hostFetch`, which reaches only `cloudpbx.beeline.ru`.

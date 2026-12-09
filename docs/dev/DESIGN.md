# beeline — design

What `beeline` is for and the decisions that shape it. Started from `npx @wirecat/cli-template new`; the answers below
are the owner's.

## Answers

- **Category:** meetings
- **Content languages:** ru
- **Sign-in:** an API token or key
- **The API:** official API documentation only
- **How people filter:** by time, by person, by status or label
- **Never in the store, a log or the output:** tokens and passwords
- **Untrusted input:** files and attachments, names and titles set by others

## Reference CLI

Learn from [zoom-cli](https://github.com/WireCatLabs/zoom-cli).

## Content languages

Languages: ru.

## Further answers

Owner, 2026-10-31.

- **Purpose:** pull a company's sales call recordings from Beeline Cloud PBX, transcribe them, grade each call against a
  rubric and context files, and aggregate the grades.
- **A call is a meeting** in cli-core's shared store: `meetings sync` pulls call records, one meeting each, with the
  manager and the client as participants. Search, export and the other shared reads come with it.
- **Read-only against Beeline.** The API also deletes recordings and places calls; the CLI calls neither.
- **Transcription is local unless the owner chooses `openai`** (2026-12-03, the recordings pipeline plan's
  FIND-2980): the user's own OpenAI-compatible service, the same setting Asterisk and Zoom have, through cli-core's
  `transcriptionEngine`. The profile's own `transcribe_*` settings win; each one it leaves unset comes from WireCat's
  shared speech setting (`wcat models speech set`, owner ruling of 2026-12-03), never from `defaults`;
  `transcribe_url` names the service's address. The key is the shared one `wcat models ai keys set <address>` keeps;
  beeline stores none.
- **Recordings are stereo, one speaker per channel**: each channel is transcribed on its own and merged by time, so no
  speaker detection is needed. Source: the live check of 2026-10-31 on real calls; Beeline's API page says
  nothing about channels.
- **Channel 0 is the manager, channel 1 the client**, on outgoing and incoming calls alike. Source: the same live check,
  on one outgoing and two incoming calls (`src/call-transcription.ts`).
- **`meetings transcribe` picks calls with `meetings list`'s query.** Without one, `duration_ms>=5000`: the owner's
  threshold, since shorter calls are mostly no answer. It runs locally, is cooperative and resumable, and a call that
  fails is listed while the rest go on. Beeline's downloads fail with a passing 500 (6 of 20 downloads in the live check
  of 2026-10-31, each fine on the next try), so every read is retried.
- **A failed call says what to do.** Each entry of `failed` carries the engine and `fix`, the exact command; the
  wording is cli-core's fixed text, never a provider's message. A refused key, no credit, an unknown model or a service
  out of reach refuses every call, so the run stops there and answers what it did, `stopped: true`.
- **Grading:** one question per criterion, `pass / fail / n/a`, an evidence quote checked against the transcript, the
  score computed in code.

## The API

Beeline documents its API only inside the cabinet, behind the sign-in: Услуги → Интеграции → Интеграция по API →
the documentation, section «Операции с записями разговоров». It has no public address to link. What
`src/beeline-api.ts` relies on from that page: `GET /records` lists at most 100 records per call, in order after
the `id` given, narrowed by `userId`, `dateFrom` and `dateTo`; `GET /v2/records/{recordId}/download` returns the
file; the token goes in the `X-MPBX-API-AUTH-TOKEN` header. A wrong token is answered with 403, not 401 (live check, 2026-10-31).

## Every request inside cli-core's run

`session start`, `session status --check` and `meetings transcribe` ask Beeline inside `baseContext(...).run()`, and
`meetings sync` inside cli-core's own run: `addMeetingCommands` takes `inRun`, which beeline sets to cli-core's
`inCommandRun` (cli-core 0.598.0). `beelineApi` times each request with `providerRequest`, so each run carries its own
`run_id` and the request count (WC-LIFE-15), and `run()` bounds every command by its deadline.
`src/calls.test.ts` checks both for `session status --check` and `meetings sync`.

## A call's client and the CRM contact with its number

Owner, 2026-11-13 (NEED-2600 A). The client participant carries its number as `phone`, and its identity is
`phone:<E.164>`. Beeline gives the client's 10-digit national number (`9XXXXXXXXX`, counted in the owner's store on
2026-11-13), so `clientPhone` in `src/call-source.ts` reads it in Russia's plan: `e164Of` leaves a national number's
country to the source, and Beeline is a Russian PBX. A number that plan does not read (an extension, a foreign number)
gets no phone, and its identity is `number:<raw>`, the key cli-core's call reader expects for a number that is no phone
number (owner, 2026-11-16, NEED-2620 A). Up to 0.2.0 it was `phone:<raw>`; `meetings sync` moves those ids too.
A call from a hidden number has no client at all, by the same `isDialable` check as asterisk-cli: a value with fewer
than three digits, or with anything besides digits, spaces, `()-.` and a leading `+`, is no one. So `anonymous` or
an empty string never becomes one `number:` client shared by every such call, and the title says `скрытый номер`.
A one- or two-digit extension is no one by the same rule, but its title shows the extension: it is not hidden. What
Beeline sends for a hidden number is not checked: its API page is behind the cabinet sign-in (2026-12-09). Calls an
earlier build merged stay merged.

A store written by an unpublished build before this fix has `phone:<national>` ids, and a build of one day
`phone:+<national>` ones (the owner's: 1626 old ids on 2026-11-13). Each `meetings sync` first moves them to the id
`clientPhone` gives, through cli-core's `rekeyIdentities` (0.674.0), which merges one into the identity already there;
beeline writes no SQL of its own. A second run finds nothing to move. A fresh install is not affected. cli-core links the callers a sync saved
to the CRM contact that holds the same number: at once for a mobile only the two of them hold, as a proposal for a
landline, which everyone in an office shares. It joins only when the identity is exactly `phone:<E.164>`, so the `+`
must be there. The manager is keyed by Beeline's `abonent` and gets no phone: an extension is the company's, not a
person's. `src/calls.test.ts` checks both cases against a Bitrix24 contact.

## A transcribed call's recording stays on this computer

Owner, 2026-11-16 ("1 A, но можно отменить в настройках"). `meetings transcribe` keeps each recording it
transcribed in beeline's state folder (cli-base's `resolvePaths`, `recordings/<profile>/<call id>.mp3`, the folder
`0700`, the file `0600`) and saves it as the call's `recording` attachment with its `local_path`, which `meetings
show` prints (cli-core 0.668.0). WireCat Desktop plays a call only from that path, as it does pbx's. The profile
setting `keep_recordings` (default `true`) turns it off; then a recording is dropped once transcribed, as before.

## Open questions for the owner

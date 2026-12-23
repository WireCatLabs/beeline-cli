import { CliError } from "@wirecat/cli-base"
import { annotate, metaOf } from "@wirecat/cli-base/commands"
import {
  addMeetingCommands,
  addMeetingSearchCommand,
  baseContext,
  environmentOf,
  fileOptionOf,
  hasSharedContract,
  inCommandRun,
  isBody,
  itemOf,
  listOf,
  type MeetingCommandDeps,
  type MeetingSource,
  type MeetingStore,
  type MessageStore,
  NO_EFFECTS,
  openProfileStore,
  outputFor,
  overrideSharedContract,
  ProfileTokenStore,
  pagingOf,
  parseMeetingReference,
  type RunOptions,
  refuseOffline,
  renderAnswer,
  runBudgetOf,
  snakeKeys,
  writeNewFile,
  writesNewFileOnlyWith,
} from "@wirecat/cli-core"
import { Command, type Command as CommandType, InvalidArgumentError } from "commander"
import type { BeelineApi } from "../beeline.js"
import { configuration } from "../config.js"
import { IDENTITY } from "../identity.js"
import { downloadCommand } from "./download.js"
import { transcribeCommand } from "./transcribe.js"

interface Opened {
  store: MessageStore
  accountId: number
  profile: string
  env: NodeJS.ProcessEnv
  api: () => BeelineApi
  source: () => MeetingSource
  close: () => Promise<void>
}

const leaves = (command: Command): Command[] => (command.commands.length ? command.commands.flatMap(leaves) : [command])
const pathOf = (command: Command): string[] =>
  command.parent?.parent ? [...pathOf(command.parent), command.name()] : [command.name()]
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
/** The commands that save calls in bulk; each builds the search indexes to the end before the store closes. */
const INDEXED_AFTER = new Set(["meetings sync", "meetings transcribe"])
const LIST_KEYS = new Set(["items", "page", "limit", "hasMore", "meta"])
const ITEM_KEYS = new Set(["item", "missing", "meta"])

const EXAMPLES: Record<string, string> = {
  "meetings list": "--limit 50",
  "meetings show": "1",
  "meetings transcript": "1",
  "meetings export": "1 --format markdown",
  "meetings people": '"Test Manager"',
  "meetings sync": "--since-time 2026-08-01T00:00:00Z",
  "meetings repair": "",
  "events list": "",
  "search meetings": '"доставка"',
}

const withExample = (leaf: Command) => {
  const path = pathOf(leaf).join(" ")
  const args = EXAMPLES[path]
  if (args === undefined) return
  const change = (one: Command) => {
    annotate(one, { examples: [[IDENTITY.command, "work", path, args, "--json"].filter(Boolean).join(" ")] })
  }
  if (hasSharedContract(leaf))
    overrideSharedContract(leaf, "beeline's examples name its profile and a call id.", change)
  else change(leaf)
}

/** The id `meetings list` shows, or its `ref`: `375` and `meeting:1/375` name the same call. */
const meetingId = (text: string): number => {
  if (/^[1-9]\d*$/.test(text) && Number.isSafeInteger(Number(text))) return Number(text)
  try {
    return parseMeetingReference(text).meetingId
  } catch {
    throw new InvalidArgumentError("expected a call id or the ref meetings list prints, such as 375 or meeting:1/375")
  }
}

// cli-core's own `meetings show` reads the id, the ref and the service's id (0.660.0).
const TAKES_A_MEETING = ["meetings transcript", "meetings export"]
const UNUSED = new Set(["summary", "import"])

const acceptRef = (leaf: CommandType) => {
  const [argument] = leaf.registeredArguments
  if (!argument || !TAKES_A_MEETING.includes(pathOf(leaf).join(" "))) return
  overrideSharedContract(leaf, "beeline takes the ref meetings list prints as well as the plain id.", () => {
    argument.description = "stored call id, or the ref meetings list prints (meeting:1/375)"
    argument.argParser(meetingId)
  })
}

/** A call with no current transcript, said plainly with the step that makes one; cli-core prints an empty list. */
const noTranscript = async (store: MeetingStore, id: number, profile: string): Promise<CliError | undefined> => {
  const details = await store.meeting(id)
  if (!details) return undefined
  if (details.transcripts.some((one) => one.transcript.supersededAt === null && one.transcript.deletedAt === null))
    return undefined
  const short = (details.meeting.durationMs ?? 0) < 5_000
  return new CliError(
    "not_found",
    short
      ? `call ${id} is shorter than five seconds, so meetings transcribe skips it; run \`${IDENTITY.command} ${profile} ` +
          `meetings transcribe id:${id}\` to transcribe it anyway`
      : `call ${id} has no transcript yet; run \`${IDENTITY.command} ${profile} meetings transcribe id:${id}\``,
    { reason: short ? "transcript.too-short" : "transcript.missing", meeting: id },
  )
}

const goOn = (command: string, step: string, why: string, safe: boolean, args: Record<string, unknown> = {}) => ({
  meta: { complete: false },
  next: [{ kind: "command" as const, step, command, args, why, safe_to_auto_execute: safe }],
})

/** cli-core's reads answer `{ items, page, limit, hasMore, meta? }` or one value; beeline prints both in its envelope. */
const bodyOf = (command: Command, value: unknown) => {
  // cli-core 0.498 writes `meetings list` as a finished list, its `page` an object with the next step.
  if (isRecord(value) && Array.isArray(value.items) && isRecord(value.page) && isBody(value)) return value
  if (isRecord(value) && Array.isArray(value.items) && Object.keys(value).every((key) => LIST_KEYS.has(key))) {
    const { next, ...list } = listOf(pathOf(command).join(" "), {
      items: value.items.map(snakeKeys),
      limit: Math.max(1, typeof value.limit === "number" ? value.limit : value.items.length),
      has_more: value.hasMore === true,
      // snakeKeys is typed `unknown`; the keys are cli-core's own meta, only renamed.
      ...(isRecord(value.meta) ? { meta: snakeKeys(value.meta) as Parameters<typeof listOf>[1]["meta"] } : {}),
    })
    const kept = next?.filter((one) => one.step !== "page.next") ?? []
    return { ...list, ...(kept.length > 0 ? { next: kept } : {}) }
  }
  if (pathOf(command).join(" ") === "meetings sync" && isRecord(value) && (value.stopped || value.failed)) {
    const { meta, next } = value.stopped
      ? goOn("meetings sync", "sync.continue", `${value.remaining} calls were not reached before the run stopped`, true)
      : { meta: { complete: false }, next: [] }
    // The next sync asks for what failed again: the calls are named in the item's warnings.
    const issues = value.failed ? [{ code: "provider_error" as const, source: "beeline" }] : undefined
    return itemOf(snakeKeys(value), { next, meta: { ...meta, ...(issues ? { issues } : {}) } })
  }
  // cli-core's `meetings show` answers `{ item, missing?, meta? }` already; wrapped again it printed `item.item`.
  if (isRecord(value) && isRecord(value.item) && Object.keys(value).every((key) => ITEM_KEYS.has(key)))
    return itemOf(snakeKeys(value.item), {
      ...(Array.isArray(value.missing) ? { missing: value.missing } : {}),
      ...(isRecord(value.meta) ? { meta: value.meta } : {}),
    })
  return itemOf(snakeKeys(value))
}

/** The shared `meetings` commands over Beeline's call records: one call is one meeting, for this profile only. */
export const meetingsMount = () => {
  const commands = new Set<Command>()
  let action: Command | undefined
  let opened: Opened | undefined
  const answers: (() => void)[] = []
  const need = (): Opened => {
    if (!opened) throw new CliError("configuration_error", "the call store is not open for this command")
    return opened
  }
  const deps: MeetingCommandDeps = {
    get store(): MeetingStore {
      return need().store.meetings
    },
    get accountId() {
      return need().accountId
    },
    get source() {
      return need().source()
    },
    inRun: inCommandRun,
    newFileOutput: writesNewFileOnlyWith,
    writeFile: writeNewFile,
    budgetOf: runBudgetOf,
    pagingOf,
    write: (value) => {
      const at = action
      if (!at) throw new CliError("configuration_error", "no command is running")
      const body = bodyOf(at, value)
      answers.push(() => renderAnswer(at, outputFor(at), body))
    },
  }
  return {
    commands: (): Command[] => {
      const holder = new Command(IDENTITY.command)
      addMeetingCommands(holder, deps)
      const meetings = holder.commands.find((group) => group.name() === "meetings")
      if (meetings)
        overrideSharedContract(meetings, "Beeline gives no summaries and no transcript files to import.", (group) => {
          // commander types the list read-only; removing a subcommand has no other API.
          const mounted = group.commands as Command[]
          for (const one of mounted.filter((leaf) => UNUSED.has(leaf.name()))) mounted.splice(mounted.indexOf(one), 1)
        })
      addMeetingSearchCommand(holder, {
        search: async (query, request) => {
          const { searchMeetingHits } = await import("@wirecat/cli-core")
          const { store, accountId } = need()
          return searchMeetingHits(store, query, { ...request, accountId })
        },
        signal: () => (action ? environmentOf(action).signal : undefined),
        pagingOf,
        output: (body) => {
          const at = action
          if (!at) throw new CliError("configuration_error", "no command is running")
          answers.push(() => renderAnswer(at, outputFor(at), bodyOf(at, body)))
        },
      })
      meetings?.addCommand(
        transcribeCommand({
          store: () => need().store.meetings,
          accountId: () => need().accountId,
          api: () => need().api(),
          env: () => need().env,
          signal: () => (action ? environmentOf(action).signal : undefined),
          progress: (line) => (action ? environmentOf(action).streams?.diagnostic(line) : undefined),
          write: (report, command, resume) => {
            const next = resume
              ? goOn("meetings transcribe", "transcribe.continue", resume.why, false, resume.args)
              : {}
            answers.push(() => renderAnswer(command, outputFor(command), itemOf(report, next)))
          },
        }),
      )
      meetings?.addCommand(
        downloadCommand({
          store: () => need().store.meetings,
          accountId: () => need().accountId,
          api: () => need().api(),
          meetingId,
          write: (saved, command) => answers.push(() => renderAnswer(command, outputFor(command), itemOf(saved))),
        }),
      )
      for (const group of holder.commands) {
        if (group.commands.length && !hasSharedContract(group)) annotate(group, { effects: NO_EFFECTS })
        for (const leaf of leaves(group)) {
          acceptRef(leaf)
          if (["meetings transcript", "meetings export"].includes(pathOf(leaf).join(" ")))
            leaf.hook("preAction", async (one) => {
              if (pathOf(one).join(" ") === "meetings export" && one.opts().format !== "vtt") return
              const missing = await noTranscript(need().store.meetings, one.processedArgs[0] as number, need().profile)
              if (missing) throw missing
            })
          withExample(leaf)
          commands.add(leaf)
        }
      }
      return [...holder.commands]
    },
    configure: (program: Command) => {
      program.hook("preAction", (_root, chosen) => {
        action = chosen
      })
      // WC-LIFE-4: a close that fails can change the answer, so the store closes before anything is printed.
      program.hook("postAction", async () => {
        // A store's close indexes for 1 s only, and a search never indexes: what a big sync saved would wait.
        if (opened && action && INDEXED_AFTER.has(pathOf(action).join(" "))) {
          const signal = environmentOf(action).signal
          await opened.store.searchIndex.upkeep({ until: () => signal?.aborted === true }).catch(() => {
            // The calls are saved; what is not indexed now is indexed by a later command.
          })
        }
        await opened?.close()
        for (const answer of answers.splice(0)) answer()
      })
    },
    prepare: async (_program: Command, _environment: RunOptions) => {
      const at = action
      if (!at || !commands.has(at)) return
      const run = environmentOf(at)
      const { settings, env, keyring } = baseContext(at, configuration.resolveSettings)
      const { profile } = settings
      const [{ openBeelineStore, PROVIDER, rekeyOldClients }, { beelineFor }, { callSource }] = await Promise.all([
        import("../store.js"),
        import("../beeline.js"),
        import("../call-source.js"),
      ])
      // A command whose only write is a file (`meetings export --output`) leaves the store as it was.
      const reads = metaOf(at).effects?.local === "read" || fileOptionOf(at) !== undefined
      // A read saves no account: a mistyped profile leaves no trace in the store.
      const { store, accountId } = await openProfileStore({
        app: IDENTITY,
        env,
        profile,
        readOnly: reads,
        provider: PROVIDER.name,
        open: openBeelineStore,
        name: profile,
        saves: !reads,
      })
      let closed: Promise<void> | undefined
      const close = () => (closed ??= store.close())
      // Still tracked: a command that fails never reaches postAction.
      run.trackCloseable?.({ close })
      if (pathOf(at).join(" ") === "meetings sync" && at.optsWithGlobals().dryRun !== true) {
        const moved = await rekeyOldClients(store)
        if (moved.renamed + moved.merged + moved.refused > 0)
          run.streams?.diagnostic(
            `moved old caller ids to their current ids: ${moved.renamed} renamed, ${moved.merged} merged` +
              (moved.refused ? `, ${moved.refused} left as they were (they could not merge)` : ""),
          )
      }
      let api: BeelineApi | undefined
      let source: MeetingSource | undefined
      const signedIn = () => {
        if (api) return api
        refuseOffline(at, "Beeline")
        const tokens = new ProfileTokenStore({ app: IDENTITY, env, ...(keyring ? { keyring } : {}) })
        api = beelineFor(at, tokens.need(profile), profile)
        return api
      }
      opened = {
        store,
        accountId,
        profile,
        env,
        close,
        api: signedIn,
        source: () => (source ??= callSource(signedIn)),
      }
    },
  }
}

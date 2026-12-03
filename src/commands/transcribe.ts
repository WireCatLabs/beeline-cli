import { CliError } from "@wirecat/cli-base"
import { annotate } from "@wirecat/cli-base/commands"
import { defineQuery, fieldsHelp, parseLucene, validateQuery } from "@wirecat/cli-base/query"
import {
  answerEntity,
  type BaseEnvironment,
  baseContext,
  environmentOf,
  FETCH,
  fromFile,
  MEETING_QUERY,
  type MeetingStore,
  type MeetingTranscriptReceiptStore,
  queryWordsAfterOptions,
  type refreshMeetingIndex,
  refuseOffline,
  type TranscriptionSpeech,
} from "@wirecat/cli-core"
import { Command } from "commander"
import * as v from "valibot"
import type { BeelineApi } from "../beeline.js"
import { configuration } from "../config.js"
import { IDENTITY } from "../identity.js"
import { KEEP_RECORDINGS, recordingsFolder } from "../recordings.js"
import type { TranscribeReport } from "../transcribe-calls.js"
import { DEFAULT_SPEECH_MODEL } from "./models.js"

export type Speech = Partial<TranscriptionSpeech> & Pick<typeof import("@wirecat/cli-core"), "decodeChannels">

/** A test hands in its own speech engine here; the real one needs a model hundreds of MB large. */
export interface SpeechEnvironment extends BaseEnvironment {
  speech?: Speech
}

export interface TranscribeDeps {
  store: () => MeetingStore & MeetingTranscriptReceiptStore & Parameters<typeof refreshMeetingIndex>[0]
  accountId: () => number
  api: () => BeelineApi
  env: () => NodeJS.ProcessEnv
  signal: () => AbortSignal | undefined
  progress: (line: string) => void
  write: (report: TranscribeReport, command: Command) => void
}

const count = (name: string) => (text: string) => {
  const value = Number(text)
  if (!Number.isSafeInteger(value) || value < 0) throw new CliError("validation_error", `${name} takes a whole number`)
  return value
}

/** Without a query: every call of at least five seconds, the owner's choice; shorter ones are mostly no answer. */
export const DEFAULT_QUERY = "duration_ms>=5000"

const GUIDE = "https://github.com/WireCatLabs/cli-core/blob/main/docs/search/query-language.md"

export const callQuery = (text: string) => {
  const context = { command: "meetings transcribe", guide: GUIDE }
  const query = parseLucene(text, { defaultField: "none", ...context })
  validateQuery(query, MEETING_QUERY, context)
  return query
}

const REPORT = v.strictObject({
  transcribed: v.number(),
  audio_ms: v.number(),
  failed: v.array(
    v.strictObject({
      meeting: v.number(),
      ref: v.string(),
      reason: v.string(),
      message: v.string(),
      engine: v.string(),
      fix: v.nullable(v.string()),
    }),
  ),
  remaining: v.number(),
  stopped: v.boolean(),
})

export const transcribeCommand = (deps: TranscribeDeps): Command => {
  const command = queryWordsAfterOptions(
    answerEntity(
      annotate(new Command("transcribe"), {
        effects: FETCH,
        cooperative: true,
        partial: true,
        query: defineQuery(MEETING_QUERY),
        examples: [
          `${IDENTITY.command} work meetings transcribe --max-meetings 20 --json`,
          `${IDENTITY.command} work meetings transcribe "duration_ms>=60000" --json`,
          `${IDENTITY.command} work meetings transcribe id:4494 --replace --json`,
        ],
      }),
      "call_transcription_report",
      REPORT,
    ),
  )
    .summary("turn call recordings into manager and client dialogues")
    .description(
      "download each call's recording and recognize the manager and the client with a local speech model; a " +
        "transcribe_engine openai (the profile's, or wcat models speech for every tool) sends the speech to that " +
        "service instead, and the run says so first",
    )
    .argument("[query...]", `field:value terms that pick the calls (default ${DEFAULT_QUERY}) — the fields are below`)
    .addHelpText(
      "after",
      `\nChannel 0 of a recording is the manager, channel 1 the client. The calls the query names that have no ` +
        `transcript yet, newest first, at most --max-meetings of them; without a query, ${DEFAULT_QUERY}. A call ` +
        `that fails is listed with what to do, and the rest go on; a refused key, no credit left or a service out of ` +
        `reach stops the run.\n\n${fieldsHelp(MEETING_QUERY, GUIDE)}`,
    )
    .option("--replace", "transcribe calls that already have a transcript too, replacing it")
    .option("--max-meetings <n>", "at most this many calls transcribed, newest first", count("--max-meetings"), 20)
    .option("--model <model>", "local speech model, when the profile transcribes locally", DEFAULT_SPEECH_MODEL)
  return command.action(async function (
    this: Command,
    words: string[],
    { replace, maxMeetings: limit, model }: { replace?: boolean; maxMeetings: number; model: string },
  ) {
    const context = baseContext(this, configuration.resolveSettings)
    refuseOffline(this, "Beeline")
    const query = callQuery(words.join(" ").trim() || DEFAULT_QUERY)
    const env = deps.env()
    const given = environmentOf<SpeechEnvironment>(this).speech
    const core = await import("@wirecat/cli-core")
    const speech = given ?? core
    const signal = deps.signal()
    const engine = await core.transcriptionEngine({
      app: IDENTITY,
      profile: context.settings.profile,
      env,
      keyring: context.keyring,
      configured: context.settings.configured,
      model,
      notify: deps.progress,
      signal,
      speech: given,
    })
    const { transcribeCalls } = await import("../transcribe-calls.js")
    const keep = fromFile<boolean>(context.settings, KEEP_RECORDINGS, true).value !== false
    // Unbounded: run() already stops this cooperative command at its deadline by its signal, and it answers with what
    // it finished; the run's own deadline would throw that answer away instead.
    const report = await context.run(
      () =>
        transcribeCalls(
          {
            store: deps.store(),
            accountId: deps.accountId(),
            api: deps.api(),
            decode: async (bytes) => {
              const { channels, mixed } = await speech.decodeChannels(bytes)
              if (mixed || channels.length !== 2)
                throw new CliError("invalid_response", "the recording is not two separate channels", {
                  reason: "recording.not-stereo",
                })
              return channels
            },
            recognize: (pcm) => engine.recognize(pcm),
            recognition: engine.recognition,
            engine,
            ...(keep ? { keepIn: recordingsFolder(env, context.settings.profile) } : {}),
          },
          {
            query,
            limit,
            ...(replace ? { replace } : {}),
            progress: deps.progress,
            ...(signal ? { signal } : {}),
          },
        ),
      { unbounded: true },
    )
    // What search meetings would do first: without it, search all and memo miss the new transcripts until then.
    if (report.transcribed > 0) {
      const { refreshMeetingIndex } = await import("@wirecat/cli-core")
      await refreshMeetingIndex(deps.store(), deps.accountId())
    }
    deps.write(report, this)
  })
}

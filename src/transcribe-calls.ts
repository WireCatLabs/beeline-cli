import { isCliError } from "@wirecat/cli-base"
import type { QueryAst } from "@wirecat/cli-base/query"
import { BASE_REASONS, CRASH_REASON } from "@wirecat/cli-base/standards"
import {
  CORE_REASONS,
  formatMeetingReference,
  type MeetingStore,
  type MeetingTranscriptReceiptStore,
  type Pcm,
  type RunBudget,
  type TranscriptionEngine,
  type TranscriptionRun,
  transcribeMeeting,
} from "@wirecat/cli-core"
import type { BeelineApi } from "./beeline-api.js"
import { callTranscriptionSource, type Recognition, type Recognize } from "./call-transcription.js"
import { REASONS } from "./reasons.js"
import { keepRecording } from "./recordings.js"

export interface TranscribeOptions {
  /** Which stored calls, in `meetings list`'s query language. */
  query: QueryAst
  limit: number
  /** Calls that already have a transcript are transcribed again too. */
  replace?: boolean
  now?: () => number
  progress?: (line: string) => void
  /** Checked before each call: once it aborts, the run stops after the call it is on and keeps what it did. */
  signal?: AbortSignal
  /** Asked before each call: it says no once the next call would not end before the run's deadline. */
  budget?: Pick<RunBudget, "take">
}

/** The report, and which calls it finished and left: the shared report shape has no room for them. */
export interface TranscribeRun {
  report: TranscribeReport
  transcribed: number[]
  /** The calls not reached before the run stopped, newest first; empty unless `report.stopped`. */
  left: number[]
}

export interface TranscribeReport {
  transcribed: number
  audio_ms: number
  failed: FailedCall[]
  remaining: number
  /**
   * True when the run stopped early: on its signal, or on a cause that refuses every call (a refused key, no credit,
   * the service out of reach), listed last in `failed`.
   */
  stopped: boolean
}

export interface FailedCall {
  meeting: number
  ref: string
  reason: string
  message: string
  /** Who heard the audio: `the local model gigaam-v3`, `api.openai.com (gpt-transcribe)`. */
  engine: string
  /** The exact command that fixes the cause or runs the call again, when there is one. */
  fix: string | null
}

export interface TranscribePorts {
  store: MeetingStore & MeetingTranscriptReceiptStore
  accountId: number
  api: Pick<BeelineApi, "recording">
  decode: (bytes: Uint8Array) => Promise<Pcm[]>
  recognize: Recognize
  recognition: Recognition
  engine: Pick<TranscriptionEngine, "label" | "failure">
  /** This run's hold on the profile, which remembers what failed and puts it last in the queue. */
  run: Pick<TranscriptionRun, "queue" | "failed" | "transcribed">
  /** The folder a transcribed call's recording is kept in; without it the recording is dropped. */
  keepIn?: string
}

/** cli-core's decoder reads at most an hour of audio (`LONGEST_AUDIO_SECONDS`). */
export const LONGEST_CALL_MS = 60 * 60 * 1000

const REGISTERED = [...REASONS, ...CORE_REASONS, ...BASE_REASONS]
const FALLBACK = "the call could not be transcribed"

/**
 * The registered reason and its fixed wording, never the error's own text: an error from a library or a provider may
 * quote a path, a number or what someone said. cli-base lists each code's default reason first.
 */
const failure = (error: unknown): { reason: string; message: string } => {
  if (!isCliError(error)) return { reason: CRASH_REASON, message: FALLBACK }
  const named = typeof error.details.reason === "string" ? error.details.reason : undefined
  const found = named
    ? REGISTERED.find((one) => one.reason === named)
    : BASE_REASONS.find((one) => one.code === error.code)
  const reason = named ?? found?.reason ?? CRASH_REASON
  return { reason, message: found && !found.message.includes("{") ? found.message : FALLBACK }
}

/** Calls the query names that have no transcript yet, newest first, those that failed before last; a failure is reported. */
export const transcribeCalls = async (ports: TranscribePorts, options: TranscribeOptions): Promise<TranscribeRun> => {
  const { store, accountId } = ports
  const calls = (await store.meetings({ accountId, query: options.query })).sort(
    (a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0),
  )
  const waiting: typeof calls = []
  let pending = waiting
  const report: TranscribeReport = { transcribed: 0, audio_ms: 0, failed: [], remaining: 0, stopped: false }
  const run: TranscribeRun = { report, transcribed: [], left: [] }
  const stopAt = (index: number, stopped = true, end = pending.length) => {
    report.remaining = end - index
    report.stopped = stopped
    if (stopped) run.left = pending.slice(index, end).map(({ id }) => id)
  }
  const refOf = (meeting: number) => formatMeetingReference({ type: "meeting", accountId, meetingId: meeting })
  const failed = (meeting: number, reason: string, message: string, fix: string | null = null): FailedCall => ({
    meeting,
    ref: refOf(meeting),
    reason,
    message,
    engine: ports.engine.label,
    fix,
  })
  for (const call of calls) {
    const details = await store.meeting(call.id)
    if (!details || !(options.replace || details.transcripts.length === 0)) continue
    // The decoder refuses audio over an hour, so downloading one would fail on every run.
    if ((call.durationMs ?? 0) > LONGEST_CALL_MS)
      report.failed.push(failed(call.id, "recording.too-long", "the call is longer than 60 minutes"))
    else waiting.push(call)
  }
  pending = ports.run.queue(waiting)
  for (const [index, call] of pending.entries()) {
    const spent = index >= options.limit
    // The deadline cuts a call it catches halfway and the whole answer with it, so a call that would not end in time
    // is not started.
    if (spent || options.signal?.aborted || options.budget?.take()) {
      stopAt(index, !spent)
      break
    }
    try {
      const bytes = await ports.api.recording(call.externalId)
      const channels = await ports.decode(bytes)
      const source = callTranscriptionSource(bytes, channels, ports.recognize, ports.recognition)
      const now = (options.now ?? Date.now)()
      // Kept first: a call with a transcript is not taken again, so a file that failed after it would never be kept.
      const details = ports.keepIn ? await store.meeting(call.id) : null
      if (ports.keepIn && details) await keepRecording(store, details, bytes, ports.keepIn, now)
      await transcribeMeeting(source, store, { accountId, externalId: call.externalId, now }, { apply: true })
      ports.run.transcribed(call.externalId)
      report.transcribed++
      run.transcribed.push(call.id)
      report.audio_ms += call.durationMs ?? 0
      options.progress?.(`${index + 1}/${Math.min(pending.length, options.limit)} meeting ${call.id} transcribed`)
    } catch (error) {
      // The run's deadline stops a download or a recognition halfway, whatever error that throws; the calls finished
      // so far are the answer, not a failure.
      if (options.signal?.aborted) {
        stopAt(index)
        break
      }
      if (isCliError(error) && error.code === "cancelled") throw error
      const known = ports.engine.failure(error, `meetings transcribe id:${call.id}`)
      const { reason, message } = known ?? failure(error)
      report.failed.push(failed(call.id, reason, message, known?.fix ?? null))
      options.progress?.(`${index + 1}/${Math.min(pending.length, options.limit)} meeting ${call.id} failed: ${reason}`)
      // The same cause would refuse every call after it, each after its own retries.
      if (!known?.stopsRun) ports.run.failed(call.externalId)
      else {
        stopAt(index + 1, true, Math.min(pending.length, options.limit))
        options.progress?.(`stopped: ${message}`)
        break
      }
    }
  }
  return run
}

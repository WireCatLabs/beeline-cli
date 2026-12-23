import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { CliError, memoryKeyring } from "@wirecat/cli-base"
import type { Pcm } from "@wirecat/cli-core"
import { afterEach, beforeEach, expect, it } from "vitest"
import type { Speech } from "./commands/transcribe.js"
import { run } from "./program.js"
import { recordingsFolder } from "./recordings.js"
import { strictBeeline } from "./testing/fake-beeline.js"
import { record } from "./testing/records.js"

const beeline = async (url: string | URL | Request) =>
  new URL(String(url)).pathname.endsWith("/download")
    ? new Response(new Uint8Array([7]))
    : Response.json([record(1, { duration: 3_000 }), record(2, { duration: 10_000 }), record(3, { duration: 10_000 })])

const ran = async (argv: string[], options: Record<string, unknown> = {}) => {
  const out: string[] = []
  const err: string[] = []
  const code = await run(argv, {
    streams: { data: (text) => out.push(text), diagnostic: (text) => err.push(text) },
    tty: false,
    fetch: strictBeeline(beeline),
    ...options,
  })
  return { code, out: out.join("\n"), err: err.join("\n") }
}

const channel = (tag: number): Pcm => ({ samples: new Float32Array(8000 * 10).fill(tag), rate: 8000 })

const speech = (overrides: Partial<Speech> = {}): Speech => ({
  findModel: ((id: string) => (id === "gigaam-v3" ? { id } : undefined)) as Speech["findModel"],
  isInstalled: () => true,
  modelsDirectory: () => "/models",
  localSpeechRecognitionModel: ((model: string) => ({ engine: "sherpa-onnx", model, version: "1" })) as never,
  decodeChannels: async () => ({ channels: [channel(1), channel(2)], mixed: false }),
  recognizeLocalPieces: async (_model: string, pcm: Pcm) =>
    pcm.samples[0] === 1 ? [{ start: 0, end: 2, text: "Здравствуйте" }] : [{ start: 2.5, end: 4, text: "Слушаю" }],
  ...overrides,
})

beforeEach(async () => {
  process.env.WCBEELINE_TOKEN = "test-token"
  expect((await ran(["work", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z"])).code).toBe(0)
})

afterEach(() => {
  delete process.env.WCBEELINE_TOKEN
})

it("transcribes the newest calls of five seconds or more, at most --max-meetings, and says how many remain", async () => {
  const done = await ran(["work", "meetings", "transcribe", "--max-meetings", "1", "--json"], { speech: speech() })
  expect(done.code, done.err).toBe(0)
  expect(JSON.parse(done.out).item).toMatchObject({ transcribed: 1, audio_ms: 10_000, remaining: 1, failed: [] })

  const listed = JSON.parse((await ran(["work", "meetings", "list", "--json"])).out).items
  const newest: { id: string } = listed.find((meeting: { id: string }) => meeting.id)
  const transcript = JSON.parse((await ran(["work", "meetings", "transcript", newest.id, "--json"])).out).items[0]
  expect(transcript.lines.map(({ speaker }: { speaker: string }) => speaker)).toEqual(["Менеджер", "Клиент"])
})

it("words a failed call by its registered reason, never with the error's own text", async () => {
  const broken = speech({
    decodeChannels: async () => {
      throw new Error("ENOENT: /home/someone/.cache/canary-7f3a.mp3")
    },
  })
  const crashed = await ran(["work", "meetings", "transcribe", "--max-meetings", "1", "--json"], { speech: broken })
  expect(crashed.code, crashed.err).toBe(0)
  expect(JSON.parse(crashed.out).item.failed).toEqual([
    expect.objectContaining({ reason: "command.crashed", message: "the call could not be transcribed" }),
  ])
  expect(crashed.out).not.toContain("canary-7f3a")
})

it("words a failed call with no reason of its own by its code's registered reason", async () => {
  const refused = speech({
    decodeChannels: async () => {
      throw new CliError("provider_error", "Beeline answered 500 about canary-7f3a")
    },
  })
  const failed = await ran(["work", "meetings", "transcribe", "--max-meetings", "1", "--json"], { speech: refused })
  expect(JSON.parse(failed.out).item.failed).toEqual([expect.objectContaining({ reason: "provider.refused" })])
  expect(failed.out).not.toContain("canary-7f3a")
})

it("transcribes the calls a query names, again with --replace, and lists one that is not two channels", async () => {
  const listed: { id: string }[] = JSON.parse((await ran(["work", "meetings", "list", "--json"])).out).items
  const id = listed[0]?.id
  expect((await ran(["work", "meetings", "transcribe", `id:${id}`, "--json"], { speech: speech() })).code).toBe(0)

  const skipped = await ran(["work", "meetings", "transcribe", `id:${id}`, "--json"], { speech: speech() })
  expect(JSON.parse(skipped.out).item.transcribed).toBe(0)

  const mono = speech({ decodeChannels: async () => ({ channels: [channel(1)], mixed: true }) })
  const again = await ran(
    ["work", "meetings", "transcribe", `id:${id}`, "--replace", "--model", "gigaam-v3", "--json"],
    {
      speech: mono,
    },
  )
  expect(JSON.parse(again.out).item.failed).toEqual([
    {
      meeting: Number(id),
      ref: expect.stringMatching(/^meeting:\d+\/\d+$/),
      reason: "recording.not-stereo",
      message: "the recording is not two separate channels",
      engine: "the local model gigaam-v3",
      fix: null,
    },
  ])
})

it("says how to download a speech model that is not on this computer", async () => {
  const done = await ran(["work", "meetings", "transcribe", "--json"], { speech: speech({ isInstalled: () => false }) })

  expect(done.code).not.toBe(0)
  expect(done.err).toContain("beeline models download gigaam-v3")
})

it("refuses an unknown model and a field the query does not know", async () => {
  const model = await ran(["work", "meetings", "transcribe", "--model", "whisper", "--json"], { speech: speech() })
  expect(model.err).toContain("no speech model whisper")

  // cli-core 3.13.0 made `manager:` a call field (#3705), so a made-up field stands for an unknown one.
  const field = await ran(["work", "meetings", "transcribe", "colour:blue", "--json"], { speech: speech() })
  expect(field.code).not.toBe(0)
  expect(field.err).toContain("colour")
})

it("lists the speech models it can use", async () => {
  const models = await ran(["models", "list", "--json"])

  expect(models.code, models.err).toBe(0)
  expect(models.out).toContain("gigaam-v3")
})

it("transcribes inside its own recorded run, which counts the downloads", async () => {
  const done = await ran(["work", "meetings", "transcribe", "--max-meetings", "1", "--record", "--json"], {
    speech: speech(),
  })
  expect(done.code, done.err).toBe(0)
  const runId = JSON.parse(done.out).meta.run_id as string
  expect(runId).toContain("meetings-transcribe")
  const shown = JSON.parse((await ran(["runs", "show", runId, "--json"])).out).item
  expect(shown).toMatchObject({ command: "meetings transcribe", status: "success", requests: 1 })
})

it("a later sync that lists a transcribed call again keeps its transcript", async () => {
  expect((await ran(["work", "meetings", "transcribe", "--json"], { speech: speech() })).code).toBe(0)
  expect((await ran(["work", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z"])).code).toBe(0)

  const listed: { id: string }[] = JSON.parse((await ran(["work", "meetings", "list", "--json"])).out).items
  const read = await Promise.all(listed.map(({ id }) => ran(["work", "meetings", "transcript", id, "--json"])))
  expect(read.filter((one) => one.code === 0 && JSON.parse(one.out).items.length > 0)).toHaveLength(2)
})

it("says the speech model is missing as not_found, with its own reason", async () => {
  const missing = await ran(["work", "meetings", "transcribe", "--json"], {
    speech: speech({ isInstalled: () => false }),
  })
  expect(JSON.parse(missing.err).error).toMatchObject({ code: "not_found", reason: "model.not-downloaded" })
})

it("a deadline that stops the speech engine mid-call answers what it finished, not a failed call", async () => {
  const deadline = new AbortController()
  const recognizeLocalPieces = (async (_model: string, _pcm: Pcm, options?: { signal?: AbortSignal }) => {
    deadline.abort(new DOMException("the run's deadline passed", "TimeoutError"))
    if (options?.signal?.aborted) throw new CliError("timeout", "local speech recognition was interrupted")
    return []
  }) as Speech["recognizeLocalPieces"]
  const done = await ran(["work", "meetings", "transcribe", "--replace", "--json"], {
    speech: speech({ recognizeLocalPieces }),
    signal: deadline.signal,
  })
  expect(done.code, done.err).toBe(0)
  const answer = JSON.parse(done.out)
  expect(answer.item).toMatchObject({ transcribed: 0, failed: [], stopped: true, remaining: 2 })
  expect(answer.meta.complete).toBe(false)
  expect(answer.next[0]).toMatchObject({ command: "meetings transcribe" })
})

it("answers with the calls it finished when the time limit cuts a call, and names the rest to run", async () => {
  expect((await ran(["limit", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z"])).code).toBe(0)
  let heard = 0
  const recognizeLocalPieces = ((_model: string, _pcm: Pcm, { signal }: { signal?: AbortSignal } = {}) =>
    heard++ < 2
      ? Promise.resolve([{ start: 0, end: 2, text: "Здравствуйте" }])
      : new Promise<never>((_, reject) =>
          signal?.addEventListener("abort", () => reject(signal.reason)),
        )) as Speech["recognizeLocalPieces"]
  const argv = ["limit", "meetings", "transcribe", "duration_ms>=1000", "--replace", "--max-meetings", "5"]
  const done = await ran([...argv, "--timeout", "9s", "--json"], { speech: speech({ recognizeLocalPieces }) })
  expect(done.code, done.err).toBe(0)
  const answer = JSON.parse(done.out)
  expect(answer.item).toMatchObject({ transcribed: 1, stopped: true, remaining: 2 })
  expect(answer.meta.complete).toBe(false)
  const listed: { id: number; started_at: string }[] = JSON.parse(
    (await ran(["limit", "meetings", "list", "--json"])).out,
  ).items
  const [finished, ...left] = listed.sort((a, b) => b.started_at.localeCompare(a.started_at)).map(({ id }) => id)
  const transcript = await ran(["limit", "meetings", "transcript", String(finished), "--json"])
  expect(transcript.out).toContain("Здравствуйте")
  expect(answer.next[0]).toMatchObject({
    step: "transcribe.continue",
    line: `beeline limit meetings transcribe "${left.map((id) => `id:${id}`).join(" OR ")}" --replace --max-meetings 5 --timeout 9s`,
    why: expect.stringContaining(`meeting ${finished}`),
  })
  expect(done.err).toContain("stopped: the run stopped before its time limit")
}, 30_000)

it("search meetings finds a word in the transcripts and cites the call", async () => {
  expect((await ran(["work", "meetings", "transcribe", "--json"], { speech: speech() })).code).toBe(0)
  const found = await ran(["work", "search", "meetings", "слушаю", "--json"])
  expect(found.code, found.err).toBe(0)
  const hits: { excerpt: string; ref: string }[] = JSON.parse(found.out).items
  expect(hits.length).toBeGreaterThan(0)
  expect(hits[0]?.excerpt).toContain("Слушаю")
  expect(JSON.parse((await ran(["work", "search", "meetings", "доставка", "--json"])).out).items).toEqual([])
  const side = async (query: string) =>
    JSON.parse((await ran(["work", "search", "meetings", query, "--json"])).out).items.length
  expect(await side("from:Клиент слушаю")).toBeGreaterThan(0)
  expect(await side("from:Менеджер слушаю")).toBe(0)
})

it("every command that takes a call takes the ref meetings list prints as well as the id", async () => {
  expect((await ran(["work", "meetings", "transcribe", "--json"], { speech: speech() })).code).toBe(0)
  const [call] = JSON.parse((await ran(["work", "meetings", "list", "duration_ms>=5000", "--json"])).out).items as {
    id: string
    ref: string
  }[]
  expect(call?.ref).toMatch(/^meeting:\d+\/\d+$/)
  for (const command of ["show", "transcript", "export"]) {
    const byRef = await ran(["work", "meetings", command, String(call?.ref), "--json"])
    const byId = await ran(["work", "meetings", command, String(call?.id), "--json"])
    expect(byRef.code, `${command}: ${byRef.err}`).toBe(0)
    expect(JSON.parse(byRef.out)).toEqual({ ...JSON.parse(byId.out), meta: expect.anything() })
  }
  const wrong = await ran(["work", "meetings", "transcript", "call-7", "--json"])
  expect(JSON.parse(wrong.err).error.message).toContain("meeting:1/375")
  const unknown = await ran(["work", "meetings", "show", "call-7", "--json"])
  expect(JSON.parse(unknown.err).error).toMatchObject({ code: "not_found" })
})

it("indexes what it transcribed, so a search that may not write finds it", async () => {
  expect((await ran(["work", "meetings", "transcribe", "--replace", "--json"], { speech: speech() })).code).toBe(0)
  process.env.WCBEELINE_READ_ONLY = "1"
  const found = await ran(["work", "search", "meetings", "Здравствуйте", "--json"])
  delete process.env.WCBEELINE_READ_ONLY
  expect(found.code, found.err).toBe(0)
  expect(JSON.parse(found.out).items.length).toBeGreaterThan(0)
})

it("lists a call over an hour as failed without downloading it", async () => {
  const downloads: string[] = []
  const long = async (url: string | URL | Request) => {
    if (new URL(String(url)).pathname.endsWith("/download")) downloads.push(String(url))
    return new URL(String(url)).pathname.endsWith("/download")
      ? new Response(new Uint8Array([7]))
      : Response.json([record(70, { duration: 2 * 60 * 60 * 1000 })])
  }
  expect((await ran(["long", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z"], { fetch: long })).code).toBe(
    0,
  )
  const done = await ran(["long", "meetings", "transcribe", "--json"], { speech: speech(), fetch: long })
  expect(JSON.parse(done.out).item.failed).toEqual([expect.objectContaining({ reason: "recording.too-long" })])
  expect(downloads).toEqual([])
})

it("keeps a transcribed call's recording for the owner only and names it in meetings show; the setting drops it", async () => {
  const { existsSync, rmSync, statSync } = await import("node:fs")
  const listed: { id: string }[] = JSON.parse((await ran(["work", "meetings", "list", "--json"])).out).items
  const id = listed[0]?.id
  const transcribe = () =>
    ran(["work", "meetings", "transcribe", `id:${id}`, "--replace", "--json"], { speech: speech() })
  expect((await transcribe()).code).toBe(0)

  const shown = JSON.parse((await ran(["work", "meetings", "show", String(id), "--json"])).out).item
  const [recording] = shown.attachments as { kind: string; mime: string; local_path: string }[]
  expect(recording).toMatchObject({ kind: "recording", mime: "audio/mpeg" })
  const path = recording?.local_path ?? ""
  expect(path).toMatch(/recordings[\\/]work[\\/]\d+\.mp3$/)
  if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600)

  rmSync(path)
  expect((await ran(["work", "config", "set", "keep_recordings", "false", "--json"])).code).toBe(0)
  expect((await transcribe()).code).toBe(0)
  expect(existsSync(path)).toBe(false)
  expect((await ran(["work", "config", "unset", "keep_recordings", "--json"])).code).toBe(0)
})

it("a recording that cannot be kept fails the call before it is heard, and the next run takes it again", async () => {
  expect((await ran(["blocked", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z"])).code).toBe(0)
  const blocked = recordingsFolder(process.env, "blocked")
  mkdirSync(dirname(blocked), { recursive: true })
  writeFileSync(blocked, "a file where the folder goes")
  const argv = ["blocked", "meetings", "transcribe", "--max-meetings", "1", "--json"]
  const failed = JSON.parse((await ran(argv, { speech: speech() })).out).item
  expect(failed).toMatchObject({ transcribed: 0, failed: [{ reason: "command.crashed" }] })
  rmSync(blocked)
  const [call] = failed.failed as { meeting: number }[]
  const again = ["blocked", "meetings", "transcribe", `id:${call?.meeting}`, "--json"]
  const done = JSON.parse((await ran(again, { speech: speech() })).out).item
  expect(done).toMatchObject({ transcribed: 1, failed: [] })
  const shown = await ran(["blocked", "meetings", "show", String(call?.meeting), "--json"])
  expect(shown.out).toContain(blocked)
})

it("account remove --delete-data deletes the kept recordings, and names them first in a dry run", async () => {
  expect((await ran(["leaving", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z"])).code).toBe(0)
  expect((await ran(["leaving", "meetings", "transcribe", "--json"], { speech: speech() })).code).toBe(0)
  const folder = recordingsFolder(process.env, "leaving")
  expect(readdirSync(folder)).toHaveLength(2)
  const remove = (...args: string[]) =>
    ran(["leaving", "account", "remove", ...args, "--json"], { keyring: memoryKeyring() })
  const dry = await remove("--delete-data", "--dry-run")
  expect(dry.code, dry.err).toBe(0)
  expect(JSON.parse(dry.out).item.removed).toContainEqual({ kind: "file", target: folder })
  expect(readdirSync(folder)).toHaveLength(2)
  const kept = await remove("--keep-data", "--dry-run")
  expect(JSON.parse(kept.out).item.removed).not.toContainEqual({ kind: "file", target: folder })
  const removed = await remove("--delete-data", "--yes")
  expect(removed.code, removed.err).toBe(0)
  expect(existsSync(folder)).toBe(false)
})

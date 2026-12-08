import { mkdtempSync, writeFileSync } from "node:fs"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { CliError, memoryKeyring } from "@wirecat/cli-base"
import type { Pcm } from "@wirecat/cli-core"
import * as core from "@wirecat/cli-core"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { Speech } from "./commands/transcribe.js"
import { run } from "./program.js"
import { strictBeeline } from "./testing/fake-beeline.js"
import { record } from "./testing/records.js"

const KEY = "sk-synthetic-beeline-5b20"
const CLOUD_LINE = "the recordings' audio leaves this computer: it goes to api.openai.com (gpt-transcribe)"

const beeline = async (url: string | URL | Request) =>
  new URL(String(url)).pathname.endsWith("/download")
    ? new Response(new Uint8Array([7]))
    : Response.json([record(1, { duration: 10_000 }), record(2, { duration: 10_000 })])

let keyring = memoryKeyring()

const ran = async (argv: string[], speech?: Speech) => {
  const out: string[] = []
  const err: string[] = []
  const code = await run(argv, {
    streams: { data: (text) => out.push(text), diagnostic: (text) => err.push(text) },
    tty: false,
    keyring,
    fetch: strictBeeline(beeline),
    ...(speech ? { speech } : {}),
  })
  return { code, out: out.join("\n"), err: err.join("\n") }
}

/** Synthetic stereo audio: the manager's channel filled with 1, the client's with 2. */
const channel = (tag: number): Pcm => ({ samples: new Float32Array(16_000 * 4).fill(tag), rate: 16_000 })

let server: Server | undefined
let answers: { status: number; body: unknown }[] = []
let heard: { authorization: string | undefined; model: string | undefined }[] = []
let addressed: string[] = []

/** A fake OpenAI-compatible transcription service on this computer; OpenAI's address is sent to it. */
const fakeService = async () => {
  const listening = createServer((request, response) => {
    let body = ""
    request.on("data", (chunk: Buffer) => {
      body += chunk.toString("latin1")
    })
    request.on("end", () => {
      heard.push({
        authorization: request.headers.authorization,
        model: /name="model"\r\n\r\n([^\r]+)/.exec(body)?.[1],
      })
      const answer = answers.shift() ?? { status: 200, body: { text: heard.length % 2 ? "Здравствуйте" : "Слушаю" } }
      response.writeHead(answer.status, { "content-type": "application/json" })
      response.end(JSON.stringify(answer.body))
    })
  })
  server = listening
  await new Promise<void>((resolve) => listening.listen(0, "127.0.0.1", resolve))
  return `http://127.0.0.1:${(listening.address() as AddressInfo).port}`
}

const speech = (address: string): Speech => ({
  findModel: ((id: string) => (id === "gigaam-v3" ? { id } : undefined)) as Speech["findModel"],
  isInstalled: () => false,
  modelsDirectory: () => "/models",
  existsSync: () => true,
  decodeChannels: async () => ({ channels: [channel(1), channel(2)], mixed: false }),
  cloudSpeech: (deps) =>
    core.cloudSpeech({
      ...deps,
      cutter: () => ({ cut: () => [{ start: 0.5, end: 2 }], free: () => {} }),
      fetch: (url, init) => {
        addressed.push(String(url))
        return fetch(`${address}${new URL(String(url)).pathname}`, init)
      },
    }),
})

const transcribe = (address: string, ...args: string[]) =>
  ran(["work", "meetings", "transcribe", "--replace", ...args, "--json"], speech(address))

const failedOf = (out: string) =>
  JSON.parse(out).item.failed as { ref: string; reason: string; message: string; engine: string; fix: string }[]

beforeEach(async () => {
  answers = []
  heard = []
  addressed = []
  keyring = memoryKeyring()
  process.env.WCBEELINE_TOKEN = "test-token"
  process.env.OPENAI_API_KEY = KEY
  expect((await ran(["work", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z"])).code).toBe(0)
})

afterEach(async () => {
  server?.close()
  for (const setting of ["transcribe_engine", "transcribe_model", "transcribe_url"]) {
    await ran(["work", "config", "unset", setting, "--json"])
    await ran(["config", "unset", setting, "--defaults", "--json"])
  }
  vi.unstubAllEnvs()
  delete process.env.WCBEELINE_TOKEN
  delete process.env.OPENAI_API_KEY
})

it("a profile set to openai sends each channel to the service, says so first, and keeps who said what", async () => {
  const address = await fakeService()
  expect((await ran(["work", "config", "set", "transcribe_engine", "openai", "--json"])).code).toBe(0)
  expect((await ran(["work", "config", "set", "transcribe_model", "gpt-transcribe", "--json"])).code).toBe(0)

  const done = await transcribe(address)

  expect(done.code, done.err).toBe(0)
  expect(JSON.parse(done.out).item).toMatchObject({ transcribed: 2, failed: [] })
  expect(heard).toHaveLength(4)
  expect(
    heard.every(({ authorization, model }) => authorization === `Bearer ${KEY}` && model === "gpt-transcribe"),
  ).toBe(true)
  expect(done.err.split(CLOUD_LINE)).toHaveLength(2)
  expect(done.err.indexOf(CLOUD_LINE)).toBeLessThan(done.err.indexOf("transcribed"))
  const [call] = JSON.parse((await ran(["work", "meetings", "list", "--json"])).out).items as { id: string }[]
  const transcript = JSON.parse((await ran(["work", "meetings", "transcript", String(call?.id), "--json"])).out)
  expect(transcript.items[0].lines.map(({ speaker }: { speaker: string }) => speaker)).toEqual(["Менеджер", "Клиент"])
  expect(`${done.out}${done.err}`).not.toContain(KEY)
})

const SPEECH_KEY = "sk-synthetic-speech-example-9d41"

/** wcat's shared speech setting, as `wcat models speech set` writes it. */
const sharedSpeech = (setting: Record<string, string>) => {
  const folder = mkdtempSync(join(tmpdir(), "wirecat-"))
  writeFileSync(join(folder, "config.json"), JSON.stringify({ speech: setting }))
  vi.stubEnv("WIRECAT_CONFIG_DIR", folder)
}

it("a profile's transcribe_url sends the audio to that service, with the key kept for it, and keeps the transcript", async () => {
  const address = await fakeService()
  keyring.set("WireCat", "ai:https://speech.example", SPEECH_KEY)
  sharedSpeech({ engine: "openai", base_url: "https://other.example/v1" })
  expect((await ran(["work", "config", "set", "transcribe_engine", "openai", "--json"])).code).toBe(0)
  expect((await ran(["work", "config", "set", "transcribe_url", "https://speech.example/v1", "--json"])).code).toBe(0)

  const done = await transcribe(address, "--max-meetings", "1")

  expect(done.code, done.err).toBe(0)
  expect(JSON.parse(done.out).item).toMatchObject({ transcribed: 1, failed: [] })
  expect(addressed).toEqual(Array(2).fill("https://speech.example/v1/audio/transcriptions"))
  expect(heard.map(({ authorization }) => authorization)).toEqual(Array(2).fill(`Bearer ${SPEECH_KEY}`))
  expect(done.err).toContain("it goes to speech.example (gpt-transcribe)")
  expect(done.err).not.toContain("shared speech setting")
  const [call] = JSON.parse((await ran(["work", "meetings", "list", "--json"])).out).items as { id: string }[]
  const transcript = JSON.parse((await ran(["work", "meetings", "transcript", String(call?.id), "--json"])).out)
  expect(transcript.items[0].lines.map(({ text }: { text: string }) => text)).toEqual(["Здравствуйте", "Слушаю"])
  expect(`${done.out}${done.err}`).not.toContain(SPEECH_KEY)
})

it("a profile with no transcribe setting follows wcat's shared speech setting, and says the shared setting chose it", async () => {
  const address = await fakeService()
  keyring.set("WireCat", "ai:https://speech.example", SPEECH_KEY)
  sharedSpeech({ engine: "openai", model: "whisper-1", base_url: "https://speech.example/v1" })

  const done = await transcribe(address, "--max-meetings", "1")

  expect(done.code, done.err).toBe(0)
  expect(JSON.parse(done.out).item).toMatchObject({ transcribed: 1, failed: [] })
  expect(addressed).toEqual(Array(2).fill("https://speech.example/v1/audio/transcriptions"))
  expect(heard).toEqual(Array(2).fill({ authorization: `Bearer ${SPEECH_KEY}`, model: "whisper-1" }))
  expect(done.err).toContain(
    "it goes to speech.example (whisper-1) to be transcribed, as the shared speech setting chose " +
      "(`wcat models speech show`)",
  )
  expect(`${done.out}${done.err}`).not.toContain(SPEECH_KEY)
})

it("a profile's transcribe_engine local wins over a shared openai: nothing is sent", async () => {
  const address = await fakeService()
  // With the key stored the shared service could take the audio, so only the profile's local keeps it here.
  keyring.set("WireCat", "ai:https://speech.example", SPEECH_KEY)
  sharedSpeech({ engine: "openai", base_url: "https://speech.example/v1" })
  expect((await ran(["work", "config", "set", "transcribe_engine", "local", "--json"])).code).toBe(0)

  const done = await transcribe(address)

  expect(done.code).not.toBe(0)
  expect(done.err).toContain("beeline models download gigaam-v3")
  expect(addressed).toEqual([])
  expect(heard).toHaveLength(0)
})

it("a refused key stops the run: the call is listed with the service and the command that stores the key", async () => {
  const address = await fakeService()
  answers = [{ status: 401, body: { error: { code: "invalid_api_key", message: `Incorrect API key ${KEY}` } } }]
  expect((await ran(["work", "config", "set", "transcribe_engine", "openai", "--json"])).code).toBe(0)

  const done = await transcribe(address)

  expect(done.code, done.err).toBe(0)
  const answer = JSON.parse(done.out)
  expect(answer.item).toMatchObject({ transcribed: 0, stopped: true, remaining: 1 })
  const fix = "wcat models ai keys set https://api.openai.com"
  expect(answer.item.failed).toEqual([
    {
      meeting: expect.any(Number),
      ref: expect.stringMatching(/^meeting:\d+\/\d+$/),
      reason: "auth.failed",
      message: `api.openai.com (gpt-transcribe) refused the key; store the right one: \`${fix}\``,
      engine: "api.openai.com (gpt-transcribe)",
      fix,
    },
  ])
  expect(heard).toHaveLength(1)
  expect(`${done.out}${done.err}`).not.toContain(KEY)
})

it("no credit left stops the run and names the setting that goes back to the local model", async () => {
  const address = await fakeService()
  answers = [{ status: 429, body: { error: { code: "insufficient_quota" } } }]
  expect((await ran(["work", "config", "set", "transcribe_engine", "openai", "--json"])).code).toBe(0)

  const done = await transcribe(address)

  const [failed, ...rest] = failedOf(done.out)
  expect(rest).toEqual([])
  expect(failed).toMatchObject({
    reason: "transcription.quota-exhausted",
    fix: "beeline work config set transcribe_engine local",
  })
  expect(failed?.message).toContain("no credit or spend limit left")
  expect(JSON.parse(done.out).item.stopped).toBe(true)
})

it("an agent cannot choose where the calls' audio goes", async () => {
  process.env.AI_AGENT = "claude"
  try {
    const agent = await ran(["work", "config", "set", "transcribe_engine", "openai", "--json"])
    expect(agent.code).not.toBe(0)
    expect(agent.err).toContain("an agent cannot change transcribe_engine")
  } finally {
    delete process.env.AI_AGENT
  }
})

it("a piece refused as too large is listed against its call with the fix, and the next call goes on", async () => {
  const address = await fakeService()
  answers = [{ status: 413, body: { error: { type: "invalid_request_error" } } }]
  expect((await ran(["work", "config", "set", "transcribe_engine", "openai", "--json"])).code).toBe(0)

  const done = await transcribe(address)

  expect(done.code, done.err).toBe(0)
  expect(JSON.parse(done.out).item.transcribed).toBe(1)
  expect(failedOf(done.out)).toEqual([
    {
      meeting: expect.any(Number),
      ref: expect.stringMatching(/^meeting:\d+\/\d+$/),
      reason: "transcription.too-large",
      message:
        "api.openai.com (gpt-transcribe) refused a piece of the recording as too large; transcribe on this " +
        "computer (the service is chosen in the profile's config): `beeline work config set transcribe_engine local`",
      engine: "api.openai.com (gpt-transcribe)",
      fix: "beeline work config set transcribe_engine local",
    },
  ])
})

it("a recording in a format that cannot be read is listed with the command that runs it again", async () => {
  const address = await fakeService()
  expect((await ran(["work", "config", "set", "transcribe_engine", "openai", "--json"])).code).toBe(0)
  const unreadable: Speech = {
    ...speech(address),
    decodeChannels: async () => {
      throw new CliError("validation_error", "ffmpeg could not read the audio: /home/someone/canary-1c", {
        reason: "audio.unreadable",
      })
    },
  }

  const done = await ran(["work", "meetings", "transcribe", "--replace", "--max-meetings", "1", "--json"], unreadable)

  const [failed] = failedOf(done.out)
  expect(failed).toMatchObject({ reason: "audio.unreadable", fix: null })
  expect(failed?.message).toContain("the recording's audio format cannot be read")
  expect(done.out).not.toContain("canary-1c")
  expect(heard).toHaveLength(0)
})

it("only the profile's own setting sends audio away: one in the shared defaults stays local", async () => {
  const address = await fakeService()
  expect((await ran(["work", "config", "unset", "transcribe_engine", "--json"])).code).toBe(0)
  expect((await ran(["config", "set", "transcribe_engine", "openai", "--defaults", "--json"])).code).toBe(0)

  const done = await transcribe(address)

  expect(done.code).not.toBe(0)
  expect(done.err).toContain("beeline models download gigaam-v3")
  expect(heard).toHaveLength(0)
})

it("transcribe_engine takes local or openai only", async () => {
  const set = await ran(["work", "config", "set", "transcribe_engine", "whisper", "--json"])
  expect(set.code).not.toBe(0)
  expect(set.err).toContain("local or openai")
})

import { transcriptionRun } from "@wirecat/cli-core"
import { afterEach, beforeEach, expect, it } from "vitest"
import type { Speech } from "./commands/transcribe.js"
import { IDENTITY } from "./identity.js"
import { run } from "./program.js"
import { strictBeeline } from "./testing/fake-beeline.js"
import { record } from "./testing/records.js"

let page: unknown[] = []

const ran = async (argv: string[], options: Record<string, unknown> = {}) => {
  const out: string[] = []
  const err: string[] = []
  const code = await run([...argv, "--json"], {
    streams: { data: (text) => out.push(text), diagnostic: (text) => err.push(text) },
    tty: false,
    fetch: strictBeeline((url) =>
      url.pathname.endsWith("/download") ? new Response(new Uint8Array([7])) : Response.json(page),
    ),
    ...options,
  })
  return { code, err: err.join("\n"), json: () => JSON.parse(out.join("\n") || err.join("\n")) }
}

beforeEach(() => {
  process.env.WCBEELINE_TOKEN = "test-token"
})

afterEach(() => {
  delete process.env.WCBEELINE_TOKEN
})

it("saves the other calls of a page with a record it cannot read, names that one and asks for it again", async () => {
  page = [record(1), { ...record(2), direction: "SIDEWAYS" }, record(3)]
  const partial = await ran(["odd", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z"])
  expect(partial.code, partial.err).toBe(0)
  expect(partial.json()).toMatchObject({
    item: {
      meetings: 2,
      failed: 1,
      warnings: [{ external_id: "2", message: "Beeline sent this call record in another shape: direction" }],
    },
    meta: { complete: false, issues: [{ code: "provider_error", source: "beeline" }] },
  })
  page = [record(1), record(2), record(3)]
  expect((await ran(["odd", "meetings", "sync"])).json()).toMatchObject({
    item: { meetings: 3 },
    meta: { complete: true },
  })
  expect((await ran(["odd", "meetings", "list"])).json().items).toHaveLength(3)
})

it("a page with no record it can read still fails the sync", async () => {
  page = [{ ...record(1), direction: "SIDEWAYS" }]
  const refused = await ran(["odd", "meetings", "sync"])
  expect(refused.json()).toMatchObject({ error: { code: "invalid_response" } })
  expect(refused.err).not.toContain("SIDEWAYS")
})

it("a silent call does not hold the queue, and a second run at once is refused", async () => {
  page = [record(1), record(2)]
  expect((await ran(["queue", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z"])).code).toBe(0)
  let silent = true
  const channel = { samples: new Float32Array(80_000), rate: 8000 }
  const speech = {
    findModel: (id: string) => ({ id }),
    isInstalled: () => true,
    modelsDirectory: () => "/models",
    localSpeechRecognitionModel: (model: string) => ({ engine: "sherpa-onnx", model, version: "1" }),
    decodeChannels: async () => ({ channels: [channel, channel], mixed: false }),
    recognizeLocalPieces: async () => (silent ? [] : [{ start: 0, end: 2, text: "Здравствуйте" }]),
  } as unknown as Speech
  const transcribe = () => ran(["queue", "meetings", "transcribe", "--max-meetings", "1"], { speech })
  const first = (await transcribe()).json().item
  expect(first).toMatchObject({ transcribed: 0, failed: [{}] })
  silent = false
  expect((await transcribe()).json().item).toMatchObject({ transcribed: 1, failed: [] })
  const calls = (await ran(["queue", "meetings", "transcript", String(first.failed[0].meeting)])).json()
  expect(calls).toMatchObject({ error: { reason: "transcript.missing" } })

  const other = await transcriptionRun({ app: IDENTITY, profile: "queue", env: process.env })
  const refused = await transcribe()
  await other.end()
  expect(refused.json()).toMatchObject({ error: { reason: "file.locked" } })
  expect((await transcribe()).json().item).toMatchObject({ transcribed: 1 })
})

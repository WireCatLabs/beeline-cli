import type { MessageStore } from "@wirecat/cli-core"
import { sampleMeeting } from "@wirecat/cli-core/testing"
import { afterEach, expect, it, vi } from "vitest"
import { run } from "./program.js"
import { openBeelineStore } from "./store.js"
import { strictBeeline } from "./testing/fake-beeline.js"
import { record } from "./testing/records.js"

type Upkeep = { until?: () => boolean; terms?: boolean }
const upkeeps: Upkeep[] = []

vi.mock("./store.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("./store.js")>()
  return {
    ...original,
    openBeelineStore: async (...args: Parameters<typeof original.openBeelineStore>): Promise<MessageStore> => {
      const store = await original.openBeelineStore(...args)
      const upkeep = store.searchIndex.upkeep.bind(store.searchIndex)
      Reflect.set(store.searchIndex, "upkeep", (given: Upkeep = {}) => {
        upkeeps.push(given)
        return upkeep(given)
      })
      return store
    },
  }
})

const json = async (...argv: string[]) => {
  const out: string[] = []
  const err: string[] = []
  const code = await run([...argv, "--json"], {
    streams: { data: (text) => out.push(text), diagnostic: (text) => err.push(text) },
    tty: false,
    fetch: strictBeeline(() => Response.json([record(1), record(2)])),
  })
  expect(code, err.join("\n")).toBe(0)
  return JSON.parse(out.join(""))
}

afterEach(() => {
  upkeeps.length = 0
  delete process.env.WCBEELINE_TOKEN
})

it("names beeline store migrate for calls not indexed yet, and store migrate indexes them", async () => {
  process.env.WCBEELINE_TOKEN = "test-token"
  await json("work", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z")
  const store = await openBeelineStore(process.env)
  const input = sampleMeeting()
  input.meeting.accountId = (await store.accounts.storedAccount({ provider: "beeline", account: "work" })).id
  input.transcripts[0].rows[0].text = "Harbourlight доставка в четверг"
  await store.meetings.saveMeeting(input)
  // A store closed by hand indexes what it holds; this call stands for one saved past that upkeep.
  Reflect.set(store.searchIndex, "upkeep", async () => ({ done: false }))
  await store.close()

  const before = await json("work", "search", "meetings", "Harbourlight")
  expect(before.items).toEqual([])
  expect(before.next).toEqual([expect.objectContaining({ step: "store.migrate", command: "store migrate" })])
  expect(before.next[0].line).toMatch(/^beeline (work )?store migrate$/)
  expect(before.missing).toEqual([expect.objectContaining({ step: "store.migrate" })])

  const migrated = await json("store", "migrate")
  expect(migrated.item.upkeep.meetings).toBeGreaterThan(0)
  expect((await json("store", "info")).item).toMatchObject({ exists: true })

  const after = await json("work", "search", "meetings", "Harbourlight")
  expect(after.items).toEqual([expect.objectContaining({ excerpt: "Harbourlight доставка в четверг" })])
  expect(after).not.toHaveProperty("next")
})

it("a sync builds every search index to the end, not only for the second a store's close allows", async () => {
  process.env.WCBEELINE_TOKEN = "test-token"
  await json("work", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z")
  const full = upkeeps.filter(({ terms }) => terms !== false)
  expect(full).toHaveLength(1)
  expect(full[0]?.until?.()).toBe(false)

  upkeeps.length = 0
  await json("work", "meetings", "list")
  expect(upkeeps.filter(({ terms }) => terms !== false)).toEqual([])
})

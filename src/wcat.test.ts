import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describeProgram } from "@wirecat/cli-base/commands"
import { buildManifest, MANIFEST_FILE, manifestText } from "@wirecat/cli-base/wcat/manifest"
import { wcatStart } from "@wirecat/cli-base/wcat/start"
import { describe, expect, it } from "vitest"
import { DESKTOP } from "./identity.js"
import { createProgram } from "./program.js"
import { WCAT } from "./wcat.js"

const MANIFEST = new URL(`../${MANIFEST_FILE}`, import.meta.url)

describe("contracts/wirecat.json", () => {
  it("is what pnpm generate builds from the command tree now, with Beeline its own host", () => {
    const manifest = buildManifest({
      identity: WCAT,
      commands: describeProgram(createProgram()),
      pkg: JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")),
      skills: true,
    })

    expect(readFileSync(MANIFEST, "utf8")).toBe(manifestText(manifest))
    expect(manifest.network?.hosts[0]).toBe("cloudpbx.beeline.ru")
    const permissionOf = (path: string) =>
      manifest.commands.find((command) => command.path.join(" ") === path)?.permission
    expect(permissionOf("meetings sync")).toBe("meetings.sync")
    expect(permissionOf("meetings download")).toBe("meetings.download")
    expect(manifest.desktop.meetings).toEqual({
      provider: "beeline",
      show: ["{profile}", "meetings", "show", "{id}", "--no-record", "--json"],
      transcript: ["{profile}", "meetings", "transcript", "{id}", "--no-record", "--json"],
    })
    expect(manifest.desktop.sync?.what).toBe("calls")
  })
})

describe("--wcat-describe", () => {
  it("answers format 2 with the shipped manifest's desktop and hash", async () => {
    const out: string[] = []
    const started = await wcatStart(DESKTOP, {
      argv: ["node", fileURLToPath(new URL("./bin/beeline.ts", import.meta.url)), "--wcat-describe"],
      stdout: { write: (text: string) => out.push(text) },
    })

    expect(started.code).toBe(0)
    const answer = JSON.parse(out.join(""))
    expect(answer).toMatchObject({
      wcat_describe: 2,
      name: "beeline",
      desktop: {
        storage: { app: "beeline-cli", env: "WCBEELINE" },
        sync: { run: ["{profile}", "meetings", "sync", "--record", "--json"] },
      },
    })
    expect(answer.manifest_sha256).toBe(createHash("sha256").update(readFileSync(MANIFEST)).digest("hex"))
  })
})

import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { resolvePaths } from "@wirecat/cli-base"
import { annotate } from "@wirecat/cli-base/commands"
import {
  appCompleteCommand,
  appDoctorCommand,
  appMcpCommand,
  appUpdate,
  commandsCommand,
  configCommand,
  createProgram as createSharedProgram,
  destroysLocalData,
  type FirstScreen,
  guideCommand,
  hasSharedContract,
  outputFor,
  overrideSharedContract,
  ProfileTokenStore,
  type ProgramDefinition,
  type ProgramOptions,
  type RunOptions,
  run as runShared,
  runsCommand,
  setupCommand,
  sharedStoreCommand,
  skillCommand,
  storeMigrateCommand,
  TRANSCRIBE_SETTINGS,
  upgradeCommand,
} from "@wirecat/cli-core"
import type { Command } from "commander"
import { accountCommand } from "./commands/account.js"
import { meetingsMount } from "./commands/meetings.js"
import { modelsCommand } from "./commands/models.js"
import { sessionCommand } from "./commands/session.js"
import { configuration } from "./config.js"
import { IDENTITY, PACKAGE, SKILL } from "./identity.js"
import { beelineSetup } from "./setup/flow.js"

const update = appUpdate({
  packageName: PACKAGE,
  command: IDENTITY.command,
  version: IDENTITY.version,
  entry: import.meta.url,
  statePath: (env) =>
    join(resolvePaths({ appName: IDENTITY.appName, prefix: IDENTITY.envPrefix, env }).state, "update-check.json"),
  // biome-ignore lint/plugin/no-own-settings: the update check runs before any command exists to give baseContext
  enabled: (env) => configuration.resolveSettings({}, { env, needsProfile: false }).updateCheck,
  offVariables: [`${IDENTITY.envPrefix}_NO_UPDATE_CHECK`],
})

const mcpCommand = () =>
  appMcpCommand(IDENTITY, configuration, {
    name: "Beeline Cloud PBX",
    untrusted: ["employee names", "client phone numbers", "call transcripts"],
    permissionExample: "meetings.sync=deny",
    skill: SKILL,
    signedIn: (profile, env, keyring) =>
      new ProfileTokenStore({ app: IDENTITY, env, ...(keyring ? { keyring } : {}) }).signedIn(profile),
  })

/** cli-core's shared `store` group with `store migrate`, the step a search names for calls not indexed yet. */
const storeCommand = (): Command => {
  const store = sharedStoreCommand(IDENTITY).addCommand(
    destroysLocalData(storeMigrateCommand({ app: IDENTITY })).option(
      "--json",
      "print JSON; --json=id,title keeps only those fields",
    ),
  )
  for (const leaf of store.commands.filter((one) => ["info", "migrate"].includes(one.name()))) {
    const change = (one: Command) => {
      annotate(one, { examples: [`${IDENTITY.command} store ${one.name()} --json`] })
    }
    if (hasSharedContract(leaf)) overrideSharedContract(leaf, "beeline's examples name its own command.", change)
    else change(leaf)
  }
  return store
}

const FIRST_SCREEN: FirstScreen = {
  pitch: "Beeline Cloud PBX calls in a local store: transcribe them on this computer, then read and search offline.",
  can: [
    { command: "meetings sync", does: "copy the recorded calls since the last sync" },
    { command: "meetings transcribe", does: "turn new calls into manager and client dialogues, locally" },
    { command: 'meetings list "duration_ms>=60000"', does: "the calls of a minute or more, newest first" },
    { command: "meetings transcript <meeting>", does: "one call as a dialogue" },
    { command: 'search meetings "доставка" --since-time 7d', does: "the week's calls where those words were said" },
    { command: 'search meetings "from:Клиент скидка"', does: "what clients said, one side of the dialogue" },
    { command: "mcp serve", does: "the calls for an agent, within the profile's permissions" },
  ],
  start: `${IDENTITY.command} work session start`,
}

export const definition = (): ProgramDefinition => {
  const meetings = meetingsMount()
  return {
    app: IDENTITY,
    // The whole object: cli-core refuses a command by its key only when it gets the permission table too.
    configuration,
    firstScreen: FIRST_SCREEN,
    configure: meetings.configure,
    prepare: meetings.prepare,
    commands: () => [
      commandsCommand(IDENTITY),
      sessionCommand(),
      setupCommand(beelineSetup),
      accountCommand(),
      ...meetings.commands(),
      modelsCommand(),
      appDoctorCommand(IDENTITY, configuration, { packageName: PACKAGE }),
      skillCommand(IDENTITY, SKILL),
      guideCommand(IDENTITY, { directory: fileURLToPath(new URL("../scenarios", import.meta.url)) }),
      mcpCommand(),
      upgradeCommand(IDENTITY, PACKAGE, (command) => ({
        ...outputFor(command),
        installer: () => update.installer({}),
        latest: () => update.latest({}),
        install: (argv) => update.runUpdate(argv, {}),
      })),
      configCommand(IDENTITY, configuration, { ownerOnly: { settings: [...TRANSCRIBE_SETTINGS] } }),
      storeCommand(),
      runsCommand(IDENTITY),
      appCompleteCommand(IDENTITY, configuration),
    ],
  }
}

export const createProgram = (options?: ProgramOptions): Command => createSharedProgram(definition(), options)

export const run = (argv: string[], options?: RunOptions): Promise<number> => runShared(argv, definition(), options)

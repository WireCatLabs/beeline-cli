import { resolvePaths } from "@wirecat/cli-base"
import { annotate } from "@wirecat/cli-base/commands"
import { type AccountRemoval, accountRemoveCommand, LOCAL_READ, LOCAL_WRITE } from "@wirecat/cli-core"
import { Command } from "commander"
import { PROVIDER_NAME } from "../call-source.js"
import { configuration } from "../config.js"
import { IDENTITY } from "../identity.js"
import { recordingsFolder } from "../recordings.js"

const removal: AccountRemoval = {
  // Beeline's API cannot revoke a token; only the Beeline cabinet deletes it.
  signOut: async (profile) => ({
    revoked: null,
    removed: [`the Beeline API token of ${profile} (the token itself stays valid in Beeline)`],
  }),
  dataFiles: (profile, { env }) => [recordingsFolder(env, profile)],
  secrets: (profile, { env, keyring }) => [
    {
      credentials: {
        configDir: resolvePaths({ appName: IDENTITY.appName, prefix: IDENTITY.envPrefix, env }).config,
        service: IDENTITY.appName,
        envVar: `${IDENTITY.envPrefix}_TOKEN`,
        env,
        ...(keyring ? { keyring } : {}),
      },
      accounts: [`token:${profile}`],
    },
  ],
}

export const accountCommand = (): Command =>
  annotate(new Command("account"), { effects: LOCAL_READ })
    .description("this profile on this computer")
    .addCommand(
      accountRemoveCommand(IDENTITY, removal, {
        provider: PROVIDER_NAME,
        resolveSettings: configuration.resolveSettings,
        effects: LOCAL_WRITE,
      }),
    )

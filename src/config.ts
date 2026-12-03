import {
  type Configuration,
  commandPermissions,
  plain,
  settingsFor,
  TRANSCRIBE_ENGINES,
  transcribeUrlAllowed,
} from "@wirecat/cli-core"
import * as v from "valibot"
import { IDENTITY } from "./identity.js"
import { KEEP_RECORDINGS } from "./recordings.js"

/** Each command is checked against its own path (`notes.list`); add the keys a command checks inside itself. */
export const permissions = commandPermissions()

export const configuration: Configuration = settingsFor(IDENTITY, {
  permissions,
  profile: {
    [KEEP_RECORDINGS]: v.optional(v.boolean(plain("has to be true or false"))),
    // Read from the profile's own section only, so it has no shared default: sending a business's calls away is
    // decided for one profile at a time.
    transcribe_engine: v.optional(v.picklist(TRANSCRIBE_ENGINES, plain("has to be local or openai"))),
    transcribe_model: v.optional(
      v.pipe(v.string(plain("has to be the service's speech model, such as gpt-transcribe")), v.trim(), v.minLength(1)),
    ),
    transcribe_url: v.optional(
      v.pipe(
        v.string(plain("has to be the service's address, such as https://speech.example.com/v1")),
        v.trim(),
        v.check(
          transcribeUrlAllowed,
          "has to be https, or http only on this computer, without a user name, key or query in it",
        ),
      ),
    ),
  },
  settings: [
    {
      key: KEEP_RECORDINGS,
      default: true,
      description:
        "keep each call's recording on this computer after meetings transcribe, so WireCat Desktop plays it; " +
        "false drops it once transcribed",
    },
  ],
})

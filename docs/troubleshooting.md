# When something goes wrong

Start with the symptom, run the check, then retry the command. Keep the error code and the profile name for a
support request.

| Symptom | What to do |
| --- | --- |
| Not sure what is set up | Run `beeline doctor`. It reads no keyring and uses no network. |
| `beeline` is not found | Open a new terminal, and check that npm's global folder is on `PATH`. |
| "name a profile" | Put the profile first, as in `beeline work config show`, or set `WCBEELINE_PROFILE`. |
| The settings file does not read | `doctor` lists every problem in the file under `config.issues`. Run the `config unset` each one gives, or fix the file by hand. |
| `doctor` lists `files.problems` | Other users of the computer can read `config.json` or enter its folder. Run each `chmod` that `doctor` prints after "to make it private:". `doctor` never changes a file mode itself. |
| `meetings transcribe` lists a call as failed | Each entry names the engine, the reason and `fix`, the command to run. `audio.needs-ffmpeg`: install ffmpeg. `transcription.too-large`: `beeline work config set transcribe_engine local`. |
| `auth.failed` or `transcription.no-key` from `meetings transcribe` | The profile transcribes with your own service and its key is missing or refused. Store it with the `wcat models ai keys set <address>` the error names, or go back to the local model: `beeline work config set transcribe_engine local`. |
| `meetings transcribe` answers `stopped: true` before all calls are done | The run came near its time limit: 15 minutes in a terminal unless you give `--timeout`, 45 seconds for an agent over MCP. It keeps every transcript it finished. Its next step names those calls and gives the command that transcribes the rest. |
| `transcription.quota-exhausted` | The service's account has no credit left. Top it up, or `beeline work config set transcribe_engine local`. |
| A write is refused | The profile's permissions or `WCBEELINE_READ_ONLY` stop it; see [settings](configuration.md#permissions). |

Never paste a token, a password or private content into a support request.

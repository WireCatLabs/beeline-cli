# Settings

Settings live in one file, `config.json`, in the folder `beeline doctor` shows. Each profile has its own part,
and `defaults` apply to every profile. This page lists how to see and change them.

```sh
beeline work config show
beeline work config set limit 50
beeline work config unset limit
```

`config show` lists each setting and where it came from: the file, a variable or the default.

## Permissions

`permissions` decides what a command may do for this profile: `allow`, `ask`, `readonly` or `deny`, per permission
key. Over MCP there is no one to ask, so `ask` lets the command run. `BEELINE_READ_ONLY=1` refuses a change to the
sign-in, the settings, the agent setup or the stored meetings, whatever the permissions say. A sync still fetches new
calls into the store; the [README](../README.md#settings-and-permissions) lists what it refuses and lets through.

## Recordings

`keep_recordings` decides whether `meetings transcribe` keeps each call's recording on this computer after it is
transcribed, readable only by you, so WireCat Desktop plays it and `meetings show` names its file. It is `true`
unless you set it to `false` on the profile (`beeline work config set keep_recordings false`); then each recording is
dropped once transcribed. A file kept before stays until you delete it.

## Transcription

`transcribe_engine` decides who turns a call's speech into text for `meetings transcribe`. It is `local` unless you set
it on the profile: a speech model on this computer, and nothing leaves it. `openai` sends the speech to your own
OpenAI-compatible transcription service instead, and `transcribe_model` names its speech model (`gpt-transcribe` when
not set). A setting in `defaults` does not turn it on; only the profile's own does.

```sh
beeline work config set transcribe_engine openai
beeline work config set transcribe_model gpt-transcribe        # optional
beeline work config set transcribe_engine local                # back to this computer
```

The service is OpenAI's own, or the address of WireCat's shared AI model when it is set to an OpenAI-compatible one.
Its key is kept in your system keyring once, for every WireCat tool, and never in `config.json`.
`wcat models ai keys set <address>` stores it for that address and leaves WireCat's shared AI model as it is. To use
your own service, point the shared AI model at it:

```sh
wcat models ai keys set https://api.openai.com                                                     # OpenAI
wcat models ai set openai --model whisper-large-v3 --base-url https://speech.example.com/v1 --secret-stdin  # your own
```

A service on this computer (`http://127.0.0.1:8000/v1`) needs no key. Only you change these settings: an agent that
tries is refused. The run still needs one local speech model
downloaded (`beeline models download gigaam-v3`): the voice detector that finds the speech comes with it. When a call
fails, `meetings transcribe` lists it in `failed` with the engine, the reason and `fix`, the command that fixes it. A
refused key, no credit left, an unknown model or a service out of reach would refuse every call, so the run stops
there: `stopped` is `true`, and that call is the last one in `failed`. See [Troubleshooting](troubleshooting.md).

## Run records

A command that fails is kept as a run, for `beeline runs list` and `runs show`. `record_input` decides whether a run
keeps the words you typed; it is `true` unless you set it to `false`. Secrets are masked either way; see
[Security](security.md).

### Fixed

- **`account remove --delete-data` deletes the kept recordings.** The profile's folder of recordings stayed on this
  computer, and the answer did not name it. The dry run now lists it.
- **A recording that could not be kept no longer counts as a call that failed to transcribe.** The transcript was
  stored, the call was reported as failed, and the next run skipped it, so its recording was never kept. The recording
  is now kept first; when that fails, the next run takes the call again.
- **`meetings download` writes no error message as an `.mp3`.** When Beeline answers with JSON or HTML in place of the
  audio, it fails with `recording.not-audio`. A folder that does not exist is a `validation_error`, not an internal
  error.
- **A sync takes `null` for a field a call record may leave out,** such as a manager's last name. One such record stopped
  every sync.
- A list of call records that repeats the same page stops with an error; the sync asked for it for ever.

### Fixed

- **`meetings sync` says when it is not complete.** A call that could not be saved was only a line in `warnings` beside
  `complete: true`. The answer now has `failed`, the number of such calls, `complete: false` and `issues`. The exit
  code stays 0, and the next sync tries those calls again.
- **One call record in an unknown shape no longer stops every sync.** The others are saved, and `warnings` names that
  record and its fields. It is asked for again until a version that can read it.
- **A call that cannot be transcribed no longer holds the queue.** A silent call was first in every run and used up
  `--max-meetings`, so older calls were never reached. It is still tried on each run, after the others.
- **Two `meetings transcribe` runs of one profile at once are refused** (`file.locked`). They heard the same calls
  twice, and a cloud service was paid twice.
- **A sync that goes on after a stop cannot miss the call it stopped at.** Beeline does not say whether its list includes
  a call at the very moment asked from, so the sync now asks from a minute earlier.

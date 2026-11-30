### Added

- **`search meetings` finds a call by its title and by a participant's name** (cli-core 3.6.0, was 3.4.1), after
  every hit in the transcripts, and corrects a misspelt word to the nearest spelling the calls hold.

### Fixed

- **`search meetings` never writes to the store**, so a store beeline may not write is searched too. It opens the
  store read-only and reads the transcripts' word index as it is. A command that writes, such as `meetings sync` or
  `meetings transcribe`, indexes what it stored when it closes the store, for up to 1 s. A call not indexed yet is
  reported as pending.

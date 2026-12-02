### Fixed

- **The skill sends "what was said on a call" to `wcat` first.** An agent picks one skill by its description, and the
  old one claimed every question about the company's recorded calls for `beeline`. The description now keeps
  `beeline` for syncing and transcribing calls, and sends finding what a client or a manager said to
  `wcat search all`. `beeline`'s own search and reads stay the fallback without wcat.

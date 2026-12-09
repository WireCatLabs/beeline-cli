### Fixed

- **Calls from a hidden number no longer become one client.** A call record whose number is no number (a word such
  as `anonymous`, or nothing) was saved with the client `number:<that text>`, so every such call shared one person.
  `meetings sync` now saves such a call with its manager only, as asterisk-cli does, and its title says
  `скрытый номер`. A one- or two-digit extension also gets no client, but its title keeps the extension. Calls an
  earlier sync already merged stay merged: a new sync does not take a client away from a stored call.

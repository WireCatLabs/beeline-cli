import { e164Of, type MeetingSource, type SourceMeeting, type SourceParticipant } from "@wirecat/cli-core"
import type { BeelineApi, CallRecord, UnreadRecord } from "./beeline-api.js"

export const PROVIDER_NAME = "beeline"

/**
 * The cursor is when the last sync began. We think `dateFrom` filters on a call's start and a record is listed only
 * once the call is over (no capture shows either), so a call still going on then would never be listed again. Beeline's
 * API page names no delay before a record appears; three hours is our choice, longer than a long sales call.
 */
export const OVERLAP_MS = 3 * 60 * 60 * 1000

const managerName = ({ firstName, lastName }: CallRecord["abonent"]) =>
  [firstName, lastName].filter((part) => part?.trim()).join(" ") || null

/**
 * The client's number as E.164, or undefined when it is none (an extension, a number Russia's plan does not read).
 * Beeline gives the 10-digit national number; `ru` is the source's word for its country, as `e164Of` asks (NEED-2600).
 */
export const clientPhone = (raw: string): string | undefined => {
  const phone = e164Of(raw.trim(), "ru")
  return phone && /^\+[1-9]\d{6,14}$/.test(phone) ? phone : undefined
}

/**
 * Whether the number reaches someone. Beeline's API page, behind the cabinet sign-in, does not say what a call from a
 * hidden number carries; PBXes send a word or nothing (`anonymous`, `Restricted`, an empty string), and every such call
 * would otherwise be one client, `number:anonymous`. The same check as asterisk-cli's `isDialable`.
 */
export const isDialable = (number: string): boolean =>
  /^\+?[\d\s().-]+$/.test(number) && /\d{3}/.test(number.replace(/\D/g, ""))

/** Direction, manager and client in one line, so a list, an export and a `title:` search show who spoke with whom. */
export const callTitle = (record: CallRecord): string =>
  `${record.direction === "INBOUND" ? "Входящий" : "Исходящий"} звонок · ${managerName(record.abonent) ?? "менеджер"} ↔ ` +
  (isDialable(record.phone) || /^\s*\d{1,2}\s*$/.test(record.phone)
    ? (clientPhone(record.phone) ?? record.phone.trim())
    : "скрытый номер")

const meetingOf = (record: CallRecord): SourceMeeting => ({
  call: { direction: record.direction === "INBOUND" ? "in" : "out", clientPhone: clientPhone(record.phone) ?? null },
  series: null,
  occurrence: {
    id: record.id,
    seriesId: record.id,
    title: callTitle(record),
    startedAt: new Date(record.date).toISOString(),
    endedAt: new Date(record.date + record.duration).toISOString(),
  },
  metadata: {
    direction: record.direction,
    durationMs: record.duration,
    fileSize: record.fileSize,
    externalId: record.externalId,
    ...(record.callId ? { callId: record.callId } : {}),
  },
})

const unreadMeeting = ({ id, date, unread }: UnreadRecord): SourceMeeting => ({
  unreadable: unread,
  series: null,
  occurrence: { id, seriesId: id, title: null, startedAt: date, endedAt: null },
})

const participantsOf = (record: CallRecord): SourceParticipant[] => {
  const none = { joinedAt: null, leftAt: null, durationMs: null, sessions: null, metadata: {} }
  // The `phone:` id must be the same E.164 number the store keeps, or cli-core only proposes the CRM contact with that
  // number instead of linking it (NEED-2600).
  const phone = clientPhone(record.phone) ?? null
  const manager: SourceParticipant = {
    ...none,
    // `userId` is `<phone>@<domain>`: an identity for the store, never a field anyone prints.
    identityExternalId: `abonent:${record.abonent.userId}`,
    email: record.abonent.email ?? null,
    displayName: managerName(record.abonent),
    externalId: record.abonent.extension ?? null,
    role: "manager",
  }
  if (!isDialable(record.phone)) return [manager]
  return [
    manager,
    {
      ...none,
      // A number that is no phone number (an extension) is `number:<raw>`, the key cli-core's call reader expects.
      identityExternalId: phone ? `phone:${phone}` : `number:${record.phone}`,
      email: null,
      phone,
      displayName: null,
      externalId: null,
      role: "client",
    },
  ]
}

/**
 * Beeline call records as meetings for cli-core's `pull`. A record has no transcript, chat, summary or files of its
 * own: Beeline offers none through the API (its records section lists, downloads and deletes, nothing more).
 */
// Signs in on the first fetch: `meetings list` and `show` hold the source but read only the store (no find or get).
export const callSource = (api: () => BeelineApi): MeetingSource => {
  const seen = new Map<string, CallRecord>()
  return {
    provider: PROVIDER_NAME,
    name: "Beeline Cloud PBX",
    overlapMs: OVERLAP_MS,
    meetings: async (since) => {
      const meetings = new Map<string, SourceMeeting>()
      for await (const record of api().allRecords({ from: new Date(since) })) {
        if ("unread" in record) {
          meetings.set(record.id, unreadMeeting(record))
          continue
        }
        seen.set(record.id, record)
        meetings.set(record.id, meetingOf(record))
      }
      return [...meetings.values()]
    },
    participants: async (id) => {
      const record = seen.get(id)
      return record ? participantsOf(record) : null
    },
    transcript: async () => null,
    chat: async () => null,
    summary: async () => null,
    files: async () => null,
  }
}

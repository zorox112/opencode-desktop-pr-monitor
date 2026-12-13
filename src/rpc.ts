import { Rpc } from "@opencode/plugin/rpc"

export const priorities = ["bad", "issues", "running", "unknown", "ok"] as const
export type State = typeof priorities[number]
export type Note =
  | { phase: "processing" | "unavailable" }
  | { phase: "ready"; text: string }
export type ReviewRow = {
  key: string
  instance: string
  scope: string
  number: string
  url?: string
  title: string
  state: State
  note?: Note
  stale: boolean
}
export type Chat = { id: string; next: number; refreshing: boolean; rows: ReviewRow[] }
export type Snapshot = { now: number; chats: Chat[] }
export type Sync = { window: string; active: string; refresh?: string; language?: string }
const string = { type: "string", maxLength: 256 } as const
export const monitor = Rpc.define({
  id: "opencode-desktop-pr-monitor",
  methods: {
    sync: {
      input: {
        type: "object", properties: { window: string, active: string, refresh: string, language: string },
        required: ["window", "active"], additionalProperties: false,
      },
      output: {
        type: "object", properties: { now: { type: "number" }, chats: { type: "array", items: { type: "object" } } },
        required: ["now", "chats"], additionalProperties: false,
      },
    },
  },
  events: { changed: { schema: { type: "object", properties: {}, additionalProperties: false } } },
})

import { Rpc } from "@opencode/plugin/rpc"

export const priorities = ["conflict", "bad", "manual", "issues", "draft", "review", "running", "unknown", "ok"] as const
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
export const historyBatchSize = 8
const string = { type: "string", maxLength: 256 } as const
const count = { type: "integer", minimum: 0 } as const
export const monitor = Rpc.define({
  id: "opencode-desktop-pr-monitor",
  methods: {
    historyTools: {
      input: { type: "object", additionalProperties: false },
      output: {
        type: "object", properties: { tools: { type: "array", items: string }, taskContext: { type: "boolean" } },
        required: ["tools", "taskContext"], additionalProperties: false,
      },
    },
    importHistory: {
      input: {
        type: "object", required: ["sessionID", "calls"], additionalProperties: false,
        properties: {
          sessionID: string,
          calls: {
            type: "array", minItems: 1, maxItems: historyBatchSize, items: {
              type: "object", required: ["messageID", "created", "tool", "input", "result"], additionalProperties: false,
              properties: {
                messageID: string, created: count, tool: string, input: { type: "object" }, result: { type: "object" },
                task: { type: "string", maxLength: 400 },
              },
            },
          },
        },
      },
      output: {
        type: "object", required: ["added", "existing", "closed", "failed"], additionalProperties: false,
        properties: { added: count, existing: count, closed: count, failed: count },
      },
    },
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

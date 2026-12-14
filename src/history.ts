import type { SessionInfo, SessionMessageInfo } from "@opencode/client"
import type { ToolResult } from "./adapter.ts"

export type RecordedCall = ToolResult & { messageID: string; created: number; task?: string }
export type HistoryOptions = { tools: string[]; taskContext: boolean }
export type HistoryBatch = { sessionID: string; calls: RecordedCall[] }
export type ImportCounts = { added: number; existing: number; closed: number; failed: number }

// Forks have their own message IDs, but preserve the timestamps of inherited
// messages. This works even when the parent is archived or no longer exists.
export function belongsToChat(chat: SessionInfo, created: number) {
  return !chat.fork || created > chat.time.created
}

export function* recordedCalls(chat: SessionInfo, messages: readonly SessionMessageInfo[]): Generator<RecordedCall> {
  for (const message of messages) {
    if (message.type !== "assistant" || !belongsToChat(chat, message.time.created)) continue
    for (const part of message.content) {
      if (part.type !== "tool" || part.state.status !== "completed") continue
      const { input, content, metadata } = part.state
      if (metadata?.truncated || metadata?.isError) continue
      const call = { messageID: message.id, created: message.time.created, tool: part.name, input }
      if (part.name === "shell") {
        if (input.background || metadata?.exit !== 0 || content.length !== 1 || content[0].type !== "text") continue
        yield { ...call, result: { output: { exitCode: 0, output: content[0].text }, metadata } }
      } else {
        yield { ...call, result: { content, metadata } }
      }
    }
  }
}

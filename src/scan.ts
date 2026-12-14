import type { OpenCodeClient, SessionInfo, SessionMessageUser } from "@opencode/client"
import { githubCreation } from "./github-creation.ts"
import { belongsToChat, recordedCalls, type HistoryOptions, type ImportCounts } from "./history.ts"
import { historyBatchSize, monitor } from "./rpc.ts"
import { excerpt } from "./task-context.ts"

export type ScanResult = ImportCounts & { chats: number }

// Only the desktop client exposes message.list. The server plugin's session.context
// starts at the last compaction and may no longer include the creation turn.
async function* messages(client: OpenCodeClient, chat: SessionInfo, type: "assistant" | "user", signal: AbortSignal) {
  let cursor: string | undefined
  do {
    signal.throwIfAborted()
    // Message cursors encode the order; supplying both is an API error.
    const page = await client.message.list({
      sessionID: chat.id, type, limit: 32, ...(cursor ? { cursor } : { order: "desc" }),
    }, { signal })
    if (!page.data.length) return
    yield page.data
    // The rest of a fork's history predates this fork. Never follow the parent.
    if (!belongsToChat(chat, page.data.at(-1)!.time.created) || page.cursor.next === cursor) return
    cursor = page.cursor.next ?? undefined
  } while (cursor)
}

// Both lists run newest first. Read user turns lazily, only for opted-in servers
// and only after finding a candidate tool result. Never retain a prompt on disk.
async function* tasks(client: OpenCodeClient, chat: SessionInfo, signal: AbortSignal) {
  for await (const page of messages(client, chat, "user", signal)) {
    for (const message of page) {
      if (message.type === "user" && belongsToChat(chat, message.time.created)) yield message
    }
  }
}

async function scanServer(client: OpenCodeClient, signal: AbortSignal, result: ScanResult) {
  const rpc = client.rpc(monitor)
  const { tools, taskContext } = await rpc.historyTools({}, { signal }) as HistoryOptions
  const privateTools = new Set(tools)
  const seen = new Set<string>()

  async function scanChat(chat: SessionInfo) {
    const prompts = tasks(client, chat, signal)
    let prompt: SessionMessageUser | undefined
    for await (const page of messages(client, chat, "assistant", signal)) {
      const calls = [...recordedCalls(chat, page)].filter(call => privateTools.has(call.tool) || githubCreation(call))
      if (taskContext) {
        for (const call of calls) {
          while (!prompt || prompt.time.created > call.created) {
            const next = await prompts.next().catch(() => undefined)
            prompt = next?.value || undefined
            if (!prompt) break
          }
          if (prompt) call.task = excerpt(prompt.text)
        }
      }
      for (let i = 0; i < calls.length; i += historyBatchSize) {
        signal.throwIfAborted()
        const batch = { sessionID: chat.id, calls: calls.slice(i, i + historyBatchSize) }
        const counts = await rpc.importHistory(batch, { signal }) as ImportCounts
        result.added += counts.added
        result.existing += counts.existing
        result.closed += counts.closed
        result.failed += counts.failed
      }
    }
  }

  let cursor: string | undefined
  do {
    signal.throwIfAborted()
    const page = await client.session.list({ archived: false, parentID: null, limit: 100, cursor }, { signal })
    for (const chat of page.data) {
      if (chat.time.archived !== undefined || chat.parentID || seen.has(chat.id)) continue
      seen.add(chat.id)
      try {
        await scanChat(chat)
        result.chats++
      } catch {
        signal.throwIfAborted()
        result.failed++
      }
    }
    if (!page.data.length || page.cursor.next === cursor) break
    cursor = page.cursor.next ?? undefined
  } while (cursor)
}

export async function scanHistory(clients: OpenCodeClient[], signal: AbortSignal): Promise<ScanResult> {
  const result = { chats: 0, added: 0, existing: 0, closed: 0, failed: 0 }
  for (const client of clients) {
    try {
      signal.throwIfAborted()
      await scanServer(client, signal, result)
    } catch {
      signal.throwIfAborted()
      result.failed++
    }
  }
  return result
}

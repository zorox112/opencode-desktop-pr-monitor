import type { Plugin } from "@opencode/plugin"
import { reviewKey } from "./adapter.ts"
import { githubCreation } from "./github.ts"

// v0.1.1 saved links without recording which action created them. Match only
// existing links to local creation receipts. Never run commands or call GitHub.
export async function creationMessages(session: Pick<Plugin.Context["session"], "get" | "context">,
  sessionID: string, signal: AbortSignal) {
  const info = await session.get({ sessionID }, { signal })
  const messages = await session.context({ sessionID }, { signal })
  const found = new Map<string, string>()
  for (const message of messages) {
    if (message.type !== "assistant") continue
    // Forks copy tool calls with new IDs but retain the original timestamps.
    if (info.fork && message.time.created <= info.time.created) continue
    for (const part of message.content) {
      if (part.type !== "tool" || part.state.status !== "completed") continue
      const { input, content, metadata } = part.state
      if (metadata?.truncated || metadata?.isError) continue
      const output = part.name === "shell" && content.length === 1 && content[0].type === "text"
        ? { exitCode: metadata?.exit, output: content[0].text } : undefined
      const ref = githubCreation({ tool: part.name, input, result: { output, content, metadata } })
      if (ref) found.set(reviewKey({ instance: "github.com", ...ref }), message.id)
    }
  }
  return found
}

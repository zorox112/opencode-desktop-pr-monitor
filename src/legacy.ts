import type { Plugin } from "@opencode/plugin"
import { reviewKey } from "./adapter.ts"
import { githubCreation } from "./github-creation.ts"
import { recordedCalls } from "./history.ts"

// v0.1.1 saved links without recording which action created them. Match only
// existing links to local creation receipts. Never run commands or call GitHub.
export async function creationMessages(session: Pick<Plugin.Context["session"], "get" | "context">,
  sessionID: string, signal: AbortSignal) {
  const info = await session.get({ sessionID }, { signal })
  const messages = await session.context({ sessionID }, { signal })
  const found = new Map<string, string>()
  for (const call of recordedCalls(info, messages)) {
    const ref = githubCreation(call)
    if (ref) found.set(reviewKey({ instance: "github.com", ...ref }), call.messageID)
  }
  return found
}

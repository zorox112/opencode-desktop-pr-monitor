import type { Plugin } from "@opencode/plugin"
import type { ReviewLink, ReviewStatus } from "./adapter.ts"

export function excerpt(text: string, branch?: string) {
  const lines = text.replace(/```[\s\S]*?(?:```|$)/g, "")
    .replace(/-----BEGIN [^\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\n]*PRIVATE KEY-----|$)/g, "")
    .split(/\r?\n/)
    .filter(line => !/(?:password|secret|token|api[_-]?key|пароль|токен)\s*[:=]|Bearer\s+\S+/i.test(line))
  // One prompt can enumerate several PRs. Prefer the item for this branch.
  const item = branch && lines.find(line => /^\s*(?:\d+[.)]|[-*])\s/.test(line) && line.split(/[\s`'":,;]+/).includes(branch))
  return (item || lines.join(" ")).replace(/\s+/g, " ").trim().slice(0, 400)
}

export async function taskContext(session: Pick<Plugin.Context["session"], "context">, link: ReviewLink,
  status: ReviewStatus, signal: AbortSignal) {
  if (!link.createdIn) return
  const messages = await session.context({ sessionID: link.sessionID }, { signal })
  let prompt = ""
  for (const message of messages) {
    if (message.type === "user") prompt = message.text
    if (message.type === "assistant" && message.id === link.createdIn) return excerpt(prompt, status.branch) || undefined
  }
}

import type { SessionMessageAssistant, SessionMessageInfo } from "@opencode/client"
import type { Plugin } from "@opencode/plugin"
import type { ReviewLink, ReviewStatus } from "./adapter.ts"
import { githubWrite } from "./github.ts"

export type TaskContext = { original?: string; update?: string }

function excerpt(text: string, branch?: string) {
  const lines = text.replace(/```[\s\S]*?(?:```|$)/g, "")
    .replace(/-----BEGIN [^\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\n]*PRIVATE KEY-----|$)/g, "")
    .split(/\r?\n/)
    .filter(line => !/(?:password|secret|token|api[_-]?key|пароль|токен)\s*[:=]|Bearer\s+\S+/i.test(line))
  // One prompt can enumerate several PRs. Prefer the item for this branch.
  const item = branch && lines.find(line => /^\s*(?:\d+[.)]|[-*])\s/.test(line) && line.split(/[\s`'":,;]+/).includes(branch))
  return (item || lines.join(" ")).replace(/\s+/g, " ").trim().slice(0, 400)
}

// v0.1.1 links lack message IDs. Recover context only for an already linked
// GitHub PR with a matching creation receipt or a push of its current head.
function legacyAction(message: SessionMessageAssistant, link: ReviewLink, status: ReviewStatus) {
  for (const part of message.content) {
    if (part.type !== "tool" || part.state.status !== "completed") continue
    const { input, content, metadata } = part.state
    if (metadata?.truncated || metadata?.isError) continue
    const output = part.name === "shell" && content.length === 1 && content[0].type === "text"
      ? { exitCode: metadata?.exit, output: content[0].text } : undefined
    const write = githubWrite({ tool: part.name, input, result: { output, content, metadata } })
    if (write?.kind === "create" && write.ref.scope === link.scope && write.ref.id === link.id) return "original"
    if (write?.kind === "push" && write.scope === link.scope && status.branch === write.branch &&
      status.revision.startsWith(write.revision)) return "update"
  }
}

function tasks(messages: SessionMessageInfo[], link: ReviewLink, status: ReviewStatus) {
  let prompt = ""
  const result: { kind: keyof TaskContext; time: number; text: string }[] = []
  for (const message of messages) {
    if (message.type === "user") prompt = message.text
    if (!prompt || message.type !== "assistant") continue
    let kind: keyof TaskContext | undefined
    if (message.id === link.createdIn) kind = "original"
    else if (message.id === link.updatedIn) kind = "update"
    else if (!link.createdIn && link.instance === "github.com") {
      kind = legacyAction(message, link, status)
      if (kind === "update" && link.updatedIn) continue
    }
    if (!kind) continue
    const text = excerpt(prompt, status.branch)
    if (text) result.push({ kind, time: message.time.created, text })
  }
  return result
}

export async function taskContext(session: Pick<Plugin.Context["session"], "context">, links: ReviewLink[],
  status: ReviewStatus, signal: AbortSignal): Promise<TaskContext | undefined> {
  const sources = await Promise.all(links.map(async link => {
    try {
      const messages = await session.context({ sessionID: link.sessionID }, { signal })
      return tasks(messages, link, status)
    } catch {
      // A removed chat or unavailable history must not block a comment.
      return []
    }
  }))
  const sorted = sources.flat().sort((a, b) => a.time - b.time)
  const original = sorted.find(task => task.kind === "original")?.text
  const update = sorted.reverse().find(task => task.kind === "update")?.text
  if (original || update) return { original, update: update !== original ? update : undefined }
}

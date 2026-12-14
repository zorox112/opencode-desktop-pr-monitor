import { object, text, type ToolResult } from "./adapter.ts"
import { repo } from "./github-url.ts"

// Inspect the completed invocation, never re-run it. Reject compound shell syntax:
// in "gh pr view ...; echo <url>" the final exit code says nothing about creation.
function cliCreate(call: ToolResult) {
  const { input, result } = call
  if (!object(input) || !text(input.command) || input.background) return
  if (object(result.metadata) && result.metadata.truncated) return
  const shell = result.output
  if (!object(shell) || shell.exitCode !== 0 || !text(shell.output)) return
  const cmd = input.command.trim().replace(/\\\r?\n/g, "")
  // Keep quoted flags (including "--dry-run") and spaces in titles and bodies.
  const words: string[] = []
  const tokens = /[ \t]+|'([^']*)'|"((?:\\.|[^"\\`$])*)"|([^ \t\r\n;&|<>()`$\\'"]+)/y
  let separated = true
  while (tokens.lastIndex < cmd.length) {
    const token = tokens.exec(cmd)
    if (!token) return
    const word = token[1] ?? token[2] ?? token[3]
    if (word === undefined) { separated = true; continue }
    if (separated) words.push(word)
    else words[words.length - 1] += word
    separated = false
  }
  if (words.shift()?.split("/").at(-1) !== "gh") return
  if (words[0] === "--repo" || words[0] === "-R") words.splice(0, 2)
  if (words.shift() !== "pr" || words.shift() !== "create" || words.some(w => /^(?:--dry-run|--web|-w)(?:=|$)/.test(w))) return
  const urls = [...shell.output.matchAll(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?\s*$/gm)]
  if (urls.length === 1) return { scope: urls[0][1].toLowerCase(), id: urls[0][2] }
}

// OpenCode emits the concrete MCP invocation even when the agent uses Code Mode.
// Only accept a structured mutation receipt matching the requested repository.
function mcpCreate({ input, result }: ToolResult) {
  if (!object(input) || !text(input.owner) || !text(input.repo) || !text(input.head) || !text(input.base)) return
  const scope = `${input.owner}/${input.repo}`.toLowerCase()
  if (!repo.test(scope)) return
  let payload = result.output
  if (payload === undefined) {
    const content = result.content
    if (Array.isArray(content) && content.length === 1 && content[0]?.type === "text") payload = content[0].text
    else if (text(content)) payload = content
  }
  if (text(payload)) {
    try { payload = JSON.parse(payload) } catch { return }
  }
  const denied = (value: Record<string, unknown>) => value.error || value.isError || value.created === false ||
    value.success === false || value.existing === true ||
    (value.outcome !== undefined && String(value.outcome).toLowerCase() !== "created")
  if (!object(payload) || denied(payload)) return
  const pr = payload.pull_request ?? payload.pullRequest ?? payload
  if (!object(pr) || denied(pr) || (pr.state !== undefined && String(pr.state).toLowerCase() !== "open")) return
  const [owner, branch] = input.head.includes(":") ? input.head.split(":") : [input.owner, input.head]
  if (!owner || !branch) return
  for (const part of [pr, payload]) {
    const head = object(part.head) ? part.head.ref : part.head ?? part.headRefName
    const base = object(part.base) ? part.base.ref : part.base ?? part.baseRefName
    if (head !== undefined && head !== input.head && head !== branch) return
    if (base !== undefined && base !== input.base) return
    if (object(part.head)) {
      const { repo, label } = part.head
      if (text(label) && label !== `${owner}:${branch}`) return
      if (object(repo)) {
        if (text(repo.full_name) && repo.full_name.split("/")[0].toLowerCase() !== owner.toLowerCase()) return
        if (object(repo.owner) && text(repo.owner.login) && repo.owner.login.toLowerCase() !== owner.toLowerCase()) return
      }
    }
    if (object(part.base) && object(part.base.repo) && text(part.base.repo.full_name) &&
      part.base.repo.full_name.toLowerCase() !== scope) return
  }
  const url = pr.html_url ?? pr.url
  const parts = text(url) && /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?$/.exec(url)
  if (!parts || parts[1].toLowerCase() !== scope || (pr.number !== undefined && String(pr.number) !== parts[2])) return
  return { scope, id: parts[2] }
}

export function githubCreation(call: ToolResult) {
  if (call.tool === "github_create_pull_request") return mcpCreate(call)
  if (call.tool === "shell") return cliCreate(call)
}

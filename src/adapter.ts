export type ReviewRef = { scope: string; id: string }
export type Target = ReviewRef & { instance: string }
// Assistant message IDs, never the text of the conversation.
export type ReviewLink = Target & { sessionID: string; createdIn?: string; updatedIn?: string }
export type ReviewRun = { revision: string; runID: string }
export type ReviewEvidence = { title: string; log: string; diff?: string }
export type ReviewStatus = {
  revision: string
  runID?: string
  state: "open" | "merged" | "closed" | "unknown"
  ci: "pending" | "passed" | "failed" | "unknown"
  hasIssues?: boolean
  issueSummary?: string
  title?: string
  branch?: string
}
export type ToolResult = {
  tool: string
  input: unknown
  result: { output?: unknown; metadata?: unknown; content?: unknown }
}
export type Receipt = { outcome: "created" | "updated" | "existing"; ref: ReviewRef }
type ToolNames = string | readonly string[]
export interface ReviewAdapter {
  readonly instance: string
  readonly createTool: ToolNames
  readonly updateTool?: ToolNames
  url?(ref: ReviewRef): string | undefined
  receipt(call: ToolResult, signal: AbortSignal): Receipt | undefined | Promise<Receipt | undefined>
  status(ref: ReviewRef, signal: AbortSignal): Promise<ReviewStatus>
  evidence?(ref: ReviewRef, run: ReviewRun, signal: AbortSignal): Promise<ReviewEvidence | undefined>
}

export const reviewKey = (r: Target) => [r.instance, r.scope, r.id].map(encodeURIComponent).join("/")
export const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
export const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0

export function validLink(v: unknown): v is ReviewLink {
  return object(v) && text(v.instance) && text(v.sessionID) && text(v.scope) && text(v.id) &&
    [v.createdIn, v.updatedIn].every(id => id === undefined || text(id))
}

export function validStatus(v: unknown): v is ReviewStatus {
  return object(v) && typeof v.revision === "string" &&
    typeof v.state === "string" && ["open", "merged", "closed", "unknown"].includes(v.state) &&
    typeof v.ci === "string" && ["pending", "passed", "failed", "unknown"].includes(v.ci) &&
    (v.hasIssues === undefined || typeof v.hasIssues === "boolean") &&
    [v.title, v.runID, v.issueSummary, v.branch].every(x => x === undefined || typeof x === "string")
}

export async function confirmedLink(adapter: ReviewAdapter, event: ToolResult & { sessionID: string; messageID?: string },
  signal: AbortSignal): Promise<ReviewLink | undefined> {
  const matches = (tools?: ToolNames) => typeof tools === "string" ? event.tool === tools : tools?.includes(event.tool)
  if (!matches(adapter.createTool) && !matches(adapter.updateTool)) return
  const { metadata, output } = event.result
  if (object(metadata) && (metadata.truncated || metadata.isError)) return
  if (object(output) && output.isError) return
  if (event.tool === "shell" && (!object(event.input) || event.input.background || !object(output) || output.exitCode !== 0)) return
  const receipt = await adapter.receipt(event, signal)
  if (receipt?.outcome !== "created" && receipt?.outcome !== "updated") return
  if (!matches(receipt.outcome === "created" ? adapter.createTool : adapter.updateTool ?? adapter.createTool)) return
  const link: ReviewLink = { instance: adapter.instance, scope: receipt.ref?.scope, id: receipt.ref?.id, sessionID: event.sessionID }
  if (text(event.messageID)) link[receipt.outcome === "created" ? "createdIn" : "updatedIn"] = event.messageID
  if (validLink(link)) return link
}

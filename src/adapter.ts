export type ReviewRef = { scope: string; id: string }
export type Target = ReviewRef & { instance: string }
// Older links may lack the assistant message ID for the creation receipt.
export type ReviewLink = Target & { sessionID: string; createdIn?: string }
export type ReviewRun = { revision: string; runID: string }
export type ReviewEvidence = { title: string; log: string; diff?: string }
export type ReviewStatus = {
  revision: string
  runID?: string
  state: "open" | "merged" | "closed" | "unknown"
  // "manual" means the pipeline is blocked, not just that an optional job can be run.
  ci: "pending" | "manual" | "passed" | "failed" | "unknown"
  hasConflicts?: boolean // Confirmed merge conflicts with the target branch.
  hasIssues?: boolean
  draft?: boolean // GitLab draft / GitHub isDraft, independent of CI and approvals.
  approved?: boolean // At least one current approval; omit for services without approval data.
  issueSummary?: string
  title?: string
  branch?: string
}
export type ToolResult = {
  tool: string
  input: unknown
  result: { output?: unknown; metadata?: unknown; content?: unknown }
}
export type Receipt = { outcome: "created"; ref: ReviewRef }
type ToolNames = string | readonly string[]
export interface ReviewAdapter {
  readonly instance: string
  readonly createTool: ToolNames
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
    (v.createdIn === undefined || text(v.createdIn))
}

export function validStatus(v: unknown): v is ReviewStatus {
  return object(v) && typeof v.revision === "string" &&
    typeof v.state === "string" && ["open", "merged", "closed", "unknown"].includes(v.state) &&
    typeof v.ci === "string" && ["pending", "manual", "passed", "failed", "unknown"].includes(v.ci) &&
    (v.hasIssues === undefined || typeof v.hasIssues === "boolean") &&
    (v.hasConflicts === undefined || typeof v.hasConflicts === "boolean") &&
    (v.draft === undefined || typeof v.draft === "boolean") &&
    (v.approved === undefined || typeof v.approved === "boolean") &&
    [v.title, v.runID, v.issueSummary, v.branch].every(x => x === undefined || typeof x === "string")
}

export async function confirmedLink(adapter: ReviewAdapter, event: ToolResult & { sessionID: string; messageID?: string },
  signal: AbortSignal): Promise<ReviewLink | undefined> {
  const tools = adapter.createTool
  if (typeof tools === "string" ? event.tool !== tools : !tools.includes(event.tool)) return
  const { metadata, output } = event.result
  if (object(metadata) && (metadata.truncated || metadata.isError)) return
  if (object(output) && output.isError) return
  if (event.tool === "shell" && (!object(event.input) || event.input.background || !object(output) || output.exitCode !== 0)) return
  const receipt = await adapter.receipt(event, signal)
  if (receipt?.outcome !== "created") return
  const link: ReviewLink = { instance: adapter.instance, scope: receipt.ref?.scope, id: receipt.ref?.id, sessionID: event.sessionID }
  if (text(event.messageID)) link.createdIn = event.messageID
  if (validLink(link)) return link
}

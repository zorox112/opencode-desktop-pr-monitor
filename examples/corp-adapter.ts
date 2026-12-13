// Пример внутренней СКВ. Команды corp и названия полей условные.
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import type { ReviewAdapter, ReviewRef } from "../src/adapter.ts"

export const corp: ReviewAdapter = {
  instance: "review.corp.example",
  createTool: "shell",
  updateTool: "shell",
  url: ref => `https://review.corp.example/${encodeURIComponent(ref.scope)}/reviews/${encodeURIComponent(ref.id)}`,

  // Агент уже выполнил команду. Повторно создавать или обновлять ревью не нужно.
  receipt({ input, result }) {
    if (!object(input) || input.background || !text(input.command)) return
    const cmd = /^corp review (create|publish (CR-\d+)) --json$/.exec(input.command.trim())
    if (!cmd) return

    // В OpenCode 2.4.2 даже завершившийся с ошибкой shell может иметь status: "completed".
    const shell = result.output
    if (!object(shell) || shell.exitCode !== 0 || !text(shell.output)) return
    if (object(result.metadata) && result.metadata.truncated) return
    let data: unknown
    try { data = JSON.parse(shell.output) } catch { return }
    if (!object(data) || !text(data.space) || !text(data.reviewID) || !/^CR-\d+$/.test(data.reviewID)) return

    const ref = { scope: data.space, id: data.reviewID }
    if (cmd[1] === "create" && data.outcome === "CREATED") return { outcome: "created", ref }
    if (cmd[2] === ref.id && data.outcome === "REVISION_PUBLISHED") return { outcome: "updated", ref }
  },

  async status(ref, signal) {
    const r = await read("status", ref, signal)
    if (!text(r.revision)) throw new Error("СКВ не вернула ревизию")
    return {
      revision: r.revision,
      runID: text(r.runID) ? r.runID : undefined, // Например, «842.2» — вторая попытка запуска 842.
      state: map(r.state, { OPEN: "open", LANDED: "merged", ABANDONED: "closed" }),
      ci: map(r.ci, { QUEUED: "pending", RUNNING: "pending", SUCCESS: "passed", FAILURE: "failed" }),
      hasIssues: typeof r.hasIssues === "boolean" ? r.hasIssues : undefined,
      issueSummary: text(r.issueSummary) ? r.issueSummary : undefined,
      title: text(r.title) ? r.title : undefined,
    }
  },

  // Этот метод можно убрать, если CI не отдаёт логи.
  async evidence(ref, run, signal) {
    const r = await read("failure", ref, signal, [`--revision=${run.revision}`, `--run=${run.runID}`])
    if (r.revision !== run.revision || r.runID !== run.runID || !text(r.log)) return
    return { title: text(r.title) ? r.title : ref.id, log: r.log, diff: text(r.diff) ? r.diff : undefined }
  },
}

// Фоновые запросы только на чтение, через уже настроенный CLI на сервере OpenCode.
const exec = promisify(execFile)
async function read(command: "status" | "failure", ref: ReviewRef, signal: AbortSignal, extra: string[] = []) {
  const args = ["review", command, `--space=${ref.scope}`, `--id=${ref.id}`, ...extra, "--json"]
  const { stdout } = await exec("corp", args, { signal, timeout: 10_000, maxBuffer: 256 * 1024 })
  const r: unknown = JSON.parse(stdout)
  if (!object(r) || r.space !== ref.scope || r.reviewID !== ref.id) throw new Error("Ответ не соответствует ревью")
  return r
}

function map<T extends string>(value: unknown, states: Record<string, T>) {
  return typeof value === "string" && Object.hasOwn(states, value) ? states[value] : "unknown"
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0

export default corp

// Один файл: укажите его путь в options.adapterPath.
// Замените условные команды corp и поля ответа на команды и поля вашей СКВ.
import { execFile } from "node:child_process"
import { promisify } from "node:util"

export default {
  instance: "review.corp.example",
  createTool: "shell",
  url: ref => `https://review.corp.example/${encodeURIComponent(ref.scope)}/reviews/${encodeURIComponent(ref.id)}`,

  // Агент уже выполнил команду. Проверяем только результат создания ревью.
  /** @returns {{ outcome: "created", ref: { scope: string, id: string } } | undefined} */
  receipt({ input, result }) {
    if (!object(input) || input.background || !text(input.command)) return
    if (input.command.trim() !== "corp review create --json") return

    // В OpenCode 2.4.2 даже завершившийся с ошибкой shell может иметь status: "completed".
    const shell = result.output
    if (!object(shell) || shell.exitCode !== 0 || !text(shell.output)) return
    if (object(result.metadata) && result.metadata.truncated) return
    let data
    try { data = JSON.parse(shell.output) } catch { return }
    if (!object(data) || !text(data.space) || !text(data.reviewID) || !/^CR-\d+$/.test(data.reviewID)) return

    if (data.outcome === "CREATED") return { outcome: "created", ref: { scope: data.space, id: data.reviewID } }
  },

  async status(ref, signal) {
    const r = await read("status", ref, signal)
    if (!text(r.revision)) throw new Error("СКВ не вернула ревизию")
    return {
      revision: r.revision,
      runID: text(r.runID) ? r.runID : undefined, // Например, «842.2» — вторая попытка запуска 842.
      state: map(r.state, { OPEN: "open", LANDED: "merged", ABANDONED: "closed" }),
      // GitLab: проверяйте статус всего пайплайна MR, а не отдельных необязательных задач.
      ci: map(r.ci, { QUEUED: "pending", RUNNING: "pending", MANUAL: "manual", SUCCESS: "passed", FAILURE: "failed" }),
      // Только подтверждённый конфликт с целевой веткой, не запрет слияния по правилам.
      hasConflicts: typeof r.hasConflicts === "boolean" ? r.hasConflicts : undefined,
      hasIssues: typeof r.hasIssues === "boolean" ? r.hasIssues : undefined,
      // GitLab REST: r.draft; GitHub GraphQL: r.isDraft.
      draft: typeof r.draft === "boolean" ? r.draft : undefined,
      // Есть хотя бы один действующий апрув. Если СКВ не даёт этих данных, поле можно убрать.
      approved: typeof r.approved === "boolean" ? r.approved : undefined,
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
async function read(command, ref, signal, extra = []) {
  const args = ["review", command, `--space=${ref.scope}`, `--id=${ref.id}`, ...extra, "--json"]
  const { stdout } = await exec("corp", args, { signal, timeout: 10_000, maxBuffer: 256 * 1024 })
  const r = JSON.parse(stdout)
  if (!object(r) || r.space !== ref.scope || r.reviewID !== ref.id) throw new Error("Ответ не соответствует ревью")
  return r
}

function map(value, states) {
  return typeof value === "string" && Object.hasOwn(states, value) ? states[value] : "unknown"
}
const object = v => !!v && typeof v === "object" && !Array.isArray(v)
const text = v => typeof v === "string" && v.trim().length > 0

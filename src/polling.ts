import { reviewKey, type ReviewLink, type ReviewStatus } from "./adapter.ts"

const activeInterval = 30_000
const backgroundInterval = 5 * 60_000

// Один таймер и один запрос на ревью, даже если с ним работали в нескольких чатах.
export function createReviewPolling(
  read: (link: ReviewLink, signal: AbortSignal) => Promise<ReviewStatus>,
  publish: (link: ReviewLink, status?: ReviewStatus) => void,
  changed?: () => void,
) {
  type Job = {
    link: ReviewLink
    checked: number
    next: number
    stopped: boolean
    timer?: ReturnType<typeof setTimeout>
    pending?: AbortController
    dirty?: boolean
  }
  const jobs = new Map<string, Job>()
  const sessions = new Map<string, Set<Job>>()
  let active = new Set<string>()
  const foreground = (job: Job) => Array.from(active).some(id => sessions.get(id)?.has(job))

  function schedule(job: Job) {
    clearTimeout(job.timer)
    if (job.stopped || job.pending) return
    job.next = job.checked + (foreground(job) ? activeInterval : backgroundInterval)
    job.timer = setTimeout(() => check(job), Math.max(0, job.next - Date.now()))
  }

  function finish(job: Job, status?: ReviewStatus) {
    job.pending = undefined
    if (job.dirty) {
      job.dirty = false
      return void check(job)
    }
    job.checked = Date.now()
    job.stopped = status?.state === "merged" || status?.state === "closed"
    if (job.stopped) {
      jobs.delete(reviewKey(job.link))
      for (const [id, links] of sessions) {
        links.delete(job)
        if (!links.size) sessions.delete(id)
      }
    } else schedule(job)
    publish(job.link, status)
    changed?.()
  }

  async function check(job: Job) {
    if (job.pending || job.stopped) return
    clearTimeout(job.timer)
    const controller = new AbortController()
    job.pending = controller
    changed?.()
    let status: ReviewStatus | undefined
    try {
      status = await read(job.link, controller.signal)
    } catch {
      // При ошибке оставляем предыдущий статус до следующего опроса.
      if (!controller.signal.aborted) console.warn("PR Monitor: status unavailable for", reviewKey(job.link))
    }
    if (!controller.signal.aborted) finish(job, status)
  }

  function track(link: ReviewLink, mutation = false) {
    const key = reviewKey(link)
    let job = jobs.get(key)
    const links = sessions.get(link.sessionID) ?? new Set<Job>()
    const activate = !job || (active.has(link.sessionID) && !foreground(job))
    if (!job) {
      job = { link, checked: 0, next: 0, stopped: false }
      jobs.set(key, job)
    }
    links.add(job)
    sessions.set(link.sessionID, links)
    if (mutation && job.pending) job.dirty = true
    else if (activate || mutation) void check(job)
  }

  function focus(ids: Iterable<string>) {
    const next = new Set(ids)
    if (next.size === active.size && [...next].every(id => active.has(id))) return
    const before = new Set([...jobs.values()].filter(foreground))
    active = next
    for (const job of jobs.values()) {
      if (before.has(job) && !foreground(job)) schedule(job)
      if (!before.has(job) && foreground(job)) void check(job)
    }
    changed?.()
  }

  function timing(sessionID: string) {
    let next = Infinity
    let refreshing = false
    for (const job of sessions.get(sessionID) ?? []) {
      if (job.stopped) continue
      if (job.pending) refreshing = true
      else next = Math.min(next, job.next)
    }
    return { next, refreshing }
  }

  function refresh(sessionID: string) {
    for (const job of sessions.get(sessionID) ?? []) void check(job)
  }

  function dispose() {
    for (const job of jobs.values()) {
      clearTimeout(job.timer)
      job.pending?.abort()
    }
    jobs.clear()
    sessions.clear()
  }

  return { track, focus, timing, refresh, dispose }
}

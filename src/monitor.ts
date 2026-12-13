import type { Plugin } from "@opencode/plugin"
import { createHash } from "node:crypto"
import { confirmedLink, object, reviewKey, text, validLink, validStatus, type ReviewAdapter, type ReviewLink, type ReviewStatus, type ToolResult } from "./adapter.ts"
import { generateComment, reviewState, signature } from "./comment.ts"
import { createReviewPolling } from "./polling.ts"
import type { Chat, Note, ReviewRow, Snapshot, Sync } from "./rpc.ts"

const root = "links/v1/"
const storageKey = (link: ReviewLink) => `${root}${encodeURIComponent(link.sessionID)}/${reviewKey(link)}`

// Also release the scheduler if a third-party adapter ignores its AbortSignal.
async function bounded<T>(parent: AbortSignal, ms: number, run: (signal: AbortSignal) => Promise<T>) {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(ms)])
  signal.throwIfAborted()
  let abort!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener("abort", abort, { once: true })
  })
  try { return await Promise.race([run(signal), cancelled]) }
  finally { signal.removeEventListener("abort", abort) }
}

export function createMonitor(ctx: Pick<Plugin.Context, "storage" | "experimental" | "options">,
  adapters: Map<string, ReviewAdapter>, notify: () => void) {
  const lifetime = new AbortController()
  const { signal } = lifetime
  const chats = new Map<string, Map<string, ReviewLink>>()
  type SnapshotStatus = ReviewStatus & { issueHash?: string }
  const statuses = new Map<string, SnapshotStatus>()
  const notes = new Map<string, Note>()
  const generating = new Map<string, AbortController>()
  const stale = new Set<string>()
  const windows = new Map<string, { sessionID: string; until: number }>()
  let language = "en"
  const configured = ctx.options.model
  const model = object(configured) && text(configured.providerID) && text(configured.id)
    ? { providerID: configured.providerID, id: configured.id } : undefined

  // Serialize writes per review: an older status must never resurrect a merged PR.
  const writes = new Map<string, Promise<void>>()
  function persist(key: string, write: () => Promise<void>) {
    const task = (writes.get(key) ?? Promise.resolve()).then(write).catch(() => {
      console.warn("PR Monitor: failed to persist", key)
    })
    writes.set(key, task)
    void task.then(() => { if (writes.get(key) === task) writes.delete(key) })
    return task
  }

  function cache(key: string) {
    const snapshot = statuses.get(key)!
    const note = notes.get(key)
    const value = { ...snapshot, ...(note?.phase === "ready" && { comment: note.text }) }
    return persist(key, () => ctx.storage.set(`status/v1/${key}`, value))
  }

  function updateComment(link: ReviewLink, status: ReviewStatus) {
    const key = reviewKey(link)
    generating.get(key)?.abort()
    const request = new AbortController()
    generating.set(key, request)
    notes.set(key, { phase: "processing" })
    const adapter = adapters.get(link.instance)!
    const evidence = adapter.evidence?.bind(adapter)
    const task = bounded(request.signal, 105_000, generation => generateComment(ctx, model, language, link, status,
      generation, evidence && (run => bounded(generation, 15_000, request => evidence(link, run, request)))))
    void task.catch((): Note => ({ phase: "unavailable" })).then(note => {
      if (request.signal.aborted || signal.aborted) return
      generating.delete(key)
      notes.set(key, note)
      if (note.phase === "ready") void cache(key)
      notify()
    })
  }

  const polling = createReviewPolling(async (link, request) => {
    const adapter = adapters.get(link.instance)!
    const result = await bounded(request, 25_000, signal => adapter.status(link, signal))
    if (!validStatus(result)) throw Error("Invalid adapter response")
    return result
  }, (link, status) => {
    const key = reviewKey(link)
    if (!status) {
      stale.add(key)
      return
    }
    stale.delete(key)
    if (!reviewState(status)) {
      generating.get(key)?.abort()
      generating.delete(key)
      statuses.delete(key)
      notes.delete(key)
      for (const [id, links] of chats) {
        const row = links.get(key)
        if (!row) continue
        links.delete(key)
        if (!links.size) chats.delete(id)
        void persist(key, () => ctx.storage.remove(storageKey(row)))
      }
      void persist(key, () => ctx.storage.remove(`status/v1/${key}`))
      return
    }
    // Keep an immediately usable snapshot, without storing logs, diffs or review bodies.
    const snapshot: SnapshotStatus = { state: status.state, revision: status.revision, ci: status.ci,
      ...(reviewState(status) === "issues" && status.issueSummary && {
        issueHash: createHash("sha256").update(status.issueSummary.slice(0, 500)).digest("hex"),
      }),
      ...(status.title && { title: status.title }), ...(status.runID && { runID: status.runID }),
      ...(typeof status.hasIssues === "boolean" && { hasIssues: status.hasIssues }) }
    // Compare only the last observation: A → B → A is three distinct events.
    const previous = statuses.get(key)
    const updated = !previous || signature(previous) !== signature(status) ||
      previous.issueHash !== snapshot.issueHash || !notes.has(key)
    statuses.set(key, snapshot)
    if (updated) updateComment(link, status)
    if (updated || JSON.stringify(previous) !== JSON.stringify(snapshot)) void cache(key)
  }, notify)

  function attach(link: ReviewLink) {
    const links = chats.get(link.sessionID) ?? new Map<string, ReviewLink>()
    links.set(reviewKey(link), link)
    chats.set(link.sessionID, links)
  }

  async function restore() {
    if (await ctx.storage.get("language") === "ru") language = "ru"
    let after: string | undefined
    const saved: ReviewLink[] = []
    do {
      const page = await ctx.storage.scan({ prefix: root, after, limit: 100 })
      for (const { value } of page.entries) {
        if (!validLink(value) || !adapters.has(value.instance)) continue
        const key = reviewKey(value)
        if (!statuses.has(key)) {
          const cached = await ctx.storage.get(`status/v1/${key}`)
          if (validStatus(cached) && reviewState(cached)) {
            const { comment, ...status } = cached as ReviewStatus & { comment?: string }
            statuses.set(key, status)
            if (text(comment)) notes.set(key, { phase: "ready", text: comment })
          }
        }
        attach(value)
        saved.push(value)
      }
      after = page.next
    } while (after)
    for (const link of saved) polling.track(link)
  }

  async function observe(event: ToolResult & { sessionID: string }) {
    const results = await Promise.all([...adapters.values()].map(async adapter => {
      try {
        return await bounded(signal, 15_000, request => confirmedLink(adapter, event, request))
      } catch {
        if (!signal.aborted) console.warn("PR Monitor: receipt unavailable from", adapter.instance)
      }
    }))
    const matches = results.filter(link => link !== undefined)
    if (signal.aborted || matches.length !== 1) return
    const [link] = matches
    const task = persist(reviewKey(link), () => ctx.storage.set(storageKey(link), link))
    attach(link)
    polling.track(link, true)
    notify()
    await task
  }

  function focus() {
    for (const [id, entry] of windows) if (entry.until <= Date.now()) windows.delete(id)
    polling.focus([...windows.values()].map(w => w.sessionID))
  }
  // A closed/crashed window can't leave a chat on the fast schedule indefinitely.
  const expire = setInterval(focus, 15_000)

  function sync(input: Sync): Snapshot {
    if ((input.language === "ru" || input.language === "en") && language !== input.language) {
      const next = language = input.language
      void persist("language", () => ctx.storage.set("language", next))
    }
    if (input.active) windows.set(input.window, { sessionID: input.active, until: Date.now() + 55_000 })
    else windows.delete(input.window)
    focus()
    if (input.refresh && chats.has(input.refresh)) polling.refresh(input.refresh)
    const result: Chat[] = []
    for (const [id, links] of chats) {
      const { next, refreshing } = polling.timing(id)
      const rows: ReviewRow[] = []
      for (const [key, link] of links) {
        const status = statuses.get(key)
        const state = status ? reviewState(status) : "unknown"
        if (!state) continue
        const number = link.instance === "github.com" ? `#${link.id}` : link.id
        rows.push({ key, instance: link.instance, scope: link.scope, number, title: status?.title || link.scope,
          state, stale: stale.has(key), ...(notes.has(key) && { note: notes.get(key) }) })
      }
      if (rows.length) result.push({ id, next: Number.isFinite(next) ? next : 0, refreshing, rows })
    }
    return { now: Date.now(), chats: result }
  }
  async function dispose() {
    clearInterval(expire)
    lifetime.abort()
    for (const request of generating.values()) request.abort()
    polling.dispose()
    await Promise.all(writes.values())
  }
  return { restore, observe, sync, dispose }
}

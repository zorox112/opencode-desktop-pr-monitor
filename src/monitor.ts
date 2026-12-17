import type { Plugin } from "@opencode/plugin"
import { confirmedLink, object, reviewKey, text, validLink, validStatus, type ReviewAdapter, type ReviewLink, type ReviewStatus, type ToolResult } from "./adapter.ts"
import { generateComment, reviewState } from "./comment.ts"
import { belongsToChat, type HistoryBatch, type ImportCounts } from "./history.ts"
import { creationMessages } from "./legacy.ts"
import { createReviewPolling } from "./polling.ts"
import { taskContext } from "./task-context.ts"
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

export function createMonitor(ctx: Pick<Plugin.Context, "storage" | "experimental" | "options" | "session">,
  adapters: Map<string, ReviewAdapter>, notify: () => void) {
  const lifetime = new AbortController()
  const { signal } = lifetime
  const chats = new Map<string, Map<string, ReviewLink>>()
  const urls = new Map<string, string>()
  const statuses = new Map<string, ReviewStatus>()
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

  function updateComment(link: ReviewLink, status: ReviewStatus, historicalTask?: string) {
    const key = reviewKey(link)
    generating.get(key)?.abort()
    const request = new AbortController()
    generating.set(key, request)
    notes.set(key, { phase: "processing" })
    const adapter = adapters.get(link.instance)!
    const evidence = adapter.evidence?.bind(adapter)
    const task = bounded(request.signal, 105_000, generation => {
      const context = ctx.options.taskContext === true
        ? bounded(generation, 4_000, signal => taskContext(ctx.session, link, status, signal))
          .then(task => task ?? historicalTask, () => historicalTask)
        : undefined
      return generateComment(ctx, model, language, link, status, generation, context,
        evidence && (run => bounded(generation, 15_000, request => evidence(link, run, request))))
    })
    void task.catch((): Note => ({ phase: "unavailable" })).then(note => {
      if (request.signal.aborted || signal.aborted) return
      generating.delete(key)
      notes.set(key, note)
      if (note.phase === "ready") void cache(key)
      notify()
    })
  }

  async function readStatus(link: ReviewLink, request: AbortSignal) {
    const adapter = adapters.get(link.instance)!
    const result = await bounded(request, 25_000, signal => adapter.status(link, signal))
    if (!validStatus(result)) throw Error("Invalid adapter response")
    return result
  }

  function publish(link: ReviewLink, status?: ReviewStatus, historicalTask?: string) {
    const key = reviewKey(link)
    if (!status) {
      stale.add(key)
      return
    }
    stale.delete(key)
    const state = reviewState(status)
    if (!state) {
      generating.get(key)?.abort()
      generating.delete(key)
      statuses.delete(key)
      urls.delete(key)
      notes.delete(key)
      const links = chats.get(link.sessionID)!
      links.delete(key)
      if (!links.size) chats.delete(link.sessionID)
      void persist(key, () => ctx.storage.remove(storageKey(link)))
      void persist(key, () => ctx.storage.remove(`status/v1/${key}`))
      return
    }
    // Keep an immediately usable snapshot, without storing logs, diffs or review bodies.
    const snapshot: ReviewStatus = { state: status.state, revision: status.revision, ci: status.ci,
      ...(status.title && { title: status.title }),
      ...(typeof status.hasConflicts === "boolean" && { hasConflicts: status.hasConflicts }),
      ...(typeof status.draft === "boolean" && { draft: status.draft }),
      ...(typeof status.approved === "boolean" && { approved: status.approved }),
      ...(typeof status.hasIssues === "boolean" && { hasIssues: status.hasIssues }) }
    // Only the displayed state triggers research, even across a reload or a failed generation.
    const previous = statuses.get(key)
    statuses.set(key, snapshot)
    if (!previous || reviewState(previous) !== state) updateComment(link, status, historicalTask)
    if (JSON.stringify(previous) !== JSON.stringify(snapshot)) void cache(key)
  }
  const polling = createReviewPolling(readStatus, publish, notify)

  function attach(link: ReviewLink, checked = false) {
    if (!polling.track(link, checked)) return false
    const links = chats.get(link.sessionID) ?? new Map<string, ReviewLink>()
    const key = reviewKey(link)
    links.set(key, link)
    chats.set(link.sessionID, links)
    try {
      const url = adapters.get(link.instance)?.url?.({ scope: link.scope, id: link.id })
      if (text(url)) urls.set(key, url)
    } catch {
      // An optional link formatter cannot interrupt tracking.
    }
    return true
  }

  async function restore() {
    if (await ctx.storage.get("language") === "ru") language = "ru"
    let after: string | undefined
    const saved: ReviewLink[] = []
    // Older versions shared a status and comment across several chat links.
    const references = new Map<string, number>()
    do {
      const page = await ctx.storage.scan({ prefix: root, after, limit: 100 })
      for (const { value } of page.entries) {
        if (!validLink(value) || !adapters.has(value.instance)) continue
        saved.push(value)
        const key = reviewKey(value)
        references.set(key, (references.get(key) ?? 0) + 1)
      }
      after = page.next
    } while (after)

    // Validate unmarked GitHub links once per chat, including when a fork
    // contains a copy of the parent's creation receipt. No model calls here.
    const legacy = new Map<string, Map<string, string> | undefined>()
    for (const value of saved) {
      const { sessionID, instance, scope, id } = value
      const key = reviewKey(value)
      let { createdIn } = value
      if (!createdIn) {
        if (instance !== "github.com") continue
        if (!legacy.has(sessionID)) {
          const found = await bounded(signal, 4_000, s => creationMessages(ctx.session, sessionID, s)).catch(() => undefined)
          legacy.set(sessionID, found)
        }
        const found = legacy.get(sessionID)
        if (!found) continue // Retain the record for a later reload if history is unavailable.
        createdIn = found.get(key)
        if (!createdIn) {
          const remaining = references.get(key)! - 1
          references.set(key, remaining)
          await persist(key, async () => {
            await ctx.storage.remove(storageKey(value))
            if (!remaining) await ctx.storage.remove(`status/v1/${key}`)
          })
          continue
        }
      }
      const link = { sessionID, instance, scope, id, createdIn }
      if (!value.createdIn || "updatedIn" in value) await persist(key, () => ctx.storage.set(storageKey(link), link))
      const cached = await ctx.storage.get(`status/v1/${key}`)
      if (validStatus(cached) && reviewState(cached)) {
        const { comment, ...status } = cached as ReviewStatus & { comment?: string }
        statuses.set(key, status)
        notes.set(key, text(comment) ? { phase: "ready", text: comment } : { phase: "unavailable" })
      }
      attach(link)
    }
  }

  async function identify(event: ToolResult & { sessionID: string; messageID?: string }, parent: AbortSignal,
    counts?: ImportCounts) {
    let unavailable = false
    const results = await Promise.all([...adapters.values()].map(async adapter => {
      try {
        return await bounded(parent, 15_000, request => confirmedLink(adapter, event, request))
      } catch {
        unavailable = true
        if (!parent.aborted) console.warn("PR Monitor: receipt unavailable from", adapter.instance)
      }
    }))
    const matches = results.filter(link => link !== undefined)
    if (!parent.aborted && matches.length === 1) return matches[0]
    if (unavailable && counts) counts.failed++
  }

  async function remember(link: ReviewLink, initial?: ReviewStatus, historicalTask?: string) {
    if (signal.aborted || !attach(link, !!initial)) return false
    const task = persist(reviewKey(link), () => ctx.storage.set(storageKey(link), link))
    if (initial) publish(link, initial, historicalTask)
    notify()
    await task
    return true
  }

  async function observe(event: ToolResult & { sessionID: string; messageID?: string }) {
    const link = await identify(event, signal)
    if (link) await remember(link)
  }

  // The window can prefilter GitHub receipts locally. Private adapters execute
  // only here on the server, including when inspecting stored tool results.
  const tools = new Set([...adapters.values()].filter(a => a.instance !== "github.com").flatMap(a => a.createTool))
  const historyTools = () => ({ tools: [...tools], taskContext: ctx.options.taskContext === true })
  const importing = new Map<string, Promise<ReviewStatus>>()

  async function importHistory({ sessionID, calls }: HistoryBatch, request: AbortSignal): Promise<ImportCounts> {
    const counts = { added: 0, existing: 0, closed: 0, failed: 0 }
    const scan = AbortSignal.any([signal, request])
    // The user can archive a chat between listing it and processing this page.
    const activeChat = async () => {
      const chat = await ctx.session.get({ sessionID }, { signal: scan })
      if (chat.time.archived === undefined && !chat.parentID) return chat
    }
    const chat = await activeChat()
    if (!chat) return counts
    for (const { task, ...call } of calls) {
      scan.throwIfAborted()
      if (!belongsToChat(chat, call.created) || !text(call.messageID)) continue
      const link = await identify({ ...call, sessionID }, scan, counts)
      if (!link) continue
      const key = reviewKey(link)
      if (polling.has(key)) { counts.existing++; continue }
      try {
        // Check before attaching: even briefly displaying a merged PR would
        // start a poller and could trigger a comment. Share checks across windows.
        let pending = importing.get(key)
        if (!pending) {
          pending = readStatus(link, signal).finally(() => importing.delete(key))
          importing.set(key, pending)
        }
        const status = await pending
        scan.throwIfAborted()
        if (status.state === "merged" || status.state === "closed") counts.closed++
        else if (status.state !== "open") counts.failed++
        else {
          // A slow provider check may have outlived the chat or the scan.
          if (!await activeChat()) break
          scan.throwIfAborted()
          if (await remember(link, status, task)) counts.added++
          else counts.existing++
        }
      } catch {
        scan.throwIfAborted()
        counts.failed++
      }
    }
    return counts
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
          state, stale: stale.has(key), ...(urls.has(key) && { url: urls.get(key) }),
          ...(notes.has(key) && { note: notes.get(key) }) })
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
  return { restore, observe, historyTools, importHistory, sync, dispose }
}

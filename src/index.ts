import type { Plugin } from "@opencode/plugin"
import type { HistoryBatch } from "./history.ts"
import { loadAdapters } from "./load-adapters.ts"
import { createMonitor } from "./monitor.ts"
import { monitor, type Sync } from "./rpc.ts"

// OpenCode instantiates server plugins per location, but storage and RPC events
// span the server. Share only this plugin's scheduler across those instances.
type Host = { ctx: Plugin.Context; emit?: () => Promise<void> }
type Service = {
  bundle: string
  adapterVersion: string
  hosts: Set<Host>
  ready: Promise<ReturnType<typeof createMonitor>>
  stop(): void
}
const bundle = new URL(import.meta.url).pathname

async function shutdown(server: Service) {
  server.stop()
  const instance = await server.ready.catch(() => undefined)
  await instance?.dispose()
}

function service(loaded: Awaited<ReturnType<typeof loadAdapters>>, previous?: Service): Service {
  const hosts = previous?.hosts ?? new Set<Host>()
  const current = () => Array.from(hosts).at(-1)!
  let event: ReturnType<typeof setTimeout> | undefined
  const notify = () => {
    if (event || !hosts.size) return
    event = setTimeout(() => {
      event = undefined
      void current()?.emit?.().catch(() => {})
    }, 25)
  }
  const drained = previous ? shutdown(previous) : Promise.resolve()
  const ready = drained.then(async () => {
    const instance = createMonitor({
      get storage() { return current().ctx.storage },
      get session() { return current().ctx.session },
      get experimental() { return current().ctx.experimental },
      get options() { return current().ctx.options },
    }, loaded.adapters, notify)
    try {
      await instance.restore()
      return instance
    } catch (error) {
      await instance.dispose()
      throw error
    }
  })
  return { bundle, adapterVersion: loaded.version, hosts, ready, stop: () => clearTimeout(event) }
}
const shared = Symbol.for("opencode-desktop-pr-monitor.service.v1")
const runtime = globalThis as typeof globalThis & { [shared]?: ReturnType<typeof service> }

export default {
  id: monitor.id,
  async setup(ctx) {
    const host: Host = { ctx }
    const loaded = await loadAdapters(ctx.options.adapterPath)
    for (const error of loaded.errors) console.warn("PR Monitor:", error)
    const server = runtime[shared] ??= service(loaded)
    // Locations can overlap during /reload. Replace the shared scheduler once
    // when the bundle, adapter path or adapter contents change.
    if (server.bundle !== bundle || server.adapterVersion !== loaded.version) Object.assign(server, service(loaded, server))
    server.hosts.add(host)
    const cleanup = async () => {
      server.hosts.delete(host)
      if (server.hosts.size) return
      delete runtime[shared]
      await shutdown(server)
    }
    try {
      await server.ready
      const registration = await ctx.rpc.register(monitor, {
        sync: async input => (await server.ready).sync(input as Sync),
        historyTools: async () => (await server.ready).historyTools(),
        importHistory: async (input, call) => (await server.ready).importHistory(input as HistoryBatch, call.signal),
      })
      host.emit = () => registration.events.emit("changed", {})
      await ctx.tool.hook("execute.after", async event => {
        if (event.status === "completed") await (await server.ready).observe(event)
      })
      return cleanup
    } catch (error) {
      await cleanup()
      throw error
    }
  },
} satisfies Plugin.Plugin

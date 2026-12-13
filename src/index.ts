import type { Plugin } from "@opencode/plugin"
import { loadAdapters } from "./load-adapters.ts"
import { createMonitor } from "./monitor.ts"
import { monitor, type Sync } from "./rpc.ts"

// OpenCode instantiates server plugins per location, but storage and RPC events
// span the server. Share only this plugin's scheduler across those instances.
type Host = { ctx: Plugin.Context; emit?: () => Promise<void> }
type Service = {
  bundle: string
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

function service(previous?: Service): Service {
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
  const ready = drained.then(loadAdapters).then(async ({ adapters, errors }) => {
    for (const error of errors) console.warn("PR Monitor:", error)
    const instance = createMonitor({
      get storage() { return current().ctx.storage },
      get session() { return current().ctx.session },
      get experimental() { return current().ctx.experimental },
      get options() { return current().ctx.options },
    }, adapters, notify)
    try {
      await instance.restore()
      return instance
    } catch (error) {
      await instance.dispose()
      throw error
    }
  })
  return { bundle, hosts, ready, stop: () => clearTimeout(event) }
}
const shared = Symbol.for("opencode-desktop-pr-monitor.service.v1")
const runtime = globalThis as typeof globalThis & { [shared]?: ReturnType<typeof service> }

export default {
  id: monitor.id,
  async setup(ctx) {
    const host: Host = { ctx }
    const server = runtime[shared] ??= service()
    // Locations can overlap during a package update. Retire the old scheduler
    // before restoring its cache, keeping the registry used by existing hosts.
    if (server.bundle !== bundle) Object.assign(server, service(server))
    server.hosts.add(host)
    const cleanup = async () => {
      server.hosts.delete(host)
      if (server.hosts.size) return
      delete runtime[shared]
      await shutdown(server)
    }
    try {
      await server.ready
      const registration = await ctx.rpc.register(monitor, { sync: async input => (await server.ready).sync(input as Sync) })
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

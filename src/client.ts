import { createEffect, createSignal, onCleanup, untrack } from "solid-js"
import type { Context } from "@opencode/plugin/gui"
import { monitor, type Chat, type Snapshot } from "./rpc.ts"

export function connect(ctx: Context) {
  const windowID = crypto.randomUUID()
  const [visible, setVisible] = createSignal(!document.hidden)
  const [servers, setServers] = createSignal<Record<string, Map<string, Chat>>>({})
  const refreshers = new Map<string, (id?: string) => void>()
  const visibility = () => setVisible(!document.hidden)
  document.addEventListener("visibilitychange", visibility)
  onCleanup(() => document.removeEventListener("visibilitychange", visibility))

  createEffect(() => {
    for (const id of ctx.servers.list()) {
      const server = ctx.servers.get(id)
      if (!server?.connected) continue
      const rpc = server.client.rpc(monitor)
      let serial = 0
      let disposed = false
      let failures = 0
      let retry: ReturnType<typeof setTimeout> | undefined
      const publish = (data: Map<string, Chat>) => setServers(prev => ({ ...prev, [id]: data }))
      const sync = async (refresh?: string) => {
        const seq = ++serial
        const current = ctx.sessions.current()
        const active = visible() && current?.server.id === id ? current.id : ""
        const language = ctx.locale.locale().startsWith("ru") ? "ru" : "en"
        try {
          const result = await rpc.sync({ window: windowID, active, language, ...(refresh && { refresh }) }) as Snapshot
          if (disposed || serial !== seq) return
          failures = 0
          clearTimeout(retry)
          // Keep the countdown on the client's clock even for a remote server.
          const offset = Date.now() - result.now
          publish(new Map(result.chats.map(chat => [chat.id, { ...chat, next: chat.next + offset }])))
        } catch {
          if (disposed || serial !== seq) return
          // A location can start accepting RPC before its plugins have registered.
          // Keep the last snapshot on screen during short restarts.
          clearTimeout(retry)
          if (++failures <= 4) retry = setTimeout(changed, 200 * 2 ** (failures - 1))
          else publish(new Map())
        }
      }
      const changed = () => { void untrack(() => sync()) }
      const off = rpc.events.on("changed", changed)
      refreshers.set(id, sync)
      createEffect(() => { void sync() })
      // Only a lightweight RPC snapshot/lease, never a request to the review provider.
      const heartbeat = setInterval(changed, 20_000)
      onCleanup(() => {
        disposed = true
        off()
        clearTimeout(retry)
        clearInterval(heartbeat)
        refreshers.delete(id)
        publish(new Map())
        void rpc.sync({ window: windowID, active: "" }).catch(() => {})
      })
    }
  })
  return {
    get: (server: string, session: string) => servers()[server]?.get(session),
    refresh: (server: string, session: string) => refreshers.get(server)?.(session),
  }
}

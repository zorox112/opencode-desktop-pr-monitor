import { bindPlugin, Command, ComposerPill, Plugin, Registry, Slot, Store, Style } from "@opencode/plugin/gui"
import { Schema } from "effect"
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, type Component } from "solid-js"
import { insert, Portal } from "solid-js/web"
import { connect } from "./client"
import { Icon } from "./icons"
import { counts, en, remaining, ru, summary } from "./labels"
import { Popover, type Anchor } from "./popover"
import type { Chat } from "./rpc"
import { scanHistory } from "./scan"
import css from "./monitor.css?raw"

type BadgeProps = { server: string; sessionID: string; title: string }
const badges = Registry.define<{ Badge: Component<BadgeProps> }>("opencode-desktop-projects-sidebar.chat-badges.v1")
const pillSelector = 'button[data-slot="session-plugin-pill"][aria-label^="PR Monitor · "]'
const visiblePill = () => [...document.querySelectorAll<HTMLButtonElement>(pillSelector)].find(b => b.getClientRects().length)

export default Plugin.define({
  stores: { position: Store.global(Schema.Struct({ header: Schema.Boolean }), { header: false }) },
  setup(ctx) {
    ctx.add(Style, css)
    const labels = () => ctx.locale.locale().startsWith("ru") ? ru : en
    const data = connect(ctx)
    const header = () => ctx.stores.position.value.header
    const [opened, setOpened] = createSignal<Anchor>()
    const target = () => {
      const current = opened()
      return current && data.get(current.server, current.sessionID)
    }
    const close = (restore = false) => {
      const anchor = opened()
      setOpened(undefined)
      if (restore) anchor?.element.focus({ preventScroll: true })
    }
    function toggle(next: Anchor) {
      if (opened()?.element === next.element) return close(true)
      setOpened(next)
    }
    const activeKey = createMemo(() => ctx.sessions.current()?.key)
    createEffect(on(activeKey, () => close(), { defer: true }))
    createEffect(() => { if (opened() && !target()) close() })
    ctx.add(Command, () => ({
      id: "position", title: labels().position,
      run() { close(); ctx.stores.position.set({ header: !header() }) },
    }))
    const [scanning, setScanning] = createSignal(false)
    ctx.add(Command, () => ({
      id: "init", title: labels().init, description: labels().initHint, enabled: !scanning(),
      slash: { name: "pr-init" }, keywords: "PR Monitor init scan import history поиск история форки",
      async run() {
        if (scanning()) return
        const clients = ctx.servers.list().flatMap(id => {
          const server = ctx.servers.get(id)
          return server?.connected ? [server.client] : []
        })
        if (!clients.length) {
          ctx.toast.show({ title: labels().offline, variant: "error" })
          return
        }
        setScanning(true)
        const stop = new AbortController()
        const signal = AbortSignal.any([ctx.signal, stop.signal])
        const toast = ctx.toast.show({
          title: labels().searching, variant: "loading", persistent: true,
          actions: [{ label: labels().stop, run: () => stop.abort() }],
        })
        try {
          const result = await scanHistory(clients, signal)
          signal.throwIfAborted()
          ctx.toast.show({
            title: result.failed ? labels().partial : labels().complete, description: labels().report(result),
            variant: result.failed ? "error" : "success", duration: 9000,
          })
        } catch {
          if (!ctx.signal.aborted) ctx.toast.show({ title: stop.signal.aborted ? labels().stopped : labels().partial })
        } finally {
          toast.dismiss()
          setScanning(false)
        }
      },
    }))

    function Metrics(props: { chat: Chat; expanded: boolean }) {
      return <span class="prm prm-metrics">
        <Icon name="pr" size={14} />{props.chat.rows.length} PR<span class="prm-divider" />
        <For each={counts(props.chat)}>{item => (
          <span data-tone={item.state} title={item.state === "manual" ? labels().manualHint : labels()[item.state]}>
            <Icon name={item.state} size={14} />{item.count}
          </span>
        )}</For>
        <Icon size={12} name={props.chat.refreshing ? "spin" : header() !== props.expanded ? "down" : "up"} spin={props.chat.refreshing} />
      </span>
    }

    ctx.add(badges, {
      Badge: bindPlugin((props: BadgeProps) => {
        const chat = () => data.get(props.server, props.sessionID)
        const expanded = () => opened()?.kind === "tree" && opened()?.sessionID === props.sessionID && opened()?.server === props.server
        onCleanup(() => { if (expanded()) close() })
        const tone = createMemo(() => {
          const current = chat()
          return current && counts(current)[0]?.state
        })
        return <Show when={chat()}>{item => (
          <button type="button" class="prm prm-badge" title={summary(item(), labels())}
            aria-label={`${props.title} · ${summary(item(), labels())}`} aria-expanded={expanded()} aria-haspopup="dialog"
            data-tone={tone()}
            onClick={event => {
              event.stopPropagation()
              toggle({ kind: "tree", element: event.currentTarget, server: props.server, sessionID: props.sessionID, title: props.title })
            }}>
            <Icon name={tone() === "manual" ? "manual" : "pr"} size={14} />{item().rows.length > 1 ? item().rows.length : ""}
          </button>
        )}</Show>
      }),
    })
    ctx.add(Slot, {
      at: "session.header",
      render(input) {
        const chat = () => input.active && header() && data.get(input.session.server.id, input.session.id)
        const expanded = () => opened()?.kind === "header"
        return <Show when={chat()}>{item => (
          <button type="button" class="prm prm-header" aria-label={summary(item(), labels())} title={summary(item(), labels())}
            aria-expanded={expanded()} aria-haspopup="dialog" onClick={event => toggle({
              kind: "header", element: event.currentTarget, server: input.session.server.id, sessionID: input.session.id,
            })}>
            <Show when={!input.compact} fallback={<><Icon name="pr" />{item().rows.length}</>}>
              <Metrics chat={item()} expanded={expanded()} />
            </Show>
          </button>
        )}</Show>
      },
    })
    ctx.add(ComposerPill, {
      id: "reviews",
      show({ session }) {
        if (header()) return
        const chat = data.get(session.server.id, session.id)
        if (!chat) return
        const text = summary(chat, labels())
        return {
          label: text, title: `PR Monitor · ${text}`,
          run() {
            const element = visiblePill()
            if (element) toggle({ kind: "composer", element, server: session.server.id, sessionID: session.id })
          },
        }
      },
    })

    // The host owns the composer lane and the button. The public pill API only
    // accepts a text label/one tone. Enhance just our own button, with a text fallback.
    const currentChat = createMemo(() => {
      const s = ctx.sessions.current()
      return s && !header() ? data.get(s.server.id, s.id) : undefined
    })
    // Keep the host button and open dialog across RPC snapshots for the same chat.
    const pillKey = createMemo(() => currentChat() && activeKey())
    createEffect(on(pillKey, key => {
      if (!key) return
      const [button, setButton] = createSignal(visiblePill())
      const observer = new MutationObserver(() => {
        if (!button()?.isConnected || !button()?.getClientRects().length) setButton(visiblePill())
      })
      observer.observe(document.body, { childList: true, subtree: true })
      onCleanup(() => observer.disconnect())
      createEffect(() => {
        const el = button()
        if (!el) return
        const host = document.createElement("span")
        host.className = "prm-pill"
        el.append(host)
        el.setAttribute("aria-haspopup", "dialog")
        const expanded = () => opened()?.element === el
        createEffect(() => el.setAttribute("aria-expanded", String(expanded())))
        insert(host, <Show when={currentChat()}>{item => <Metrics chat={item()} expanded={expanded()} />}</Show>)
        const updateTitle = () => {
          const chat = currentChat()
          if (!chat) return
          const l = labels()
          el.title = `${summary(chat, l)} · ${chat.refreshing ? l.loading : l.prefix + l.after + remaining(chat, Date.now(), l)}`
        }
        createEffect(updateTitle)
        const timer = setInterval(updateTitle, 1000)
        onCleanup(() => {
          clearInterval(timer)
          host.remove()
          el.removeAttribute("aria-expanded")
          el.removeAttribute("aria-haspopup")
          el.removeAttribute("title")
          if (expanded()) close()
        })
      })
    }))
    ctx.add(Slot, {
      at: "window.bottom",
      render: () => <Show when={opened()} keyed>{anchor => (
        <Portal>
          <Show when={target()}>{chat => (
            <Popover anchor={anchor} chat={chat()} labels={labels()} close={close}
              open={url => ctx.system.openExternal(url)}
              refresh={() => data.refresh(anchor.server, anchor.sessionID)} />
          )}</Show>
        </Portal>
      )}</Show>,
    })
  },
})

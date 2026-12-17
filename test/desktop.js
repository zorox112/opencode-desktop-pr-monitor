// Minimal window host for the compiled plugin, using the SDK's own Solid context.
import { createComponent, createEffect, createMemo, createRoot, createSignal, onCleanup } from "solid-js"
import { insert } from "solid-js/web"
import { createStore, produce } from "solid-js/store"
import { ComposerPill, Command, Slot, Style } from "@opencode/plugin/gui"
import { PluginContext } from "../node_modules/@opencode/plugin/dist/gui/internal.js"
const monitor = require("../dist/gui-experimental.cjs").default
const tree = require("optional-tree").default

const $ = selector => document.querySelector(selector)
const [id, select] = createSignal("main")
const [locale, setLocale] = createSignal("ru")
const [registered, setRegistered] = createSignal([])
const calls = []
const listeners = new Set()
const change = () => listeners.forEach(fn => fn({}))
const titles = [
  "Refresh expired QR codes without starting a second payment when returning to the checkout screen from the banking app",
  "Support VoiceOver at checkout", "Save the receipt as PDF", "Keep the original payment ID on redirect", "Retry a failed request", "Update the SDK",
  "Unify payment validation", "Preview a refund before confirming", "Deploy checkout to staging",
]
const states = ["bad", "issues", "review", "ok", "running", "unknown", "conflict", "draft", "manual"]
const rows = states.map((state, i) => ({
  key: `${i}`, scope: "example/payments", instance: "github.com", number: `#${148 - i}`,
  url: `https://github.com/example/payments/pull/${148 - i}`,
  title: titles[i], state, stale: false,
  note: state === "running" ? { phase: "processing" } : { phase: "ready", text: [
    "Проверь таймаут после обновления QR-кода.", "Осталось замечание к озвучиванию суммы.",
    "CI прошёл, осталось получить одобрение.", "Проверки прошли, PR одобрен.",
    "", "Данных о проверках пока нет.", "Разреши конфликт с целевой веткой.",
    "Предпросмотр возврата пока в черновике.", "Запусти обязательный шаг CI вручную.",
  ][i] },
}))
Object.assign(rows.at(-1), { instance: "gitlab.example", number: "!140", url: "https://gitlab.example/example/payments/-/merge_requests/140" })
const chats = [
  { id: "main", rows, refreshing: false, next: Date.now() + 30_000 },
  { id: "fork", rows: [{ ...rows[2], number: "#29", url: "https://github.com/example/payments/pull/29",
    title: "Handle a cancelled payment" }], refreshing: false, next: Date.now() + 300_000 },
]
const rpc = {
  async historyTools() { return { tools: [], taskContext: false } },
  async importHistory({ sessionID, calls }) {
    fixture.imports.push(sessionID)
    if (sessionID !== "empty" || calls.length !== 1) throw Error("Unexpected receipt")
    chats.push({ id: sessionID, rows: [{ ...rows[0], number: "#28", url: "https://github.com/example/payments/pull/28" }],
      refreshing: false, next: Date.now() + 30_000 })
    change()
    return { added: 1, existing: 0, closed: 0, failed: 0 }
  },
  async sync(input) {
    calls.push(input)
    if (input.refresh) chats.find(c => c.id === input.refresh).refreshing = true
    return structuredClone({ now: Date.now(), chats })
  },
  events: { on(_, fn) { listeners.add(fn); return () => listeners.delete(fn) } },
}
const project = { id: "payments", canonical: "/payments", name: "Payments", time: { created: 1, updated: 1 } }
const sessions = ["main", "fork", "empty"].map((id, i) => ({
  id, title: ["QR checkout", "Cancellation", "No reviews"][i], time: { updated: 8 - i, created: 1 },
  projectID: project.id, location: { directory: project.canonical }, fork: i === 1 ? { sessionID: "main" } : undefined,
}))
const empty = { list: () => [], sessions: () => [] }
const server = {
  id: "local", connected: true, builtin: true,
  client: {
    rpc: () => rpc, project: { list: async () => [project] }, session: { list: async () => ({ data: sessions, cursor: {} }) },
    message: { list: async ({ sessionID }) => ({
      data: sessionID === "main" ? [] : [{
        id: "msg", type: "assistant", time: { created: sessionID === "fork" ? 0 : 2 },
        content: [{ type: "tool", name: "shell", state: {
          status: "completed", input: { command: "gh pr create" }, metadata: { exit: 0 },
          content: [{ type: "text", text: "https://github.com/example/payments/pull/28" }],
        } }],
      }], cursor: {},
    }) },
  },
  data: { on: () => () => {}, project: { list: () => [project] },
    session: { permission: empty, form: empty, pending: empty, active: () => [], family: () => [], status: id => id === "main" ? "running" : "idle" } },
}
const current = () => ({ server, id: id(), key: `${server.id}\n${id()}` })
const input = { get session() { return current() }, active: true, compact: false }
const fixture = window.fixture = {
  calls, chats, select, change, setLocale, opened: [], commands: {}, imports: [], toasts: [],
  move: () => fixture.commands.position().run(),
}
function mount(plugin) {
  return createRoot(dispose => {
    const ctx = {
      locale: { locale }, servers: { list: () => [server.id], get: () => server },
      system: { openExternal: url => fixture.opened.push(url) },
      toast: { show(options) {
        fixture.toasts.push(options)
        return { dismiss() { fixture.toasts = fixture.toasts.filter(t => t !== options) } }
      } },
      sessions: { current }, tabs: { list: () => [], open: s => select(s.id) }, screen: { current: () => undefined },
      ui: { Icon: () => document.createElement("i") }, t: key => plugin.i18n.en[key],
      signal: new AbortController().signal,
      stores: Object.fromEntries(Object.entries(plugin.stores).map(([name, schema]) => {
        const [value, set] = createStore(structuredClone(schema.initial))
        return [name, { value, set, ready: () => true, update: fn => set(produce(fn)) }]
      })),
      list(token) { return registered().filter(entry => entry.id === token.id).map(entry => entry.value) },
      add(token, value) {
        if (token === Style) {
          const style = document.createElement("style")
          style.textContent = value
          document.head.append(style)
          onCleanup(() => style.remove())
        } else if (token === Command) {
          if (plugin === monitor) fixture.commands[value().id] = value
        } else if (token === Slot) {
          insert(value.at === "session.header" ? $("header") : $("footer"), value.render(input))
        } else if (token === ComposerPill) {
          const view = createMemo(() => value.show(input))
          const button = document.createElement("button")
          button.dataset.slot = "session-plugin-pill"
          const label = document.createElement("span")
          button.append(label)
          button.onclick = () => view().run()
          createEffect(() => {
            if (!view()) return button.remove()
            label.textContent = view().label
            button.setAttribute("aria-label", view().title)
            if (!button.isConnected) $("#lane").append(button)
          })
          onCleanup(() => button.remove())
        } else {
          const entry = { id: token.id, value }
          setRegistered(items => [...items, entry])
          onCleanup(() => setRegistered(items => items.filter(it => it !== entry)))
        }
      },
    }
    createComponent(PluginContext.Provider, { value: ctx, get children() { plugin.setup(ctx) } })
    return dispose
  })
}
if (tree) fixture.stopTree = mount(tree)
fixture.stop = mount(monitor)

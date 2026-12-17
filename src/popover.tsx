import { createEffect, createSignal, For, Match, onCleanup, onMount, Show, Switch } from "solid-js"
import { githubUrl } from "./github-url.ts"
import { Icon } from "./icons"
import { remaining, type Labels } from "./labels"
import type { Chat, ReviewRow } from "./rpc"

export type Anchor = {
  element: HTMLElement
  server: string
  sessionID: string
  kind: "tree" | "header" | "composer"
  title?: string
}

function composer() {
  return [...document.querySelectorAll<HTMLElement>('form[data-component="composer"]')]
    .find(el => el.getClientRects().length && el.getBoundingClientRect().width > 0)
}

function Note(props: { row: ReviewRow; labels: Labels }) {
  const note = () => props.row.note
  const ready = () => {
    const current = note()
    return current?.phase === "ready" ? current.text : ""
  }
  return (
    <span class="prm-note" role="status" aria-atomic="true" data-phase={note()?.phase}>
      <Switch>
        <Match when={note()?.phase === "processing"}><Icon name="spin" size={14} spin />{props.labels.processing}</Match>
        <Match when={ready()}>
          <Icon name="spark" size={14} /><span><strong>{props.labels.agent}:</strong> {ready()}</span>
        </Match>
        <Match when={note()?.phase === "unavailable"}><Icon name="spark" size={14} />{props.labels.unavailable}</Match>
      </Switch>
    </span>
  )
}

function webUrl(row: ReviewRow) {
  // Remote servers running the original release send only the scope and number.
  if (row.instance === "github.com" && row.number.startsWith("#")) {
    return githubUrl({ scope: row.scope, id: row.number.slice(1) })
  }
  if (!row.url) return
  try {
    const url = new URL(row.url)
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    // Keep the reference readable even if a remote adapter sent a malformed URL.
  }
}

function Reference(props: { row: ReviewRow; labels: Labels; open(url: string): void }) {
  const ref = () => `${props.row.instance} · ${props.row.scope} · ${props.row.number}`
  const label = () => `${props.labels.open}: ${ref()}`
  return (
    <Show when={webUrl(props.row)} fallback={
      <span class="prm-ref" title={ref()}><Icon name="pr" size={14} /><span>{props.row.number}</span></span>
    }>{url => (
      <a class="prm-ref" href={url()} target="_blank" rel="noopener noreferrer" aria-label={label()} title={label()}
        on:click={event => {
          event.preventDefault()
          event.stopPropagation()
          props.open(url())
        }}>
        <span>{props.row.number}</span><Icon name="external" size={13} />
      </a>
    )}</Show>
  )
}

export function Popover(props: { anchor: Anchor; chat: Chat; labels: Labels; open(url: string): void; refresh(): void; close(restore?: boolean): void }) {
  let box!: HTMLDivElement
  let tooltip!: HTMLDivElement
  const [now, setNow] = createSignal(Date.now())
  const row = (key: string) => props.chat.rows.find(item => item.key === key)!
  const hideTitle = () => { tooltip.hidden = true }
  function showTitle(label: HTMLElement) {
    if (label.tabIndex !== 0) return
    const rect = label.getBoundingClientRect()
    const frame = box.getBoundingClientRect()
    tooltip.textContent = label.textContent
    tooltip.style.maxWidth = `${Math.min(390, frame.width - 16)}px`
    tooltip.hidden = false
    tooltip.style.left = `${Math.max(frame.left + 8, Math.min(rect.left - 10, frame.right - tooltip.offsetWidth - 8))}px`
    const top = rect.top - tooltip.offsetHeight - 8
    tooltip.style.top = `${top > 8 ? top : Math.min(rect.bottom + 8, innerHeight - tooltip.offsetHeight - 8)}px`
  }
  function position() {
    const { element, kind } = props.anchor
    if (!element.isConnected || !element.getClientRects().length) return props.close()
    const anchor = element.getBoundingClientRect()
    const entry = composer()?.getBoundingClientRect()
    const width = Math.min(entry?.width ?? 700, innerWidth - 16)
    const side = kind === "tree" && innerWidth - anchor.right >= width + 18
    const above = kind === "composer" || (kind === "tree" && anchor.top > innerHeight / 2)
    const x = side ? anchor.right + 10 : kind === "header" ? anchor.right - width : entry?.left ?? (innerWidth - width) / 2
    const available = side ? innerHeight : above ? anchor.top : innerHeight - anchor.bottom
    box.style.width = `${width}px`
    box.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, x))}px`
    box.style.maxHeight = `${Math.min(640, innerHeight - 16, Math.max(130, available - 16))}px`
    const height = box.getBoundingClientRect().height
    const y = side ? anchor.top - 10 : above ? anchor.top - height - 8 : anchor.bottom + 8
    box.style.top = `${Math.max(8, Math.min(innerHeight - height - 8, y))}px`
    for (const label of box.querySelectorAll<HTMLElement>(".prm-title")) {
      if (label.scrollHeight > label.clientHeight + 1) label.tabIndex = 0
      else label.removeAttribute("tabindex")
    }
  }
  createEffect(() => {
    props.chat.rows.map(r => r.title)
    queueMicrotask(() => { if (box.isConnected) position() })
  })
  onMount(() => {
    const life = new AbortController()
    const options = { capture: true, signal: life.signal }
    const observer = new ResizeObserver(position)
    observer.observe(box)
    observer.observe(props.anchor.element)
    const entry = composer()
    if (entry) observer.observe(entry)
    const timer = setInterval(() => setNow(Date.now()), 500)
    window.addEventListener("resize", position, options)
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      if (!tooltip.hidden) hideTitle()
      else props.close(true)
    }, options)
    document.addEventListener("pointerdown", event => {
      if (!box.contains(event.target as Node) && !props.anchor.element.contains(event.target as Node)) props.close()
    }, options)
    document.addEventListener("scroll", event => {
      hideTitle()
      if (event.target instanceof Element && event.target.contains(props.anchor.element)) position()
    }, options)
    position()
    box.focus({ preventScroll: true })
    onCleanup(() => { observer.disconnect(); life.abort(); clearInterval(timer) })
  })
  return (
    <div ref={box} class="prm prm-dialog" role="dialog" aria-label={props.anchor.title || props.labels.title}
      tabIndex={-1} aria-busy={props.chat.refreshing}>
      <div class="prm-top">
        <Icon name="pr" />
        <strong>{props.anchor.title || props.labels.title}</strong>
        <span class="prm-total">{props.chat.rows.length}</span>
        <span role="timer" class="prm-timer">
          <Show when={!props.chat.refreshing} fallback={props.labels.loading}>
            <span class="prm-prefix">{props.labels.prefix}</span>{props.labels.after}{remaining(props.chat, now(), props.labels)}
          </Show>
        </span>
        <button type="button" aria-label={props.labels.refresh} title={props.labels.refresh} disabled={props.chat.refreshing}
          onClick={props.refresh}><Icon name="refresh" spin={props.chat.refreshing} /></button>
        <button type="button" aria-label={props.labels.close} title={props.labels.close} onClick={() => props.close(true)}>
          <Icon name="close" size={17} />
        </button>
      </div>
      <div class="prm-scroll">
        <table>
          <thead><tr><th>PR</th><th>{props.labels.name}</th><th>{props.labels.state}</th></tr></thead>
          <tbody>
            <For each={props.chat.rows.map(r => r.key)}>{key => {
              const item = () => row(key)
              return (
                <tr data-state={item().state}>
                  <td><Reference row={item()} labels={props.labels} open={props.open} /></td>
                  <td>
                    <span class="prm-title" dir="auto"
                      onPointerOver={e => { if (e.pointerType === "mouse") showTitle(e.currentTarget) }}
                      onPointerOut={e => { if (e.pointerType === "mouse") hideTitle() }}
                      onFocus={e => { if (e.currentTarget.matches(":focus-visible")) showTitle(e.currentTarget) }}
                      onBlur={hideTitle}
                      onClick={e => { if ("pointerType" in e && e.pointerType === "touch" && !tooltip.hidden) hideTitle(); else showTitle(e.currentTarget) }}>
                      {item().title}
                    </span>
                    <Note row={item()} labels={props.labels} />
                  </td>
                  <td>
                    <span class="prm-state" data-tone={item().state}
                      title={item().stale ? props.labels.stale : item().state === "manual" ? props.labels.manualHint : undefined}>
                      <Icon name={item().state} />{props.labels[item().state]}{item().stale ? " ⚠" : ""}
                    </span>
                  </td>
                </tr>
              )
            }}</For>
          </tbody>
        </table>
      </div>
      <div ref={tooltip} role="tooltip" class="prm-tooltip" hidden />
    </div>
  )
}

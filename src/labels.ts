import { priorities, type Chat } from "./rpc.ts"

export const en = {
  title: "PRs in this chat", name: "Title", state: "Status", refresh: "Refresh pull requests",
  open: "Open in browser",
  close: "Close", loading: "Refreshing…", prefix: "Refresh ", after: "in ", m: "m", s: "s",
  processing: "Agent is processing", agent: "Agent", unavailable: "Comment unavailable",
  stale: "Status unavailable · showing last known result", position: "PR Monitor: switch between composer and header",
  bad: "CI failed", issues: "Open issues", running: "CI running", unknown: "Unknown", ok: "All clear",
}
export type Labels = typeof en
export const ru: Labels = {
  title: "PR этого чата", name: "Название", state: "Статус", refresh: "Обновить статусы PR",
  open: "Открыть в браузере",
  close: "Закрыть", loading: "Обновляю…", prefix: "Обновление ", after: "через ", m: "мин", s: "с",
  processing: "Агент обрабатывает", agent: "Агент", unavailable: "Комментарий недоступен",
  stale: "Нет связи · показан последний известный статус", position: "PR Monitor: переместить между полем ввода и шапкой",
  bad: "CI упал", issues: "Есть ишью", running: "CI идёт", unknown: "Нет данных", ok: "Всё чисто",
}

export function counts(chat: Chat) {
  return priorities.map(state => ({ state, count: chat.rows.filter(r => r.state === state).length }))
    .filter(x => x.count > 0)
}

export function summary(chat: Chat, labels: Labels) {
  return [`${chat.rows.length} PR`, ...counts(chat).map(x => `${labels[x.state]}: ${x.count}`),
    ...(chat.rows.some(r => r.stale) ? [labels.stale] : [])].join(" · ")
}

export function remaining(chat: Chat, now: number, labels: Labels) {
  const seconds = Math.max(1, Math.ceil((chat.next - now) / 1000))
  const minutes = Math.floor(seconds / 60)
  return (minutes ? `${minutes} ${labels.m} ${String(seconds % 60).padStart(2, "0")}` : String(seconds)) + ` ${labels.s}`
}

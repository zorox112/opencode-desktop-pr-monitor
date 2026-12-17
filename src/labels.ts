import { priorities, type Chat } from "./rpc.ts"
import type { ScanResult } from "./scan.ts"

export const en = {
  title: "PRs in this chat", name: "Title", state: "Status", refresh: "Refresh pull requests",
  open: "Open in browser",
  close: "Close", loading: "Refreshing…", prefix: "Refresh ", after: "in ", m: "m", s: "s",
  processing: "Agent is processing", agent: "Agent", unavailable: "Comment unavailable",
  stale: "Status unavailable · showing last known result", position: "PR Monitor: switch between composer and header",
  init: "PR Monitor: find PRs in unarchived chats",
  initHint: "Check all projects and forks. Add open PRs only to the chat that created them.",
  searching: "PR Monitor: scanning chat history…", stop: "Stop", stopped: "PR Monitor: scan stopped",
  complete: "PR Monitor: scan complete", partial: "PR Monitor: some checks failed", offline: "No connected servers",
  report: ({ chats, added, existing, closed, failed }: ScanResult) =>
    `Chats checked: ${chats} · PRs added: ${added} · Already tracked: ${existing} · Closed or merged: ${closed}` +
    (failed ? ` · Errors: ${failed}` : ""),
  conflict: "Conflict", bad: "CI failed", manual: "Action required", manualHint: "CI is blocked until a manual step runs",
  issues: "Open issues", draft: "Draft", review: "Awaiting review",
  running: "CI running", unknown: "Unknown", ok: "All clear",
}
export type Labels = typeof en
export const ru: Labels = {
  title: "PR этого чата", name: "Название", state: "Статус", refresh: "Обновить статусы PR",
  open: "Открыть в браузере",
  close: "Закрыть", loading: "Обновляю…", prefix: "Обновление ", after: "через ", m: "мин", s: "с",
  processing: "Агент обрабатывает", agent: "Агент", unavailable: "Комментарий недоступен",
  stale: "Нет связи · показан последний известный статус", position: "PR Monitor: переместить между полем ввода и шапкой",
  init: "PR Monitor: найти PR в неархивных чатах",
  initHint: "Проверить все проекты и форки. Добавить открытые PR только в чаты, где их создали.",
  searching: "PR Monitor: ищу PR в истории чатов…", stop: "Остановить", stopped: "PR Monitor: поиск остановлен",
  complete: "PR Monitor: поиск завершён", partial: "PR Monitor: не всё удалось проверить", offline: "Нет подключённых серверов",
  report: ({ chats, added, existing, closed, failed }) =>
    `Проверено чатов: ${chats} · Добавлено PR: ${added} · Уже отслеживаются: ${existing} · Закрыты или смёржены: ${closed}` +
    (failed ? ` · Ошибок: ${failed}` : ""),
  conflict: "Конфликт", bad: "CI упал", manual: "Нужно действие", manualHint: "CI заблокирован: требуется ручное действие",
  issues: "Есть ишью", draft: "Черновик", review: "Ждёт код-ревью",
  running: "CI идёт", unknown: "Нет данных", ok: "Всё чисто",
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

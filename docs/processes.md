# PR Monitor · Process map

[Back to the guide](../README.md) · [Русский](processes.ru.md)

**A PR belongs to the chat that created it.** The review service reports checks and review threads. The plugin chooses the indicator, and the model explains it. A new commit alone never triggers AI.

| Area | Diagrams |
|---|---|
| Linking | [01 Startup](#restore) · [02 Creation](#create) · [03 Forks and commits](#fork) |
| Monitoring | [04 Schedule](#poll) · [05 PR status](#status) · [06 AI trigger](#trigger) · [07 Model input](#context) |
| Interface | [08 Sync and failures](#sync) · [09 Summary and table](#table) · [10 Session Tree](#tree) |
| Lifecycle | [11 Closing](#close) · [12 Adapters](#adapters) · [13 Updates](#release) |

<a id="restore"></a>

## 01. Startup and restoration

The server loads adapters and reads saved links. All projects on the same server share **one scheduler**.

```mermaid
flowchart LR
  A["Saved PR<br/>and chat"] --> B{"Creation<br/>message ID?"}
  B -->|Yes| C["Restore status<br/>and comment"]
  B -->|No| D{"Creation<br/>confirmed?"}
  D -->|Yes| C
  D -->|No| E["Hide this link"]
  C --> F["Fetch current<br/>status"]
```

Older GitHub links may lack the creation message ID. The plugin checks tool results in that chat and saves the matching ID. For a fork, only actions after the fork was created count. If history is temporarily unavailable, it tries again on the next load.

> **Finding older PRs.** Run `/pr-init` to check unarchived chat history, including messages before compaction. It only adds open PRs with a confirmed creation result. Repeated scans keep existing comments.

<a id="create"></a>

## 02. Creating a PR in a chat

OpenCode passes the completed tool result and chat ID to the plugin through `execute.after`. A link requires **exactly one adapter** to confirm creation.

```mermaid
flowchart LR
  A["Tool finished"] --> B{"Successful<br/>creation?"}
  B -->|No| X["Ignore"]
  B -->|Yes| C{"Exactly one<br/>adapter?"}
  C -->|No| X
  C -->|Yes| D["Link PR to chat<br/>and start polling"]
```

For GitHub, use a standalone foreground `gh pr create` command with exit code 0 and a single PR URL, or a confirmed `github_create_pull_request` MCP result. The plugin saves the service, repository, PR number, chat ID and creation message ID.

> **What gets ignored.** Viewing a PR, pasting a link, a failed command, a dry run or an ambiguous result adds no row.

<a id="fork"></a>

## 03. Forks and new commits

A chat fork receives a copy of the conversation but **starts with an empty PR list**. Each new PR appears only where it was opened.

```mermaid
flowchart LR
  A["Chat A creates<br/>PR 13"] --> B["A shows PR 13"]
  A --> C["Fork B: empty"]
  C -->|Commit to PR 13| D["B stays empty"]
  C -->|Create PR 14| E["B shows only PR 14"]
```

`git push` does not look up PRs by branch or commit, change ownership or call the model. At the next poll, chat A sees the current checks for PR 13 even if the commit came from another chat or an external terminal.

> **Scanning forks.** During `/pr-init` each fork counts only actions after its creation. Copies of parent messages are skipped even if the parent is archived. This applies at every depth.

<a id="poll"></a>

## 04. When a status refreshes

The server checks each PR immediately after linking or restoration and when its chat becomes active. Subsequent checks depend on **chat visibility**.

```mermaid
flowchart LR
  A["Open PR"] --> B{"Chat visible<br/>in a window?"}
  B -->|Yes| C["After 30 seconds"]
  B -->|No| D["After 5 minutes"]
  C --> E["Fetch status"]
  D --> E
  F["Activate chat<br/>or click Refresh"] -->|Now| E
```

One visible window with the chat selected is enough for the faster schedule. Each PR has a timer. The table shows the time to the next check across the chat's PRs. Refresh checks all of them at once, skipping any requests already in progress.

> **Previewing another chat.** Opening its table from a tree badge keeps the current chat active. Refresh targets the table you are viewing.

<a id="status"></a>

## 05. How a PR gets its status

For an open PR, check for a **merge conflict** (`mergeable: CONFLICTING`), failed CI, a required manual CI step (`ci: "manual"`) and unresolved review threads after passing CI, in that order.

```mermaid
flowchart LR
  A{"First match<br/>by priority"} -->|1| H["Conflict"]
  A -->|2| R["CI failed"]
  A -->|3| M["Action required"]
  A -->|4| Y["Open issues"]
  A -->|5| T["Draft"]
  style M fill:#fef9c3,stroke:#ca9a04,color:#765800
  A -->|No match| B{"CI and threads"}
  style H fill:#fce7f6,stroke:#ca4ba6,color:#911773
  style T fill:#ffeadb,stroke:#eb813b,color:#a23c04
  B -->|Pending CI| P["CI running"]
  B -->|CI passed, no issues| C{"Any<br/>approval?"}
  C -->|Yes| G["All clear"]
  C -->|No| W["Awaiting review"]
  style W fill:#e0edff,stroke:#5486db,color:#2056a0
  B -->|Missing data| U["Unknown"]
  style R fill:#ffe4e6,stroke:#e45c6a,color:#9f1239
  style Y fill:#fff0c2,stroke:#d69b24,color:#854d0e
  style G fill:#d1fae5,stroke:#29a675,color:#065f46
  style P fill:#e8edf5,stroke:#94a3b8,color:#334155
  style U fill:#e8edf5,stroke:#94a3b8,color:#334155
```

Next check **Draft** (`isDraft` on GitHub, `draft` in adapters). While Draft is visible, approval changes and a transition from pending to passing CI without issues do not trigger generation. Marking the PR ready takes effect on the next refresh.

> **Green on GitHub** means CI passed, all threads are resolved and at least one reviewer approved. Merging may require additional approvals.

<a id="trigger"></a>

## 06. When the model runs

The plugin compares the visible status of an open PR to the last saved one. It calls the model **on the first result and on status changes**. “CI running” and “Unknown” are distinct statuses even though both are neutral.

```mermaid
flowchart LR
  A["PR status"] --> B{"First result<br/>or change?"}
  B -->|No| C["Keep comment"]
  B -->|Yes| D["Agent is<br/>processing"]
  D --> E{"Got a<br/>reply?"}
  E -->|Yes| F["Save comment"]
  E -->|No| G["Comment<br/>unavailable"]
```

As long as the status stays the same, new commits, CI reruns, review edits, manual refreshes and plugin reloads do not call the model again. The comment may still refer to a resolved issue. If the status changes during generation, the plugin discards the old response.

> **Two examples.** “Failed → failed” costs zero extra calls. “Failed → running → failed” costs two if the monitor observed both transitions. After a model error, generation waits for the next status change.

<a id="context"></a>

## 07. What the model receives

The server gathers data for **a single line of up to 90 characters**. It limits the PR title to 300 characters. With `taskContext: true` it also includes the user request preceding PR creation.

```mermaid
flowchart LR
  A["Title and status"] --> M["Background<br/>generation"]
  B["Original request<br/>up to 400 characters"] --> M
  C["Failed CI: annotations up to 2400<br/>and a patch up to 1600"] --> M
  D["Open issues: one comment<br/>up to 500 characters"] --> M
  M --> E["Comment in the table"]
```

On failure, the plugin fetches the failed check's annotations and, if available, a patch for a file they mention. For yellow, it takes the first comment from one unresolved thread. In a list of tasks it prefers the item naming the PR branch. Task context is off by default. Comments follow the UI language: Russian or English.

> **Where the reply goes.** Generation creates no chat, fork or message, calls no tools and posts nothing to GitHub. Plugin storage keeps the result without copies of the request, logs or patches.

<a id="sync"></a>

## 08. How data reaches the window

The server polls the review service. The OpenCode window receives **a ready-to-display snapshot** over the plugin's RPC channel.

```mermaid
flowchart LR
  A["Review service"] -->|Success| B["Server updates cache"]
  A -->|Connection error| C["Last status<br/>with a warning"]
  B --> D["RPC snapshot"]
  C --> D
  D --> E["Table and badges"]
```

The server notifies the window when data changes. Every 20 seconds the window confirms its active chat and fetches a snapshot without an additional GitHub request. The confirmation lasts 55 seconds. Every 15 seconds the server checks for expired confirmations and moves inactive chats to background polling.

> **Connection failures.** A provider error marks results as stale until a successful check. On brief RPC failures the window keeps the previous snapshot and retries. After repeated failures, it hides the snapshot until the connection recovers.

<a id="table"></a>

## 09. Summary, table and links

The summary shows **the open PR total and counts for each nonempty status**. The PR Monitor command moves it between the composer and chat header. The plugin remembers your choice.

```mermaid
flowchart LR
  A["Chat summary"] -->|Click| B["Table over the chat"]
  B --> C["PR number → browser"]
  B --> D["Long title → tooltip"]
  B --> E["Refresh → latest statuses"]
  B --> F["Close → back to chat"]
```

The table matches the composer width. Each row shows the PR number, title, agent comment and status. Rows adapt to narrow panels. Hover, focus or tap a clipped two-line title to reveal the full text. A number with an arrow opens the PR in the default browser.

> **In the chat.** The table preserves message layout, draft and scroll position. Escape dismisses the tooltip first, then the table. Test counts stay hidden.

<a id="tree"></a>

## 10. The Session Tree badge

With a compatible Session Tree installed, PR Monitor adds a badge to chats with open PRs. Its color follows **the highest-priority status** in that chat.

```mermaid
flowchart LR
  H["Conflict"] --> A["CI failed"] --> M["Action required"] --> B["Open issues"] --> T["Draft"] --> W["Awaiting review"] --> C["CI running"] --> D["Unknown"] --> E["All clear"]
  style M fill:#fef9c3,stroke:#ca9a04,color:#765800
  style T fill:#ffeadb,stroke:#eb813b,color:#a23c04
  style H fill:#fce7f6,stroke:#ca4ba6,color:#911773
  style W fill:#e0edff,stroke:#5486db,color:#2056a0
  style A fill:#ffe4e6,stroke:#e45c6a,color:#9f1239
  style B fill:#fff0c2,stroke:#d69b24,color:#854d0e
  style C fill:#e8edf5,stroke:#94a3b8,color:#334155
  style D fill:#e8edf5,stroke:#94a3b8,color:#334155
  style E fill:#d1fae5,stroke:#29a675,color:#065f46
```

Read from left to right and take the first status present in the chat. When there are multiple PRs, the badge shows their total. Click the badge to open that chat's table without switching conversations.

> **Example.** One PR has a merge conflict and another has failed CI. The badge shows a conflict and the number 2. After resolution it turns red if CI is still failing.

<a id="close"></a>

## 11. Closing and merging

When the review service confirms a PR is **closed or merged**, the plugin stops tracking it.

```mermaid
flowchart LR
  A["Closed or<br/>merged PR"] --> B["Stop timer<br/>and generation"]
  B --> C["Remove link<br/>and cached data"]
  C --> D{"Any PRs<br/>left?"}
  D -->|Yes| E["Update summary"]
  D -->|No| F["Hide table,<br/>summary and badge"]
```

The change appears at the next scheduled or manual refresh. A late model reply cannot bring back a removed row. The conversation remains available.

> **Reopening.** The monitor no longer polls a closed PR. If you reopen it on GitHub, run `/pr-init` to restore it to its original, unarchived chat.

<a id="adapters"></a>

## 12. Connecting a private review service

An adapter is **one JavaScript file** with a default export. It translates creation receipts and review data into a common format. The source can be an internal CLI, API or MCP tool. Git is optional.

```mermaid
flowchart LR
  A["adapterPath<br/>path to the .js file"] --> B["receipt: confirm creation"]
  A --> C["status: read CI and reviews"]
  A --> D["url: link to the review"]
  A --> E["evidence: explain a failure"]
  B --> F["PR Monitor"]
  C --> F
  D --> F
  E --> F
```

A unique `instance`, `createTool` and the `receipt` and `status` methods are required. The `url` and `evidence` methods are optional. An invalid file or duplicate `instance` is skipped without disabling other adapters.

> **Installation.** Set `options.adapterPath` in PR Monitor to a path such as `~/Work/review-adapter.js`. The file loads in place without a build. Run `/reload` after editing.

<a id="release"></a>

## 13. Releases and updates

Source lives on `main`. The **`stable`** branch contains the tested server and GUI bundles.

```mermaid
flowchart LR
  A["Change on main"] --> B["Types, tests,<br/>build and GUI"]
  B -->|Failure| C["Keep previous<br/>stable version"]
  B -->|Success| D["Tested ZIP"]
  D --> E["GitHub Release"]
  D --> F["stable → OpenCode"]
```

For a `stable` branch installation, OpenCode checks for updates on startup and every 24 hours. Run `opencode plugin update 'github:zorox112/opencode-desktop-pr-monitor#stable'` for an immediate update. When the package changes, the old scheduler stops before the new one restores the cache.

> **Independent updates.** Session Tree ships separately. Private adapters live outside the package. For a manual ZIP installation, download the next archive manually as well.

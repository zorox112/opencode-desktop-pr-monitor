<div align="center">

# OpenCode Desktop PR Monitor

[![Release](https://img.shields.io/github/v/release/zorox112/opencode-desktop-pr-monitor?logo=github&color=5468e7)](https://github.com/zorox112/opencode-desktop-pr-monitor/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/zorox112/opencode-desktop-pr-monitor/release.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/zorox112/opencode-desktop-pr-monitor/actions)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode_Desktop-2.4.2-7c5ac2)](https://opencode.ai/download)

See the pull requests **created or fixed in this chat**, their CI status, unresolved reviews and a short agent comment.

**English** · [Русский](README.ru.md) &nbsp; | &nbsp; [Install](#install) · [Usage](#using-the-monitor) · [Private adapters](#private-adapters) · [Development](#development)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dark-en.png">
  <img src="docs/light-en.png" width="732" alt="Five example PRs with a failed check, an open review, a clean result, a pending check and an unknown status.">
</picture>

</div>

## Install

Tested with **OpenCode Desktop 2.4.2 on macOS**. Install [GitHub CLI](https://cli.github.com/) and run `gh auth login` on the OpenCode server if you use GitHub. Set up a text model in OpenCode for agent comments.

```sh
/Applications/OpenCode.app/Contents/Resources/opencode-cli plugin add 'github:zorox112/opencode-desktop-pr-monitor#stable'
```

`stable` contains both prebuilt entry points. OpenCode [checks for updates](https://opencode.ai/docs/plugins/#manage) on startup and every 24 hours. Replace `add` with `update` to update now, or `remove` to uninstall. For a manual install, extract the [release ZIP](https://github.com/zorox112/opencode-desktop-pr-monitor/releases/latest) into `~/.config/opencode/plugins/` instead. Use just one installation method.

## Using the monitor

Ask the agent to create a PR or push a fix. A compact summary appears above the composer when this chat has at least one tracked PR. Click it for the table, countdown and refresh button. **Click the PR number ↗** to open the PR in your default browser. Hover, focus or tap a clipped title to read it in full. Find **PR Monitor** in the command palette to move the summary to the header or back.

| Indicator | Meaning |
| --- | --- |
| 🔴 CI failed | A check failed on the current revision. |
| 🟡 Open issues | CI passed, but at least one review thread is unresolved. |
| 🟢 All clear | CI passed and all review threads are resolved. |
| ⚪ CI running / Unknown | Checks are pending, or the result is incomplete. A warning marks a cached status after a connection error. |

The active chat refreshes every **30 seconds**; other chats refresh every **5 minutes**. Opening a chat shows cached data and requests a fresh status. Shared PRs use one polling job and one comment. Merged and closed PRs disappear from every linked chat and polling stops.

With a [Session Tree](https://github.com/zorox112/opencode-desktop-session-tree) build that supports the `chat-badges.v1` extension, click the PR badge next to *another* chat to inspect it without switching. The monitor also works standalone.

### What gets linked

- The server observes completed OpenCode tool calls. For GitHub.com it recognizes a direct `gh pr create` with a single PR URL, a successful `github_create_pull_request` MCP receipt, and a `git push` that advances an existing branch. A push must match **one** open PR by repository, branch and new commit. Run each mutation as its own foreground command.
- A new fork starts empty. If it pushes a fix to a parent's PR, both chats keep the PR. Reading a PR, pasting a link, checking out a branch, a failed command or an ambiguous result adds nothing.
- Tracking starts after installation. The plugin never discovers PRs from chat history, a repository-wide search or commands run in an unrelated terminal.

### Agent comments and data

The review service determines the status. The server calls OpenCode's [stateless text generation API](https://opencode.ai/docs/build/plugins/server/#generate-experimental) **once for the first status and then only when the displayed status changes**. A new commit, a CI rerun, an edited review thread, manual refresh or reload of the plugin does not trigger another analysis if the status stays the same. A failed → running → failed sequence counts as two transitions if both are observed.

The table shows **Agent is processing** until the result arrives. The model receives the title and status, and where applicable, the first unresolved review excerpt or a bounded failure annotation and matching file patch. Generation creates no chats, messages or tool calls and posts nothing to the PR. If it fails, CI tracking continues.

**Optional task context.** To include the user's request immediately preceding PR creation and the request behind the latest confirmed fix (including in a fork), replace the plugin string in the global `plugins` array with:

```json
{
  "package": "github:zorox112/opencode-desktop-pr-monitor#stable",
  "options": { "taskContext": true }
}
```

Only linked chats are read, and only when generating a comment. Up to 400 characters per request go to the model. The plugin uses the confirmed action's message ID or, for older GitHub links, a matching tool receipt. Missing context is skipped. OpenCode storage holds links, message IDs, the latest status and comment, not copies of prompts, logs or patches. Context is off by default. To override OpenCode's model selection, add `"model": { "providerID": "your-provider", "id": "your-model" }` to `options`.

## Private adapters

Use your own CLI, API or MCP tools, including review systems **without Git**. Put a trusted `.ts` or `.mjs` file with a default export in `~/.config/opencode/pr-monitor/adapters/` on the server (`$XDG_CONFIG_HOME/opencode/pr-monitor/adapters/` if set), then run `/reload`. Private files live outside the public package and survive updates.

Start with the [contract](src/adapter.ts) and [example](examples/corp-adapter.ts). The example uses an imaginary `corp` CLI; replace its commands and mapping. The type-only import is erased at runtime. Pick a stable, unique `instance`, and specify the exact `createTool` and `updateTool` names.

| Method | Contract |
| --- | --- |
| `receipt(call, signal)` | Inspect the **completed** call. Return `{ outcome: "created" \| "updated", ref: { scope, id } }` only on confirmed writes; return `undefined` for reads and errors. Never repeat the write. |
| `url(ref)` | Optional. Return an absolute HTTP(S) review URL from `scope` and `id`, without network requests. Without a URL the ID is plain text. |
| `status(ref, signal)` | Read the current `revision`, `state`, `ci`, `hasIssues` and `title`. Return a `runID` for failure diagnostics. Omit `hasIssues` when unknown. `issueSummary` describes one unresolved thread. Optional `branch` helps select a task from a list. |
| `evidence(ref, run, signal)` | Optional. Return `{ title, log, diff? }` for a failed revision and attempt. Only include data suitable for the selected model. |

## Development

Use Node.js 22.21.1 (`nvm use`) and npm.

```sh
npm ci
npm run typecheck
npm test
npm run test:gui     # Compiled GUI in Chrome with a simulated window host
npm run test:server  # Installed OpenCode binary, isolated profile and scripted provider
npm run zip
```

`TREE_BUNDLE=/absolute/path/to/dist/gui-experimental.cjs` adds Session Tree to the GUI test. `OPENCODE_BIN` overrides the macOS binary, and `PLUGIN_DIR` selects an extracted package for the server test. To develop locally, build with `npm run build` and use the absolute checkout path in the global `plugins` array.

Pull requests run checks. A successful `main` build publishes the tested ZIP contents to `stable` and creates a versioned GitHub release. The major/minor come from `package.json`; the patch is the workflow run number.

<div align="center">

# OpenCode Desktop PR Monitor

[![Release](https://img.shields.io/github/v/release/zorox112/opencode-desktop-pr-monitor?logo=github&color=5468e7)](https://github.com/zorox112/opencode-desktop-pr-monitor/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/zorox112/opencode-desktop-pr-monitor/release.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/zorox112/opencode-desktop-pr-monitor/actions)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode_Desktop-2.4.2-7c5ac2)](https://opencode.ai/download)

See only pull requests **created in this chat**, their CI status, unresolved reviews and a short agent comment.

**English** · [Русский](README.ru.md) &nbsp; | &nbsp; [Install](#install) · [Usage](#using-the-monitor) · [Process diagrams](docs/processes.md) · [Private adapters](#private-adapters) · [Development](#development)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dark-en.png">
  <img src="docs/light-en.png" width="732" alt="PR statuses including blocked CI, Draft and Conflict.">
</picture>

</div>

## Install

Tested with **OpenCode Desktop 2.4.2 on macOS**. Install [GitHub CLI](https://cli.github.com/) and run `gh auth login` on the OpenCode server if you use GitHub. Set up a text model in OpenCode for agent comments.

```sh
/Applications/OpenCode.app/Contents/Resources/opencode-cli plugin add 'github:zorox112/opencode-desktop-pr-monitor#stable'
```

`stable` contains both prebuilt entry points. OpenCode [checks for updates](https://opencode.ai/docs/plugins/#manage) on startup and every 24 hours. Replace `add` with `update` to update now, or `remove` to uninstall. For a manual install, extract the [release ZIP](https://github.com/zorox112/opencode-desktop-pr-monitor/releases/latest) into `~/.config/opencode/plugins/` instead. Use just one installation method.

## Using the monitor

Ask the agent to create a PR. A compact summary appears above the composer when this chat has at least one tracked PR. Click it for the table, countdown and refresh button. **Click the PR number ↗** to open the PR in your default browser. Hover, focus or tap a clipped title to read it in full. Find **PR Monitor** in the command palette to move the summary to the header or back.

| Indicator | Meaning |
| --- | --- |
| ⚠️ Conflict | A confirmed merge conflict with the target branch takes priority over every other status, including failed CI. |
| 🔴 CI failed | A check failed on the current revision. |
| 🔒 Action required | CI is blocked until someone runs a required manual step. |
| 🟡 Open issues | CI passed, but at least one review thread is unresolved. |
| 🟠 Draft | The author hasn't marked the PR ready for review. Draft takes precedence over pending or missing CI results. |
| 🔵 Awaiting review | CI passed, all threads are resolved and there is no current approval. |
| ⚪ CI running | Checks are pending. |
| ⚪ Unknown | The result is incomplete. A warning marks a cached status after a connection error. |
| 🟢 All clear | CI passed, all threads are resolved and at least one current approval exists. |

The tree badge uses the first status in this table present in the chat. The monitor reads GitHub's `isDraft` on every refresh, so marking a PR ready or converting it back to draft requires no new commit. Conflicts, failed or blocked CI and unresolved threads after passing CI take precedence over Draft.

Only GitHub's `mergeable: CONFLICTING` signals a conflict. Pending calculations and branch restrictions do not count. Approvals are based on each reviewer's latest verdict. A comment alone is not an approval.

The active chat refreshes every **30 seconds**; other chats refresh every **5 minutes**. Opening a chat shows cached data and requests a fresh status. Merged and closed PRs disappear from the table and polling stops.

With a [Session Tree](https://github.com/zorox112/opencode-desktop-session-tree) build that supports the `chat-badges.v1` extension, click the PR badge next to *another* chat to inspect it without switching. The monitor also works standalone.

### Find PRs in existing chats

Run **`/pr-init`** in OpenCode Desktop or choose **PR Monitor: find PRs in unarchived chats** in the command palette. This is a manual scan and works even when no summary is visible.

- The scan covers unarchived chats and forks across projects on connected servers. It reads stored tool results, including those before compaction. It skips archived chats and subagent sessions.
- A fork only gets its own creations. If the original chat created #13, its fork created #14 and a nested fork created #15, each shows just one PR. Archiving the original does not move #13 to either fork.
- Only confirmed **open** PRs are added. Running the command again does not duplicate rows or regenerate comments for tracked PRs. You can run it again after connecting a private adapter.

Use **Stop** in the notification to end the scan early. PRs already added stay linked. The final notification counts chats checked, PRs added, already tracked or closed, and any errors. Run the command again to retry failed checks.

### What gets linked

- The server links a PR only after confirmed creation in OpenCode. For GitHub.com use a standalone foreground `gh pr create` command with a single PR URL in its output or the `github_create_pull_request` MCP tool.
- A new fork starts empty and shows only PRs created in it. A `git push`, a read or a pasted link cannot add a PR. The next poll in the original chat picks up the latest commit's status.
- The monitor does not import repository-wide lists or watch other terminals. On upgrade it [verifies earlier links](docs/processes.md#restore) missing their creation message ID.

### Agent comments and data

The review service determines the status. The server calls OpenCode's [stateless text generation API](https://opencode.ai/docs/build/plugins/server/#generate-experimental) **once for the first status and then only when the displayed status changes**. A new commit, a CI rerun, an edited review thread, manual refresh or reload of the plugin does not trigger another analysis if the status stays the same. A failed → running → failed sequence counts as two transitions if both are observed.

The table shows **Agent is processing** until the result arrives. The model receives the title and status, and where applicable, the first unresolved review excerpt or a bounded failure annotation and matching file patch. Generation creates no chats, messages or tool calls and posts nothing to the PR. If it fails, CI tracking continues.

**Optional task context.** To include the user's request immediately preceding PR creation, replace the plugin string in the global `plugins` array with:

```json
{
  "package": "github:zorox112/opencode-desktop-pr-monitor#stable",
  "options": { "taskContext": true }
}
```

When generating a comment, the plugin looks up the creation message by ID and sends up to 400 characters from the preceding user request. Missing context is skipped. OpenCode storage holds links, message IDs, the latest status and comment, not copies of prompts, logs or patches. Context is off by default. To override OpenCode's model selection, add `"model": { "providerID": "your-provider", "id": "your-model" }` to `options`.

## Private adapters

For a private review service, including one **without Git**, you only need one `.js` file with a default export. Save it anywhere on the OpenCode server and set `options.adapterPath` on the existing PR Monitor entry in your global `opencode.json(c)`:

```json
{
  "package": "github:zorox112/opencode-desktop-pr-monitor#stable",
  "options": {
    "taskContext": true,
    "adapterPath": "~/Work/review-adapter.js"
  }
}
```

Use an absolute path or a path starting with `~/`. Relative paths resolve from `~/.config/opencode/` (or `$XDG_CONFIG_HOME/opencode/`). Run `/reload` after editing the file. The plugin loads it in place, without a build, `package.json` or a copy in the plugins folder. PR Monitor updates leave the file alone.

The **[JavaScript example](examples/corp-adapter.js)** uses an imaginary `corp` CLI. Replace its commands, URLs and response mapping with yours. You can use a CLI, API or MCP. Pick a stable, unique `instance`, set `createTool` to the exact creation tool name or list of names and implement the methods in the [contract](src/adapter.ts).

The built-in GitHub adapter stays active alongside your file. For multiple adapters, the plugin also discovers `.js`, `.ts` and `.mjs` files in `pr-monitor/adapters/` under the config directory. If two private adapters share an `instance`, the file named in `adapterPath` takes precedence.

During `/pr-init` the server calls the same `receipt` method on stored results of tools listed in `createTool`. For `shell`, `result.output` contains `exitCode` and `output`. Other tools provide `result.content` and `result.metadata`. If the stored result cannot confirm creation, the monitor skips it.

To support **Conflict**, return `hasConflicts: true` from `status()` for a confirmed merge conflict or `false` if the branches merge cleanly. Omit the field when unknown.

For **Action required**, return `ci: "manual"` when the pipeline needs a manual action. In a GitLab adapter, check `mr.head_pipeline?.status === "manual"` (shown as **Blocked** in GitLab). An optional manual job alone does not block the pipeline.

To support **Draft**, return `draft: true` from `status()` for a draft or `false` for a ready PR. GitLab's REST API exposes `draft` on merge requests. Omit the field for services without drafts.

To support **Awaiting review**, return `approved` from `status()`: `false` for no current approvals or `true` for at least one. Omit the field to skip the approval check.

| Method | Contract |
| --- | --- |
| `receipt(call, signal)` | Inspect the **completed** call. Return `{ outcome: "created", ref: { scope, id } }` only on confirmed creation of a new review. Otherwise return `undefined`. Never repeat the command. |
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

# 输入框工具栏中的 Git 分支 · Git branch in the composer

[English](#english) | 中文

在 DeepSeek Harness 的**对话输入框工具栏**里显示当前会话工作目录所在的 Git 分支。会话在 worktree 或子目录里时，显示的是那个目录真实的分支，而不是外层猜测。

```
┌───────────────────────────────────────────┐
│  … 在这里输入消息 …                        │
│  ⊕  ⑂ feature/login        [模型]  [发送] │
└───────────────────────────────────────────┘
```

## 安装

在 DSH 侧栏打开 **插件 → 添加插件**，输入包名后安装：

```
dsh-composer-git-branch
```

或用命令行：

```sh
dsh plugin add dsh-composer-git-branch
```

包尚未发布到 npm 时，也可以直接从仓库装：

```sh
dsh plugin add https://github.com/glenn5158/DSH-SHOW-BRANCH.git
```

装好后打开一个 Git 仓库里的对话即可，无需配置。

## 行为

- **新建会话就能看到**：标签在输入框工具栏里，空白新会话、还没发第一条消息时就已经显示；进入对话后位置不变。
- 分支切换后自动更新：窗口在前台时约每 8 秒检查一次，窗口重新获得焦点会立即检查。切换会话也会重新读取。
- **游离 HEAD**：显示「游离 HEAD」加短提交号，不当作普通分支。
- **非 Git 目录**：不显示任何标签，不报错。子目录会向上找到所属仓库。
- 分支名过长时尾部省略，悬停可看全名。
- 只读：执行 `git symbolic-ref` / `git rev-parse`，并用 `GIT_OPTIONAL_LOCKS=0` 和 `GIT_TERMINAL_PROMPT=0` 运行，不会锁仓库、不会弹凭据提示、不修改任何文件。

## 要求

- DSH：`>=0.2.2-rc.5 <0.3.0`（写在 `package.json` 的 `dsh.engines.dsh`，不满足时 DSH 会拒绝安装而不是装上后出错）
- 主机装好 Git（`git` 在 PATH 中）；没有 Git 时标签不显示

## 安全说明

插件分两部分：Host 半区在本机读取 Git，浏览器半区只渲染标签。

- 两者之间是一个需要认证的 HTTP 路由（`GET /_dsh-local/git-branch`）。它只接受**本机 owner 浏览器的会话**，其他来源返回 401/403。
- 浏览器只能传一个会话 ID，路径由 Host 从该会话的已记录工作目录取得；浏览器无法指定路径或命令，因此这条路由不能用来读取任意目录。
- 不联网，不上传任何内容，不记录分支历史。

## 已知限制

- 主要在 Windows + DSH Desktop 上开发和测试；macOS 与 Linux 预期可用但未实测。
- 分支变化依赖定时检查，不是文件系统监听，因此最长约 8 秒延迟。

## 发布（维护者）

版本号在 `package.json`，发版靠打 tag，由 GitHub Actions 发布：

1. 改 `package.json` 的 `version`，提交。
2. 打匹配的 tag 并推送：`git tag v0.2.0 && git push --tags`。
3. 工作流 `.github/workflows/publish.yml` 会先跑测试与打包校验，再用仓库 Secret `NPM_TOKEN` 执行 `npm publish --provenance`；tag 与 `version` 不一致会直接失败。

`NPM_TOKEN` 需要是 npm 的 granular access token：Read and write、限定本包、勾选 **Bypass 2FA**（npm 的发布安全策略要求）。在仓库 Settings → Secrets and variables → Actions 里添加。手动触发该工作流只做检查，不会发布。

## 许可证

MIT，见 [LICENSE](LICENSE)。

---

<a id="english"></a>
# Git branch in the composer

Shows the **active Git branch of the conversation's own working directory** in the DeepSeek Harness composer tool row. In a worktree or subdirectory it reports the branch that directory is actually on.

## Install

Open **Plugins → Add plugin** in the DSH sidebar and enter the package name:

```
dsh-composer-git-branch
```

Or from a shell:

```sh
dsh plugin add dsh-composer-git-branch
```

Before the package is published to npm, install straight from the repository:

```sh
dsh plugin add https://github.com/glenn5158/DSH-SHOW-BRANCH.git
```

Then open a conversation inside a Git repository. No configuration.

## Behavior

- **Visible on a new Session**: the label sits in the composer tool row, so it is there on a blank new Session before the first message, and it does not move once the conversation starts.
- Refreshes after a branch switch: every ~8 seconds in the foreground, and immediately when the window regains focus. Switching conversations re-reads too.
- **Detached HEAD** shows "Detached HEAD" plus the short commit ID rather than pretending to be a branch.
- **Outside a repository** nothing is shown and nothing errors; a subdirectory resolves to its enclosing repository.
- Long names are ellipsized with the full name on hover.
- Read-only: it runs `git symbolic-ref` / `git rev-parse` with `GIT_OPTIONAL_LOCKS=0` and `GIT_TERMINAL_PROMPT=0`, so it never locks the repository, prompts for credentials, or touches files.

## Requirements

- DSH: `>=0.2.2-rc.5 <0.3.0`, declared as `dsh.engines.dsh`; an unmet range makes DSH refuse the install instead of failing at runtime.
- Git on the host, with `git` on `PATH`. Without it the label stays hidden.

## Security

The plugin has a Host half that reads Git locally and a browser half that only renders the label.

- They talk over one authenticated route, `GET /_dsh-local/git-branch`. It admits only the local owner's browser peer and answers 401/403 otherwise.
- The browser sends a session ID and nothing else; the Host resolves the path from that session's recorded working directory. A page therefore cannot use this route to read an arbitrary directory.
- No network access, no uploads, no history of branches.

## Known limitations

- Developed and tested on Windows with DSH Desktop. macOS and Linux are expected to work but are untested.
- Branch changes are polled rather than watched, so there can be up to ~8 seconds of delay.

## Releasing (maintainers)

The version lives in `package.json`; releases are driven by tags and published by GitHub Actions:

1. Bump `version` in `package.json` and commit.
2. Tag the matching release and push it: `git tag v0.2.0 && git push --tags`.
3. `.github/workflows/publish.yml` runs the tests and the pack check, then publishes with `npm publish --provenance` using the repository secret `NPM_TOKEN`. A tag that disagrees with `version` fails before anything is published.

`NPM_TOKEN` must be a granular npm access token: read and write, scoped to this package, with **Bypass 2FA** enabled, which npm's publish policy requires. Add it under Settings → Secrets and variables → Actions. Triggering the workflow manually only runs the checks; it never publishes.

## License

MIT, see [LICENSE](LICENSE).

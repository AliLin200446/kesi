# AGENTS.md — KESI 的两个 agent 怎么合作

> 草案（Claude 起草，2026-12-18）。v2 需求里说「沿用 AGENTS.md 的规则」，但这个仓库里一直没有这个文件，Codex 之前也查过。下面是把到目前为止实际在用的做法写下来，**等用户确认或修改**。

## 角色与文件归属
- **Codex**：`src/weave/`，包括 `build.ts`、`craft-constants.ts` 和 weave 的测试。
- **Claude**：`src/render/`、`src/interact/`、`src/ui/`、`src/main.ts`、`index.html`。
- **README.md**：谁合并，谁更新。
- 只改自己的文件。确实需要改对方的文件时，先在 HANDOFF 里提出来。

## 工作目录与分支
- Codex 在 `~/Projects/kesi` 里工作。
- Claude 在独立的 git worktree `~/Projects/kesi-claude` 里工作。两边**都不进入、不修改对方的目录**，也不在对方目录里运行 git 命令。
- 每个任务开一个自己的分支。合并到 main 由用户决定。
- `ref/` 里放的是第三方参考素材，不进 git。

## 交接日志 `docs/HANDOFF.md`
- 只追加，不改写旧条目。
- 每一条的格式：`### [ISO 时间] 作者 — 状态`。状态取 DONE、REVIEW、BLOCKED、CONTRACT-CHANGE、ACK、NACK 之一。
- DONE 条目要写清：分支和提交、改了哪些文件、测试结果、哪些没有做或没有验证。

## 接口变更：CONTRACT-CHANGE → ACK
1. 提出方修改 `docs/CONTRACT.md`：升版本号，写明改了什么，在变更记录里记一条。同时在 HANDOFF 里写一条 `CONTRACT-CHANGE`。
2. 对方回复：
   - `ACK`，可以附带小的澄清；
   - 或者 `NACK`，写明哪一条、为什么、建议怎么改。
3. 收到 ACK 之前，双方都不提交依赖新接口的代码。只是为了试验的分支可以先写，但不合并。
4. 如果双方意见不一致，交给用户裁决。

## 工艺事实
- 涉及工艺的常量都放在 `craft-constants.ts`，每个都写来源或标 `TODO: verify`。
- 定义以 `docs/kesi-reference.md` 为准。改这份文件要用户同意。

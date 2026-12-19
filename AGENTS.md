# AGENTS.md — KESI 的两个 agent 怎么合作

> Claude 起草于 2026-12-18，用户已确认，并在同日加了「单 agent 模式」一节。
>
> **当前模式：单 agent。** Codex 额度用完了，Claude 负责所有模块，包括 `src/weave/`。双 agent 的分工记录和 Codex 的 worktree（`~/Projects/kesi`）都保留，不删，Codex 回来时恢复下面的双 agent 规则。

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

## 单 agent 模式（2026-12-18 起）
- Claude 可以修改所有模块。上面「角色与文件归属」里的分工暂停执行，但保留在这里。
- **契约变更不用等 ACK。** 每次改 `docs/CONTRACT.md`，都要在它顶部的 CHANGELOG 里记一行：日期、版本、改了什么、理由。
- **交叉 review 改由独立的 review subagent 来做。**
  - 它只读代码、spec 和测试，不看 Claude 的推理过程。
  - 它按下面的清单审查，把结论写进 `docs/HANDOFF.md`，状态为 REVIEW。
  - **每个阶段合并前都要过一次。**
- 不要改动 `~/Projects/kesi` 里 Codex 没有提交的东西。需要用的文件，复制到自己的分支里。

## Review 清单
审查人逐条给出结论：通过、问题，或者不适用。每个问题都要写出文件和行号，并分级：blocker、should、nit。

1. **越界**：改动是否只落在这次任务声明的文件和模块里。有没有顺手修改无关代码，有没有加了用户没批准的依赖。
2. **契约一致性**：数据格式、坐标约定、位布局和 `docs/CONTRACT.md` 是否一致。按约定 row 0 在最下面，按行存储；缝间隙的下标是 `row*(warps-1)+gap`。新字段要在契约里，而且 CHANGELOG 里有记录。
3. **边界情况**：至少实际检查一个边界情况（1 行、1 列、单色、32 色、空网格、最大网格、row ≥ 256 等），写明是怎么检查的：读代码、跑测试，还是临时脚本。
4. **禁止伪造**：任何视觉特征（缝、戗、勾、掼、光泽、透光、线头）都必须从 WeaveState 推导出来。不能用贴图、写死的图案、屏幕空间效果冒充。bloom 这类镜头效果只能作用于已经算出来的光。
5. **常量出处**：涉及工艺的常量要放在 `craft-constants.ts`，并且带来源或 `TODO: verify`。界面和文案里不能出现没有核实的数字（SPEC §2）。
6. **测试与构建**：typecheck、test、build 都通过。新规则要有手算的小网格测试。

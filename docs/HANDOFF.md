### [2026-12-18T21:46:01-05:00] codex — DONE

- Branch: `phase4-qiang-outline`, based on `origin/main` at `58e5b55`. Not merged into main.
- Implemented pure, deterministic `applyQiang` and `applyOutline`; added 38 tests. All 55 tests pass; `npx tsc --noEmit` and `npm run build` pass.
- Changed only the four requested new weave module/test files and an appended Phase 4 block in `craft-constants.ts`. This handoff file is additionally included at the user's explicit follow-up request. No dependencies added; no pipeline, rendering, UI, or README changes.
- API: `QiangMode`, `QiangOptions`, `applyQiang(color, cellLab, paletteLab, warps, rows, cellAspect, opt) -> { color, qiang, fallback }`. All three outputs are owned Uint8Arrays, row-major with row 0 at bottom. `qiang=1` marks eligible woven mixing cells, even if their resulting colour is unchanged. The extra `fallback=1` marks eligible cells deliberately left flat because the requested physical band or the local same-pair horizontal span cannot hold a full period. `qiang` and `fallback` are disjoint. No new state flag bits are consumed: the integrating agent should retain `fallback` separately for comparison mode.
- API: `OutlineOptions`, `applyOutline(color, paletteLab, warps, rows, opt) -> { color, outline }`. Index 0 is the dark outline thread, confirmed against quantize.ts's Lab-L sort. All strokes use original boundaries. Width 2 stops at another original colour; horizontal strokes are always one row. Already-black edge cells are marked, black interiors are not flooded. Equal-L ties choose the lower index.
- Defaults exported: `QIANG_BAND_WIDTH_DEFAULT=12`, `QIANG_TOOTH_LENGTH_DEFAULT=3`, `QIANG_MAX_DELTA_E_DEFAULT=30`, `OUTLINE_WIDTH_DEFAULT=1`, `OUTLINE_MIN_DELTA_E_DEFAULT=30`. Every value has a source or TODO: verify annotation.
- Integration: retain pre-quantisation cell Lab and provide palette Lab in the exact same index order as the palette. Existing quantize.ts currently exposes RGB palette/indices/counts, not its original Lab centres; wiring this is owned by the other agent. Recompute segments, slits, and joins from the returned colour grid; do not hide slit bits. Masks describe this pass's decisions; the integrating agent must choose technique precedence if outline overwrites qiang cells.
- Unresolved craft questions: the default dimensions and CIE76 thresholds are demo heuristics, not sourced historical measurements. The rank matrices (including the two compensating comb banks) are an explicit discrete model requiring visual/craft review. No visual completion is claimed.

### [2026-12-18T21:46:01-05:00] codex — REVIEW

- Branch: `phase4-qiang-outline`. Self-review and executable grid checks; no independent-agent review claimed.
- User-approved scope: ratio tolerance applies to complete constant-mixture periods, not arbitrary partial crops. Narrow bands fall back to flat weave and remain visible to ordinary slit/join planning. No-slit means no unbroken vertical boundary lasting at least `slitMinRun=3` rows; two-row alignments are tested and allowed.
- Long/short: periods are max(3, 2*round(toothLength)) / max(3, round(toothLength)). The minimum 3 is a sampling constraint: a two-cell alternating pattern at half mixture keeps every gap a boundary even if rows shift. One-warp phase advance breaks three-row runs in stable constant-mixture same-pair interiors. No attempt is made to guarantee no slits for a different slitMinRun (e.g. 2).
- Comb: two fixed banks share a 2L period; at half mixture their lengths are L..1 and 0..L-1 across the L-row cycle. The reset is intentional. This preserves the per-period count while making each bank's tooth length monotonic within a cycle. Comb is not covered by the no-slit guarantee.
- Should / limitation: multi-colour junctions choose the nearest eligible pair, breaking exact distance ties by palette index. Short local pair spans are flagged as fallback; otherwise teeth are staggered best-effort. Junctions and rapidly varying mixture ratios may still create slits. Tests explicitly state this limitation and verify that only each cell's selected pair is used.
- Should / limitation: a clipped band's junction with its untouched exterior can also retain or create a real slit. The test with t=1 and bandWidth=6 explicitly demonstrates the residual exterior seam while verifying the complete-period interior. It is impossible to promise both exact endpoint ratios and no boundary against an immutable exterior. The existing planner must process these seams normally.
- Boundary checks: off/disabled identity copies; no input mutation; deterministic outputs; one colour, 32 colours, one row, one column, empty grid, 300 rows (including row 256), extreme aspect ratios, narrow/clipped bands, strict/inclusive Delta E, three-component Lab projection, finite edge-segment corner distances, exact ASCII teeth, comb monotonicity, and outline width/orientation/clipping. Invalid dimensions, indices, nonfinite data and options throw RangeError. Duplicate Lab centres are skipped by qiang because their projection direction is undefined.
- Ownership check: no edits to build.ts, main.ts, render/, ui/, README.md or existing weave implementation/tests. All output appearance is derived solely from colour choices and masks; no DOM, WebGL, random numbers or screen-space effects.

### [2026-12-18T22:09:34-05:00] codex — REVIEW

- 分支：`phase4-qiang-outline`，代码基线 `df3dbfd`；只读对照 `phase4-integration@43ddf18` 和线上页面，未切换或修改其他工作树。
- 做了什么：分析75.383秒无音轨录屏，抽取全局1fps及关键片段4fps共233帧，记录源PTS；写入 `docs/VIDEO-ANALYSIS.md` 与 `ref/kesi/NOTES.md`。本轮仅文档与证据文件，没有修改代码、依赖、参数、测试或部署，也未提交或推送素材。
- P0条目：**P0-01 交叉点的交替上下遮挡缺失**。视频21.017秒 `pass_008.jpg` 与32.508秒 `turn_beat_014.jpg` 显示去回程由不同组经线遮挡梭体。`cloth.frag:210,272,279–288` 在内部交叉中心有 `hWeft >= 0.6*rz > hWarp=0.24*rz`，只改变起伏而未交换前后层。建议先修规则驱动的几何/遮挡，用低密度诊断片核验正反面；不靠亮暗蒙版补画。此项M；初步可沿用位布局，新增工序状态另走契约review。
- 对方需要知道的：视频清楚显示局部色区进度、往返引纬和随后反复压纬；建议后续独立表示pick、工作线身份、未压实与已完成状态，不能把row段数当物理梭子数量。线上可见Phase 3功能；集成分支技法仍为identity stub，规则分支未接入build，不能混称当前上线效果。
- 未解决的：按用户要求运行 `git log --all --oneline -- docs/SPEC.md AGENTS.md src/contracts` 无记录，两个worktree也无这些文件或 `docs/kesi-reference.md`。用户允许先交付、原文到位后补核。SPEC映射表及“掼／结”定义均标“无法核对”；视频不足以判断戗、勾、搭梭细节、真丝光泽与真实生产速度。0秒显示1.5×，12秒显示2×，计数与速度换算须区别录屏时间和原片时间。

### [2026-12-18T22:38:00-05:00] review-subagent — REVIEW
- Scope：`phase4-qiang-outline@df3dbfd`（Codex：qiang.ts、outline.ts、两份测试、craft-constants 常量块、HANDOFF）与 `phase4-integration@43ddf18`（Claude：image-input.ts、build.ts 管线、techniques.ts 桩、main.ts / hud.ts / style.css / index.html / README），均以 `58e5b55` 为基线；在 `v2-integration@df654ca` 上审查。运行：`npx tsc --noEmit`（通过）、`npx vitest run`（5 文件 57 测试通过）、`npx vite build --outDir <scratchpad>`（通过）。另做：在 scratchpad 副本里把桩换成 `export { applyQiang, type QiangMode, type QiangOptions } from './qiang'` / `export { applyOutline, type OutlineOptions } from './outline'`（删掉本地重复类型），tsc / test / build 全部通过；用临时测试 `src/weave/zz_review_*.test.ts`（`vi.mock('./techniques')` 注入真实函数后跑 `buildWeave`）做了下面的测量，已删除，`git status` 无残留（`docs/SPEC.md` 的未提交改动不是本次审查产生的）。

1. **越界** — 通过。Codex 只动了声明的 4 个新文件、craft-constants 末尾常量块和 HANDOFF；Claude 没碰 qiang.ts / outline.ts。两边都没加依赖（package.json 无变化）。图片输入对应 SPEC §4.1「可选：上传图片」。
2. **契约一致性** — 问题。
   - 通过的部分：桩与真实 API 的参数顺序、`QiangMode` 取值（off/long/short/comb）、`QiangOptions`（mode/bandWidth/toothLength/maxDeltaE）、`OutlineOptions`（enabled/width/minDeltaE）字段名完全一致，替换后可直接编译。build.ts:86 传入的是量化前的 cell Lab（`qCache.lab`，来自 `resampleToLab`，已按 row 0 在底部翻转）、按 palette 下标顺序的 Lab（`paletteToLab(q.palette)`）、`cellAspect = 1/rowRatio`，与 state.ts、CONTRACT §1/§3.1 一致。「index 0 最深」在 v1 成立：4–32 色 × 5 个 seed 共 30 组，`paletteToLab` 后 0 号的 L 都是最低（sRGB 取整没有打乱顺序）。技法优先级 勾 > 戗、搭梭覆盖两者，与 SPEC §3.2 一致；flags 位布局与 CONTRACT §1 一致。
   - [should] build.ts:86 — 真实 `applyQiang` 多返回的 `fallback` 掩码被直接丢掉（桩的返回类型 techniques.ts:42 里本来就没有）。失败场景：用户把齿长调大（例如 band 8、tooth 20），戗全部退回平缂（实测 qiang 0、fallback 8370），HUD 只显示「qiang cells 0」，看不出为什么没效果；对照模式也拿不到 fallback。建议：BuildResult 加 `fallback` / `fallbackCells`，HUD 显示数量；v2 按 CONTRACT §5 写进 B 通道 bit 2。
   - [should] build.ts:87 — `applyOutline` 收到的是戗之后的 `qi.color`，而 outline.ts 文件头和 Codex HANDOFF 都写的是在**原始**网格的边界上勾线。面板允许 戗 maxDeltaE（最高 60）大于 勾 minDeltaE（最低 5），这时每个戗齿都会被勾边。实测测试图（maxΔE 60、minΔE 20）：原始网格勾 5276 格，戗之后的网格勾 7303 格。建议：在 `q.indices` 上调用 `applyOutline`，再把 `outline` 掩码盖到 `qi.color` 上（被盖的格写最深色）；或者至少在 UI 上强制 minDeltaE ≥ maxDeltaE。
   - [should，v2 前向] outline.ts:51 写死 `out[at] = 0`。CONTRACT 2.0 §3.1 规定 0 号槽是地色、不再按明度排序。失败场景：v2 画布上的勾线会被织成地色。建议：v2 迁移时改成按 Lab L 计算最深色，或者用参数传入勾线颜色（CONTRACT §3.3 `outline.color?`）。
3. **边界情况** — 通过（另有一个 should）。用真实函数跑 `buildWeave` 检查了：2×1 网格（黑|白，comb + 勾）不抛错，勾 1 格；单色 4×4 图（k-means 产生 8 个重复色）qiang 0、勾 0、不抛错（重复 Lab 被 `delta === 0` 跳过）；palette L 排序（见上）。Codex 自带测试覆盖了 1 行、1 列、32 色、空网格、300 行（含 row 256）。
   - [should] qiang.ts 的 `edge()` 对每条合格边扫 (bandWidth+1)×(bandWidth/cellAspect+1) 格。480×300 的噪声渐变图、32 色：band 12 / ΔE 30 用 182 ms，面板上限 band 40 / ΔE 60 用 1776 ms，每拖一次滑块主线程卡近 2 秒。建议：面板 band 上限降到 ~16，或者改成一次多源距离变换（两遍 chamfer / BFS），与边数无关。
   - [nit] main.ts:166–169 — `rebuild` 在 `setTimeout` 里没有 try/catch。真实函数会对非法输入抛 RangeError（桩从不抛），抛错时画面停在旧状态、没有提示。image-input.ts:76 把 `onImage` 放在 try 里，所以 build 抛错会被报成「Could not read this image」。建议：在 rebuild 里 catch 并 toast，把解码和 build 的错误分开报。
4. **禁止伪造** — 通过（另有一个 blocker）。戗和勾只改 palette 下标和 technique 位，分段、缝、搭梭都从改完色的网格重新推出；没有贴图、屏幕空间效果或随机数。HUD 只显示计数。
   - [blocker] qiang.ts:135–146 木梳戗（comb）两个固定齿组的接缝，main.ts:183 在面板里公开了它。失败场景：混合比 1/2、tooth 3 时，24×12 小网格里 gap 2、5、8、11、14、17、20 每一行都是 A|B 边界，也就是每隔 L 经就有一条通高的缝，整条戗带被切成竖条。渐变图上 comb 的最长缝仍是 186 行（不开戗时也是 186），minRun 3 时总缝行数从 2046 升到 4260 / 5208。这与戗「消除长缝、混色」的作用相反，交给用户看会被当成正确的工艺。Codex 承认 comb 不在无缝保证里（qiang.ts:34），SPEC §6 也说 comb 要按 V5 重做。建议：在重做之前，从面板里拿掉「木梳戗」选项（或标成实验并默认隐藏）。
   - [should] build.ts:1–6 和 README 都写「戗齿打断竖直边界，所以减少缝」，实测不成立。测试图（minRun 3，不勾）：缝数 57 → long 91 / short 154 / comb 263，总缝行数 1041 → 1110 / 1245 / 1937（Codex 默认 12/3/30 下 short 是 637 条、3158 行）。渐变图上 long/short 用 Codex 默认时确实降到 0，但用桩默认 8/4/25 时 long 仍有 506 条短缝。到 v2 的 `slitMinRun = 1`，每个齿尖都是缝（SPEC §3.3 本来就这样设计），缝数会大幅上升（渐变图 11 → 3704–8902）。建议：把说法改成「戗把长缝拆成短缝（最长缝变短）」，HUD 同时显示最长缝和缝数；v2 的统计口径按 SPEC §6.3 重新定。
5. **常量出处** — 问题。
   - Codex 的常量块（craft-constants.ts 末尾）每项都有 `TODO: verify`，通过。
   - [blocker] techniques.ts:58–59 — `QIANG_DEFAULTS = { bandWidth: 8, toothLength: 4, maxDeltaE: 25 }`、`OUTLINE_DEFAULTS` 是放在 craft-constants 之外的工艺常量，没有出处，而且和 Codex 的 `QIANG_BAND_WIDTH_DEFAULT=12`、`QIANG_TOOTH_LENGTH_DEFAULT=3`、`QIANG_MAX_DELTA_E_DEFAULT=30` 不一致。换桩时如果只改函数，会留下两套互相矛盾的默认值，面板用的是没有出处的那套（效果也更差：渐变图 long 506 条缝对 0 条）。建议：换桩时同时删掉这两个 TEMP 常量，改成从 craft-constants 组装（`OUTLINE_WIDTH_DEFAULT`、`OUTLINE_MIN_DELTA_E_DEFAULT` 也一样）。
   - [nit，main 上已有] hud.ts:23 在界面上显示 `≈ … cm at ${WARPS_PER_CM} warps/cm (TODO verify)`，属于 SPEC §2「界面不出现未核实数字」禁止的情况。建议：v2 UI 改版时去掉。
   - [nit，v2] qiang.ts:77 `Math.max(3, …)` 的最小周期 3 是按 `slitMinRun = 3` 论证的；v2 默认 minRun 1 以后这个理由不再成立，要重新确认或改成参数。
6. **测试与构建** — 通过（另有一个 should）。tsc / 57 个测试 / build 都通过，换桩后的副本也通过。Codex 的新规则有手算的 ASCII 小网格测试。
   - [should] 没有任何测试覆盖 build.ts 的接线（传入量化前 Lab、fallback 去向、勾盖在戗上、technique 位）。桩是恒等函数，所以现在的测试在换桩前后都测不到集成。建议：换桩时加一个 `buildWeave` 小网格测试（两色竖边 + 已知 Lab 渐变），断言 qiangCells > 0、技法位、勾的颜色是最深色。

**Blockers to fix before integration**
1. techniques.ts:58–59 — 删掉 TEMP 默认值，换桩时改成从 craft-constants 的 Codex 常量组装（检查项 5）。
2. main.ts:183 / qiang.ts:135–146 — 木梳戗在每个齿组接缝处产生通高的缝；按 V5 重做之前不要在面板里提供 comb（检查项 4）。
（换桩本身没有阻碍：签名和类型一致，副本里替换后 tsc / test / build 全部通过。强烈建议同一批处理的 should：保存并显示 fallback、在原始网格上勾线、修正「减少缝」的说法、加 build 接线测试。）

### [2026-12-18T23:05:00-05:00] review-subagent — REVIEW (re-check)
- Scope：只看 `git diff df654ca 8047d82 -- src README.md`。运行：`npx tsc --noEmit` 通过；`npx vitest run` 6 文件 60 测试通过（新增 build.test.ts 3 个）；`npx vite build --outDir <scratchpad>` 通过。临时测试 `zz_review_alias.test.ts`（连跑三次 buildWeave：勾关 → 勾开 → 勾关，确认勾的叠加没有写回缓存的 `q.indices`，第三次结果和第一次完全一致）已删除。
- [blocker 1] TEMP 默认值 — 已修复。techniques.ts 的 `QIANG_DEFAULTS` / `OUTLINE_DEFAULTS` 改成用 craft-constants 的 5 个常量组装；桩已经换成 `qiang` / `outline` 的 re-export，本地重复的类型已删除。
- [blocker 2] 木梳戗出现在面板 — 已修复。main.ts:189 的选项只剩 关 / long / short，README 写明 comb 已隐藏、v2 第 3 阶段重做。
- [should] 勾在原始网格上算 — 已修复。build.ts:93 对 `q.indices` 调用 `applyOutline`，build.ts:96 用 `darkestIndex` 把掩码叠加到 `qi.color` 上。`qi.color` 是 qiang.ts 自己 `slice()` 出来的拷贝，mode 为 off 时也是，所以原地写入不会污染缓存（上面的临时测试验证过）。用 `darkestIndex` 而不是写死 0，也顺带满足了 v2「不假设 0 号最深」的前向要求（outline.ts:51 内部仍写 0，但这个输出已经不再使用）。build.test.ts 断言开戗以后勾的格数不变。
- [should] fallback 被丢弃 — 已修复。BuildResult 新增 `qiangFallbackCells`，hud.ts:21 显示数量；build.test.ts 有对应测试。
- [should / nit] rebuild 异常与错误归因 — 已修复。main.ts:101–106 加了 try/catch，失败时 toast 并保留上一张织面；image-input.ts 的 `onImage` 移到 try 外面，所以解码错误和织造错误分开报。
- [should] 性能 — 已修复（按 band 上限 16）。main.ts:190。
- [should] 「减少缝」的说法 — 已修复。build.ts:1–7 和 README 都改成「把长缝拆成短缝，最长缝变短，缝数通常上升」，与上一轮的实测一致。
- [should] build 接线测试 — 已修复。新增 src/weave/build.test.ts，覆盖量化前 Lab → 戗齿与技法位、fallback、勾用最深色线并且不勾戗齿。
- 新问题：
  - [nit] main.ts:191 齿长上限 20，但 band 上限是 16。long 模式的周期是 2·tooth，所以 tooth ≥ 9 时永远全部退回平缂（short 模式 tooth ≥ 17 时同样）。现在 HUD 会显示 fallback，不再是静默失败，但滑块有一半范围没有用。建议：齿长上限设为 8，或者按 band 动态限制。
  - [nit] hud.ts:21 的文案「(band too narrow)」不完整。qiang.ts:150 在同一对颜色的横向连续段短于一个周期时也会退回（`w - start < period`），这种情况和 band 宽度无关。建议改成「too narrow for one period」。
  - [nit] main.ts:157–161 `useImage` 先换了 `source`、上传了画稿纹理、改了画稿名，然后才 rebuild。rebuild 失败时屏幕上保留的是旧织面，画稿名和 sourceMix 显示的却是新图，两者对不上。建议：rebuild 成功以后再提交 source 和名字，或者失败时回滚。
  - [nit] main.ts:189 两个选项都叫「长短戗」（'长短戗 long' / '长短戗 short'），中文上区分不开。SPEC §6 本来就要把两者合并，可以接受，但要在第 3 阶段合并时收口。
- 结论：上一轮的 2 个 blocker 和 6 条 should 都已修复，没有新的 blocker，可以作为 v2 实现的起点。

### [2026-12-18T23:15:00-05:00] claude — DONE

- 分支 `v2-integration`（不合 main）：Phase 4 两个分支 + v2 文档（SPEC 合并版、kesi-reference、REGION-SCHEDULING、CONTRACT 2.0.0、AGENTS 单 agent 模式）。
- 处理第一轮 REVIEW：2 个 blocker、6 条 should 全部修复（8047d82），re-check 已确认。
- 处理 re-check 的 nit：齿长上限改为 8；HUD 文案改成「too narrow for one period」；`useImage` 改为 rebuild 成功后才提交画稿和名字，失败时回滚。「两个选项都叫长短戗」留到第 3 阶段合并子类型时处理。
- tsc、vitest（60 个测试）、vite build 都通过；浏览器里确认真实的戗和勾已生效（测试图 qiang 20758 格、勾 3651 格），面板里已经没有木梳戗。

### [2026-12-18T23:05:00-05:00] review-subagent — REVIEW (Phase 2)
- Scope：`v2-integration` 上 `git diff c4c1134 b52d9cd`（Phase 2：首屏变暗修复、画布、九宫格、去掉 HUD 的 cm）。只读代码、SPEC、CONTRACT 2.0.2、`src/contracts/index.ts` 和测试。运行：`npx tsc --noEmit` 通过；`npx vitest run` 7 文件 73 测试通过；`npm run build` 通过。另用 scratchpad 里的 vite-node 临时脚本（不在仓库里，`git status` 只有一个本次审查之前就有的 `.gitignore` 改动）测了下面引用的性能和边界数字。

1. **越界** — 问题。
   - 代码改动都落在 Phase 2 声明的范围里（render / ui / interact / main / weave 的新模块 / contracts），没有新依赖（package.json 无变化）。`craft-constants.ts` 里的 RISE_MAX / POCKET_* 是给第 4 阶段用的，现在没被引用，无害。
   - [should] `docs/kesi-reference.md:162–176` 新增了 §10「待问传承人」。AGENTS.md「工艺事实」规定改这份文件要用户同意，HANDOFF 里没有同意记录，也没有 Phase 2 的 DONE 条目（见第 6 项）。建议：在 DONE 里注明用户已同意，或者把 §10 移到别的文件。
2. **契约一致性** — 基本通过，有问题。
   - 通过：`computeRegions` 按首格扫描序编号，边界按 (a,b) 排序、一对色区一条（regions.ts:64–74）；vEdges = `row*(warps-1)+gap`、hEdges = 下方格子的下标，与 contracts/index.ts:41–44 一致；`applyBoundaryOutlines`（outline-boundary.ts:47–65）、`markSel`（main.ts:265–274）、`handlingAt`（assemble.ts:59–60）对这两种边的解码都对。`previewTechnique` 的签名与 CONTRACT §8 一致，`remapAssignments` 与 §8.1 一致。
   - [should] 搭梭阈值差 1：CONTRACT.md:106 写「只有长度 **≥** minLength 的缝才搭」，assemble.ts:84–86 把 minLength 当成 `maxSlitLength` 传进去，而 plan.ts:186 用的是 `len > maxSlitLength`。专家面板的文案（main.ts:676「> rows」）跟代码一致，跟契约不一致。失败场景：minLength 4，一条正好 4 行的缝，按契约要搭，实际留缝。建议：二选一改齐，并在 CHANGELOG 记一行。
   - [should] 图片起稿的 0 号槽不是地色：drawing.ts:108–111 直接用 `kmeansLab` 的调色板，它按 Lab L 从暗到亮排（quantize.ts:8），所以 0 号是最深的颜色。CONTRACT §2.6 / §3.1 和 contracts/index.ts:19 都说「0 号槽 = 地色」，draw-panel.ts:116 的提示也写「ground; the eraser paints this」。失败场景：导入一张照片后用橡皮（main.ts:514 画 0 号），擦出来的是最黑的那种线，不是底色。建议：图片起稿时把最常见的颜色（或边框上最多的颜色）换到 0 号槽，或者给 Drawing 加一个明确的 ground 下标。
   - [nit] CONTRACT.md:13 的空行把 2.0.1 / 2.0.2 两行和上面的表格断开了，Markdown 里这两行不会显示成表格行。SPEC.md:113 仍写预览「24×16」，CONTRACT 2.0.2 已改成 24×11。
3. **边界情况** — 有问题。用临时脚本检查了：
   - [blocker] 撤销以后 `draw.color` 可能超出调色板。main.ts:102–109 的 `restore()` 换回旧的 palette，但不像 `replaceDrawing`（main.ts:209）那样收紧 `draw.color`，draw-panel.ts:108 `setPalette` 也不收紧。失败场景（很常见）：从线架加一根线（main.ts:398–403，`draw.color = 12`）→ ⌘Z 撤销（palette 回到 12 色）→ 继续画：格子写入 12 号，但调色板只有 0–11。之后 `drawingImage` 读到 undefined、调色板纹理读到 0，画布上出现一种不在任何线上的黑色；`paletteCounts` 的 `counts[12]++` 被静默丢弃；勾的「较暗一侧」比较拿到 `undefined`。导入 32 色图片、选 20 号、撤销，也会这样。这破坏了 Drawing 的基本不变量（cells 都是合法的 palette 下标），也违反「颜色都来自色线」。建议：`restore()` 里 `draw.color = Math.min(draw.color, n - 1)` 并 `drawPanel.sync()`；`paintDisc` / `floodFill` 可以加一个下标断言；补一个测试。
   - [should] 按边界设的搭梭覆盖，碰到勾就只管一半。assemble.ts:57–69 按**原画稿**两侧的色区找边界；勾把轮廓线织进其中一个色区以后，轮廓线和这个色区内部之间多出一条真实的缝，但它两侧在原画稿里属于同一个色区，所以走 `defaultEdge`。实测：6×6 两色竖边，勾宽 1，全局「留缝」，这条边界单独设「搭梭」：原边界那条间隙变成 `110101`（搭了），轮廓内侧那条间隙是 `111111`，一处都没搭。逆光时用户会看到这条边界仍有一条通高的亮缝。建议：轮廓格记住它来自哪条边界，内侧那条缝归同一条边界；补测试。
   - [should] 勾的颜色和所在一侧组合起来会变成无效操作。outline-boundary.ts:37–42 默认画在较暗的一侧，颜色默认是全调色板最暗的那根线。失败场景：墨 | 月白 的边界，较暗的一侧就是墨区，轮廓用墨画在墨上，画面没有任何变化；但 `outlineCells` 照样计数（实测 4×2 网格：outlineCells 2，格子不变），卡片也显示已应用。九宫格预览用当前两色，也可能看不出区别。建议：轮廓颜色等于所在侧颜色时改画到另一侧（或者换次深色），或者至少不计数、给出提示。
   - [should] remap 合并时静默丢技法。assemble.ts:132–136 每个旧色区各自选重叠最多的新色区，两个旧色区可能映射到同一个新色区，`move()`（assemble.ts:147–154）后写的覆盖先写的，也不算进 `dropped`。实测：`1 0 1` 两列 1 号色区分别设了 结 和 掼，把中间的 0 涂成 1 以后只剩 掼，dropped = 0，toast 不会出现。边界也一样。建议：冲突时计入 dropped（或者保留先选中的那个），并补测试。
   - [should，性能] 逐格循环里线性查边界。assemble.ts:65 的 `handlingAt` 对**每个缝格**都执行 `reg.boundaries.find(...)`，即使 `a.edges` 是空的；assemble.ts:143 的 remap 对每条旧边界在新边界里 `find`，是 O(B²)。实测（vite-node，`buildFromDrawing` 空分配，slitMinRun 1）：平滑图片 240×93～480×186 只要 7–25 ms；有纹理的 480×300 图片（±12 噪声，16040 色区 / 24538 边界）build 431 ms + remap 264 ms；强噪声 480×300（49385 色区 / 105788 边界，87567 个缝格）build 5.5 s + remap 4.7 s。画布上每画一笔都会触发 commitDrawing，所以每一笔都卡这么久。建议：`a.edges.size === 0` 时直接用 `defaultEdge`；`computeRegions` 里顺手建一个 `Map<a*R+b, id>`（`regions.ts:79` 的 `boundaryBetween` 也该用它），remap 和 `pick()`（main.ts:245）一起用。
   - [nit] 一条竖直缝跨过两条边界时，搭梭的阈值按整段算。assemble.ts:80–91 对整张 `rawSlit` 跑 `applyJoins`，再按格子挑结果。实测：左边一整列 0 号，右边 4 行 1 号接 2 行 2 号，0|2 设「搭梭、minLength 3」：0|2 自己只有 2 行，仍在第 4 行被搭（join `000010`），因为整段缝长 6。建议：按边界把缝段切开后再算间隔和阈值。
   - 通过：1 行、1 列、单格、对角接触不算相邻（drawing.test.ts）；`floodFill` 对同色是空操作，`i - warps` 为负时被跳过（drawing.ts:96–98）；480×300 的 `a*R+b` 远小于 2^53；`warps = 2` 时 `gaps = 1` 的解码正确。
4. **禁止伪造** — 通过（另有两个 nit）。
   - 织面上只有勾和留缝 / 搭梭真正织进去了，都从改色后的网格重新推出分段和缝。掼、结和六种戗只记录，`pending` 在 HUD 显示「待织 … woven from phase 3」，toast 也这么说，织面上没有任何假的效果。九宫格里只有 勾 和 长短戗 跑真规则（preview.ts:37–61，长短戗用 `applyQiang` long 模式，测试断言确实出现了齿），其余 7 格 `placeholder: true`，卡片角标「示意」（technique-grid.ts:117–118），说明文字也写清楚了。选中 / 悬停的高亮是 UI 叠加（cloth.frag:481–499），注释里写明了不是织物。
   - [nit] 绘制过程中，`uploadDraftCells`（main.ts:179–186）把状态纹理的 R 通道换成原画稿，所以落笔期间已织入的勾会消失，松手后重建时再出现。吸管（main.ts:528）读的是原画稿的颜色，不是屏幕上显示的轮廓色。建议：落笔期间只覆盖笔刷碰到的格子，或者在提示里说明画布显示的是织后结果。
   - [nit] 文案：main.ts:364 长短戗的 toast 写「按色区织入」，长短戗是边界技法；technique-grid.ts:75 写「预览为平纹」，项目里的叫法是「平缂」（SPEC §3）。
5. **常量出处** — 基本通过，有 nit。
   - 通过：C10 已做到，HUD 里不再有「≈ cm」（hud.ts:21），`WARPS_PER_CM` 只留在 craft-constants 里，标了 TODO。`DRAW_PALETTE_SIZE`、`MAX_PALETTE_SIZE` 写明是设计选择。12 色和 96 色线架都写明了「设计选择 / 在 Lab 里均匀生成，不是出处」。
   - [nit] 工艺参数直接写在代码里：preview.ts:47 / 57 用带宽 10、齿长 2，而真正分配的默认值是 `QIANG_BAND_WIDTH_DEFAULT` 12 / `QIANG_TOOTH_LENGTH_DEFAULT` 3，所以预览和以后织出来的不是同一组参数；main.ts:353 掼 `stepWidth: 2`、main.ts:354 结 `bandWidth: 2` 也没有出处。建议：放进 craft-constants，标 TODO: verify，预览用同一组默认值。
   - [nit] SPEC §5.2 要求每格露出 1–2 个参数（勾：粗细 1–2 经）。现在勾宽只在专家面板里，而且一改就作用于所有边界（main.ts:678–682）。第 3 阶段做卡片参数时一起处理。笔粗「1–5 格」实际是半径 0–4，也就是 1–9 经宽（main.ts:515、draw-panel.ts:12），文案或实现二选一。
6. **测试与构建** — 通过（另有问题）。
   - tsc / 73 个测试 / build 都通过。新增的 drawing.test.ts 有手算小网格：色区编号、边界边、勾的宽度和所在侧、全局搭梭和单条覆盖、pending、预览是否为占位、remap 的重编号和丢弃。
   - [should] 首屏变暗修复没有留下证据。renderer.ts:71–79 在构造函数里给每个 sampler 固定纹理单元，render 前先全部绑定，这个分析是对的：旧代码第一帧的 pass 1 里 usampler `uState` 和 sampler2D `uFarA/uFarB` 都在 0 号单元，按 WebGL2 规则是 GL_INVALID_OPERATION，远景平均值就是黑的。但 SPEC §11.2 第 2 阶段的验收要求「首屏的 bug 能复现，修好后有证据」，仓库里没有测试，没有 `gl.getError()` 检查，HANDOFF 里也没有 DONE 条目和截图。建议：写 DONE 条目（复现步骤、修复前后截图或 getError 读数），可以加一个只在开发时运行的 `getError` 断言。
   - [should] 没有测试覆盖上面的几个 bug：撤销后调色板下标、勾加单条搭梭覆盖、remap 合并冲突、搭梭阈值 ≥ / >、图片起稿的 0 号槽。main.ts 的 `pick()`、`markSel` 和笔画插值都没有测试，建议把它们抽成纯函数再测。
   - [nit] 撤销快照（main.ts:89–95）每份都留着一整份 `Regions`（regionId 每格 4 字节加上边数组）。有纹理的画稿乘以 60 步，可能有上百 MB。`restore()`（main.ts:108）在网格尺寸变化时不重新适配相机，画面名称也不恢复。

**Blockers to fix before merge**
1. main.ts:102–109（还有 draw-panel.ts:108）— 撤销或重做以后要把 `draw.color` 收紧到调色板范围内，否则会把不存在的颜色下标写进画稿（第 3 项）。

**Strongly recommended in the same pass (should)**：勾加单条搭梭覆盖只管一半（assemble.ts:57–69）；勾画在最暗色区时是无效操作（outline-boundary.ts:37–42）；remap 合并时静默丢技法（assemble.ts:132–154）；逐格 `boundaries.find`，最坏 5.5 s（assemble.ts:65、143）；搭梭阈值 ≥ / > 与契约不一致；图片起稿 0 号槽不是地色；补 DONE 条目和首屏证据；kesi-reference 的改动要有用户同意记录；以上都补测试。

### [2026-12-18T23:40:00-05:00] claude — DONE (Phase 2, after REVIEW)
- 首屏变暗：根因是第一帧所有 sampler 默认都在 unit 0，uint 的 `uState` 和 float 的 `uFarA/uFarB` 撞在同一单元 → `GL_INVALID_OPERATION`，远场 pass 被丢掉，脏标记驱动的渲染之后不再重画。修法（`renderer.ts`）：构造时把每个 sampler 固定到自己的单元（`SAMPLER_UNITS`），每次画之前把所有单元绑好（pass 1 时 far 纹理解绑），纹理创建、上传和生成 mipmap 都在不被采样的 `SCRATCH_UNIT` 7 上做。证据（本地 localhost:5261 新开页面，脚本读像素）：修前 首帧均值 58 / 重画 153，`getError` 1282；修后 首帧 = 重画（织面 182 / 182，画稿模式 611），`getError` 0，控制台无新的 GL 警告。WebGL 不在 vitest 里，没有自动化测试，证据就是这组读数和截图。
- REVIEW (Phase 2) 处理：
  - Blocker 撤销后画笔颜色越界：`restore()` 夹紧 `draw.color`，尺寸变化时重新适配视图；快照不再保存 Regions（恢复时重算）。
  - Should 1 搭梭覆盖只管一半：`applyBoundaryOutlines` 返回 `owner`（勾线格属于哪条边界），色区内部由勾线造成的缝按 owner 找边界设置。测试覆盖。
  - Should 2 墨勾墨：默认侧的颜色若等于勾线色，勾线改到另一侧。测试覆盖。
  - Should 3 合并色区静默丢技法：重映射按旧 id 从小到大，目标已占用则丢弃并计数（toast 会报）。测试覆盖。
  - Should 4 性能：`boundaryOf` 用按 Regions 缓存的 pair→id 表；无单条覆盖时跳过查找。480×300 全随机噪声（258k 条边界、200 个覆盖）：build 79 ms、remap 99 ms（审查测得 5.5 s + 4.7 s）。
  - Should 5 搭梭阈值差一：按契约 `length ≥ minLength`，传给 `applyJoins` 的是 `minLength − 1`；专家面板文案改「≥」。测试覆盖。
  - Should 6 导入图片 0 号是最暗色：用量最多的色换到 0 号作底色。测试覆盖。
  - Should 7 证据：见上条。
  - Should 8 `kesi-reference.md` §10：来源是 Ali 的决定消息（「三个容差常量写进 craft-constants 并 TODO: verify，同时写进 kesi-reference 的『待问传承人』清单」，结、掼宽、合花、同色优先等列为待核实）。若 Ali 认为其中某些条目超出授权，按她的意见删。
  - Should 9 测试：新增 `src/interact/pick.ts`（从 main 抽出的 `pickAt` / `markSelection`）和 `strokeCells`，加 `pick.test.ts` 与 6 个回归测试，共 82 个测试通过。
  - Nit 已改：长短戗 toast 改为「这条边界」；「平纹」→「平缂」；预览用与指派相同的 戗带 / 齿长 默认值；掼 `stepWidth`、结 `bandWidth` 移入 craft-constants 并标 TODO: verify；勾宽改为九宫格里按边界设置（专家面板只留新勾默认宽）；笔径文案写明「1 = 一格，n = 半径 n−1」；CHANGELOG 表格空行、SPEC 的 24×16 已修。
  - Nit 未改（记入第 3 阶段）：跨两条边界的缝按整段长度判阈值；画笔拖动中暂时看不到已织入的勾线；吸管取画稿色而非勾线色。

### [2026-12-19T12:23:20-05:00] review-subagent — REVIEW (Phase 3)
- Scope：`v2-integration` 上 `git diff 3de159a db70d9f`（Phase 3：掼、长短 / 木梳 / 凤尾戗、短缝修正、cellState、契约 2.1.0）。只读代码、AGENTS.md、SPEC、kesi-reference、CONTRACT 2.1.0、`src/contracts/index.ts` 和测试。运行：`npx tsc --noEmit` 通过；`npx vitest run` 9 文件 94 测试通过；`npm run build` 通过。另在仓库里放了一个临时 vitest 文件测下面的数字，跑完已删除（`git status` 干净）。

1. **越界** — 通过。
   - 改动都在 Phase 3 范围（weave / render / ui / main / contracts / docs），没有新依赖。kesi-reference 没有改动。
   - [nit] Phase 3 没有 DONE 条目（Phase 2 的 review 也提过这一点）。Phase 2 DONE 写了「记入第 3 阶段」的三条 nit：跨两条边界的缝按整段长度判阈值、画笔拖动时看不到勾线、吸管取画稿色。这次 diff 都没处理，也没有说明。
2. **契约一致性** — 有问题。
   - 通过：`cellState` 的取值（state.ts:72–74）、`packStateTexture` 的 A 通道（build.ts:133）都与 CONTRACT §5.1–5.2 一致；`techKind` 用 TechLayer R 码 0/1/2/4（assemble.ts:23–26）；`counts.picks = segments × 2`，`slits` 按 ≥ slitMinRun 过滤，`slitCells` 不过滤，与 SPEC §6.6、CONTRACT §4.5 一致；缝标记一律按物理缝算（assemble.ts:119 `detectSlits(...,1)`），`slitMinRun` 只用于计数，与 §4.2 和 CHANGELOG ② 一致；管线顺序 掼 → 戗 → 勾 与 SPEC §6.2 一致。
   - [should] CONTRACT §8 / §8.1 没跟着改，内容已过时。CONTRACT.md:295 仍写「目前跑真规则的：勾、长短戗（`applyQiang` long 模式）」；CONTRACT.md:302 写「只记录、第 3 阶段织入：掼、结、六种戗」；CONTRACT.md:301 写「勾线不改变缝属于哪条边界」，但现在按 owner 归属（assemble.ts:131）。建议：照 preview.ts / assemble.ts 的现状改写，并在 2.1.0 那行补一句。
   - [should] 长短戗的规则与 kesi-reference 不一致。kesi-reference.md:115 的模型是「齿长分布由混合比决定」，现在的实现是固定的 4 行循环（qiang-boundary.ts:124–128），带宽只决定长齿长度，没有混合比。CONTRACT §9 写了新规则，但没有说它取代了参考文档里的模型，也没有用户同意的记录（AGENTS.md「工艺事实」）。建议：在 DONE 或 CHANGELOG 里写明这是 Ali 同意的简化，或者请 Ali 决定是否更新 kesi-reference §6。
   - [should] 木梳戗的齿长会被带宽截短，界面文案却说「带宽不用」。qiang-boundary.ts:132 用 `L.short = min(round(band/2), tooth)`（:40），CONTRACT §9 写「齿长 = tooth」，technique-grid.ts:71 写「齿长相等；带宽不用」。实测：带宽 2、齿长 8 → 每齿只有 1 格（`00000000000111111111`）。用户拖动齿长滑块，木梳戗毫无变化。建议：木梳戗直接用 `round(tooth)`；或者改契约和文案。长短戗在 tooth > band/2 时也会这样截短，§9 写了「≤ 长齿」，但滑块上看不出来。
   - [nit] README.md:112「`woven = 0`」、README.md:166「tight boundary 0.22」、cloth.frag:3 / :22「A woven」都还是旧说法。CONTRACT §5.2 规定 G 的 bit 0–1 写 0，但 assemble.ts:113 仍把 `Technique.Outline` 写进这两位（Phase 2 就有，不是这次引入的）。
3. **边界情况** — 有问题。
   - [blocker] 同一行里目标色区两边都有齿时，齿会把目标色区整段吃掉，违反 CONTRACT §9「这一行目标色区至少留 1 格」，也违反 qiang-boundary.ts 文件头的注释。qiang-boundary.ts:101–105 只按**单条**边的游程限制齿长，同一行里另一条边（同一条边界，或者另一条有戗的边界）从对面伸进来的齿不算在内。实测：被地色 0 包住的 1 号色区（U 形，每行 `0111110`），长短戗用默认带宽 12、齿长 3：k=0、k=2 两行变成 `0000000`，1 号色区在这些行里整段消失，`fallback` 却不计数（只计了反方向的 4 次）。任何被同一种颜色包围的色区都有这种情况：它的上下尖端、宽度 ≤ 2×长齿（默认 12 经）的行，以及细茎、细线（3 经宽的茎每隔一行就被抹掉，看起来变成虚线），这些都是在改用户画的形状。两条戗边界夹着一个细色区，相位对上时也一样。建议：先按行收集所有将要伸进同一段目标游程的齿，再按游程长度一起分配（例如两侧合计 ≤ run − 1，不够就按比例缩短，或者取消短的那侧并计 fallback）；补 U 形和细茎的手算测试。
   - [should] 纯水平的边界加戗是静默的空操作。qiang-boundary.ts:83 只从 `vEdges` 出齿。实测：上下两条色带之间的边界设长短戗，`qiangCells 0`、`qiangFallback 0`、`pending` 为空，卡片显示已应用，也没有 toast。这算「没织却装作织了」。上下色带之间正是常见的过渡场景。建议：边界只有 hEdges（或者齿数为 0）时给出提示，并且在计数里反映出来（例如 fallback 或单独计一项）；CONTRACT §9 已写明「纯水平段没有齿」，界面也要说出来。
   - [nit] 掼的最外一级可能在水平边界上被跳过。guan.ts:92 / :99：紧挨水平边界那一行的 d = 0.5·cellAspect ≈ 0.81；stepWidth < 0.81 时 `floor(d/w) ≥ 1`。实测 stepWidth 0.5 → 第 0 级颜色根本不出现（`4444` 紧贴边界）。默认 2 没有问题，界面也不能改 stepWidth（专家面板里没有 stepWidth / bias，C2 要求放在专家模式，这一条可以记入以后的阶段）。
   - [nit] `guan.from` 是边界 id 列表时，remapAssignments（assemble.ts:214–259）不会重映射它，画稿改动以后掼会从错的边界量距离，或者整块变成最内一级。界面目前只给 `'all'`，所以还不会触发。
   - [nit] 凤尾戗的 hash 用了边界 id（qiang-boundary.ts:139–140），而边界 id 在画稿任何地方改动后都会重新编号，所以画别处一笔，这条边界上的笔触也会整体重排。建议用边界上第一条边的格子下标之类稳定的键。
   - [nit] 进度滑块：uploadDraftCells（main.ts:191–198）不带进度，绘制时会退回成品；重建后 `progressOut` 的文字不会更新（main.ts:159）。technique-grid 的 `armed` 级在换选区以后不会复位。
   - 性能（480×300 示范云，12 色区 / 13 边界，所有大色区都设 5 级掼，每条边界轮流设三种戗、一半加勾、一条搭梭覆盖）：`buildFromDrawing` 稳定在 61–62 ms（首次 96 ms），不加技法 21 ms；整幅一个色区做 5 级掼 60 ms。可以接受。掼对每个色区都扫一遍整幅（guan.ts:45–52、assemble.ts:83），复杂度是 O(格数 × 掼色区数)，色区多时要留意。
   - 通过：MinHeap 的 push / pop（含只剩一个元素时）正确；Dijkstra 用的是懒删除，`v > d[i]` 时跳过；种子取水平半步 0.5 和竖直半步 0.5·aspect 中较小的；`from` 过滤只认跨选定边界的那个邻区（一对色区一条边界，所以没问题）；没有选定边界的色区取最内一级。戗齿的方向判断（`srcLeft`、`from`、`dir`）、游程计数、`n = min(len, run−1)` 在单条边上都对；`base` 是戗之前的网格，所以齿不会连锁。hash01 是确定性的。
4. **禁止伪造** — 有问题。
   - 通过：掼、戗、勾都只改格子颜色，分段和缝从改完色的网格重新推出；齿尖缝、掼级交界缝都真实地出现在 slit 里；渲染器删掉了「闭合边界」分支，现在只有搭梭会闭合（cloth.frag:424、:436）；没实现的四种（结、包心戗、虚实戗、合花戗）进 `pending`，toast 写的是「在投稿保底线之后实现」，预览是占位并标「示意」。LAID 的 `LAID_FILL 0.55` 注明是视觉选择。
   - [should] 远景和平面模式不看 cellState，进度预览在适配视图下等于没有。cloth.frag:478–486 的 `farCloth` 对每格都按织好的纬线着色（`thread * FA + FB`），不读 `st.a`；`uMode == 0` 也一样（:483）。480 经适配到屏幕时每经约 2–3 px，`t = smoothstep(1.5, 5, …)` 很小，画面约 90% 来自远景。失败场景：拖动「织造进度」滑块到一半，上半幅仍显示成彩色的成品布，只有放大后才看得到经线。这是不从织造状态推出的画面。建议：`farCloth` 里 `st.a == 0` 时取经线 / 背景色，LAID 时降低覆盖率。第 4 阶段的分区动画也要靠这一点。
   - [nit] SPEC §6.8 要求「对照模式」里戗区标注 dithering。应用里没有对照模式，文案只是织造面板上的一段静态说明（main.ts 的 `.slit-note`），没有标在戗区上。验收时请 Ali 确认这样算不算「对照文案同步」。
5. **常量出处** — 基本通过。
   - 通过：`SLIT_MIN_RUN_DEFAULT` 改为 1，写了出处（V7、47%）；`MUSHU_PITCH_DEFAULT`、`FENGWEI_*` 都标了 TODO: verify；`GUAN_LEVELS_DEFAULT` 写明是设计选择。
   - [nit] §9 的换算系数（长齿 = band/2，凤尾 [2·tooth, 2.5·band]）直接写在 qiang-boundary.ts:38–42，没有放进 craft-constants.ts（AGENTS.md 第 5 条）。technique-grid.ts:71 把「每 2 行」写死在文案里，没有引用 `MUSHU_PITCH_DEFAULT`。
6. **测试与构建** — 通过（另有问题）。
   - 手算核对过：掼的距离（`.5 … 5.5`，竖直方向 aspect 2 → `1 3 5`）、分级 `0778899`、`from:[1]` → `0872`、灰阶默认色（L* 25.3 / 50.4 / 75.2 → `[1,3,4]`、`[1,2,3,4]`）、长短戗 4 行的格子和 `cells 10`、木梳戗、1 格目标 fallback、台阶缝 3 格 3 条、搭梭覆盖落在齿尖 gap 7、优先级 `00000044`，期望值都是对的，不只是照抄代码输出。
   - [should] 凤尾戗没有手算的期望值（phase3.test.ts 只断言「两次一样」和中行 / 边行长度的比例），P→Q / Q→P 交替和 density 跳过都没测；「戗把长缝拆成短缝」只用了不等式；没有同一行多条边、细色区的测试（这正是上面那个 blocker 漏掉的原因）。SPEC §6.2 要求每种技法都有手算的小网格。建议：固定 seed，写出凤尾戗一个笔触的完整格子；补 U 形 / 细茎 / 两条戗边界夹细色区的测试。
   - [nit] v1 的 `buildWeave`（build.ts:102）仍然用 `slitMinRun` 过滤缝**标记**，与 CONTRACT 2.1.0 ② 不一致。目前只有测试在用它。

**Blockers to fix before merge**
1. qiang-boundary.ts:91–117 — 同一行里多条边的齿会把目标色区整段覆盖，违反 CONTRACT §9「至少留 1 格」，被包围的色区和细茎在交替行里被抹掉（第 3 项）。

**Strongly recommended in the same pass (should)**：CONTRACT §8 / §8.1 过时；长短戗模型与 kesi-reference 不一致，要有用户同意的记录；木梳戗齿长被带宽截短，与契约和文案不符；纯水平边界加戗是静默空操作；远景 / 平面模式不看 cellState，进度预览在适配视图下看不出来；凤尾戗和多边 / 细色区的手算测试。

## DONE (Phase 3, after REVIEW) — Claude, 2026-12-19

Blocker
- 戗 erased narrow regions: teeth are now requested by every 戗 boundary first (`qiangToothRequests`), then placed together (`placeTeeth`). Teeth entering one run of a region in one row (from either end, same or different boundary) share it and leave ≥ 1 cell; over-asks split in proportion to the requested lengths. Tests: U shape (`0111110` rows → `0001000`, fallback 4), thin region between two 戗 boundaries (`0011122` → `0001222`).

Should
1. CONTRACT §8 / §8.1 rewritten (real-rule previews, pipeline order, owner-based slits, techKind / counts, pending list).
2. 长短戗 vs kesi-reference "齿长分布由混合比决定": the 4-row cycle is documented as a 4-level threshold of a linear mix (P share 1 → ¾ → ½ → ¼ → 0 across the band), and a test pins that ramp. **Ali to confirm** this reading is acceptable; otherwise the cycle becomes an explicit mixing-ratio dither in Phase 4.
3. 木梳戗 tooth = `tooth`, no band cap (test: band 2, tooth 8 → 8 cells).
4. Horizontal-only boundary: the grid disables 戗 cards with a tooltip; `counts.qiangNoTeeth` lists such boundaries and the HUD shows it (test).
5. Far field and flat mode read cell state: unwoven = bare warp (average of warp + open gap), laid = mix by LAID_FILL. Checked at the fitted view: rows above the fell show as warp (shot 4-progress-fitted.jpg). getError 0.
6. Tests added for 凤尾戗 (density 0 → nothing; rootRows 1 alternates P→Q / Q→P, lengths in [min, max]), multi-edge rows, thin regions. 100 tests pass.

Nits fixed: 掼 step clamped to ≥ 0.5·cellAspect and exposed in expert (C2); 凤尾戗 hash keyed by the two colours, not boundary id; armed 掼 level resets on selection change; progress label refreshed after rebuild; README / shader / build.ts wording; §9 factors moved to craft-constants.ts; mushu help reads MUSHU_PITCH_DEFAULT.
Nits left: `uploadDraftCells` ignores progress (draw stage only; progress lives in weave); `guan.from` remap (UI only uses 'all', documented in §8.1); compare mode does not exist yet — the dithering copy is a weave-panel note; a label on 戗 areas comes with the compare mode (Phase 5 outputs). Phase 2's deferred nits (cross-boundary slit threshold → solved by owner; outline hidden while painting; eyedropper reads drawing colour) remain as they were — the last two are intended draw-stage behaviour.

### [2026-12-19T20:15:00-05:00] review-subagent — REVIEW (Phase 4)
- Scope：`v2-integration` 上 `git diff 364606c 4d02624`（Phase 4：3D 织面、P0-01、分区推进、契约 2.2.0）。只读代码、AGENTS.md、SPEC（§5.3、§6.7、§8、§11.2）、REGION-SCHEDULING 全文、CONTRACT 2.2.0、VIDEO-ANALYSIS P0-01、`src/contracts/index.ts` 和测试。运行：`npx tsc --noEmit` 通过；`npx vitest run` 11 文件 118 测试通过；`npm run build` 通过。另在仓库里放了一个临时 vitest 文件测下面的数字，跑完已删除（`git status` 干净）。没有启动浏览器，所以 60 fps 和画面都没有亲眼核对。

1. **越界** — 通过。
   - 改动都在声明的模块里（weave/schedule、runs，render，interact，ui，main，docs，contracts），没有新依赖。
   - [nit] Phase 4 没有 DONE 条目（AGENTS.md 要求写明分支、文件、测试、哪些没做）。Phase 2、3 的 review 都提过这一点。
   - [nit] `src/render/shaders/fullscreen.vert` 已经没有地方引用，是死文件。
2. **契约一致性** — 基本通过。
   - 通过：`Schedule` 字段与 `src/contracts/index.ts` 一致；版本号两处都是 2.2.0；梭子段配对（runs.ts:53–70）按 §4.3「重叠宽度降序 → 上段靠左 → 下段靠左」贪心一对一；`groupSegs` 用全局段 id；`deps` 只指向 r−1 行且有重叠；§5.3 的 R32UI 没建，CHANGELOG ④ 写了理由；cellState 由 order 和 k 推出（main.ts:545–580），finished 时还原 `s.cellState`。
   - 手工核对：schedule.test.ts:43–104 的四个例子和 REGION-SCHEDULING §6 的表逐格一致（包括例 1 逐行、例 3 有 / 无窄沟两张表、例 4）。「同色优先会改变例 1」的说法是真的：左 W 到 3 行后，S1 挡住续织，同色的右 W 第 0 行 ready 且满足软规则，所以先织右 W（test:111–118）。REGION-SCHEDULING 顶部的说明属实；默认值是否开同色优先，待 Ali 确认。
   - [should] 事件超过 8 条时的合并不符合 §7，而且会丢掉 run-start。schedule.ts:447–450 把不同种类的溢出事件折成一条，`kind` 取第一种，`data.kinds` 列出其余种类。§7 写的是「超出的同类事件合并成一条」。实测：480×300 示范云，所有边界设长短戗时有 31 个梭子段，但 `run-start` 只有 29 条（`run-end` 31 条）。H4 把整行绑成一步，一步里的段很多，于是溢出。Phase 5 / 6 的线头和标注如果读事件，会少两只梭。schedule.test.ts:174 的标题写了「every run starts and ends once」，但并没有检查。建议：run-start / run-end 不参与合并（或者按种类各合并一条，允许超过 8 条，并在 §7 写明），再补上这条断言。
   - [nit] CONTRACT.md:14 的 2.2.0 行排在 2.1.0 行（:15）前面，表格不是按时间排的。
   - [nit] CONTRACT §6 写「`mode: 'rows'` 时 order 和 v1 的逐行顺序完全一致」。实际上 order 的值是步号，不是行号：先后顺序一样，数值不一样。测试（schedule.test.ts:169–172）只查了单调。建议在 §6 写明「顺序一致，值是步号」。
   - [nit] `wait-below` 事件的 row / warp 是**替代**那一步的位置（schedule.ts:306–308），不是被挡住那一段的位置。§7 说的是「上方这一段要等」。标注层如果把文字画在 row / warp 上，会画在别的色区上。
3. **边界情况** — 有问题。
   - 怎么查的：读代码，加临时脚本（480×300 示范云：无技法 / 全边界长短戗；480×300、12 色随机噪声；480×300、1 经宽竖条；40×40 随机 1–2 经宽色柱，逐步检查窄沟深度）。
   - 通过：H1 靠 `need` 计数（schedule.ts:186–241），r−1 行的组铺满整行，每组只织一次，所以 `need` 恰好减到 0，每组只入堆一次；`firstWhere` 用懒删除（`done` 跳过），续织分支选中的组留在堆里也不会被织第二次。1 行（`r+1 >= R` 提前返回，不读 `rowGroupStart[r+2]`）和 1 列（gaps = 0，不会出现 k > 0 的段）都安全。「不会卡死」的论证在 riseMax ≥ 1、pocketMaxD ≥ 1 时成立（专家面板的下限正好是 1），所有实测里兜底一次都没触发。
   - [should] 复杂画面上分区调度很慢，而且在主线程上。随机噪声 480×300（132 250 步）：regions 模式 1395 ms，riseMax 1 时 1126 ms，rows 模式 148 ms。原因是 `firstWhere` 把不满足条件的 ready 组全部弹出再压回（schedule.ts:245–259）；同色优先找不到同色组时，要扫两遍整个 ready 集合。图片起稿的 12 色照片会接近这种情况。进入织造阶段、每次 rebuild、每次改专家参数，界面都会卡一下。性能测试（schedule.test.ts:209–219）用的是「所有边界都加戗」的示范云，H4 把它压成 758 步，测不到压力，门槛 1500 ms 也太松。建议：按颜色分桶的 ready 堆（同色优先直接查本色的桶），或者把软规则不通过的组挂到邻接经线上，织口变化时再放回去；性能测试改用噪声图，门槛定在几百毫秒。
   - [should] 离开织造阶段以后，每次改画稿都会重算调度。`weaving.k` 在 setStage 离开 weave 时不清空（main.ts:650–660）。之后画布或技法阶段每次 commitDrawing → rebuild → uploadWithProgress → applyProgress，main.ts:548 在 `weaving.k !== null` 时调用 `ensureSchedule()`，绕过了 main.ts:180 的 `stage === 'weave'` 判断。失败场景：在织造阶段暂停到一半，回到画布，每一笔都跑一次 buildSchedule（噪声级画面每笔 1.4 s）。建议：applyProgress 只在 weave 阶段用 schedule，或者离开 weave 时把 `weaving.k` 设为 null。
   - [should] 在别的阶段改调度参数，回到织造阶段时纹理是旧的。reSched（main.ts:871）不在 weave 阶段时只清掉 schedule；setStage 进入 weave（main.ts:662）调用了 ensureSchedule 和 updateWeaveUi，但没有 `applyProgress(true)`，`shownK` 还是旧值。失败场景：暂停在 k = 500，切到画布，打开专家面板改 riseMax 或同色优先，再回织造：A 通道仍是旧顺序在 500 步时的状态，标注和进度条却来自新顺序。继续播放后，增量更新（main.ts:566–573）只重写 [500, k] 这些步，新顺序里早于 500、旧顺序里晚于 500 的格子会一直显示为未织，画面上出现悬空的已织块（看起来违反 H1）。建议：进入 weave 时 `applyProgress(true)`，或者 reSched 时把 `shownK = -2`。
   - [should] H4 的耦合会传递，只要大范围用了戗，分区推进就退化成逐行。schedule.ts:159–164 只要缝两侧有一格是戗格就耦合；A|B 一条戗带、B|C 另一条戗带，同一行的 A、B、C 就成了一步。实测示范云 888 段：无技法时 888 步，所有边界加长短戗以后只剩 304 步（300 行），其中 298 步是「续织」，也就是整幅一行一行往上。这是 CHANGELOG ② 定义的直接结果，不是 bug，但它让 SPEC §5.3「观众能看到某个色区先长高」在戗多的画面上看不到。另外，戗格碰到勾线格、或者碰到另一条边界，也会耦合，这超出了「同一条戗带」。建议：把这个实测写进 REGION-SCHEDULING §8.3，请 Ali 决定是否改成只耦合同一条边界的齿（用 owner）。
   - [nit] S2 只认平底的沟。pocketOk（schedule.ts:202–215）从边上往外走，遇到更低的经线就判「还在下降，不是沟底」，直接放行。所以宽 2、两根经线高度不同的窄沟（例如高度 6 | 0 1 | 正在织的组）不受 POCKET_MAX_D 约束，只受 S1（6 行）约束。这是读代码发现的；40×40 随机色柱的实测里，最深的窄沟是 4，没有触发。另外，已经超深的沟旁边，任何上升都被 S2 拒绝，哪怕这次上升不会让沟变深。
   - [nit] deps 的构建（schedule.ts:353–358）每一段都从下一行第 0 段开始扫，复杂度是 O(段数²/行)。噪声图上这一部分在 148 ms 以内，可以用双指针。
   - 通过（3D 拾取）：orbitPick 用的反柱面和 cloth.vert 的 surf 一致；正反两面都能拾取，从眼睛往外取第一个交点；orbit.test.ts 从 4 个角度、含背面验证了往返。[nit] 弯曲 = 1 时，掠射角下光线会先经过 |x| > R 的区间（f 返回 null），那一段里的变号会被跳过（orbit.ts:118–122），布边可能拾不到。
4. **禁止伪造** — 基本通过，P0-01 还缺验收证据。
   - 通过：P0-01 的奇偶与文件头一致。wn = floor(cellF.x) 是经线下标，`under` 在 (w + p + flip) 为偶数时成立（cloth.frag:318–319），也就是 (w + p) 为奇数时纬线在上，和 :4–5 的注释一致；`und` 的相位（:233）在同一处取高位，几何和遮挡一致。背面 flip = 1，上下对调。warpOver 分支真的把经线画在纬线前面（:329–338），不只是改高度；已引纬的格子整段露出经线，压实以后只露一个透镜形，远景单元（pass 1 也调用 silk()）同样包含这个效果，所以远近一致。cellState 来自 schedule.order，不是屏幕效果。
   - 通过：局部坐标系。T = ∂p/∂warp，B = ∂p/∂y，N = T × B；背面用 `gl_FrontFacing` 翻转 N，左手系正好等价于旧的「背面镜像」；索引顺序在 +z 看是逆时针，和默认 frontFace 一致。远景的 uFarL / uFarV 按 `back.z` 的符号翻 z，和像素着色器里背面的 (V·T, V·B, V·Ns) 一致。旧 uniform（uScale、uCenter、uFlipTheta、flipTheta）在 src 里已经没有引用。2D 阶段的正交矩阵 clip = 2·scale/vw·(x − cx)，与 camera.ts:38 的 screenToCloth 互逆，所以画布和技法阶段的拾取不变。深度测试：WebGL2 默认有深度缓冲，远景 pass 前关闭，主 pass 开启。
   - [should] P0-01 的验收证据还没有。VIDEO-ANALYSIS P0-01 的验收是「在诊断片中可直接追踪同一根经线交替越过 / 潜入纬线」，建议做低密度彩色经线的 2×2 / 4×4 诊断片。仓库里没有诊断片（经线只有一种颜色 `uWarpColor`），也没有截图记录。压实以后只露 0.18 × 半个 pick 高、0.55 × WARP_R 宽的透镜，适配视图下全靠远景平均。建议：给 Ali 一张近景截图（已引纬和已压实各一张，正反面各一张），或者在专家面板加一个「经线染色」的诊断开关。
   - [nit] 远景单元只用布面中心的 L、V（renderer.ts:224–228）。弯曲 0.22 时，布边法线偏约 20°，近景按像素算、远景按中心算，过渡带的明暗可能对不上。这是近似，不是伪造，但写进 SPEC §8.1 比较好。
   - [nit] 光源跟着相机走（renderer.ts:213–220），环绕时光不动。SPEC §8.2「也可以在 3D 里拖动光源」还没做（不在 Phase 4 验收里）。手动转到正面以后，「翻面」按钮仍是按下状态（main.ts:637–639）。
5. **常量出处** — 通过。
   - 三个容差常数在 craft-constants.ts:102–106，标了 TODO: verify；`UNDER_SHOW_BEATEN` 标了 TODO: verify。
   - [nit] P0-01 里另外几个视觉系数（透镜宽 0.55、ao 0.55 / 0.85 / 0.35、cloth.frag:327–335）、波纹幅度 0.01·W（cloth.vert:35）没有注明是视觉选择。界面上只显示步数、行号、百分比，没有未核实的工艺数字。
   - [nit] 标注文字（schedule-hud.ts:46）写「换到最低处的 X」，但同色优先选中的时候，X 是同色里最低的，不是全局最低。后面虽然跟了「同色优先」的英文后缀，中文主句仍然说错了。等下方的标注（:54）用的是原画稿色区的颜色，不是技法改色以后的颜色。
6. **测试与构建** — 通过（另有问题）。
   - 通过：三项命令都通过；§6 的四个例子是手算的期望值（来自设计文档），不是照抄代码输出；H1、单步单行、H3 / H4 同步、每格只属于一步、确定性、deps 都在真实画稿上测了。
   - [should] 测试缺口：S2 只有例 3 一个小图，真实画稿上没有检查 S2；事件测试的标题声称每个梭子段 start / end 各一次，但没断言（正是上面丢 run-start 的地方）；性能测试测不到压力（见 3）；main.ts 的增量重打包（shownK）、模式切换、rebuild 都没有测试，上面两个 should 正好出在这里。可以把 applyProgress 的重打包抽成纯函数，测「从 a 跳到 b」和「从头算到 b」结果一致。
   - 未核实：README.md:230 的帧时间（M3 Pro，4K 缓冲，适配视图 9.5 ms）。本次没有启动浏览器，1080p 60 fps 这一条验收要靠 Ali 实机看过。

**Blockers to fix before merge**：无。

**Strongly recommended in the same pass (should)**：
1. schedule.ts:447–450 — 事件合并跨种类，丢 run-start，不符合 §7「同类合并」。
2. schedule.ts:245–259 — 噪声级画面上分区调度要 1.4 s，在主线程；性能测试测不到。
3. main.ts:548 / 650–660 — 离开织造阶段以后，每次改画稿都重算调度。
4. main.ts:662 / 871 — 在别处改调度参数，回到织造阶段时纹理是旧的，增量更新会留下悬空的已织块。
5. schedule.ts:159–164 — H4 耦合会传递，大范围用戗时分区推进退化成逐行；请 Ali 决定。
6. P0-01 缺诊断片或近景截图作为验收证据。
7. 测试缺口：S2、run-start / run-end 计数、重打包逻辑。

## DONE (Phase 4, after REVIEW) — Claude, 2026-12-19

Should
1. Event overflow is merged per kind (`capEvents`): the first n events stay, one merged entry per overflowing kind with `data.count`. `countEvents` sums them; the test now asserts run-start and run-end counts equal `runs.count`.
2. Scheduler speed: the heap with pop-and-re-push is replaced by per-row ready lists scanned in place. 480×300 12-colour noise (132 250 steps): ~340 ms regions, ~150 ms rows (was ~1.4 s). Test added with that grid (limit 800 ms); the demo test limit is now 100 ms.
3. Outside the weave stage no schedule is built (applyProgress shows the finished cloth there).
4. Entering the weave stage rewrites every cell state from the current schedule (`applyProgress(true)`), so changed tolerances never leave a stale texture.
5. H4 coupling turning region order into row order with 戗 everywhere: kept as the contract defines it. **Ali to decide** whether coupling should be limited to one boundary's teeth (REGION-SCHEDULING §8.3 already lists H4 as unverified).
6. P0-01 evidence: expert → 丝线 → 经线色 sets a contrasting warp. Shot `2-p0-01-crossings-diagnostic.jpg` (indigo warp, laid round trip + beaten rows): on laid picks the warp passes in front at alternate warps and the pattern shifts by one warp from pick to pick; beaten picks show the short lens.
7. Tests added: S2 on a real drawing, run-start/run-end counts, incremental cell-state writes equal a full rewrite (`writeStepStates`, used by main).

Nits fixed: CHANGELOG order; `fullscreen.vert` removed; CONTRACT §6 notes that `order` holds step numbers (also in rows mode) and where wait-below points (the blocked segment; `data.wovenRow/wovenWarp` the step woven instead); caption says "同色的" when same-colour picked the step; 翻面 follows the side actually facing after orbiting; P0-01 constants marked as visual choices.
Also: bare warp above the fell no longer shows moiré (unwoven cells keep the filtered average until ~10 px per warp).
Frame time, measured in the in-app browser with `readPixels` after each render (GPU work included), Apple M3 Pro, 3840×2160 drawing buffer: fitted 9.5 ms, zoom ×5 3.3 ms, ×25 3.1 ms, grazing 3.6 ms, backlit 3.6 ms. The rAF rate in the emulated 1920×1080 viewport was not usable (the pane throttles); 60 fps on Ali's display still to be seen.
Nits left: S2 only sees flat-bottomed pockets; `deps` is quadratic in segments per row (fine at these sizes); picking can miss the edge at bend 1 and grazing angles; far-field shading uses the cloth-centre light/view; light follows the camera (intended: 翻面 keeps the cloth lit from the viewer's side); no POM (SPEC note).

## REVIEW (Phase 5) — reviewer subagent, 2026-12-20

Scope: uncommitted working tree vs HEAD on v2-integration (tails.ts/test, tails.vert/frag, renderer.ts, cloth.frag, main.ts, hud.ts, craft-constants.ts, CONTRACT 2.3.0, contracts/index.ts, SPEC, README). Read only code, spec and tests. One throwaway probe test was run and deleted (no source changed).

Checklist
1. 越界: mostly pass. [nit] main.ts:198 adds `commitDrawing` to `window.kesi` (unrelated debug hook) — drop it or mention it in DONE.
2. 契约一致性: pass with nits. `Tail` in contracts/index.ts matches CONTRACT §4.4; anchor = Segment.start for both ends (TODO: verify kept); seed = hash(seed, runId, end) as written. [nit] CONTRACT.md:15 the 2.3.0 row sits above 2.2.0 (the table is otherwise oldest first) — move it below. [nit] CONTRACT.md:15 ② says "`WeaveStats.tails` shown in the HUD", but no `WeaveStats` is built anywhere; the HUD reads `tailInfo()` in main.ts — reword or fill `WeaveStats`.
3. 边界情况 (probe test + reading): blank 40×20 and 10×1 drawings give 1 run and 2 tails, both at warp 0; cloud 96×60 gives 46 tails, 3 at warp 0. cap 0 → no ribbons, `uTailsDrawn=0`, everything goes to the fuzz (correct); cap > count → all drawn (correct). Rebuild, cap change, mode change and reSched keep the instance and step buffers in sync (`tailData` is reset before `ensureSchedule`; `uploadTailSteps` runs from `ensureSchedule`; going back to weave re-uploads). Problems:
   - [should] tails.ts:67 + tails.vert:59–69 — every tail points left, so tails anchored at warp 0 (every run on the left edge; with a blank drawing, all of them) hang off the cloth into the air. No cloth is there to hide them, so they show from the FRONT too. The fuzz drops that area (blank drawing: fuzz area / thread area = 0.000; cloud 0.936). Row-0 tails also sag below the bottom edge. Fix: when `warp < len`, mirror the angle into the cloth, or clamp the curve to the cloth rectangle.
   - [should] cloth.frag:390 — the fuzz checks the cell it lies BEHIND, not the tail's run. Far away (all-tails fuzz) and for tails past the cap, a tail shows up when the cells under it are woven, before its own run exists. That contradicts README/SPEC "tails appear with their run". Fix: splat per-cell min/max step into the fuzz, or note this as a known limit.
4. 禁止伪造: pass. Tails come from `computeRuns` → `computeTails` (two per run, checked against `runs.r0/r1` and segment starts in tails.test.ts:18–44). The old neighbour-guessed shader tails are fully removed. Fuzz density and colour are splatted from the tails. The fibre noise is a hashed modulation only (SPEC allows "带噪声").
   - [should] main.ts:908 + renderer.ts:376–378 — unticking 显示线头 sets `uTailsDrawn=0`, which makes cloth.frag show the FULL all-tails fuzz at every distance. "Hide tails" ends up showing every tail as fuzz. Fix: pass a separate `uFuzzOn` (0 when `show` is false) and skip `fuzz()`.
5. 常量出处: partial.
   - [should] tails.ts:65–76 — anchor y 0.25/0.75, angle spread ±0.9 rad, "cut tails point away (left)", curl amp 0.03–0.15, freq, sag 0.15–0.6, width ±15% and lift factor are shape constants inline, not in craft-constants.ts. The file header calls them visual choices, but they carry no per-constant TODO: verify, and "point left" is a craft claim. Fix: move them to craft-constants.ts with TODO: verify, or tag each one.
   - [nit] craft-constants.ts:154 `TAIL_CAP_DEFAULT` has no source note — mark it as a performance/LOD choice. [nit] renderer.ts `TAIL_SEG=16` duplicates `tails.vert SEG` — fine, but add an assertion or a shared define.
6. 测试与构建: `npx tsc --noEmit` OK; `npx vitest run` 12 files, 127 tests passed; `npm run build` OK (154.31 kB JS). [nit] `tailSteps()` (main.ts:559–569) and the cap/rebuild sync are untested — move them into a pure function in tails.ts and test start = order, end = order+1.

Specific checks
- curve() (tails.vert:52–57) vs tailPoint() (tails.ts:81–88): identical term by term (curl = L·amp·(sin(2πft+φ) − sin φ), normal (−dy, dx), sag −L·sag·t²; y in physical units on both sides). surf() (tails.vert:38–50) is identical to cloth.vert:25–37. Pass.
- Coverage handover: both sides use `smoothstep(0.3, 1.0, wpx)`, but measure wpx differently.
  - [should] cloth.frag:392 uses `uTailWidth * cellPx.x`, where cellPx comes from screen derivatives (foreshortened). tails.vert:83–84 uses the per-tail width × `uPxScale/distance`, which is isotropic because ribbons face the camera. At oblique yaw (e.g. 70°, cos ≈ 0.34), ribbons are still fully on while the fuzz is already ~50% "all", so coverage is counted twice. Fix: compute the fuzz ramp from `uPxScale / distance(uCamPos, vPos)` (pass uPxScale to cloth.frag) with the same TAIL_WIDTH.
  - [should] tails.frag:55 — the edge AA `1 − smoothstep(vEdge−0.75, vEdge+0.25, |s|·vEdge)` fades inside the geometry. At the 1.5 px minimum width the mean edge factor is about 0.65, so ribbons in the handover band carry about 35% less coverage than `vAlpha` (tails.vert:100) assumes, and ribbons look dimmer than the fuzz they replace. Fix: divide vAlpha by the mean edge factor, or use a ramp centred on the edge with a matching correction.
  - The `uTailsDrawn=0` cases (cap 0, no tails, 2D) are correct apart from the show=false case above.
- WebGL state: pass.
  - SAMPLER_UNITS adds 6 and 8, scratch stays on 7. Fuzz textures are created and uploaded on scratch. `bindAll` binds them before any draw. Unit 8 is within the WebGL2 minimum of 16. The tail program's uPalette sits on unit 1, which is still bound at the tails draw.
  - VAO: attributes 0–3 all have divisor 1, and positions come from gl_VertexID. That is legal in WebGL2 (the WebGL1 "one attribute with divisor 0" rule is gone), and attribute 0 is an enabled array.
  - Blend and depthMask are restored, and the VAO is unbound. Empty instance buffers get a dummy buffer and draw nothing because `tailCount=0`.
  - [nit] Overlapping ribbons are blended unsorted (order-dependent; negligible at 1–2 px).
- tailSteps vs §5.1/§6: `order` holds step numbers. Start tail = order of the anchor cell, visible when stepK ≥ o, i.e. once the step is laid (cellStateAt = 1). End tail = o+1, visible once beaten. Both match the cell texture's `floor(k)`.
  - [nit] renderer.ts:393 `v3.stepK ?? 1e30` does not catch `Infinity` (main.ts:1008 passes Infinity when finished), so `uniform1f(Infinity)` reaches GLSL. That works on real drivers but is unspecified. Use `Number.isFinite(k) ? k : 1e30`.
- Performance:
  - [should] main.ts:186 — `rebuildTails()` runs on every rebuild in every stage, so each draw-stage commit pays computeRuns + two full tailFuzz passes + texture uploads. Phase 4 deliberately stopped building the schedule outside weave. Fix: build tails lazily on entering the weave stage, like `ensureSchedule`.
  - [nit] main.ts:550–551 — tailFuzz runs twice, and both passes re-run on every cap change even though `all` does not change. Fix: one pass that writes two accumulators, and cache `all` across cap changes.
  - [nit] main.ts:543 duplicates the schedule's `computeRuns`; reuse `schedule.runs` when it exists.
  - selectTails: O(N log N), rank via hash. Fine at 60k.

**Blockers**: none.
**Should (fix before merge)**: edge-hanging tails (tails.ts:67); show-tails toggle leaves full fuzz (renderer.ts:376); fuzz ramp uses foreshortened cellPx (cloth.frag:392); edge AA loses ~35% coverage (tails.frag:55); fuzz not gated by run step (cloth.frag:390); shape constants without provenance (tails.ts:65–76); tails rebuilt outside the weave stage (main.ts:186).
**Not verified**: README frame time (7.5 ms / 3.1 ms); no browser was run.

## DONE (Phase 5, after REVIEW) — Claude, 2026-12-20

Should
1. Tails stay on the back: `tailShape(t, aspect, bounds)` mirrors a tail that would leave the cloth (left/right, then no sag, then up/down, then shorter). Test: blank drawing (every tail at warp 0) and demo, every point inside, fuzz keeps > 99% of the thread area.
2. 显示线头 off hides ribbons and fuzz (`uFuzzOn`).
3. Ribbons and fuzz measure width the same way: `uPxScale / distance(camera, point)` in both shaders.
4. Ribbon geometry is half a pixel wider and the edge ramp is centred on the intended edge, so mean coverage equals the intended width.
5. Fuzz follows the weaving: `FuzzTimeline` keeps tails sorted by appearance step and adds or removes only those between the old and new step; the cell-state test in `fuzz()` is gone. Test: incremental equals direct splat at steps forwards and back. Steps from `tailAppearSteps` (tested).
6. Shape constants moved to craft-constants with notes (visual choices, TODO: verify); `TAIL_CAP_DEFAULT` says it is a performance choice.
7. Tails are built only in the weave stage (`ensureTails`); outside it only the run count (for the HUD) is computed.

Nits fixed: CHANGELOG order and wording (no `WeaveStats` object yet; HUD shows runs × 2); `stepK` finite in the uniform; `TAIL_SEG` / `SEG` cross-referenced; cap changes no longer recompute the tails.
Nits left: `commitDrawing` / `applyTailCap` on `window.kesi` (debug handle, used for browser checks); ribbons blend unsorted; `computeRuns` also runs inside the scheduler.
Browser check (in-app browser): front view shows no tails; back shows ribbons with fibre twist; cap 150 leaves the rest as strand-like fuzz in matching colours; mid-weave shows tails only up to the fell. No GL errors. Noise drawing with 18 542 tails: 7.5 ms per frame at 1728×1670, 3.1 ms without tails.

## REVIEW (Phase 6) — reviewer subagent, 2026-12-20

Scope: uncommitted working tree vs HEAD on v2-integration. New files: src/export/{video-script,data-card,exporter,export.test}.ts and src/ui/{annotations,annotation-text}.ts. Touched: main.ts, style.css, package.json/lock, SPEC.md, README.md. I read code, specs and tests only. No browser was run.

Checklist
1. 越界: pass. The changes stay in export/ui/main plus docs. Mediabunny is the dependency SPEC §9.3 names. Nothing unrelated was edited.
2. 契约一致性: pass, with one nit.
   - The interface layer writes the words for every event the scheduler emits (CONTRACT §7). turn-slit and jie are not emitted and get no text.
   - wait-below is placed at row/warp, which is the blocked group (schedule.ts:276 `gRow[ng]`, `gA[ng]`). Its text, "waits for the block below", matches the contract.
   - Merged events show `data.count`.
   - [nit] main.ts:539: join and slit-long carry a gap index (schedule.ts:342, 353), but projectCell uses `(warp+0.5)/warps`, so their leader lines land half a cell left of the gap. Fix: for those kinds use `(warp+1)/warps`.
3. 边界情况 (checked by reading the code and by the vitest run):
   - Events at step 0 are never announced. Play from the finished cloth sets k=0 while shownK=-1, and main.ts:722 requires `shownK >= 0`. [nit] Fix: when shownK<0 and k>=0, announce with `from = k-1`.
   - A rebuild while in the weave stage (uploadWithProgress sets shownK=-2) leaves live labels pointing at cells of the old grid until they fade (~2 s). [nit] Fix: call `annos.clear()` in uploadWithProgress.
   - Scrubbing backwards, finishing (k→-1) and leaving the stage all clear the labels (main.ts:724, setStage). Labels are removed from the DOM, so there is no leak.
   - High speed (> 150 steps/s) drops run notes. A jump > max(30, 0.5·sps) shows only the step landed on. The tests cover both.
   - Video timeline: 720 frames, t = 0 … 23.967. Smoothness is tested frame by frame.
4. 禁止伪造: pass on hand time, lengths and densities. One [should] on the technique list.
   - The data card shows only counts. `longest slit, rows` is a row count, not a length.
   - The test bans time, length and density words. SPEC marks what is not done yet: shuttle props and the PNG-sequence fallback.
   - [should] data-card.ts:46–47: qiang subtypes are filtered by "boundary not in pending.boundaries". That filter is wrong in three ways:
     (a) A boundary that has a woven sub (e.g. mushu) plus a pending one (baoxin) is in pending, so its woven mushu is dropped.
     (b) A boundary in `counts.qiangNoTeeth` (no vertical edge, so no teeth woven) still lists its sub as woven.
     (c) Stale boundary ids that assemble skips (`!reg.boundaries[bid]`) are listed.
     Fix: list `t.sub` only when `WOVEN_QIANG.has(t.sub) && b.regions.boundaries[id] && !b.counts.qiangNoTeeth.includes(id)`. Export WOVEN_QIANG from assemble.ts. Add a test: one woven boundary plus one baoxin boundary, and check that only the woven sub is listed and pending = 1.
   - [nit] annotation-text.ts:27: "勾：深色勾边 / outline in the dark thread". The outline colour is the assigned one, and only defaults to the darkest (outline-boundary.ts:9). Fix: "勾：勾边 / outline thread".
5. 常量出处: pass. VIDEO_SECONDS, VIDEO_FPS, the annotation timings and the 150 steps/s threshold are UI choices, not craft numbers. The `slitMinRun` in the text comes from the parameter.
6. 测试与构建: pass.
   - `npx tsc --noEmit`: clean.
   - `npx vitest run`: 13 files, 139 tests passed.
   - `npm run build`: OK. Main chunk 170.01 kB. Mediabunny is split into a lazy 820 kB chunk (chunk-size warning only).

Specific checks
- Supply chain: pass.
  - package.json pins `"mediabunny": "1.66.8"` exactly.
  - The lockfile has the sha512 integrity for mediabunny and its two @types deps. The transitive `^0.1.11` resolves to 0.1.12, which the lockfile pins.
  - The installed package.json is 1.66.8, MPL-2.0, with no install scripts. `npm ls` agrees.
  - `import('mediabunny')` is dynamic and is reached only from canExportVideo/exportVideo.
  - Version, licence, publisher and install flags are recorded in SPEC §9.3 and README. I did not independently check the npm publisher account.
- exporter.ts:
  - withSize restores width and height in `finally`, so exceptions and aborts are covered.
  - Abort is checked per frame → `output.cancel()` → AbortError.
  - CanvasSource timestamps are virtual (f/30, duration 1/30). `await source.add` gives backpressure, and preserveDrawingBuffer:true is set (renderer.ts:94). So there are no drops by construction. Not verified in a browser.
  - [should] exporter.ts:82–92: if `output.start()`, `source.add()` or the render throws, the output is never cancelled and the encoder stays open. Fix: wrap the loop in try/catch, `await output.cancel()` on any error, and rethrow.
- main.ts runExport:
  - k and playing are saved and restored. k=null gives the finished cloth. Tails are ensured, annotations cleared, and the cover is removed in `finally`. resize() and the frame-loop render both return early while `exporting`.
  - [should] main.ts:561–566 re-entrancy: `exporting` is set only after `await canExportVideo()`. A double click on video runs two exports. The second saves `{k:null, playing:false}`, and the first one's `finally` clears `exporting` while the second is still drawing. Fix: set `exporting = true` before the await, and reset it on the early return.
  - [should] main.ts:555: exportHost.render reads the live `silk`. With the weave panel's 旋转 rotate toggle on, `silk.lightAzimuth` keeps advancing in frame() (main.ts:1129) in wall-clock time during the video, so the light swings according to encode speed. Fix: snapshot `const s0 = { ...silk }` at export start and render from it, or pause autoRotate while exporting.
  - [should] Input is not locked during an export:
    - The window keydown handler (main.ts:953) still runs. 1/2 changes stage; Cmd+Z undo rebuilds the build/schedule/tails mid-export.
    - lil-gui is autoPlaced at z-index 1001, above `.export-cover` (z-index 50), so expert sliders stay live.
    Fix: return early in the keydown handler when `exporting`, and give the cover a z-index above 1001 (or hide `gui.domElement` during the export).
  - [nit] main.ts:1075: a window resize during the export is dropped, and nothing re-runs it afterwards. Fix: call `resize()` in runExport's `finally`.
  - [nit] main.ts:567–572: applyProgress/ensureTails run before the `try`. If either throws, `exporting` stays true forever. Fix: move them inside the try.
  - [nit] An aborted video is silent. Fix: toast "已取消 cancelled".
- Debug handles (main.ts:201–202):
  - [nit] exportBlob and exportVideoBlob bypass runExport.
    - No finished-cloth state: the cell texture stays at the current k while stepK=Infinity.
    - Tails may not be built.
    - No `exporting` guard, so resize and the frame loop can race the video.
    - `build!` throws with no build.
    Fix: route them through a shared `withExportState(fn)` that runExport also uses, or label them debug-only in the code.
- annotations.ts: pass.
  - The pickAnnotations window is `(from, to]`, which matches `step` = index of the laid step and `floor(k)`.
  - The projection uses the column-major viewProj from orbitFrame with the canvas buffer aspect, mapped to client px. #fabric is fixed at inset 0, like the annotation layer.
  - [nit] Cells on the far side (the back view) are still projected and labelled. Optional fix: skip when dot(normal, eye−p) < 0.
- data-card.ts: pass apart from the qiang [should].
  - picks = counts.picks = segments×2 (§6.6).
  - Shuttles = computeRuns count (C7), shown separately from colours.
  - Slits = counts.slits with length ≥ slitMinRun, and the label shows the threshold.
  - Tails = runs×2, the same as the HUD.
  - Pending techniques are listed apart, in the rust line.
  - [nit] data-card.ts:99: swatches go on one row at 34 px each. 32 colours span 1088 px from x=80, into the counts column (x=780). Fix: wrap at ~18 per row.
  - [nit] data-card.ts:130: the techniques and pending lines are not wrapped and can run past W=1600. Fix: pass `maxWidth` or wrap.
- video-script.ts: pass.
  - The order follows C6: orbit 0–8 s → backlight 8–15 s → turn over 16–19.5 s → close on the tails.
  - It is 24 s at 30 fps, and smoothstep blends make the motion C¹ at segment joins.
  - [nit] Backlight is still ~0.26 when the turn starts at 16 s, so the docstring "15–16.5 light back in front" overlaps the turn. Fine visually; the comment could say so.

**Blockers**: none.
**Should (fix before merge)**:
- Qiang subtypes filtered by woven sub, not by pending boundary (data-card.ts:46), plus a test.
- Cancel the output on any error (exporter.ts:82–92).
- Re-entrancy across the canExportVideo await (main.ts:561).
- Snapshot silk so auto-rotate cannot move the light mid-video (main.ts:555).
- Lock keyboard and lil-gui during the export (main.ts:953, style.css:282).
**Not verified**:
- Actual mp4 frame count and duration, and the 1080p/4K timings and sizes in the README (needs Chrome).
- PNG output at 4K on low-end GPUs.
- The npm publisher identity.

## DONE (Phase 6, after REVIEW) — Claude, 2026-12-20

Should
1. Data card 戗 subtypes: only `WOVEN_QIANG` subtypes on live boundaries that got teeth (now exported from assemble.ts); test with one woven (长短戗), one pending (虚实戗) and one stale boundary.
2. Video: any failure or cancel after the output exists calls `output.cancel()` and rethrows.
3. `exporting` is set before the first await; a double click starts one export (checked in the browser: one cover, one download).
4. Exports render from a frozen copy of the silk parameters (`exportSilk`), so 转光 cannot move the light mid-video.
5. Keydown ignored while exporting; the cover sits above lil-gui (z-index 2000).

Nits fixed: join / slit-long labels anchor on the gap; step 0 announced when playback starts from the finished cloth; labels cleared on rebuild; resize re-run after an export; setup moved inside the `try`; cancel shows a toast; outline text no longer says "dark"; swatches wrap; technique lines wrap; labels hidden when the cloth is seen edge-on; video-script comment matches the overlap.
Nits left: `window.kesi.exportBlob / exportVideoBlob` are debug-only (marked); no PNG-sequence fallback for video (SPEC §9.3 says so).
Browser check (in-app browser, Chrome engine): 4K front / back / backlit PNGs (3840×2160; at 1:1 the backlit outline shows dotted bright slits), data card 3200×2000, 1080p video 24.0 s 1920×1080 (seeked at 2 / 12 / 22 s: orbit, backlit, back with tails), 4K video 15 s / 122 MB. No GL or console errors.

## REVIEW (Phase 7a) — reviewer subagent, 2026-12-20

Scope: uncommitted working tree vs HEAD (index.html, main.ts, renderer.ts, cloth.frag, draw-panel.ts, style.css, craft-constants.ts, drawing.ts, drawing.test.ts). I read code, specs and tests only. No browser was run, so nothing visual is verified.

Checklist
1. 越界: pass. Changes stay in the draw UI, the cloth shader and one visual constant. No new dependency. `paintDisc` / `strokeCells` are left exported (still tested), not deleted.
2. 契约一致性: pass. WeaveState, the state texture layout and CONTRACT are untouched. `silk.picksPerRow` only feeds `uPicksPerRow` (renderer.ts:266). No count, data card, HUD or schedule reads it; picks still come from `PICKS_PER_ROW_DEFAULT`. The expert slider (main.ts:1171, 2–8 step 2) keeps the value even, so turnRight/turnLeft and the row-to-row U-turn (`k == ppr-1 && k odd`) stay valid.
3. 边界情况 (read code, plus the vitest run):
   - Brush at the grid edge: paintBrush clamps w0/w1/r0/r1. A size-1 stamp at x = −0.3 passes stampTouches (rad 0.5) but paints nothing, because the centre cell is off-grid and cell 0's centre is 0.8 away. Correct.
   - 4-connectivity: the step is ≤ 0.25 physical for size 1, and cellAspect = 1/0.62 ≈ 1.61, so consecutive stamps move < 1 cell on each axis. The diagonal case is covered by the corner stamp (drawing.ts:276). The claim holds. The test checks a 4-connected path.
   - Leaving and re-entering the canvas: the pointer is captured (main.ts:956), so samples keep coming outside the canvas and the path follows the real pointer, not a chord. Off-grid stamps are filtered by stampTouches.
   - Undo: the snapshot is taken at pointerdown and pushed once at endStroke when cells changed, so one stroke is one undo step.
   - TDZ: the hoisted state (main.ts:108–113) is declared before `new DrawPanel` (421). The panel constructor does not call onTool. The first updateCursor runs from setStage at 1203. OK.
   - Fill preview encoding: 64/255 ≈ 0.251 < 0.4. The fill branch runs only when uFillIdx ≥ 0, which is set only in the draw stage, and leaving the stage resets it (updateFillPreview from updateCursor in setStage). Tech hover (128) and selection (255) are unaffected.
   - Flat cloth: orbit.ts:32/103, cloth.vert:29 and tails.vert:43 all guard `bend > 1e-4`. Wave 0 just drops a term. fitOrbit, stillOrbit, projectCell and the video script all go through surface(). There is an existing flat-surface orbit test (orbit.test.ts:34).
4. 禁止伪造: pass, with one nit (join crossings, below). The irregularity is hashed from (pick, segment) in the state texture. There are no textures and no screen-space effects. Nothing implies hand time.
5. 常量出处: pass, with a nit. VISUAL_WEFTS_PER_ROW is in craft-constants and marked visual + TODO: verify. Brush 1/40/6 come from the user's request.
6. 测试与构建: pass.
   - `npx tsc --noEmit`: clean.
   - `npx vitest run`: 13 files, 143 tests passed.
   - `npm run build`: OK (chunk-size warning only).

Findings

- [should] main.ts:304 / main.ts:898 — **the fill preview disappears after undo/redo or any rebuild while hovering.** restore → rebuild → uploadHilite uploads an empty mask in the draw stage, but `fillHover` keeps the old index. pointermove then skips the recompute (`idx !== fillHover`, main.ts:998) until the pointer reaches another cell. Ctrl+Z with the bucket over the canvas shows no preview. The same happens after onAddThread, the expert-panel `later()` rebuild and replaceDrawing. Fix: at the end of uploadHilite, `if (stage === 'draw') { fillHover = -1; updateFillPreview(); }`. Or have uploadHilite compose the fill mask itself when the draw stage and fill tool are active.

- [should] cloth.frag:247–253 with cloth.frag:597 — **the far field does not average the new per-weft irregularity.** The far-field unit pass shades only picks 0 and 1 of row 0, with `gSeg` left at its default 0u, so the far response FA/FB carries those two wefts' jVal/jThick/jHeight/jFuzz rather than the mean. With dyeJitter 0.08, two picks can move the far value by several percent. If jFuzz ≥ 0.93 on either, the halo is added everywhere. VISUAL_WEFTS_PER_ROW = 6 moves the near/far blend (t = smoothstep(1.5, 5, pickPx)) to cellPx.y ≈ 9–30 px, which is an ordinary zoom range. So a brightness step while zooming is likely. Fix: add a global `bool gIrreg = true;`, set it false in the uPass == 1 branch, and multiply the j* terms by it. All the terms are ≈ zero-mean, so the neutral unit is the mean.

- [should] cloth.frag:243 / 255 / 326 / 354 — **relief cut is 37.5 % across the weft but ~12.5 % elsewhere.** rz = relief·0.5·pickH, and pickH = cellAspect/6 is now a third of what it was. The across-weft slope (rz/tr) cancels pickH, so it does drop to 0.3/0.8 = 37.5 %, as the request asks. But the along-weft undulation slope (`rz * prof * dund`, per warp pitch), the warp cylinder (`rwz = 0.24·rz`, slope over the fixed WARP_R) and warp-over (`rwo = 0.5·rz`) all scale with absolute rz. Those fall to 0.375 × 2/6 ≈ 12.5 %. Combined with UNDER_SHOW_BEATEN 0.18 → 0.12, the plain-weave over/under may read flat. Fix: take the undulation and warp heights from a reference pick height `uCellAspect / 2.0` (Phase 6's PICKS_PER_ROW), or scale those three terms by `uPicksPerRow / 2.0`. Then all slopes land at 37.5 %.

- [should] main.ts:980–989 — **Alt/Option + wheel steps once per wheel event.** A Mac trackpad or a smooth-scroll mouse sends dozens of small-delta events per gesture, so one swipe takes the brush from 6 to 40. Fix: accumulate `deltaY` (in pixels: ×16 for deltaMode 1) and step once per ~40 px, resetting the accumulator on direction change.

- [nit] main.ts:429 — onAddThread's "colour already on the palette" path sets `draw.color` and calls `drawPanel.sync()` but not `updateCursor()`. The brush circle and the fill preview keep the old colour. Fix: call `updateCursor()` there (the new-thread path is covered by rebuild only after the first fix).
- [nit] cloth.frag:305 — the clamp applies only on `straight`. At the line where a cap or U arc starts (fx = cx), the straight side has prof ≥ 0.475 at the tube edge, while the arc side (a = r/tr, unclamped) goes to 0. This leaves a small step at each turn's start along the tube edges. Only visible zoomed in. Fix: in cap/U regions with gFill > 0.99, clamp the radial `a` the same way for the part of the arc whose angle is within ~±60° of the across direction, or blend the clamp out over ~tr past cx.
  - The clamp itself does not close slits, selvedge gaps or 搭梭 gaps (those are outside `inWeft`). Laid cells (gFill 0.55) are excluded. Checked by reading.
- [nit] cloth.frag:247–256 — thickness and height jitter are per pick. A U-turn joins picks k and k+1 (the same thread), so tr and rz jump at the U's seam (ys). Fix: use the mean of the two picks' jitter inside the turn (`!straight`), or zero it there.
- [nit] cloth.frag:399 — the 毛羽 halo is constant along the whole weft (hashed only per pick), so ~7 % of wefts get a full-length bright edge line, not stray fibres. Since |a| ≤ 0.88 on straight runs, smoothstep(0.7, 1, |a|) also saturates into a flat band. Fix: gate it with a per-warp hash too, e.g. `step(0.93, hash2(pid, uint(floor(cellF.x)) + gSeg))`, and use smoothstep(0.6, 0.88, …).
- [nit] cloth.frag:503 — the 搭梭 wrap pick is coloured by the left segment (`sl`) but jittered with this cell's `gSeg = st.b`. Fix: set `gSeg = sl.b` before that `silk()` call.
- [nit] cloth.frag sampleCloth `if (!(join && even))` — with 6 visual wefts, a flagged join cell now shows 3 crossings per row (picks 0/2/4) instead of 1. The join interval in the build counts rows, so the picture shows three times the interlock that WeaveState records. Fix: cross only on k == 0 (or on k % PICKS_PER_ROW_DEFAULT-equivalent pairs), so one crossing per flagged row stays.
- [nit] cloth.frag:375–399 — new render constants (WRAP 0.45, the across clamp 0.88, lobe weights 0.32/0.45/0.3, graze 0.25/0.08, halo 0.05/0.93, the new ao mixes) are called "visual choices" but only some say `TODO: verify`. They are not craft facts, so this is a nit: add one `// Visual choices, TODO: verify.` over the block.
- [nit] main.ts:115 still says "orbit over a gently bent cloth", and SPEC §8.1 line 191 still says 轻微的弯曲起伏 (line 194 overrides it). Fix: update both lines.
- [nit] main.ts:994 — during a captured drag, `lastPointer.inside` stays true outside the canvas, so the brush circle follows the pointer over the side panels next to the native cursor. The circle's size is also stale after a dblclick fit or a window resize until the next move. Fix: set `inside` from `e.target === canvas && cellPos within canvas bounds`, and call updateBrushCursor from resize and the dblclick fit.
- [nit] main.ts:1003–1005 — coalesced events are read with `offsetX/offsetY` (cellPos). Whether coalesced PointerEvents carry correct offsets in every engine is not something I could verify. Fix (robust): compute from `clientX - canvas.getBoundingClientRect().left` (×dpr).
- [nit] main.ts:978–989 — Alt+wheel pre-empts the camera zoom because a capture listener on the target runs before the bubble listener on the same element. That holds in current Chrome, Safari and Firefox, but not in older engines. Fix (robust): add `&& !(stage === 'draw' && e.altKey)` to the camera's wheel `enabled()` check, or register the Alt handler on `window` with capture.
- [nit] main.ts:1063 — after dragging the size slider, focus stays on the range input. The keydown guard then swallows `[ ]` and B/G/E/I until the user clicks elsewhere. Fix: exempt `input[type=range]`, or blur the slider on `change`.
- [nit] drawing.ts:233 — the step is ≤ 1/3 cell at every size, so a size-40 brush stamps a ~40×25-cell disc every 1/3 cell. That is fine at 240×150 but wasteful. Fix: for size ≥ 2 use `step = size / 4` (the discs still overlap by ¾) and keep the corner stamp only for size < 2.
- [nit] style.css:207 — `#tool-hint` is `nowrap` at ~70 characters. It overflows a 375 px phone and sits over the top ~12 px of the fit area (fit top = 70 px). Fix: `max-width: calc(100vw - 24px); white-space: normal; text-align: center`, or show only the zh/en half by language. On narrow screens, move it below the nav.

**Blockers**: none.
**Should (fix before merge)**:
- Fill preview recompute after rebuild/undo/redo (main.ts:304/898).
- Neutral irregularity in the far-field unit pass (cloth.frag:247, 597).
- Undulation/warp relief scaled to the Phase 6 pick height (cloth.frag:243/255/326/354).
- Accumulated Alt+wheel deltas (main.ts:986).
**Not verified**:
- Everything visual: the silk look, the sheen energy and brightness (wrap + broader lobes + higher ao floors brighten mid-tones; I could not judge exposure), whether threads are invisible at fit and visible zoomed, the brush circle size on screen, tooltip clipping inside #left, and the fill-preview outline.
- Coalesced-event offsets and listener ordering in Safari.
- Performance of floodMask on every hovered cell at 480×300 (expected to be a few ms).

## DONE (Phase 7a, after REVIEW) — Claude, 2026-12-20

Should
1. Fill preview survives a rebuild: `uploadHilite` re-runs it in the draw stage.
2. Far field: per-weft irregularity is off in the unit pass (`gIrreg = 0`), so the zoomed-out view gets the average weft.
3. Bumps along the weft / on the warp: tried at the Phase 6 size (`uCellAspect / 2`); in the browser every warp crossing became a dark basket-weave patch. Reverted on purpose: they scale with the fine weft, which matches the brief's "lower the bumps". Noted in cloth.frag.
4. ⌥ + wheel accumulates scroll (one step per 40 px), so a trackpad swipe no longer jumps 6 → 40.

Nits fixed: thread-rack colour refreshes cursor and preview; join (搭梭) crosses once per design row (first fine weft only), as WeaveState records it; the wrap pick uses the left thread's segment; fuzz glints are short broken pieces, not stripes; TODO: verify on the new constants; stale "bent" wording (main.ts, SPEC §8.1); brush circle hidden off the grid and refreshed after resize / double-click fit; coalesced samples read from clientX and the canvas rect; the size slider gives keyboard focus back on release.
Nits left: per-pick jitter jumps at a U-turn seam; caps and U-turns keep the unclamped edge (small step at the turn start); large brushes stamp every 1/3 cell (fine at 240 warps); the tool hint does not wrap on phones; Alt + wheel relies on capture-at-target order (Chrome / Safari current).
Browser check (in-app browser): fast strokes continuous, [ ] and G / B keys, fill preview in the fill colour, hint line; weave view at three fixed camera positions before / after; backlit slits still glow. No GL errors.

## REVIEW (Phase 7b) — reviewer subagent, 2026-12-20

Scope: uncommitted working tree vs HEAD 8b3b4f3 (new src/loom/*, loom-renderer.ts, loom-glsl.ts, bg/fullscreen/mesh/warp shaders; changed cloth.vert/frag, renderer.ts, orbit.ts, exporter.ts, video-script.ts, main.ts, README.md, docs/SPEC.md). I read code, specs and tests only. No browser was run, so nothing visual is verified.

Checklist
1. 越界: **problem.** Code changes stay in the declared files. No new dependency. But docs/SPEC.md lost 122 lines (see must 1).
2. 契约一致性: pass. docs/CONTRACT.md, src/contracts and src/weave are unchanged. The loom reads cellState (A = 2 beaten) only through writeStepStates. The fell comes from the packed A channel (fellRows), and passes come from schedule.groupSegs / runs, so C7 (one shuttle per run) holds. cloth.vert `onLoom()` matches placement.ts `clothLocal` + `loomBasis` term for term: same x = (u−0.5)W, wl = wrapLen·(1−m) passed as uWrapLen (renderer.ts), the same phi, y and z formulas, and the same basis/origin uniforms. At m = 1 the basis is the identity with O = (0, −H/2, 0), which equals the flat off-loom surf() when bend = wave = 0. warp.vert's shed is `shedOffset` exactly for s > 0 (s = t²(yTop − fell) ≥ 0).
3. 边界情况 (temporary vite-node script in the scratchpad, plus reading):
   - Rack with > 48 runs: a 120×80 blocky-noise drawing gives 158 runs and 1408 steps. At every step, every active pass's run had a hook (0 / 1408 missing). With demoCloud 240×150 (24 runs), every run has its own hook.
   - GLB: a 4-byte buffer, an empty buffer and a chunk length past the end each throw (Error / RangeError). loadLoom's `.catch` turns that into a toast and the procedural loom stays. See the nits for the cases that do not throw.
   - Wrap: at 240×150 the wrap holds ~8.9 rows. Row 0 of the cloth sits at loom-local z = −6.6 (behind the beam's tangent), but warps, shuttle, weft and comb all stay on z = 0 (should 2).
   - `new URL('/\\evil.example/x.glb', origin)` resolves to `https://evil.example/x.glb` (should 4).
   - Export restore: `runExport` finally restores weaving.k / playing, clears exportLoomSps and runs applyProgress(true). `renderLoom` puts loomUi.m back after every frame. The off-scene `render` sets m = 1 for one frame and restores it. Pass.
   - GL state: `scene()` leaves BLEND off, depthMask on and VAO null. `background()` turns DEPTH_TEST back on. Renderer re-binds its program/VAO after background, and starts every frame with useProgram. Textures are not touched. Tails are skipped on the loom. normalMatrix checked by hand: the cofactor/det layout is correct. Pass.
4. 禁止伪造: pass with notes. Cloth on the loom shows only beaten cells (A = 2). Laid weft is a thread behind its shuttle. Warp fells come from the packed state. The procedural room (bg.frag) is scenery and imitates no weave feature. Seen from behind on the loom, the cloth shows no tails (should 5).
5. 常量出处: pass with a nit. The placement sizes, the PHASE timings, the light, BAMBOO, WALNUT and the video timings are called visual choices. The new SPEC/README sentence "kesi is woven from the back" is a craft claim with no source in kesi-reference.md (nit).
6. 测试与构建: pass. `npx tsc --noEmit` is clean. `npx vitest run`: 14 files, 157 tests passed. `npx vite build` is OK (chunk-size warning only). Gaps: no test for runs > RACK_MAX, a malformed GLB, or loomOrbit with no build.

Findings

**must**
1. docs/SPEC.md:195 — **SPEC truncated.** The file went from 317 to 195 lines. Gone: the rest of §8.1 (P0-01, far-field prefilter, camera range), §8.2 小孔透光, §8.3 背面线团, §8.4 道具, §9 输出 (with the Phase 6 Mediabunny supply-chain record), §10 模块与 review, and §11 阶段 / 保底线 / 时间线. The Phase 7b bullet replaced them instead of being inserted. Fix: `git checkout HEAD -- docs/SPEC.md`, then insert the 7b bullet after the 7a bullet in §8.1.
2. main.ts:1529 → 1532 — **shuttles do not animate at slow speeds.** `dirty = true` ("shuttles move every frame") is overwritten by `dirty = false` three lines later. While playing, a redraw then only happens when applyProgress sees a new k (or follow / autoRotate is on). At ≤ 4 steps/s, the full drop / pass / beat therefore updates once per texStep change (every 0.25–2 s), not every frame. The fast mode looks fine only because k changes nearly every frame. Fix: `const again = stage === 'weave' && weaving.playing && loomUi.m < 1;` before the render block, then `dirty = again;` instead of `dirty = false`.

**should**
1. main.ts:1174 with main.ts:217 / 1062 — **an interrupted transition leaves the scene half-blended.** Any orbit input (drag, wheel, dblclick) sets loomMove = null mid-move. loomUi.m then stays at e.g. 0.4: tilted cloth, half-faded loom, cellAt disabled (m < 1). Clicking the same view button does nothing (`loomUi.view === v && !loomMove` returns). flipAfterMove also stays true and fires at the end of some later, unrelated move (e.g. the camera move when 跟随梭子 is turned off, main.ts:1075), turning the cloth over unexpectedly. Fix: let user input cancel only the camera part. Keep m easing to m1, e.g. `loomMove.cameraFree = true` and skip the `Object.assign(orbit, …)`. Or snap `loomUi.m = loomMove.m1` (and run applyProgress(true)) when cancelling. Clear flipAfterMove on cancel and in setStage.
2. warp.vert:26–34, scene.ts:32–34 / 73 / 88–89 / 96–98 — **the first ~9 rows are woven in mid-air.** clothLocal curls rows with s < wrapLen round the cloth beam, but the warp path, passY, the weft trail and the comb all use the flat plane z = 0. At the start of weaving, every warp starts ~0.46 R (≈ 6.6 warp pitches at 240 warps) in front of the curled cloth. The shuttle and comb work there, and the beaten rows then appear curled under the beam, away from where they were beaten. Fix: run the warp's start, passY, the weft endpoints and the comb through clothLocal (in warp.vert, apply the same wrap to `fell + s` while it is < uWrapLen). Or, more faithfully, wrap only the rows below a fixed window under the current fell (take-up), so the fell never enters the wrap.
3. geometry.ts:177 with loom-renderer.ts:112–130 — **GPU leak per cloth size.** proceduralLoom creates a new box and cylinder Mesh on every call (every ensureLoom dims change, and every applyLoomSource). LoomRenderer.meshes is keyed by Mesh and never pruned, so each size change leaks 2 VAOs and 6 buffers, plus every GLB part on reload. Fix: hoist `boxMesh()` / `cylinderMesh()` to module constants (as scene.ts does), and in `setAsset` delete the GPU objects of meshes no longer referenced.
4. main.ts:152–155 — **`?loom=` is not same-origin.** `/\evil.example/x.glb` passes the `startsWith('/') && !startsWith('//')` check, and the URL parser treats `\` as `/`, so the fetch goes cross-origin (verified with `new URL`). A crafted link can put attacker geometry into the product scene. Fix: `const u = new URL(q, location.href); if (u.origin === location.origin) loomSource = { kind: 'glb', url: u.pathname + u.search };`.
5. orbit.ts:~225 (yaw unclamped) with renderer.ts:443 — **the back is visible on the loom without tails.** On the loom you can orbit past 90°. Tails are skipped on the loom (`!loom`), so the back looks clean, which misstates the 线头 the WeaveState has. frame() also flips `toggles.flipped` on while still on the loom. Fix: clamp yaw to about ±80° while `loomUi.view === 'loom'`. Or draw tails on the loom too, with the tails vertex shader taking the loom placement.
6. main.ts:204 — **possible infinite recursion.** loomOrbit → `if (!d) return fitOrbitNow()` → (view === 'loom') loomOrbit… is a stack overflow whenever build is null with the loom view chosen (fitOrbitNow is also getFit for wheel and dblclick). Fix: `if (!d) return offFit();`.
7. main.ts:805 — `ensureSchedule()` runs after `exporting = true` but outside the try. If it throws, exporting stays true forever and all exports are locked. Fix: move it (and the exportLoomSps line) inside the try.
8. loom.test.ts — **edge-case tests are missing.** Add: (a) rackAssignment with runCount > RACK_MAX (e.g. the blocky-noise drawing above): every active run has a hook, and a slot never shows a finished run while a sharer is unfinished; (b) parseGlb on truncated / chunk-overflow input throws; (c) a JS port of cloth.vert onLoom against clothLocal at m ∈ {0, 0.5}, s ∈ {0, wl/2, wl, H}, to pin the mirror.

**nit**
- timeline.ts:157–158 — the shed parity flips at f = 0.5 measured from PHASE.drop. A shuttle with prevSame (t0 = 0) turns at p ≈ 0.36, but the shed changes at p ≈ 0.435. The shed is also still closed (open = smooth(p/0.12)) while such a shuttle is already moving. Fix: flip parity at the turn of the first pass (use its t0), and open the shed from t0.
- timeline.ts:165 — in fast mode parity alternates at p = 0.5. At 2000 steps/s the whole warp sheet flickers randomly frame to frame. Fix: above ~30 steps/s, use open = 0 (or a fixed parity).
- cloth.frag:619 — the discard comes before dFdx/dFdy. Derivatives after non-uniform discard are undefined in GLSL ES 3.00, so expect LOD glitches along the fell. Fix: compute dx/dy first, then discard.
- main.ts:246 / loom-renderer.ts:170–175 — per-frame allocations: the palette Float32Array, composeLoomScene's arrays, and `model.slice()` + normalMatrix per mesh draw. With ~48 shuttles + pirns + ~20 parts that is ~300 small typed arrays per frame. That is not a 60 fps risk at 240 warps (the warps are one instanced draw), but it is churn. Fix: cache the linear palette per build, keep two scratch Float32Arrays in LoomRenderer, and add the shift into a reused matrix. Also, fellRows + uploadWarps run on every applyProgress even off the loom (main.ts:980): gate them on `loomUi.m < 1` and reuse the arrays.
- scene.ts:76 — a run without a hook drops from an end slot and returns there, overlapping that slot's shuttle. It cannot happen in the cases tried (0 misses), but it can in principle when two long runs share a slot. Fix: none needed now; add a comment, or pick the nearest free slot.
- geometry.ts:226–278 (parseGlb) — what is not handled: signed component types 5120/5122 and `normalized` (quantized meshes are mis-read as unsigned), sparse accessors, node cycles (stack overflow, caught as RangeError), and an asset with 0 parts (fitGlbToLoom then builds NaN matrices and the loom silently disappears). Fix: throw on an empty `parts`, reject unsupported componentType / sparse, and track visited nodes.
- main.ts:136–147 — every dims change re-fetches and re-parses the GLB, and shows the procedural loom in between (a flicker). Fix: cache the parsed asset per URL and only re-fit it.
- main.ts:1504 — 跟随梭子 eases dist to 0.55 W every frame, so wheel zoom and pan fight it while following. The follow button is also disabled off the loom while follow may still be on (main.ts syncWeave). Fix: suspend follow for ~1 s after user input, and turn follow off in setLoomView('off').
- main.ts:422–423 — two lines that amount to `if (loomUi.m < 1) return null`. Merge them.
- main.ts:725 — projectCell on the loom has no occlusion or wrap test, so annotations can land on cells curled under the beam or seen from behind. Fix: return null for s < wrapLen·(1−m) and when the loom normal B.Z faces away from the eye.
- main.ts:358 — the `kesi.loomVideoFrame` debug hook changes weaving.k and does not restore it. Fix: save and restore it, or note it in the comment.
- loom-renderer.ts:180 — meshes fading out (alpha < 1 during the transition) still write depth, so far parts can vanish behind nearer translucent ones mid-transition. Fix: `depthMask(alpha >= 0.999)`.
- bg.frag:17 — the window glow is fixed on the left while 转光 turns the room light (main.ts loomLight). Fix: pass the light azimuth and move the glow with it, or note it as a choice.
- renderer.ts:436 — the comment "Both faces" implies a culling change, but none was made (CULL_FACE is never on). Fix: reword it.
- loom-renderer.ts:20 — WARP_HALF 0.3 duplicates cloth.frag's WARP_R by hand. Fix: share one constant, or add a "keep in step" note in both places (as WARP_SEG has).
- SPEC §8.1 7b bullet / README Phase 7b — "缂丝实际是反面朝织工织 / Kesi is woven from the back" is a craft claim with no source in docs/kesi-reference.md. Fix: cite a source, or add TODO: verify. Also add TODO: verify to LOOM_TILT (placement.ts:22), PHASE and LOOM_FULL_MAX_SPS (timeline.ts:22–25).

**Blockers**: must 1 (SPEC truncation) and must 2 (slow-speed animation not redrawing).
**Not verified**: everything visual (the loom's look, the warp sheet, the shed and shuttle clearance on screen, the light handover with no jump at m → 1, the bokeh room); 60 fps on real hardware; the loom video export end to end; loading a real GLB file.

## DONE (Phase 7b, after REVIEW) — Claude, 2026-12-20

Loom scene (B2) and 织机上 / 下机 views (B3). Review findings handled:
- **must 1** SPEC truncation (and the same insert bug in README): restored from HEAD, the 7b notes re-inserted; both files are insert-only now.
- **must 2** slow-speed redraw: the frame loop ends with `dirty = weave && playing && on the loom`; measured 120 renders/s at 0.5 steps/s.
- **should 1** orbit input during the move now snaps the view blend to its target (`cancelLoomMove`), clears `flipAfterMove`; setStage clears it too.
- **should 2** cloth beam wrap vs flat warps: the wrap is limited to cloth well below the lowest fell (`loomNow()`), so at the start the cloth is flat where the warps meet it; checked in the browser at step 4.
- **should 3** procedural loom reuses module unit meshes; `setAsset` frees GPU buffers of meshes no longer used.
- **should 4** `?loom=` resolved with `new URL` and kept only when same-origin.
- **should 5** yaw clamped to ±1.2 rad on the loom (`LOOM_YAW_MAX`); the back is seen off the loom (with tails).
- **should 6** `loomOrbit` falls back to `offFit()` (no recursion). **should 7** `ensureSchedule` moved inside the export try.
- **should 8** added a rack test with fewer hooks than runs (158 tests).
- nits: TODO: verify on LOOM_TILT / PHASE / LOOM_FULL_MAX_SPS; the "woven from the back" claim replaced by an explicit TODO: verify presentation note. Other nits (per-frame allocations, shed parity timing, fast-mode shed flicker, GLB edge cases, follow vs user zoom) left for later.

Browser checks (Safari/WebKit pane, 3200×2000 canvas): 8.3 ms median frame at 1 / 40 / 600 steps/s with 240 warps; getError 0; loom front/backlit stills and the 24 s loom video (1080p, 45 MB) exported and frames inspected; light hands over without a jump when leaving the loom; GLB failure falls back to the procedural loom.
Deployed to production kesi.alilinlab.com at the user's request (2026-12-20).

## REVIEW (Step 1 画, UX brief) — reviewer subagent, 2026-12-20

Scope: uncommitted working tree (src/main.ts, src/render/shaders/cloth.frag, src/ui/draw-panel.ts, src/ui/style.css). I read code, docs and tests only; no browser was run, so nothing visual is verified.

Checklist
1. 越界: pass. Only the four files above; no new dependency; src/weave and contracts untouched.
2. 契约一致性: n/a (no data format change). The draft texture reads cells by `ivec2(cellF)` (row 0 at the bottom), same as before.
3. 边界情况:
   - Eraser removal (grep over src, README, docs, index.html, css): no `eraser` / `'e'` key / eraser cursor / colour-0 painting left in src; the only hit is the explanatory doc comment draw-panel.ts:4. Stale docs: README.md:246 and docs/SPEC.md:86 (should 1, 2). Old HANDOFF entries mention the eraser but are append-only.
   - Shade normalisation (node script, 2000×2000 samples, both parities): mean of `(0.86 + 0.08·across + 0.06·crest·across)/0.93` = 1.00003. Hand check: E[across] = 2/π, E[crest] = 1/2 → 0.86 + 0.0509 + 0.0191 = 0.9300. So brightness does not step as `vis` fades. tonePick is zero-mean and goes with `vis`.
   - vis onset vs cell aspect (cellAspect = 1/0.62 = 1.61): `min(cellPx.x, 2·cellPx.y)` is always bound by cellPx.x, so ribs start at 3 px/warp and picks at ≈2.4 px/pick: no aliasing at the default aspect. The `2.0 *` is the wrong way round (nit 1).
   - Hint fade: base opacity 0, `.in` removed → reflow → text swapped while invisible → `.in` re-added; no flash. Re-entering ① from another stage replays the animation (display none → block restarts CSS animations) even though setHint early-outs on the same text. Pass.
   - Undo/redo: buttons in `.history` (main panel) and ⌘Z / ⇧⌘Z (main.ts:1361) still wired. Pass.
   - Eyedropper: I key (main.ts:1386) and the 更多 button both set it; a pick sets colour and returns to brush (main.ts:1247–1252); clicking a swatch while picking returns to brush (draw-panel.ts:155). Pass (see nit 5, 6).
   - Stats hiding: `body[data-stage='draw'] #stats/#hover/#source` only (style.css:217); other stages unchanged. Camera top inset 96 only for draw on wide screens (main.ts:342).
   - hilite (selection + fill preview) is still applied after the texture (cloth.frag:672). Old 30 % warp-colour mix is gone, so draft colours are now the thread colour ±~7 % linear (≈ ±3 % sRGB) at default zoom: truer than before.
6. 测试与构建: `npx tsc --noEmit` clean; `npx vitest run` 14 files / 158 tests pass; `npx vite build` ok (chunk-size warning only). No new rules, so no new tests needed.

**must**
- none.

**should**
1. README.md:246 still describes「画笔 / 油漆桶 / 橡皮 / 吸管 (keys B / G / E / I)」. Fix: rewrite to 色线 + 画笔 / 填充 (B / G) on the panel, 吸管 (I), 线架, 示范 / 空白 / 导入图片 under 更多; no eraser and why (the ground is a thread); one hint line top centre; no numbers in ①.
2. docs/SPEC.md:86 still lists「橡皮（画成地色）」. Fix: insert a dated note under that line (insert-only, as after Phase 7b) recording the user's 2026-12-20 brief: no eraser, picker/rack/import under 更多.
3. Narrow screens (< 760 px): `#tool-hint` is `white-space: nowrap` (style.css:211) and the bilingual brush hint is ~60 chars at 13 px (~450 px), so it runs off both edges on a phone; and the narrow camera inset stays `top: 64` (main.ts:341) while the hint sits at top 60, so it overlaps the drawing. Fix: in the narrow media query give `#tool-hint { white-space: normal; max-width: calc(100vw - 24px); text-align: center; }` and use `top: stage === 'draw' ? 100 : 64` in the narrow branch.
4. The lil-gui「专家 expert」panel (main.ts:1402) is still on screen in ①; opened, it shows dev wording (「渲染 render: silk / flat」 main.ts:1453,「(look only)」 main.ts:1464) and many numbers, against "no dev words / no numbers in ①". Fix: `body[data-stage='draw'] .lil-gui { display: none; }` now (or fold it into 更多 later in step 2).
5. cloth.frag:668–671: toneRow / toneWarp are applied at every zoom with no filtering. Below ~1 px per row/warp each pixel point-samples a random row's hash, so the canvas crawls (±2.5 %) while panning/zooming out. Fix: `col *= 1.0 + (0.035*toneRow) * smoothstep(0.75, 1.5, cellPx.y) + (0.015*toneWarp) * smoothstep(0.75, 1.5, cellPx.x);` (both zero-mean, so no brightness step).

**nit**
1. cloth.frag:659: `min(cellPx.x, 2.0 * cellPx.y)` should be `min(cellPx.x, 0.5 * cellPx.y)` (pixels per pick, 2 picks/row) to match the comment "fading in from ~2 px a pick". Dead at today's aspect, but wrong if the row ratio (a documented GUI parameter, craft-constants.ts:18–22) comes back: at rowRatio 2 the picks would switch on at 0.75 px.
2. cloth.frag:638–639: the comment "flat thread colours, with the warps showing through" is stale (the warps no longer show; and "flat" is a word the brief wants gone). Reword.
3. cloth.frag:657: 2 picks/row is hard-coded while silk uses `uPicksPerRow` (2–8, look only). Fine as a choice; say so in the comment or use the uniform.
4. style.css:213: no `prefers-reduced-motion` guard for the hint fade. Add `@media (prefers-reduced-motion: reduce) { #tool-hint.in { animation: none; opacity: 1; } }`.
5. With 更多 closed, pressing I activates a tool whose button is hidden, so only the cursor and hint show it. Fix: open `details.more` in `setTool('eyedropper')`, or mark 更多 itself `.on` while a more-tool is active.
6. main.ts:1249: a pick always returns to brush, even if the picker was entered from 填充. Fix: remember the previous tool and return to it.
7. draw-panel.ts:44: the brush hint lost "[ ] 调大小"; the bracket keys are now only in the slider tooltip. Fix: keep a short "· [ ]" in the hint or a visible key hint by the slider.
8. draw-panel.ts:152: non-default threads now get an empty title (index removed). Fine; optionally show the rgb.
9. Out of scope for step 1, for step 2–4: dev words still in other stages — hud.ts:28「待织」, technique-grid.ts:117/182「示意」, hud.ts:8「平缂 flat」, main.ts:188 "procedural loom", main.ts:569 "after the MVP".

**Blockers**: none.
**Not verified**: everything visual (texture look at default and extreme zoom, moiré on a real display, hint fade timing, 更多 layout, narrow layout).

## DONE (Step 1 画, UX brief, after REVIEW) — Claude, 2026-12-20

Handled: should 1–2 (README / SPEC updated, insert-only, dated), should 3 (hint wraps on narrow screens; draw-stage narrow top inset 104), should 4 (expert lil-gui hidden in ①), should 5 (row / warp tones fade out below ~1.5 px a cell). Nits 1–5, 7, 8 done (pick visibility uses px per pick; comment no longer says "flat"; two picks per row noted; reduced-motion guard; I opens 更多; brush hint mentions [ ]; every swatch has a name). Left: nit 6 (a pick returns to the brush), nit 9 (dev wording in ② / ③, for steps 3–4). Browser: texture checked at default, ×3 and ×9 zoom; getError 0; 158 tests, build OK.

## REVIEW (Step 2 visual language, UX brief) — reviewer subagent, 2026-12-20

Scope: the uncommitted tree (README.md, docs/SPEC.md, index.html, src/main.ts, src/render/shaders/cloth.frag, src/ui/style.css, src/weave/drawing.ts + test, new src/ui/recede.ts). I read code, docs and tests only. No browser was run, so nothing visual is verified.

Checklist
1. 越界: the code stays in the declared files. No new npm dependency; one new web font (Cormorant Garamond, Google Fonts). **But both docs lost content** (must 1).
2. 契约一致性: n/a. No data format change. The palette is still 12 slots, slot 0 is the ground, and `DRAW_PALETTE_SIZE` is checked.
3. 边界情况 (read the code; ran a node ΔE script):
   - Idle state machine: `idle` is declared at main.ts:135, before any `loomOrbit` call, so no TDZ. `recede`/`stepnav` are declared before the first `setStage`. `enterIdle` is guarded by `!exporting && !stageFade`. ⌘Z in idle is handled before the `if (idle)` return (main.ts:1437), but the undo and redo stacks are empty after `enterIdle`, so it is harmless. Enter on the focused 开始 runs `exitIdle` twice; the second call returns at `if (!idle)`. Pass, except must 2 and should 1, 4, 5.
   - Skip in ①: goes through `replaceDrawing`, which calls `pushUndo` (main.ts:435), so ⌘Z brings the drawing back. Pass. Skip in ② does NOT push undo (should 1).
   - goStage: clicks and 1/2/3 keys made during the 250 ms fade are dropped (`stageFade` guard). No race, but see should 2.
   - Palette ΔE76 (node, sRGB→Lab D65): ground 青灰 #4a5363 vs 靛蓝 #30455f = 9.9; ground vs 黛绿 ≈ 20. Every other pair is > 20 (should 6).
   - `.en !important` reach: it also covers `#title .en`, `#drop .en`, `.panel .caption .en` (schedule captions with row numbers), `.anno .en` (on-loom labels) and the 8.5–10 px card/tool captions. The data card is canvas text, so it is unaffected (nit 1, should 7).
   - Dev words in ① / idle: none found (TOOLS hints, the draw panel and #idle copy are clean). They remain in ② and ③ (nit 6).
6. 测试与构建: `npx tsc --noEmit` clean; `npx vitest run` 14 files / 158 tests pass; `npx vite build` ok (chunk-size warning only). The demo-cloud test was updated to the new indices.

**must**
1. docs/SPEC.md was truncated from 319 to 88 lines. Everything after §5.1 is gone: the rest of §5.1, §5.2 选织法, §5.3 织, §5.4 输出, all of §6 织造规则 and the later sections. README.md lost the "Silk (rendering only)" bullet and the whole "v2 Phase 7b — the loom" section (README.md:248ff in HEAD). The step-2 note replaced the tail of each file instead of being inserted. Fix: `git checkout -- docs/SPEC.md README.md` and re-insert only the dated step-2 notes (SPEC after line 87; README after the step-1 bullet, keeping Silk and Phase 7b).
2. main.ts:871–876 + 1640: `lastInput` is not refreshed during or after an export. A video export longer than 60 s (4K, or a slow machine) ends with `exporting = false`, and on the next frame `idleTick` calls `enterIdle()`. That wipes the visitor's drawing and techniques and clears undo, just as their download lands. It contradicts README ("not counting … an export"). Fix: call `touch()` in runExport's `finally`, or treat `exporting` as watching in idleTick (`if (watching || exporting) lastInput = now;`).

**should**
1. main.ts:1171–1175: 「全部用默认、跳过」 in ② replaces `assignments` without `pushUndo()`, so a visitor's technique choices are lost with no undo (① skip does push one). Fix: `pushUndo();` before `assignments = emptyAssignments(...)`.
2. main.ts:1130–1137 vs style.css:342–343: the stage fade-out timer is 250 ms, but the opacity transition is `--fade` = 500 ms ease. Content is swapped at about 30–40 % opacity, which is a visible cut, not the 400–600 ms fade the brief asks for. `#stats`, `#source`, `#stages` and `.lil-gui.root` are not in the `body.fading` list. In `exitIdle`, `body.idle` is removed at once while the stage is still ③, so the weave panel's stats, the expert GUI and the step bar fade in over the loom for 250 ms before ① replaces them. Fix: make the timer equal `--fade` (read it, or use 450 ms in both), add the missing ids to `body.fading`, and in `exitIdle` remove `.idle` inside the goStage callback (or add `fading` first).
3. main.ts:1150–1164 + 1081: `syncSteps` runs only from `setStage`, so after 下机 / 织机上 the vertical English keeps the old text ("On the loom" while off it). Fix: call `syncSteps()` (or just the `.en` update) at the end of `syncWeave()` or in `setLoomView`.
4. main.ts:1594–1613: `enterIdle` resets the drawing, undo, backlight, follow and view, but not the other per-visitor state: `view.showSlits`, `anim.autoRotate` and `silk.lightAzimuth`, `weaving.mode` (rows mode survives), `tailOpts`, the expert grid size (`demoCloud(expert.warps, expert.rows)` uses the last visitor's size), an in-progress `stroke`, `selection`, `space`, and keyboard focus inside a now-hidden panel. Fix: reset these to defaults in `enterIdle`, `document.activeElement.blur()`, and re-fit the idle orbit when the loop restarts (idleTick, main.ts:1631), because a passer-by may have orbited it.
5. "Watching" (main.ts:1639): only `weaving.playing` in ③ counts. Someone paused at a step reading the caption, looking at the finished cloth, or watching 转光 auto-rotate for 60 s without moving the mouse is sent back to idle and loses their work. That is defensible for an exhibition, but it is undocumented and destructive. Fix: also count `anim.autoRotate`, `loomMove` and `flipYaw !== null`, and consider a longer limit (or a 10 s "still there?" fade) when the visitor has drawn or assigned something. Mouse orbiting does count as input (pointermove/wheel, capture), which is correct. A file dialog open for > 60 s (导入图片) lets idle start behind it, and the loaded image then lands in the idle loop. Fix: guard with a flag while the file input is open.
6. drawing.ts:23–29: the ground 青灰 #4a5363 and 靛蓝 #30455f are only ΔE 9.9 apart. Indigo drawn on the default ground, and the slits between them, are close to invisible (the ground vs 墨 and 黛绿 pairs are also dark-on-dark). Fix: lift the ground (e.g. L≈45–50, a warmer grey such as #5d6470) or deepen the indigo, keeping ΔE > 15 from every default thread.
7. style.css:332: the global `.en { font-family: Cormorant Garamond italic !important }` keeps the old sizes: 8.5 px (cards), 9 px (tools), 10 px (`.anno .en` on the dark loom, `.panel .caption .en`, `#stages .en`). Cormorant has a very small x-height, so these become hard to read, and numbers inside them (caption "row 12", `#title .en`) are no longer the thin mono the brief asks for. Fix: drop `!important` and the blanket `.en`; set the serif on the chosen selectors (stepnav, vtitle, idle, hints) with a 12 px minimum, and keep `.anno .en` and captions that contain numbers in mono (or wrap the numbers in a `.num` mono span).
8. Accessibility: (a) `#idle` (index.html:30) is opacity 0 but still in the a11y tree when not idle, and 开始 stays tabbable and invisible. Fix: toggle `inert` (or `hidden` after the fade) together with `body.idle`. (b) `.receded` panels (style.css:351) are invisible but focusable. Recede only checks focus when it hides, so Tab into a receded panel leaves the focus invisible. Fix: add a `focusin` listener in Recede that shows the containing item, and a `focusout` listener that schedules the hide. (c) The current step has no `aria-current="step"` (set it in syncSteps/setStage). (d) `#stepnav` has no `aria-label`.
9. main.ts:1179–1190 + 1564: `placeTitle` is not called on resize in ③ (the weave branch of the frame loop does not call it), so `innerWidth - 190` goes stale. In ③ it also sits under the lil-gui root (top-right, 245 px wide) when the expert panel is open. Fix: call `placeTitle()` in `resize()`, and in ③ put the title at a fixed left offset from the cloth or below the GUI's height. Device px → CSS px in ①/② is correct (`cam.scale` and `canvas.width` are device px, divided by dpr).

**nit**
1. index.html:10: the fonts come from Google Fonts. An offline exhibition machine falls back to Songti/Georgia/Menlo (Cormorant has no local fallback that looks alike). Self-host the three families before the show. Not fixed, as requested.
2. main.ts:1620: the comment "the idle loop's half-woven cloth stays behind" is wrong: `k = null` is the finished cloth, and ① shows it finished anyway. Reword.
3. drawing.ts:160: `RED = 3, BLUE = 10, INDIGO = 11` are now madder, ochre and umber. Rename the constants to match.
4. recede.ts:13/43/54: `shown` is written but never read; drop it. When the pointer leaves the window, `last` keeps its final position, so a panel near the edge stays up for good; clear `last` on `pointerleave`/`blur` of the document.
5. main.ts:1644: `window.kesiIdle` is a debug hook shipped in production (invisible, but `age()` can force idle). Gate it behind `import.meta.env.DEV`.
6. Dev words still visible outside ① and idle (for steps 3–4): hud.ts:8「平缂 flat」, hud.ts:28「待织」, technique-grid.ts:117 (「示意」, 投稿保底线, "after the MVP", "previews are flat"), technique-grid.ts:182 badge 示意, main.ts:1538 render mode 'flat' in the expert panel.
7. The 96-thread rack (drawing.ts threadRack, chroma up to ~52) is still saturated next to the greyed defaults. Optional: lower its chroma so the 更多 rack matches the palette.
8. Narrow screens: the idle loom is not offset (`idleView` false), so the 32 px vertical title and the paragraph sit over the loom. Readable thanks to the text-shadow, but consider a dimming gradient behind `#idle .side` below 760 px.

**Blockers**: must 1 (doc truncation) and must 2 (export → idle wipes the visitor's work).
**Not verified**: everything visual: palette on screen, fade timing, idle layout on 16:9 / 16:10 / narrow screens, Cormorant legibility at small sizes, Recede feel, title placement against the lil-gui.

## DONE (Step 2 visual language, UX brief) — Claude, 2026-12-20
Review fixes, in the order Ali set:
- **Must 1 (docs truncated):** SPEC.md / README.md restored from HEAD; step-2 notes inserted only, later edits in place with a line-count assert. `git diff --numstat` checked before commit: no file loses more than 15 lines (drawing.ts palette swap).
- **Must 2 (export → idle):** exporting, an open file dialog (`pickImage` onClose: change / cancel / focus fallback) and weaving in progress all count as presence.
- **Idle:** 90 s (was 60); for the last 10 s the scene dims to 0.18 and shows 还在吗？ / Still there? (any pointer, wheel or key cancels). Entering idle fades out (500 ms) and `resetVisitor()` restores expert, silk (light azimuth, backlight), view (slits), anim (auto-rotate), tail options, flip, rows mode, brush/colour/tool, loom view, selection, hover, stroke in progress, focus, open <details>, the expert panel; undo cleared. The loop restart re-fits the camera.
- **Transitions:** goStage swaps at FADE_MS = 500 (= CSS --fade); every element fades (canvas, panels, stats, hover, source, steps, hint, annotations, brush cursor, lil-gui). 开始: the loom fades out with `fading` set before `idle` is removed, so ③'s panels never show; k = null is set at the swap.
- **Colour:** ground #606a74, indigo #2a3d63, dark green #36503f. CIEDE2000: ground ≥ 18.9 to every thread (was 6.9 to indigo); every pair ≥ 15.0 (madder / deep madder, a deliberate step).
- **Type:** the English serif only on titles and copy (#vtitle, #idle, #stepnav, #stages, #stillhere), upright, ≥ 12 px; panel labels, numbers and annotations back in IBM Plex Mono 300.
- **Title:** syncSteps on setLoomView (On / Off the loom); placeTitle on resize; in ③ at 30 % height, below the expert title bar.
- **A11y:** `inert` on #idle when not idle, on the interface while idle, and on receded panels (Recede onChange); Tab reveals receded panels; aria-current="step"; #stepnav aria-label; 还在吗 is role=status.
- **Nits:** kesiIdle debug hook only in DEV (absent from dist); demoCloud constants MADDER/OCHRE/UMBER; Recede `shown` removed, pointer leaving the window counts as far; comment on k = null corrected; narrow-screen idle gets a dark gradient behind the title; skip in ② pushes undo.
- **Left as noted:** Google Fonts → self-host before an offline show (needs Ali's OK to download font files); 96-thread rack stays saturated (a chooser, not the defaults); dev wording in ②/③ (hud.ts 平缂 flat / 待织, technique-grid 示意 / MVP) → steps 3–4; auto-rotate alone does not count as presence (otherwise an exhibit left rotating never returns to idle).
- Checks: tsc, 158 tests, build; browser: warning at 80 s, cancel on move, idle at 90 s with reset, no panel flash on 开始 (#left opacity 0 through the swap), Off the loom title, indigo vs ground on cloth, getError 0. Screenshots: ~/Applications/kesi-ux2-shots/.

## REVIEW (Step 3 织, UX brief) — reviewer subagent, 2026-12-20

Scope: the uncommitted tree (README.md, docs/SPEC.md, index.html, src/main.ts, src/ui/hud.ts, src/ui/style.css, src/render/shaders/warp.frag, src/export/data-card.ts + export.test.ts, new src/loom/pacing.ts + test, src/export/mount.ts, src/ui/seal.ts). I read code, docs and tests only, and ran node scripts. No browser was run, so nothing visual is verified.

Checklist
1. 越界: pass. Changes stay in UI / main / export / loom pacing. No new dependency. Docs only gain lines (README +6, SPEC +1; `git diff --stat` shows 0 doc deletions).
2. 契约一致性: n/a. No data format change. The pacing reads `WeaveEvent` as the contract defines it.
3. 边界情况 (node script via vite-node, plus reading the code):
   - Pacing: demo 240×150 = 438 steps, total 34.00 s, cruising pace 19.3 steps/s. The keys are wait-below@38 **and** run-start@38 (the same step), and slit-long@54. Each key adds about 0.94 s over cruising (Gaussian sum ≈ 0.55·1.2·√π ≈ 1.17 s, minus the baseline), so "about 1 s" holds. 60×40 = 114 steps: keys at 11 and 15 fall inside the ramp (intro 4 + ramp 16), so there is no visible extra slow-down there; the pace is already slow. Max grid 480×300 = 888 steps, 34.00 s, built in 3 ms. 1 step: the early return gives 1.25 s. 0 steps: total 0. The bisection lower bound of 1e-4 s/step would only break the 40 s limit past about 300k steps (I measured 400k → 46.6 s). That cannot happen at the max grid. A key inside the intro gets its note but no slow-down (max(1.25, 0.55) = intro pace). That is correct. Pass, apart from nit 1.
   - Rates: intro 0.8 steps/s and key peak 1.8 steps/s are both ≤ LOOM_FULL_MAX_SPS = 4, so these passes get full motion. Cruising (19–50 steps/s) uses the slide. Pass.
   - Director vs controls: progress → endDirected and paused. Speed → endDirected. Mode → endDirected. Play from the finished cloth → startDirected. Pause / resume keeps the pacing. Leaving ③ → endDirected + closeFinish; coming back restarts from step 0. Export mid-weave saves and restores k / playing while director.on stays true, so the weave resumes paced. Export from the finish screen restores k = null with the finish still up. Pass. Exceptions: must 1, should 1–4.
   - Idle: the finish screen counts as away (90 s, warning at 80 s); a directed weave counts as present. The idle loop uses startDirected; `!idle` guards showFinish. Pass (nit 4).
4. 禁止伪造: pass. The finish card is `dataCardBlob` from the build. The mount is flat colour fills with no texture, documented as a frame (mount.ts:8). The warp highlight is a shading lobe on the real warp geometry. The seal is a drawn placeholder, and no UI text says "placeholder".
5. 常量出处: pass. PACING, MOUNT_COLOURS and the warp lobes are marked as visual choices. No unverified craft number appears in the UI.
6. 测试与构建: `npx tsc --noEmit` clean; `npx vitest run` 15 files / 167 tests pass; `npx vite build` ok (chunk-size warning only). `kesiIdle` is absent from dist, but `window.kesi` (including the new `exportMounted`) ships (nit 5).

**must**
1. style.css:443–444: `#finish` uses the delayed 1200 ms + 1400 ms transition in **both** directions. Removing `body.finished` (再织一遍, Escape, play, idle) leaves the title and card fully visible for 1.4 s and then fading for another 1.2 s, over the new weave. Leaving ③ from the finish screen is worse: `body.fading #finish { opacity: 0 !important }` inherits the same 1.4 s delay, so the overlay does not fade with the scene and is still on screen over ① for about 0.9 s after the swap. No `body:not([data-stage='weave']) #finish` rule hides it. This breaks the brief's 400–600 ms rule and is the first thing a visitor sees after 再织一遍. Fix: give the base `#finish` rule `transition: opacity var(--fade) ease, visibility 0s linear var(--fade)` and keep the delayed transition only on `body.finished #finish`. Add `body.fading #finish, body.idle #finish { transition-delay: 0s }` and `body:not([data-stage='weave']) #finish { display: none }`.

**should**
1. main.ts:1036: `showFinish` replaces any `loomMove` in flight with `m0 = m1 = loomUi.m`. If the weave ends during a 下机 / 织机上 move (likely with 加速到完成, 2.5 s, against a 1.6 s move), `loomUi.m` freezes between loom and off (a half-faded loom). A pending `flipAfterMove` then fires at the end of the finish move. Fix: when `loomMove` exists, keep its `m1` (`m1: loomMove?.m1 ?? loomUi.m`), keep `flipAfterMove` as it is, and compute `to` for the target view. Or defer showFinish until `loomMove` is null.
2. The finish camera (doneView: dist ×2, 44 % right inset) is only undone by 再织一遍 (main.ts:1055). Escape (main.ts:1664), ▶ 织 in the panel (playBtn → startDirected) and a progress drag leave the camera far away and off-centre, with no card. The progress drag (main.ts:1221) also leaves 你的缂丝织好了 over a half-woven cloth, because it never calls closeFinish. Fix: have closeFinish start `loomMove = { from: {...orbit}, to: fitOrbitNow(), m0: loomUi.m, m1: loomUi.m, t: 0 }` (after `finished = false`), unless a stage swap or idle follows. Call closeFinish from progressEl.oninput and the mode buttons.
3. Stale pacing: `rebuild()` (main.ts:377, `schedule = null`) and `reSched` (main.ts:1739, expert GUI) rebuild the schedule while `director.on` stays true. `director.pacing` then keeps the old stepCount and old key steps: `rateAt` clamps to the last tau, the total is wrong, and key notes fire at the wrong steps with events from the old schedule (labels at old cells). Only the mode buttons call endDirected. Fix: in `ensureSchedule`, after a rebuild, `if (director.on) director.pacing = buildPacing(schedule.stepCount, schedule.events)`, or call endDirected there.
4. View bar keyboard / a11y. (a) index.html:31–36 + style.css:434: the collapsed `.toggles` are `opacity: 0; pointer-events: none` but stay in the tab order and the a11y tree, so Tab lands on four invisible buttons. That is the same failure step 2 fixed with `inert`. Fix: `toggles.inert = !vbOpen` in setViewbarOpen, and open on `focusin` of the status button. (b) index.html:37: `aria-label="看布 view"` on `.status` overrides its text, so a screen reader never hears 正面 · 顺光. Fix: drop the aria-label (the text is the label), or use `aria-describedby`. (c) The toggles show state only with the `.on` class. Add `aria-pressed` in syncWeave.
5. Narrow screens (< 760 px): #left becomes a bottom sheet up to 46 vh (style.css:274–282). `#viewbar` (bottom 22 px) and `#finish .card` / `.actions` (bottom 22 vh / 14 vh, style.css:457ff) sit on top of it. On the finish screen the left panel stays visible underneath. Fix: in the media query, raise the view bar above the sheet (`bottom: calc(46vh + 8px)`, as #stepnav does), and hide `#left` while `body.finished` (or put the card above 46 vh). Not verified in a browser.
6. mount.ts with `back` (main.ts:873, runExport): ticking 立轴装裱 mounts the **back** (mirrored, tails cropped at the cloth edge) under a 引首 that reads 缂丝 with the seal, as if it were the face. A hanging scroll shows the face. The cloth rect itself is right for back (the projection is symmetric) and for backlit (front orbit). Fix: apply the mount only to front / backlit (ignore the box for back, or disable it when 背面 is chosen). Also note in the export text that the mount always uses the off-loom view (the scene select is silently ignored).

**nit**
1. pacing.ts:56: coincident key moments (demo: wait-below and run-start both at step 38) give one slow-down of about 0.94 s with two notes popping at once. Consider moving the second key to the next free stretch, or keeping only the higher-priority kind when keys are < 3 steps apart. The tests also lack a coincident-keys case, a key-in-intro case and a 1-step case.
2. main.ts:1014: the rush button is hidden while paused, but the brief says 加速到完成 is available "at any time", and `rushToEnd` already resumes play. Show it whenever `director.on && weaving.k !== null`. While directed, `speedOut` still shows the slider's rate; consider 自动 / auto.
3. Finish card: `closeFinish` neither revokes `finishUrl` nor clears `finishImg.src`. The next finish screen briefly shows the previous card (a different design if the visitor edited in ①) until the new blob lands. Clear the src in closeFinish. A token instead of the `finished` flag would also close the theoretical close → show race. 保存凭证卡 does nothing silently while `cardBlob` is null.
4. Entering idle from the finish screen: setStage('weave') fits the camera while `finished` is still true (closeFinish only runs inside startDirected), so the first idle loop uses pitch 0.42. It then jumps to 0.5 at the next loop. Call closeFinish in resetVisitor. Also `body.still-here #finish` (style.css:412) loses to the later `body.finished #finish { opacity: 1 }` (same specificity), so the 还在吗 dimming skips the card.
5. main.ts:397: `exportMounted` was added to `window.kesi`, which still ships in production (only `kesiIdle` is DEV-gated). Gate the whole `window.kesi` hook with `import.meta.env.DEV`, as the step-2 nit asked for debug hooks.
6. README.md:253: the idle loop is still "about 36 s"; it now uses the 34 s pacing.
7. mount.ts:106/110 + seal.ts:44: canvas text asks for Noto Serif SC 300/500 and Cormorant 400. `document.fonts.ready` does not load faces the page has not used yet. `await document.fonts.load('300 40px "Noto Serif SC"', '缂丝')` (and the others) before drawing, or the export may fall back to Songti/Georgia. With expert bend/wave > 0, the bounding box crop includes background corners.
8. Dev wording still in ③: stats "(… drawn, rest as fuzz)" and "horizontal boundary(ies)" (hud.ts:24/26), the `dithering` summary (main.ts:727). ② still has 示意 / MVP (technique-grid.ts:117/182, main.ts:589), noted for step 4.
9. #finish `.actions` are `pointer-events: auto` and not inert from the moment `finished` is set, while still invisible during the 1.4 s delay.

**Blockers**: must 1 (the finish overlay lingers over the new weave and over ①).
**Not verified**: everything visual. That covers the pacing feel and the full-motion → slide switch at key moments, the warp highlight (also backlit), the finish composition against the expert GUI and #vtitle, the mount PNGs, narrow layouts, and the view bar open / close feel.

## DONE (Step 3 织, UX brief) — Claude, 2026-12-20
- **Must 1 (finish fade):** base `#finish` fades out with `var(--fade)` and no delay; the 1.4 s delay only on the way in; `body.fading` / `body.idle` zero the delay; `display: none` outside ③; visibility delayed with the fade, so nothing is clickable unseen (nit 9). Browser: opacity 0.34 at 200 ms and 0 at 700 ms after 再织一遍; 0 after Escape; 0 on leaving ③.
- **Should 1:** showFinish keeps a running move's m1 (no frozen half-blend). **Should 2:** closeFinish eases the camera back to the normal fit (1050 → 696 checked); progress and mode handlers close the finish screen. **Should 3:** ensureSchedule re-paces a directed weave when the schedule is rebuilt. **Should 4:** collapsed switches `inert`, focusout closes, aria-pressed on all toggles, status keeps its own text (aria-label dropped). **Should 5:** narrow screens: view bar above the bottom panel, English dropped from the status, the bar and #left hidden while finished. **Should 6:** the mount applies to front and backlit only; the export note says so.
- **Nits:** pacing tests for 1 step, a key inside the intro, two keys on one step (170 tests); rush shown while paused (hidden once rushing or finished); speed read-out says 自动 paced while directed; closeFinish clears and revokes the card image; 保存凭证卡 waits for the card; idle closes the finish screen before fitting its camera; 还在吗 dims the finish screen; `window.kesi` in production keeps only the documented `loadLoom` (others DEV only; dist checked); README 36 → 34 s; mount waits on `document.fonts.load` for the faces it draws; hud wording (fuzz note DEV only, qiang teeth line bilingual), "dithering" removed from the slit note.
- **Also:** key-moment notes enlarged (16 px serif on a soft dark ground) for reading on the loom; card heading 织造凭证 / weaving record; finish composition re-centred so the whole loom stands left of the title.
- **Left as noted:** crop with expert bend/wave > 0 may include background corners (defaults are 0); 示意 / MVP wording in ② → step 4.
- Checks: tsc, 170 tests, build; browser at 1600×1000 and 390×844: auto-start at 0.8 steps/s, key moments at 1.8 steps/s with notes, cruise 19.3 steps/s, total 34 s, rush 2.5 s, finish screen, weave again, view bar states, idle uses the same pacing and never shows the finish screen, mounted scroll export (front, finished cloth), getError 0. Screenshots: ~/Applications/kesi-ux3-shots/.

## REVIEW (Step 4 织法 guided, UX brief) — reviewer subagent, 2026-12-20

Scope: the uncommitted tree (new src/weave/guide.ts + guide.test.ts, new src/ui/technique-guide.ts, src/main.ts, src/render/renderer.ts, src/render/shaders/cloth.frag, src/ui/style.css, README.md, docs/SPEC.md, docs/CONTRACT.md 2.3.1, staged deletion of src/ui/technique-grid.ts). I read the code, ran temporary vitest scripts (deleted afterwards), and used the dev server on :5261 read-only: ② at 1335 px and 375×812, `kesi.choose`, ⌘Z.

Checklist
1. 越界: pass. The changes stay in the declared files. No new dependency. The docs only gain lines.
2. 契约一致性: pass. No type changes. 2.3.1 has its CHANGELOG row, and §8 is re-labelled. `previewTechnique` is now used only by tests, as the row says.
3. 边界情况 (temporary scripts plus the browser):
   - One-colour drawing: `guideTargets` is [], the spotlight is off and the "只有一种颜色" text shows. But a click on the cloth still selects the only region (should 3).
   - Default flip: choose 留缝 on a boundary, then set 其余交界 → 搭梭. `currentChoice` then reads `join` (must 2).
   - 留缝 vs 搭梭 crop: [79,58,121,78] has 30 slit cells vs 29, and 1 join cell (must 1).
   - Undo after a choice at 3/8: the guide returns to 1/8 (should 1).
   - Drawing change in ①: `commitDrawing` / `replaceDrawing` / `restore` all null the selection and make a new `Regions`, so `syncGuideList` recomputes. There is no stale selection or stale `guideList`. Pass.
   - Stage changes: the spotlight is on only in ②. `setStage` and `resetVisitor` → `rebuild` → `updateGrid` clear it. Pass.
4. 禁止伪造: pass, with nit 1. Each preview is the sample cloud built by `buildFromDrawing` after the same `applyChoice` that the visitor's own cloth uses. Cell colours come from `state.color`. Slit gaps and join stitches come from `FLAG_SLIT_RIGHT` / `FLAG_JOIN_RIGHT`. Unimplemented techniques (结, 包心戗, 虚实戗, 合花戗) cannot be reached from the UI: `REGION_CHOICES`/`BOUNDARY_CHOICES` are the only entry points, `applyChoice` can only write woven kinds, and a test checks this.
5. 常量出处: pass. Only existing craft defaults are used (QIANG_*, GUAN_LEVELS_DEFAULT). No new numbers appear in the UI.
6. 测试与构建: `npx tsc --noEmit` is clean. `npx vitest run` passes 16 files / 177 tests. `npm run build` is ok (chunk-size warning only). Performance: building the 8 previews takes about 160 ms cold and about 33 ms warm. They are cached on (join, outlineWidth, guanStep, slitMinRun) and built only on ② `updateGrid`. Hover does not call `updateGrid` (pointermove only re-uploads the hilite), and `drawCloud` runs only for new preview objects (WeakSet). Pass.
7. Dev wording: none in ② (guide copy, notes, the one-colour text). Pass.

**must**
1. guide.ts:183–216 (`boundaryCrop`) + guide.test.ts:33–36: the 留缝 and 搭梭 pictures are practically identical. This is the very comparison the question asks for (交界留缝还是搭梭). The crop maximises *slit cells* on the plain cloud, and those are 1–2-row staircase steps. A join with interval 4 never triggers on them: in the window 30 slit cells become 29, with 1 join cell. The test only asserts `29 < 30`. The doc comment (guide.ts:179) and README ("joins as stitches across them") promise a visible closing that does not happen. Fix: build the join variant inside `boundaryCrop` too. Pick the window that maximises (slit cells in the plain build − slit cells in the join build), i.e. a stretch with long vertical runs such as the cloud's sides. Tighten the test to something like `slits(join) <= 0.6 * slits(slit)` and ≥ 3 join cells in the crop.
2. guide.ts:79–82 + main.ts:643–648: an explicit 留缝/搭梭 that equals the current default is stored as "no override". So 细调 → 其余交界 (labelled *other boundaries*) silently flips boundaries the visitor chose by hand. I checked this with a script: choose slit, set default to join, and `currentChoice` reads `join`. The same happens to an explicit 搭梭 when the default goes back to slit. Also, picking 勾/戗 deletes any edge override (guide.ts:86), so a 搭梭 chosen before is lost without notice. Fix: for slit/join, always `a.edges.set(id, …)` (an explicit choice is an override). Or have `onDefaultEdge` first pin the current kind of every boundary in `guideList`/already visited. Update guide.test.ts:72–75, which currently asserts the opposite. Keep an existing override when 勾/戗 is chosen, or say in the note that 勾/戗 reset the edge to the default.

**should**
1. main.ts:322–327 (`restore`): undo/redo always null the selection, so `updateGrid` jumps back to the first place. In the browser: choose 掼 at 3/8, ⌘Z, and the guide shows 1/8. The place whose choice was undone is no longer highlighted, so the visitor cannot see what changed. Fix: when `s.d.cells` equals the current cells (an assignments-only undo), keep `selection` if its id still exists. Or store the selection in `Snap`.
2. Spotlight on a boundary (pick.ts:46–58 via main.ts:500–504, cloth.frag:583): only the two cells beside each edge get 255, and everything below 0.75 is greyed and dimmed to 42 %. 戗 teeth (band 12 by default) and most of what the choice changes fall in the dimmed area, so the visitor sees the effect of their choice on their own cloth only in the dark. Fix: for a boundary selection in ②, also mark the cells that `build.techKind`/owner assign to that boundary (expose `owner` from `buildFromDrawing`), or dilate the mask by `bandWidth` into both regions with a value ≥ 0.75 (e.g. 200), keeping the edge at 255.
3. main.ts:1613–1615 + guide.ts:71–75: a click can select the ground, or in a one-colour drawing the only region. The region question then replaces "这幅图只有一种颜色", and 掼 on a region with no boundary shows as pressed but weaves nothing (script: colours [7,0], 0 cells changed). A choice that looks applied but is not woven goes against the rule. Fix: disable the 掼 card when the region has no boundary (`neighbourColour` returns its own colour), or ignore cloth clicks on such regions.
4. Narrow screens (style.css `@media (max-width: 759px)` `#guide .more { right: 10px; top: -6px; }`): at 375 px, 细调 overlaps the question (it renders as "搭梭？细调"). The pressed card is also not scrolled into view in the horizontal strip (长短戗, 4th, was off-screen). Fix: on narrow screens make `.more` static (below the header or in the nav row). In `TechniqueGuide.update`, call `this.cards.get(cur)?.scrollIntoView({ inline: 'nearest', block: 'nearest' })` when the target changes.
5. Accessibility (technique-guide.ts:61–87, 112–125, 159): `.cards` has no group role or label, and a new place or question is not announced. Disabled 戗 cards cannot be focused, so their reason (only in `title`) is unreachable by keyboard or screen reader. Fix: give the h2 an id, set `role="group" aria-labelledby` on `.cards` and `aria-live="polite"` on `.where`. Use `aria-disabled="true"` + `aria-describedby` (and ignore the click) instead of `disabled`. `aria-pressed`, `inert` (idle) and the focus ring are fine. Reduced motion removes the hover lift. Pass.

**nit**
1. technique-guide.ts:235–240: the faint pick line under every row and the light warp line on every column are constant overlays, not read from WeaveState. Kesi is weft-faced, so warps do not show. They are harmless as a grid guide, but the comment says "warps showing". Drop the warp lines, or call them a grid guide in the comment.
2. style.css `#guide .gcard canvas { height: 142px; object-fit: cover }`: the canvas is 336×258 but shown at 176×142, so CSS crops about 5 % of the woven picture. Set `aspect-ratio` from the crop, or use `object-fit: contain`.
3. Stale comments: main.ts:2 "(九宫格)", main.ts:1710 "on the 九宫格 panel" (now 细调), assemble.ts:8–9 "listed in `pending` so the UI says so" (the UI no longer shows pending), guide.ts:179 (see must 1).
4. technique-guide.ts:122: hovering a card sets the note, but `mouseleave`/`blur` do not restore the current choice's note. Add `b.onmouseleave = b.onblur = () => (this.noteEl.textContent = curNote)`.
5. main.ts:361: the desktop fit reserves guide height + 96 px. At 1280×788 the visitor's own cloth is about 210 px tall, smaller than the pictures. Consider a `max-height` media query that shrinks the card canvases on short viewports.
6. The first entry into ② blocks for about 160 ms (cold preview builds). Optional: warm `guidePreviews()` in `requestIdleCallback` after the first rebuild.

**Blockers**: must 1 (the 留缝/搭梭 comparison shows no difference) and must 2 (the default switch silently overrides explicit boundary choices).
**Not verified**: the whole flow on a touch device, screen-reader output, the spotlight with 背光/backlit, and desktop widths between 760 and 1100 px.

## DONE (Step 4 织法, guided, UX brief) — Claude, 2026-12-20

- **Guided ②** (`src/weave/guide.ts`, `src/ui/technique-guide.ts`, main.ts ② section). One place is highlighted and asked about: a region first (这一块用什么织法？), then a boundary (交界留缝，还是搭梭？). 上一处 / 下一处 step through it; clicking the cloth asks about that place; 全部用默认、跳过 skips everything. The old 九宫格 (`technique-grid.ts`) is deleted.
- **Large pictures** of the sample cloud, woven by `buildFromDrawing` with each choice: regions 平缂 / 掼, boundaries 留缝 / 搭梭 / 勾 / 长短戗 / 木梳戗 / 凤尾戗. 结, 包心戗, 虚实戗 and 合花戗 are not offered. CONTRACT 2.3.1.
- **Spotlight** (`uSpot`): the rest of the cloth dims; a boundary stays lit within a 戗 band of its edge.
- **Review fixes:**
  - must 1: the close-up is chosen from two real builds (joins first, then open slits), at the default cloth size 240 × 150. On this cloud the rule makes only 1 join at the default interval 6: its slits are 1–2 rows on a curved edge. The 搭梭 note says this; the picture does not pretend otherwise. The test checks that the close-up holds the join(s), and that interval 2 closes more on the same edge. **Open for Ali:** a lower default interval, or a sample with a long straight vertical edge.
  - must 2: explicit 留缝 / 搭梭 is always stored as an override. 勾 / 戗 keep the boundary's own slit / join. Test added.
  - should 1: undo keeps the place when only the techniques changed.
  - should 2: the boundary spotlight band (mask 210, no tint or line).
  - should 3: 掼 is aria-disabled for a region with no boundary (`guanApplies`).
  - should 4: narrow 细调 is static; the chosen card scrolls into view on a new place.
  - should 5: `role=group` + `aria-labelledby`; `aria-live` question; `aria-disabled` keeps cards focusable, with their reason in the note.
  - nits: no grid lines that do not come from WeaveState; `object-fit: contain`; stale comments; the note returns on leave; previews warm in `requestIdleCallback`. The small own cloth at 1280×788 (nit 5) is left as it is.
- **Checks:** tsc, 179 tests and build pass. Browser 1600×1000 and 390×844: region and boundary questions, choose → cloth rebuilt (戗 cells), undo stays on 2 / 8, carried into ③. Screenshots: /Users/alilin/Applications/kesi-ux4-shots/.

## REVIEW (copy / information-hierarchy pass, CONTRACT 2.3.2) — reviewer subagent, 2026-12-21

Scope: the uncommitted tree on v2-integration (README.md, docs/CONTRACT.md, index.html, src/contracts/index.ts, src/export/data-card.ts + export.test.ts, src/main.ts, src/ui/{annotation-text,annotations,draw-panel,hud,schedule-hud,technique-guide}.ts, src/ui/style.css, src/weave/guide.ts + guide.test.ts, new src/ui/debug.ts). I read the diff, grepped for CJK, and used the dev server on :5261 in a new background tab (`?idle=0`, then `&debug=1`): ① idle/title, ② region and boundary questions, ③ weave panel and view bar.

Checklist
1. 越界: pass. Copy, CSS and the ② swatch only. No new dependency. src/weave/guide.ts is a weave file, allowed in single-agent mode.
2. 契约一致性: pass. 2.3.2 has its CHANGELOG row; `CONTRACT_VERSION` is now '2.3.2' (it had stayed at 2.3.0 through 2.3.1, so this also fixes that). No type changes in contracts.
3. 边界情况:
   - CJK grep over index.html and src/**/*.ts (no tests, no comments): every hit is allowed — 缂丝 title / vertical title / idle h1 / finish h2 / share title / HTML <title> / data-card heading / seal 缂 丝 / scroll mount; 通经断纬 tongjing duanwei (idle, weave hint); terms with pinyin in ② cards, the boundary question, 细调 edge default, annotations (搭梭 dasuo, 戗 qiang, 勾 gōu, 掼 guàn), TECH_NAMES, data-card techniques, three lil-gui labels. `DEFAULT_THREADS[].zh` is no longer read by any UI. No CJK in title / aria-label / alt (checked in the live DOM too). Toasts are English. Pass.
   - Data layer without `?debug=1` (live DOM): `#stats`, `#hover`, `#source` and all four `.debug-only` elements are `display:none`; the weave panel shows no number; view bar status "Front · Lit from the front"; the schedule caption and region bars are also not filled unless `DEBUG` (main.ts:1247). With `&debug=1`, `html.debug` is set and the stats text is there (stats themselves are still hidden in ① by the older draw-stage rule, style.css:226 — pre-existing). `debug.ts` runs at module evaluation, before main.ts's body builds any UI, and the default (no class) is the hidden state, so there is no flash. Pass.
   - ② boundary: the question, "Sample swatch: …" caption (hidden for region questions), six captions 中文 + roman + gloss. Screenshot: 留缝 shows one light full-height gap; 搭梭 shows the gap with 3 crossings (rows 6/12/18 at interval 6, as the test asserts: ceil(22/6)−1 = 3). Region previews still use the cloud. Pass.
   - Removed DOM: no reference left to `.q-en`, `qZh/qEn`, `cloudPreview`, `boundaryCrop`, `CLOSEUP_WARPS`, `.slit-more`, `#stillhere .zh`, `#vtitle .zh` writes or stepnav `.en` spans; `announce(events, now)` has one caller. tsc confirms.
4. 禁止伪造: pass. `choicePreview` builds the swatch through `applyChoice` + `buildFromDrawing`; `drawCloud` draws slits / joins only from `FLAG_SLIT_RIGHT` / `FLAG_JOIN_RIGHT` and colours from `state.color`. The visitor's own cloth and join interval are untouched (`JOIN_INTERVAL_DEFAULT`, `SWATCH` only feeds previews).
5. 常量出处: pass. `SWATCH` (48×22, palette 6/3) is a preview layout, not a craft constant. No unverified number in copy.
6. 测试与构建: `npx tsc --noEmit` clean; `npx vitest run` 16 files / 180 tests pass; `npx vite build` ok (chunk-size warning only).

**must**: none.

**should**
1. main.ts:878: the export cover writes `${f} / ${n} frames` during video export, a visible count without `?debug=1`. The cover already has a `<progress>` bar. Fix: give `.exp-n` the `debug-only` class (or only fill it when `DEBUG`).

**nit**
1. data-card.ts:25–33: the card's "Slits" is `c.slits`, which counts only slits ≥ `slitMinRun` rows. The default is 1, so this is right for visitors, but with the expert value at 2–3 the label loses the "(≥ n rows)" it used to carry. `slitMinRun` is now unused in `dataCardRows`; either drop it from the destructure or keep the qualifier when it is > 1.
2. style.css:68, 126, 178, 201, 362, 437, 451, 456, 519: `.zh` rules for elements that no longer have a `.zh` child (stats, drop, hint, tools, anno, idle line, stillhere). Dead CSS. Also style.css:457 (`body[data-stage='weave'] #stillhere .en` → #8b8d94) now outranks the new `#stillhere .en` colour at :541, so "Still there?" — now the headline — is the dim grey in ③.
3. technique-guide.ts:191: "2 / 8" counter. I read it as navigation (where you are among the places), not weave data, so it can stay; if the intent is "no numbers at all", use dots.
4. technique-guide.ts:266–279: at card size the swatch canvas (384 px) is shown about 95 css px wide, so the 6 px slit is ~1.5 px and the 搭梭 crossings are small marks. Honest, but faint; consider PX = 6 with a narrower swatch, or a taller card canvas, if Ali finds it hard to read. Do not widen the marks beyond the cell.
5. Number outputs that remain visible are control values (brush size, 细调 band / tooth, shade count buttons). Fine as controls; mention only for completeness.

**Not verified**: live weaving annotations (the background tab throttles rAF, so the loom did not advance; checked by code and the annotation test only); the record card rendered on screen (layout checked by arithmetic: with 7 technique lines the last baseline is y = 934 of 1000, right column only, no overlap with the footer at x = 80); 390 px layout of the new horizontal finish heading; screen-reader output.

**Blockers**: none.

## DONE · copy and information pass (2026-12-21, Claude)

- **What:** English UI with kesi terms as 中文 + pinyin; data layer (stats, cursor read-out, drawing name, speed / step counts, schedule captions, export frame count) only with `?debug=1` (`src/ui/debug.ts`); one-to-three-word weaving notes; simpler record card; ② boundary pictures from a straight-edge sample swatch (`SWATCH`, captioned "Sample swatch"), sample cloud and join interval unchanged; open slits drawn light, joins as crossings; finish title above the card. CONTRACT 2.3.2.
- **Review fixes:** should 1 (export cover frame count) → `.exp-n` is debug-only. Nit 2: 「Still there?」 is light in ③.
- **Left as is:** nit 1, the card's "Slits" counts slits of at least `slitMinRun` rows (default 1). Nit 3, "2 / 8" is navigation. Nit 4, the swatch marks are accurate and not exaggerated (gap widened to 6 px). Nit 5, the control values are inputs, not data. Old Chinese-text CSS rules are harmless; to clean up later.
- **Checks:** tsc, 180 tests and build pass. Browser 1600×1000: idle, ①, ②, ③ and finish show no Chinese sentences and no stats; `?debug=1` shows them.

## REVIEW (② cloth + leader line + choices, ③ album-leaf panel) — reviewer subagent, 2026-12-21

Scope: the uncommitted tree on v2-integration (README.md, src/main.ts, src/ui/style.css, src/ui/technique-guide.ts, src/weave/guide.ts + guide.test.ts, new src/ui/guide-overlay.ts). Read the diff; checked in a new background tab on :5261 (`?idle=0`) at 935×734 and 390×844: ② first place, Next (class/opacity sampled over 1.5 s), a 木梳戗 click, Undo; ③ panel wide and narrow.

Checklist
1. 越界: pass. Only the ② / ③ UI, `targetAnchor` (weave/guide.ts) and its test. No new dependency.
2. 契约一致性: pass. No contract type changed. `targetAnchor` follows the conventions: vEdge `r*(warps-1)+g` → x = g+1 (the gap), y in rows from the bottom; hEdge `r*warps+w` → y = r+1. `cellToCss` (main.ts:657) is the exact inverse of `screenToCloth` (camera.ts:37), incl. `cellAspect` and dpr.
3. 边界情况:
   - One colour / no places: `guideTargets` is [] → `selection` null → `current` null → `.empty` hides line and magnifier, no dots (read code).
   - Place not in guideList (clicked on the cloth): `current` still drawn; all guideList places become dots; count hidden; Next goes to the first place (read code).
   - Fade machine (live): Next → `.moving` at once, opacity 0.89 → 0.03 by 300 ms, at ~400 ms the path jumps to the new place and fades in to 1 by ~800 ms. Rapid clicks during the fade take the latest key (timer clears `shownKey`). hide() during a move is harmless (the timer only removes `.moving` and marks dirty).
   - Magnifier: renderer uses `preserveDrawingBuffer: true` (renderer.ts:113) and copies right after the render in frame() (main.ts:2112), so it is safe either way. A 木梳戗 click showed the teeth in the magnifier and on the cloth at once; Undo restored it.
   - Stage change / narrow: setStage hides the overlay (main.ts:1510); frame() hides it below 760 px; idle/fading make it transparent and dots unclickable (style.css:609–610). Narrow ② stacks as before, no line (live 390 px).
   - Pointer events: container `pointer-events:none`, only `.dot` is `auto`; dots are siblings of the canvas, so a dot click does not start a pan/pick.
4. 禁止伪造: pass. Line, ring, dots are UI markers placed from `targetAnchor`; the magnifier is a pixel copy of the real frame; the choice re-weaves through `applyChoice` + `rebuild`. Nothing drawn by hand.
5. 常量出处: pass. MAG / ZOOM / FADE_OUT / GUIDE_COLUMN are layout values. No new numbers in copy (see nit 4).
6. 测试与构建: `npx tsc --noEmit` clean; `npx vitest run` 16 files / 181 tests pass; `npx vite build` ok (chunk-size warning only).

**must**: none.

**should**
1. guide.ts:146–158 (`targetAnchor`, region): "the cell nearest the centre of mass" lands on the rim of a hole for a region with holes. On the demo cloud the first place (the cream cloud, "1 / 8") anchors at css (329.7, 352.7), right on the edge of the brown ring, and the dots for the ring boundary (331, 353) and the grey block (340, 349) sit on top of the current ring (live). The line seems to point at the brown ring, the magnifier shows cream/brown/grey, and two 12 px dots overlap each other and the ring, so they are hard to click — the very "which place?" confusion the user wanted gone. Fix: anchor at the region's most interior cell (max distance to any other region, a two-pass chamfer distance transform over the bbox; ties toward the centroid), and/or in `overlayFrame` nudge dots that fall within ~16 px of the current ring or each other. Add a test that a large ground region with a hole anchors ≥ k cells from its border.
2. main.ts:727 + 648: the new visible Undo in ② shares the drawing undo stack. On a visitor who drew in ①, Undo is enabled on arrival at ② and its first press undoes a brush stroke (the pattern changes under the guide, selection resets). Undo existed by keyboard before, but a button labelled in the ② column reads as "undo my last choice". Fix: enable it only while the top snapshot is a ② change (e.g. record `undoStack.length` on entering ② and disable at or below it), or label/limit accordingly.

**nit**
1. guide-overlay.ts:98–114: during the fade-out the dots move at once (the new current's dot vanishes, the old current's dot appears under the fading ring). Consider holding `syncDots` until the move ends, or fading `.dots` with the line.
2. guide-overlay.ts:110 / main.ts:665: every dot has the same accessible name ("Ask about this block/boundary"); screen-reader users cannot tell them apart. Add the index or colour name (e.g. "Ask about block 3 of 8"). `#guide-lines` is also not in `syncInert`'s list (main.ts:1497), so dots stay keyboard-focusable while idle.
3. technique-guide.ts:174–177: the region chip is the region's own colour; for the cream cloud it is near-white on the moon-white column (barely visible in the screenshot). A 1 px ink border at this size would help. Also `.where` keeps stale content when there is no target.
4. main.ts:816: "1080p | 4K" was not in the user's Keep list; it is a control value, so allowed, but it is the one visible number on the leaf. The size buttons also lack `aria-pressed` (mode/view/mount have it).
5. main.ts:1307: at the end the play line says "Weave again" (the user asked for Pause / Resume). Reasonable, but mention it.
6. style.css:650–651: the hidden mode-note is only `opacity:0; max-height:0`; screen readers still read it in Row by row. Add `visibility:hidden` (with a delayed transition) when not `.shown`.
7. Dead CSS now: style.css:177–179 and 555–557 (`.panel .hint`), 212 and 344 (`.panel .size input` — `.size` is now a button pair). Harmless.
8. style.css:621–624: the leaf has a fairly strong drop shadow (0 18px 44px, 0.28) on the dark weave stage; it reads as a floating card rather than a page. Consider a lighter shadow; the user asked for no boxes.
9. guide-overlay.ts:74–76: the first appearance on entering ② is instant (display:none → shown), not a fade like later moves.

**Not verified**: the 760–1000 px range for the boundary's three-column cards (arithmetic: cards ~60–85 px wide at 760 px); reduced-motion live; the ③ panel's recede-on-approach timing with a real pointer; the weave animation in a foreground tab.

**Blockers**: none.

## DONE · ② leader-line layout, ③ album-leaf panel (2026-12-21, Claude)

- **What:** ② cloth (left ~65%) + leader line + choices (right column 35%): the asked place stays lit; a fine line runs from `targetAnchor` through a 3× magnifier (copied from the GL frame in the same task) to "This block" / "This boundary"; other places are dots; moves fade out and in; a click weaves at once; Undo in the column. ③ panel as an album leaf: 通经断纬 spine, View / Weaving / Keep under small headings and fine rules, text options with a vermilion dot, thin sliders, Pause / Resume, the By block note only for By block. Exports follow the current view.
- **Review fixes:**
  - should 1: a region now anchors at its most interior cell (chamfer distance), not the rim of a hole; new test with a holed block.
  - should 2: ② Undo only undoes ② choices (floor set on entering ②).
  - nits: dots have distinct accessible names; `#guide-lines` is in `syncInert`; size buttons have `aria-pressed`; the hidden mode note is `visibility: hidden`; a lighter leaf shadow.
- **Left as is:**
  - The "1080p | 4K" size line, and "Weave again" at the end (both kept for function; noted to the user).
  - The first fade on entering ②.
  - Unused older CSS.
  - Two dots that overlap at the ring (the ring and its hole are both places).
- **Checks:** tsc, 182 tests and build pass. Browser 1600×1000: line, dots, magnifier, choose → cloth rebuilt at once, Undo. 390×844: stacked ② without a line (refits to the guide's height), ③ bottom sheet.

## REVIEW (launch details: dot spread, anchor depth, finish/flip fix, ?tour=1) — reviewer subagent, 2026-12-21

Scope: the uncommitted tree on v2-integration (README.md, src/main.ts, src/ui/guide-overlay.ts, src/ui/style.css, src/weave/guide.ts; new src/tour/guard.ts, src/tour/tour.ts, src/ui/guide-overlay.test.ts). Read the diff and the new files; checked every tour selector against index.html / src/ui/*.ts / main.ts; probed `targetAnchor` with a temporary vitest file (deleted afterwards). The tour itself was not played in a browser.

Checklist
1. 越界: pass. Only the declared files; no new dependency (package.json unchanged). The tour is a separate lazy chunk (`tour-*.js`, 6 kB).
2. 契约一致性: pass / n.a. No contract type changed; `targetAnchor` keeps its signature and cell-unit convention (row 0 at the bottom).
3. 边界情况 (temporary test, `computeRegions` + `targetAnchor` on solid blocks): 60×60 → (34.5, 9.5), 4.5 cells from the bottom edge; 11×11 → (10.5, 9.5); 4×30 → 1.5 from the edge (most interior, as specified); 1×1 and 1×20 → the cell itself; all inside the region. `spreadDots`: coincident dots split deterministically (test). Normal mode: guard listeners, `html.tour`, `#tour-*`, `tourHold` and the idleTick early return are all behind `TOUR` (guard.ts:11, main.ts:2013, 2033); idle and "Still there?" unchanged without `?tour`.
4. 禁止伪造: pass. The tour drives the real UI; the drawn cursor, ripple and URL are UI chrome, not cloth. Dots are UI markers.
5. 常量出处: pass. `ANCHOR_DEPTH`, the 18 px dot gap and the tour marks are layout/timing values, not craft facts. No unverified numbers in copy; the only new text is "kesi.alilinlab.com" (English).
6. 测试与构建: `npx tsc --noEmit` clean; `npx vitest run` 17 files / 184 tests pass; `npm run build` ok (chunk-size warning only). Missing: a test for the new anchor rule (should 7).

Selectors (all exist): `#idle .begin` index.html:57; `#left .swatches > :nth-child(i+1)` draw-panel.ts:70/151–164 (child i = palette i); `.main-tools button:nth-child(2)` = Fill (TOOLS order, draw-panel.ts:44–45); `#stepnav .next` index.html:28; `#guide .gcard[aria-label^=…]` technique-guide.ts:132–134; `#guide .next` technique-guide.ts:83; dot labels main.ts:671; `#viewbar .rush/.status/[data-t=backlit|flipped]` index.html:32–38; `.panel.weave [data-t=follow]/[data-v=off]` main.ts:801–802. Stage fades: every post-fade target uses `find`, which waits for `#guide`/`#left` to be displayed (the swap timer is due before the next `at` mark), so no click lands during `body.fading`. Recede: synthetic `pointermove` (pointerType mouse) bubbles to window, so panels un-recede (and lose `inert`) before the cursor arrives. Idle `touch` sees synthetic events (harmless, idle is off in tour). Click after a canvas drag goes to the canvas as in a real browser; the canvas has no click listener.

**must**: none.

**should**
1. tour.ts:301–305 + main.ts:2044: the orbit swing overlaps the Off-the-loom move. The click lands at ≈22.47 s and `setLoomView` runs 1.6 s (to ≈24.07 s), but `swing` starts at 23.5 s. While `loomMove` is live, frame() (main.ts:~2089) overwrites `orbit.yaw` every frame, then the swing, which captured a stale `y0`, takes over, so the camera snaps at ≈24.1 s in the recording. Fix: in the `swing` hook, wait until `loomMove === null` before setting `t0`/`y0`, or apply the swing as a per-frame delta (`orbit.yaw += Δ`). Another option is to move the mark to ≥24.2 s and shift the later marks.
2. tour.ts:88–101: synthetic hover is incomplete. Only `pointerover`/`pointerenter` go to the leaf element. No `mouseover`/`mouseenter`/`mouseout`/`mouseleave` are sent, and no events go to the ancestors. As a result:
   - technique-guide.ts:140 uses `onmouseenter`, so the 12.9 s "搭梭 hover" beat changes nothing (the note stays).
   - The viewbar's `pointerenter`/`pointerleave` (main.ts:1093, 1097) never fire.
   - CSS `:hover` never applies to synthetic events (no card lift and no dot halo in the take).
   Fix: in `moved()`, diff the ancestor chains of the old and new targets. Send `pointerout`+`mouseout` and `pointerleave`+`mouseleave` to each exited element, and `pointerover`+`mouseover` and `pointerenter`+`mouseenter` to each entered one. If the hover look matters, also toggle a `.tour-hover` class that mirrors the `:hover` rules.
3. tour.ts:33–46 and main.ts:2034: a failed step leaves the page unusable. `find`/`$` throw, the promise has no `.catch` (unhandled rejection), and then:
   - guard.ts:22 keeps swallowing all trusted input for good;
   - `html.tour` keeps the system cursor hidden;
   - `tourHold` stays true;
   - `#tour-cursor` stays on screen.
   It is easy to trigger: `?tour=1&idle=0` hides `#idle .begin`, so `find` throws after 2 s. Fix:
   - export `releaseTour()` from guard.ts (remove the listeners and the class);
   - in main.ts, `.catch((e) => { console.error(e); tourHold = false; releaseTour(); document.getElementById('tour-cursor')?.remove(); })`;
   - call `enterIdle()` when `TOUR` whatever `?idle` says (main.ts:2028).
4. tour.ts:241–246: the stalk stroke is not frame-independent. `to(x, y, 34)` sends a `pointermove` every rAF at eased in-between points. `paintStroke` (drawing.ts:276) stamps per segment, so the stamp positions depend on frame timing, and painted cells at the stalk's edge can differ by a cell between plays or machines (and with them regions, slits and the record card). Fix: during the stroke, send exactly one move per path vertex (set x/y, `paint()`, `moved()`, then await one rAF), so the segmentation is always the 24 path segments.
5. tour.ts:79 + main.ts:1640: the synthetic events use `pointerId: 1`. Firefox's mouse pointerId is 0, so `canvas.setPointerCapture(1)` throws NotFoundError and the brush handler aborts before `stroke` is set: no stalk. Chrome and Safari use 1 (capture is a no-op there). This comes from known browser behaviour; not run in Firefox. Fix: say "Chrome" outright in the README recording line, or wrap the capture in `try { … } catch {}`.
6. guard.ts:18–21: drag and drop is not swallowed. A real file dropped on the window reaches image-input.ts:42–55 and replaces the drawing mid-take. Add `'dragenter', 'dragover', 'dragleave', 'drop'` to the list.
7. src/weave/guide.test.ts:135–148: no test pins the new ANCHOR_DEPTH rule. The holed-band test passes under the old "most interior" rule too (its maximum depth is 5). Add a hand-checked case: a 40×40 solid block anchors 4–6 cells from its nearest edge, and a 4-wide strip falls back to its most interior cell.

**nit**
1. guide.ts:186–192: the ±0.5 tie window is not transitive. A chain of "within 0.5 of the current best, closer to the centroid" replacements can drift past the true depth, and the result depends on scan order. Fix: two passes. First find `minOff`, then pick the cell nearest the centroid among those with `off ≤ minOff + 0.5`.
2. guide.ts:181–192: on a large block the anchor is the midpoint of the bottom edge band (60×60 → 25 cells below the centre), because the rows are scanned from row 0. That is fine, but the README's "5 in from its edge" could say "the edge nearest the centre, lower side first".
3. tour.ts:316–319 / main.ts:2130: if the weave has not ended by 27.4 s (Finish now hidden, or a slow machine), the hook calls `showFinish()` while the weave is still playing. When it does end, frame() calls `showFinish()` again (`tourHold` is false by then), which restarts the camera move and the card. Fix: in the hook, set `weaving.playing = false` and call `endDirected()` first, or call `holdFinish(false)` only after the weave has ended.
4. guard.ts: after a successful run, input stays swallowed (by design). The real pointer's CSS `:hover` still shows under the hidden cursor. Add a line to the README recording note: "keep the mouse outside the page area; reload without ?tour=1 to use the piece".
5. guide-overlay.ts:71/98: during the 300 ms `.moving` fade, the dots are kept clear of the *new* ring while the old ring is still drawn. Harmless.
6. tour.ts:273: the dot is found through the text "a boundary, place 4 of", which is coupled to `placeLabel` (main.ts:671). The fallback is silent. Add a `console.info` when the first match misses.

**Not verified**: a live 30 s play at 1920×1080 (timing marks, the fill landing on the red curl via `cellOf`, the 掼 card existing for the first place, the `Finish now` timing); Firefox; reduced motion.

**Blockers**: none.

## DONE · launch details and ?tour=1 (2026-12-21, Claude)

- Should 1: `swing` now waits until the move off the loom has ended (it reads the camera yaw only then); the swing is 0.8 s and Turn over moved to 26.0 s.
- Should 2: the drawn cursor sends pointer and mouse over/out/enter/leave along the whole ancestor chain, as a real mouse does; `.tour-hover` stands in for `:hover` (style.css, tour-only rules).
- Should 3: `releaseTour()` (guard.ts); a failed step logs `tour stopped:`, gives input back, clears `tourHold` and removes the drawn cursor. The tour always starts on the first screen, whatever `?idle` says.
- Should 4: the stroke sends exactly one move per path point (34 ms apart), so the cells painted don't depend on frame rate.
- Should 5: README says Chrome (pointer id 1).
- Should 6: drag/drop events are swallowed during the tour.
- Should 7: test pins the anchor depth (40×40 block: 4–6 from the edge; 4-wide strip: its middle).
- Nit 1: anchor ties picked in two passes (best depth, then nearest the centre). Nit 2 / 4: README wording. Nits 3, 5, 6 left (the weave always ends before 27.4 s in the scripted run; harmless fade overlap; fallback match is fine for the fixed script).
- Verified live at 1920×1080 in the browser pane: no mark late, script done in 29.2 s, address at 30.3 s from load; ① stalk + gold curl, ② 掼 / 长短戗 / next boundary / 搭梭 hover, ③ "Waiting for the block below", "Shuttle change", "Slit", then 戗 / 掼 on the following camera; off the loom, orbit, backlit, turn over; finish settles on the front. tsc clean, 185 tests, build OK.

## REVIEW (phone-width ① Draw: bottom sheet + step line) — reviewer subagent, 2026-12-21

Scope: the uncommitted diff on v2-integration (src/ui/style.css:669–674, src/main.ts:366). Read the diff and the surrounding cascade (#left at style.css:161, 319–331, 395, 621; #stepnav at 412, 458–465; idle 442; finish 506–515). Measured with `vite preview` in the browser pane (emulated touch phone) at 375×667, 390×844, 430×932, 320×568, plus ② and ③ at 390×844 and the desktop pane (935×734).

Checklist
1. 越界: pass. Two files, CSS + one line of `fit()`; no dependency.
2. 契约一致性: n.a. No data or contract change.
3. 边界情况 (measured): ① sheet / step line / camera inset top edge, in px from the top. 375×667: sheet top 399 (content 268 < 46vh 307), step line 324–352, cloth limit 304. 390×844: sheet 572, step line 419–448, cloth limit 400. 430×932: sheet 650, step line 467–495, cloth limit 447. 320×568: sheet 314, step line 270–299 at x 4–316 (fits, 4 px spare), cloth limit 251. The step line cannot overlap the sheet: the sheet is capped at 46vh (box-sizing border-box, style.css:16) and the line sits at 46vh + 8 px. The cloth keeps ≈19–20 px clear of the line at every size. ② narrow: #left `display: none` (style.css:254), unchanged. ③ narrow: sheet at the bottom with radius 0, as before. Desktop: #left at 14/76 with an 8 px radius, step line 14 px and wrapping as before. All new rules are inside `max-width: 759px`, and the `fit()` change is in the `narrow` branch only. Idle (style.css:442) and finished (510) still hide #left; untouched.
4. 禁止伪造: n.a. Layout only.
5. 常量出处: n.a. The 56 px / 13 px values are layout values, not craft facts.
6. 测试与构建: `npx tsc --noEmit` clean; `npx vitest run` 17 files / 185 tests pass; `npm run build` OK (chunk-size warning only). No test (layout; checked by measurement).

**must**: none.

**should**
1. style.css:463 vs main.ts:366: two different units for the same line. The step line is placed with `46vh`, but `fit()` reserves `canvas.clientHeight * 0.46`. On iOS Safari or Android Chrome with the toolbar showing, `vh` is the *large* viewport, so the line sits up to ~0.46 × the toolbar height (≈35–40 px) higher than the camera expects. That eats the ≈20 px margin and can put the line over the bottom of the cloth. The sheet's own `max-height: 46vh` (style.css:325) has the same mismatch (older code). Fix: use `dvh` for both narrow rules (`bottom: calc(46dvh + 8px)`, `max-height: 46dvh`, with the `vh` line kept first as a fallback). `canvas.clientHeight` already tracks the dynamic viewport. Not tested on a real phone.

**nit**
1. On tall phones the step line floats well above a short sheet: 124 px of empty band at 390×844 and 155 px at 430×932, because the sheet's content (~270 px) is shorter than 46vh. It reads as detached. If that matters, pin the sheet's height on ① (`body[data-stage='draw'] #left { height: 46vh }`), or place the line from the sheet's measured height. Design call.
2. style.css:674: `top: auto; left: 0; bottom: 0; border-radius: 0;` on the ③ rule now duplicates line 671. It can drop to the background/padding only. The root cause is the unscoped `#left { left: 14px; top: 76px }` at style.css:395. Moving it into `@media (min-width: 760px)` would make both overrides unnecessary (optional cleanup).
3. At 320 px wide the nowrap line has 4 px to spare. Any longer copy in `STEP_TEXT.draw` (main.ts:1446) will clip on both sides (centred with translateX). Worth a comment by the strings.

**Not verified**: real iOS/Android devices (dynamic toolbar, safe-area inset at the bottom of the sheet), landscape phones, and the `?tour=1` run (desktop only, unaffected).

**Blockers**: none.

## DONE · phone-width ① and the tour's last frame (2026-12-21, Claude)

- Found at the production check: on phones ① pinned its panel over the cloth (the unscoped `#left` rule at style.css:395 beat the narrow rule). Now a bottom sheet in every stage; ① keeps its step line on one line, and the camera fit leaves room for it.
- Should 1: `dvh` after the `vh` fallbacks for the sheet height and the step line, so they match `canvas.clientHeight` under mobile toolbars. Nit 3: comment by `STEP_TEXT.draw`. Nits 1–2 left (design call; a later cascade cleanup).
- Tour: the cursor closes the view menu after Turn over, so the last frame is clean. Re-timed at 1920×1080: no mark late, done in 29.2 s.

## REVIEW · Submission phase A (2026-12-21, review subagent)

Scope: the uncommitted tree on v2-integration (README.md, docs/SPEC.md, index.html, package.json, src/interact/orbit.ts + test, src/main.ts, src/tour/tour.ts, src/ui/draw-panel.ts, guide-overlay.ts, recede.ts, style.css, src/weave/drawing.ts, new scripts/check-anon.mjs). Read the diff and the code around it; searched `dist/` with a separate script; ran the production build in the browser pane (`vite preview`, emulated viewports) at 390×844, 375×667, 667×375, 844×390, 1024×768, 1440×900.

Checklist
1. 越界: pass. Only files phase A needs; no new dependency.
2. 契约一致性: pass / n.a. No contract type or layout changed; `DEFAULT_THREADS[0].en` is a label only.
3. 边界情况: checked live: Begin pressed during the 500 ms cloth→loom swap (lands on a clean ①, no error); a simulated 95 s absence returns to the finished cloth; ③ afterwards opens front-lit on the loom. Small and landscape viewports: see must 1, should 1–3. `turnTo` with zoom: read through, turning, zooming about a point and turning back stays consistent.
4. 禁止伪造: pass. The idle cloth is the real build; the lamp is a light intensity (`IDLE_BACK_LIGHT`), marked as a visual choice.
5. 常量出处: no new craft constants. First-screen copy: see should 4.
6. 测试与构建: `npx tsc --noEmit` clean; 17 files / 187 tests pass; `npm run build` passes, including check-anon.

Anonymity: no author trace found in what is served.
- `dist/` (index.html, 3 js, 1 css): no author name or alias (either order, Chinese or Latin), e-mail, personal domain, GitHub account, local path, project id or source map. Names present are third-party licence notices only (lil-gui, Mediabunny). The seal reads 缂丝. Title and head have no author meta.
- Production `window.kesi` has only `loadLoom`; `kesiIdle` is absent. Console text is neutral (`tour: …`, `video … MB`, also with `?debug=1`).
- Export names are `kesi-*`. The record-card PNG has only IHDR/IDAT/IEND chunks (checked). The MP4 sets no tags; Mediabunny writes its own handler name (code reading; no video exported).
- Share uses `location.origin`, so it is neutral on a neutral host. The tour address is not drawn on localhost or `*.vercel.app`.

**must**
1. index.html:54–59 + style.css:429, 710–714: on a phone held sideways the first screen cannot be left. At 844×390 the two new lines push Begin to y 397–437, below the 390 px viewport. `#idle` is fixed and does not scroll, and Enter is the only other way in, so a touch visitor is stuck. With the text cut back to about its old length, Begin sat at 256–295. Fix: a `max-height` rule (smaller top padding and type, or a wider text column), or let `#idle` scroll with pointer events on.

**should**
1. main.ts:260–264, 279–290 + orbit.ts:147–160: below 760 px wide and in landscape, the insets exceed the height, `ah` clamps to 1 px and the camera backs off until the cloth disappears. Seen at 667×375: the first screen shows only words. By the same arithmetic the finished screen reserves about 558 of 375 px. Fix: cap top + bottom insets at a share of the height, or use the side-by-side layout in landscape.
2. main.ts:245–256: on narrow screens `loomOrbit` shifts the loom but does not fit its size to the free height. At 375×667 the loom's top beam runs through Begin on the first screen and touches the headline on the finished screen.
3. main.ts:389 / technique-guide: on phones, opening Fine-tune in ② makes the sheet taller but the cloth is not refitted, so "This block" and the question lie over the dark cloth and are hard to read (seen at 375×667 and 390×844). Likely older than this diff, but the 44 px rows make it worse. Fix: refit on the `details` toggle, or give the sheet a ground.
4. index.html:56: "every block of colour has a shuttle of its own" does not match the record card, which says 24 shuttles for the sample's handful of blocks (C7 counts one per continuous run). "A slit stays open" is also unqualified, although ② offers 搭梭, which closes it (kesi-reference §1). Shuttle allocation is not sourced in kesi-reference (§8 leaves it open). Suggest "at least one shuttle of its own" and "a slit stays open unless the weaver joins it", and add the shuttle statement to the to-verify list.
5. scripts/check-anon.mjs:12–13: it can miss traces. It has no pattern for the author's Chinese name, e-mail addresses, the reversed name order, or general local paths (`/Users/`, `file://`), and cannot see text inside compressed images or encoded strings. It also cannot see the host name: Vercel's generated deployment addresses can contain the account or team name. Add the patterns, and make "open the exact submission address signed out, check host, redirects and access" a manual step.

**nit**
1. tour.ts:375: only `*.vercel.app` suppresses the closing address. A neutral custom domain would be drawn into the recording, which must carry no address. Consider an allow-list of the public site's host, supplied without putting its name in the bundle, or a URL flag.
2. recede.ts:50–63: on the finished screen a pointer left resting on or near the panel (e.g. after moving Speed) keeps the panel over the left of the cloth until it moves. Also, Tab no longer brings the panels back there, against the comment at line 34. By reading.
3. main.ts resize(): a resize during a live `loomMove` leaves the old target, so the camera settles on the old framing. Older code, but the insets now matter more.
4. technique-guide.ts:140: a card's longer note shows on hover or focus only; by touch it appears once the card is chosen (undoable, and the short gloss is always visible).
5. main.ts:2137: with `?idle=0` the first screen's words and a dead Begin show until the script has loaded.

**Not verified**: real phones or tablets, and Safari / Firefox; the actual submission address (none exists yet), its headers and access; an exported MP4's bytes; the 20 s fade timed live; the idle loop's own off-loom move and exiting during it (by reading only: `endIdleCloth` clears it); a full `?tour=1` run at pace (the background tab was throttled, marks ~30 s late, so its timing and last frame say nothing); reduced motion.

**Blockers**: must 1.

## DONE · Submission phase A (2026-12-21, Claude)

- Review must 1 fixed: on a phone held sideways the first screen is side by side and Begin is in view (844×390, 667×375). The finished screen is side by side there too. ①②③ need the height, so they ask to turn the phone upright (touch, landscape, under 480 px high).
- Should 1–3: whatever is kept free, the cloth keeps at least 30 % of the height; the loom steps back when the free height is small; Fine-tune in ② refits the cloth and the choices scroll on their own ground.
- Should 4: first-screen copy and the ③ panel's line now say each colour block has "its own shuttles", and that a slit opens "unless the weaver joins it".
- Should 5: more patterns in check-anon (reversed name, e-mail, local paths). The Chinese name is still missing there (TODO: the author supplies it). It cannot check pictures or the address: the live address is checked by hand, signed out.
- Nit 2: Tab brings the panels back on the finished screen. Nits 1 and 3–5 left.
- Timed: panels fade 20 s after the last input. `?tour=1` was replayed at 1920×1080 before the review fixes (29.2 s, no late mark), not after them.
- Not verified: a real phone or tablet; the iOS Simulator (Xcode is not set up on this machine); Safari and Firefox.

## REVIEW · Submission phase B (2026-12-21, review subagent)

Scope: the uncommitted tree on v2-integration, tracked and untracked (index.html, package.json, src/boot.ts, src/main.ts, src/kiosk/*, src/ui/debug.ts, fonts.css, style.css, src/assets/, public/, kiosk/, scripts/*, docs/KIOSK.md, README, SPEC). Read the code; ran the checks and `kiosk-test.mjs`; wrote headless probes against copies of `dist-kiosk/` and against `dist/`, outside the repo.

Checklist
1. 越界: pass. Only files phase B needs; no new dependency.
2. 契约一致性: n.a. No contract type or layout changed.
3. 边界情况: checked live: "Finish now" once, 47 times in a row, and after progress was dragged to the end; video export cancelled; slowest speed left behind (idle after 90.5 s); Fine-tune left open in ② (idle after 89.5 s, closed again); the piece's process crashed (open again after 12 s); a long first frame; an encoder that never answers; four context losses on an ordinary visit.
4. 禁止伪造: pass. The recording is the piece's own export and says that it is a recording.
5. 常量出处: no craft constants; the new numbers are timings.
6. 测试与构建: `tsc --noEmit` clean; 18 files / 191 tests pass; `build` and `build:kiosk` pass with both checks; `kiosk-test.mjs` 19 of 19.

Outside kiosk mode: `?idle=0`, `?debug=1` and `?tour=1` load without script errors, with none of the kiosk buttons.
Anonymity: no author trace found in `dist/` or `dist-kiosk/`. The video's tags are only `VideoHandler`, `Lavc libx264` and x264 settings (ffprobe, strings).

**must**
1. main.ts:2159 and 2298–2301, exporter.ts:103 and 106: an export that never ends holds the stand for good. If the video encoder stops answering, the page goes on drawing and beating, `exporting` counts as someone being there, and Cancel is read only between frames. Probe (encoder stubbed to never answer): "Exporting…" stayed after Cancel and for the 65 s watched, with no restart; by the code nothing ends it. This is the "page is stuck" case that phase B has to recover from. Fix: in kiosk, restart when export progress has not moved for about 30 s.

**should**
1. watch.ts:70 + KESI.html:55, 65: slow computers can be restarted falsely. The page beats before its first frame is drawn, and the shell takes any beat as "started", so the 45 s loading allowance becomes 12 s. Probe (first frame blocked for 15 s, after the first beat): restarts at 14, 28 and 42 s, the recording at 56 s, and never the piece. A slow first shader compile would do the same. Fix: send the beat with whether a frame has been drawn. A single block over 12 s later on also restarts, in front of the visitor.
2. main.ts:1120, 1155: pressing "Finish now" again slows it down, because each press spreads what is left over another 2.5 s. One press: 2.6 s; pressing repeatedly: 7.9 s. Fix: ignore presses while `director.rush` is set.
3. main.ts:2013 `resetVisitor`: the speed slider is not reset (still 0 for the next visitor in the probe). Once that visitor touches progress or order, the weave runs at 0.5 steps/s and looks stopped. KIOSK.md:44 says everything goes back to its default.
4. watch.ts:60: on ordinary visits a lost context now reloads the page without asking, and the visitor's drawing is gone (seen). After the fourth loss within 3 minutes the page says that the browser could not start WebGL2, which is not true (fallback.ts:17). Phones can drop the context of a page in the background. Fix: outside kiosk, keep the drawing or offer a reload, and reword the line.
5. start-mac.command:18, start-windows.bat:15: `--disable-session-crashed-bubble` is not in the Chrome 161 binary; `--hide-crash-restore-bubble` is. After a power cut "Restore pages?" may lie over the piece. `--disable-pinch` and `--overscroll-history-navigation` are not in the Mac binary either (the page blocks pinch itself).
6. start-mac.command, start-windows.bat: nothing stops a second copy (login item plus a double-click). By reading: the second Chrome hands its page to the first and exits, so the script opens another window every 5 s. In headless a second start on the same profile did exit at once. Fix: a lock, or a check for a running copy.
7. KIOSK.md:26: from macOS 15, right-click → Open no longer passes Gatekeeper for a file marked as downloaded; it is System Settings → Privacy & Security → Open Anyway. Also add "save one file during setup": macOS may ask for access to Downloads on the first save, in front of a visitor.
8. public/font-licenses.txt:7: the notice for Noto Serif SC ("Copyright 2012 Google Inc.") is not the one in the shipped font, which says "(c) 2017-2024 Adobe (http://www.adobe.com/)". The OFL asks for the font's own notice.
9. watch.ts:22–43, main.ts:2072: `?kiosk=1` on a website reloads from the server on every restart and every 4 hours. If the network is down at that moment the browser's error page stays, with nothing to recover it. KIOSK.md §3 should say that a website is not for unattended use.

**nit**
1. KESI.html:47: the count is cleared when the recording starts, so a piece that always hangs gets four more tries every 5 minutes (about 1 to 3 minutes of a dead screen each time). One failed try could go straight back to the recording.
2. mode.ts:10: `?kiosk=1` inside any other frame counts as being in the shell, so nothing answers its restart or fallback messages.
3. Chrome may refuse 3D to a page after repeated GPU resets; the recording then plays sooner than KIOSK.md §4 says. `--disable-domain-blocking-for-3d-apis` exists in Chrome 161. Not tried.
4. KESI.html itself has no guard: if its own process dies, Chrome stays open and the start script does not notice.
5. fetch-fonts.mjs:19 does not read CSS, but check-offline.mjs does: a Chinese character used only in CSS fails the build, and running the script again does not help.
6. `dist-kiosk/` holds the 9 MB video twice; the copy in `app/assets/` is used only when the shell is not.
7. kiosk-test.mjs:166: on a time-out it exits without closing its browsers. Two from a 22:44 run (pids 18082, 18084) were still running at 22:59; left alone.
8. Saved videos (37 MB in the test) pile up on the stand's disk; KIOSK.md §6 lists this as open.

**Not verified**: any headed Chrome, so also `--kiosk` itself, the download bubble or prompts over the piece, the restore bubble and a double start; Windows (`start-windows.bat` read only: quoting and block syntax look right); the Mac script with real Chrome (with a stand-in browser its arguments survive spaces, an apostrophe, `$`, `&` and `#`, and it reopens after closing); real touch; a slow computer; real sleep and wake; a hidden window; a day of running and memory growth; the 4-hour refresh and the 5-minute retry (by reading); a paused weave going idle (by reading); a full `?tour=1` run; Safari and Firefox; the Cormorant and Plex notices against their upstream licence files.

**Blockers**: must 1.

## DONE · Submission phase B, exhibition mode (2026-12-21, Claude)

- `?kiosk=1` and the offline package (`npm run build:kiosk`), as in docs/KIOSK.md. New entry `src/boot.ts`; fonts shipped with the piece; `check-offline` in every build.
- Review must 1 fixed: on a stand, an export that has not moved for 30 s stops the heartbeat, and the piece restarts (tested with an encoder that never answers).
- Should 1: the first heartbeat comes with the first picture; a slow start gets up to 50–60 s, silence later 20 s (tested with a 22 s first frame). Should 2, 3: "Finish now" pressed again does nothing; the speed goes back to its default. Should 5–9: launcher flags and lock, Gatekeeper and Downloads notes, the font's own copyright line, `?kiosk=1` on a website described as not for unattended use.
- Should 4, partly: an ordinary visit still reloads when WebGL is lost, because the picture cannot be brought back in place and the drawing goes with it; the message after repeated losses is now the right one.
- Found after the review, by running all scenarios at once: after a hang the new frame was often put into the same hung process and never answered. The shell now writes the piece into the frame (`srcdoc`) and waits 3 s; the launchers also ask Chrome for one process per document. Before: 12 of 12 failed under load; after: all recovered, also two hangs in a row.
- Nits left: after the recording a piece that always hangs is tried again every 5 minutes; nothing recovers the shell page if its own process dies; saved videos pile up on the stand's disk (KIOSK.md §6, Ali decides).
- Not verified: headed Chrome in `--kiosk` on a real stand, a second computer, Windows, a real touch screen, a full day, the 4-hour refresh and the 5-minute retry (read only).

## REVIEW (submission phase C) — reviewer subagent, 2026-12-22

Scope: the uncommitted tree on v2-integration (README, SPEC, kesi-reference, kiosk/mode, main.ts, tour/*, style.css, craft-constants, guide.ts, findings.test.ts, submission-shots.mjs, docs/submission/). Read the diff and the code around it; looked at all seven jpgs; ran `tsc` and `vitest`. No build, browser or kiosk test (running elsewhere at the time).

Checklist
1. 越界: pass, with should 6 (kesi-reference.md needs the user's yes). No new dependency, nothing new for visitors except the changed 搭梭 note.
2. 契约一致性: n.a. No contract type or layout changed.
3. 边界情况: a small script on the sample cloud, counting rows woven as a single segment: 56 of 150 (must 1). A failed tour step, a weave that is not finished in time, and `?kiosk=1&tour=long`: by reading.
4. 禁止伪造: pass. The three ways are real rebuilds (`applyChoice` + `rebuild`) seen from one camera; `showCloth` shows the real build. `reweave('slit')` then 搭梭 in ② leaves the choices as the first pass made them.
5. 常量出处: pass for the constants. Copy: must 1, should 2–4.
6. 测试与构建: `tsc --noEmit` clean; 19 files / 195 tests pass. Build not run.

**must**
1. ABSTRACT.md (first paragraph "No thread of colour crosses the whole cloth"; 50-word summary "no weft crosses the whole cloth"), long.ts `opening()` first caption, VIDEO-SHOTLIST 0:00: not true of the work itself. In the sample cloud 56 of 150 rows are one ground-coloured segment from edge to edge, visible in every picture and in 1-loom.jpg, where that sentence also stands on the first screen. The rule is that a weft turns back where its colour ends. Fix: "each weft turns back where its colour ends" or "no weft has to cross the whole cloth"; the same sentence in index.html; retake 1-loom.jpg afterwards.
2. images/4-weaving.jpg: interface text is left in the picture, half faded: "Each block waits only for the cloth beneath it." at about x 215–600, y 760 of 3840×2160. Cause not traced; the `bare()` rule in submission-shots.mjs did not hide it fully at that moment. Fix: use another of the nine frames, or hide the notes as well and wait for their fade; look at the frame at full size.

**should**
1. images/3-choose.jpg and the ② part of long.ts: the 凤尾戗 card is in view, while SOURCES.md says the submission's pictures and video do not use it. Fix: correct the rule before taking them, or say "not chosen, but its card is visible".
2. ABSTRACT.md, third finding ("produce the same cloth", "The finished object does not show which was chosen"), and long.ts "any order the rules allow gives this same cloth": in the code this holds by construction. `buildFromDrawing` fixes colours, slits and joins before `buildSchedule` runs, and shuttle runs and tails come from the segments, not the order. The test shows that both orders cover every cell, not that woven cloth would be the same. Fix: "in our model".
3. long.ts, join caption: "the two wefts are tied across". Nothing is tied: each weft wraps a warp on the other side (SOURCES.md, and the new wording in guide.ts). Fix: "at intervals each weft wraps a warp across the edge".
4. long.ts back caption and ABSTRACT "two loose ends for every shuttle": SOURCES.md says there is no literature for thread ends, and one shuttle per run is our own count. The abstract's "we mark those as unverified" covers constants only. Fix: "in our rules", or name thread ends among the unverified points.
5. VIDEO-SHOTLIST.md, 30 s version: the comparison is given as 1:10–1:26. From the waits in long.ts the slit shot runs about 1:06–1:10.5, 长短戗 to about 1:15.5, 搭梭 to about 1:20.5; after that it is ② again. The cut would lose the slit shot. Fix: 1:06–1:20, and check against a recording.
6. docs/kesi-reference.md: changed (§4, §6, new §11). AGENTS.md asks for the user's agreement first; none is recorded in the repository. Ask, or record it.
7. long.ts `weave()`: if the weave has not ended after the 10 s wait, the tour goes on with unfinished cloth and still logs "done"; `clothKey` does not notice, because it reads the build, not the progress. Fix: log it, and add it to the shot list's console check.
8. images/: seven files, but SPEC §0.1 allows one representative image plus at most five for review. The two covers are alternatives; say in the docs which one is submitted.
9. EXHIBITION.md: the light box is 60 × 90 cm and shows "the exported 4K image", but the export is 3840×2160 (16:9). It does not fit 2:3 in either direction without a crop or borders. Fix: change the size, or plan a separate image.

**nit**
1. VIDEO-SHOTLIST.md leaves out two captions that are in long.ts: "2 · Choose how each part is woven…" (about 0:41, before 掼) and "Off the loom." (2:08). The fill caption comes at about 0:32, not 0:34; 掼 is clicked at about 0:46.
2. submission-shots.mjs: the output names differ from images/, and 5-back-and-slits.jpg is two shots side by side; the header mentions only the conversion to JPEG. Note the selection and the joining.
3. The pictures leave the stalk's edges open, while the video joins one, so the record card's numbers differ (504 slits in cover-b). Do not present them as one cloth.
4. EXHIBITION.md: "约 90 秒到 3 分钟" for one visit has no source; mark it as an estimate like the installation times.
5. ABSTRACT, SHOTLIST, SOURCES and EXHIBITION address the user by first name, and SHOTLIST names the public site. Fine as working notes; remove before any of them is sent.

Checked and in order: 47%, 912 / 1,953, 1 → 22 slits, 45 / 382, 221 → 265 and 57 → 140 / 136 (the last pair only against SPEC §6.8, it has no test); recovery times and file sizes in EXHIBITION against KIOSK.md; its installation times add up (3 h 15); build-up and take-down dates against SPEC §0.1; no invented prices. Abstract 493 words by `wc`, summary 49, five keywords. All eight techniques are in SOURCES with gaps listed. MARKS match the shot list apart from the points above. No browser frame, watermark, address or author name in the seven pictures; the only readable tag found is the encoder's (`strings`, first lines). The tour scripts load by dynamic import only with `?tour=1` or `?tour=long`; the new hooks exist only inside `if (TOUR)`; `?tour=1` keeps its script; `rewind` resets drawing, choices, view and light through `resetVisitor`; a failed step gives the page back.

**Not verified**: the long tour on screen, its look and its real timing (times above are added up from the waits); the split of the tour code in the built files; the literature behind SOURCES.md (not opened) and the call page; the pictures against the site they were taken from; `?tour=1` replayed; any real touch screen or exhibition equipment.

**Blockers**: must 1 and must 2.

## DONE · submission phase C (2026-12-22, Claude)

What changed after the review:
- must 1: the sentence is gone from the first screen, the abstract, the summary, the tour and the shot list; it now says that each weft turns back where its colour ends. `1-loom.jpg` was retaken without the words (the submission site still shows the old text).
- must 2: the frame had been taken before the `bare()` rule was corrected; retaken.
- should 1: SOURCES.md now says the 凤尾戗 card is visible but not used in the cloth. 2, 3, 4: "in our model" / "in this model" added; the join caption says the weft wraps a warp. 5 and nit 1: every time in the shot list is now measured from a run. 6: `kesi-reference.md` is back as it was; the corrections wait for the user's yes, and the constants' comments cite the literature directly. 7: an unfinished weave now stops the tour with an error. 8 and nits 2, 3: images/README.md. 9: light box 90 × 51 cm. nits 4, 5: done.

Found while testing: **a page without a size stopped the frame loop.** If the page was measured while its frame had no height, the canvas became 0 high, the magnifier of ② threw, and no further frame was drawn. It made one kiosk test run fail (6 of 23) and could have happened on a stand (the watchdog would have restarted it). `resize()` now ignores a size of 0 and the frame loop measures again until there is one. Reproduced by script before the change, gone after it.

Also: SPEC §6.8 corrected (57 → 228 was 戗 and 勾 together); `src/weave/findings.test.ts` pins the numbers the submission quotes; `?tour=long` (README).

Checks: see the commit; `?tour=long` 166.03 s, "the cloth is the one shown first".

Open: the 凤尾戗 rule against the literature; drawing the join from both sides (the cloth draws the left weft only); `kesi-reference.md` corrections; the phase B list of what needs real hardware.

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

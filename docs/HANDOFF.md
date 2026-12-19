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

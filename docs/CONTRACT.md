# KESI 数据契约

这份文件规定 `src/weave/`（Codex）和 `render/`、`interact/`、`ui/`（Claude）之间交换的数据格式。改动要走 `AGENTS.md` 里的 CONTRACT-CHANGE → ACK 流程。

| 版本 | 状态 | 说明 |
| --- | --- | --- |
| 1.x | 已实现（main `58e5b55` + Phase 4 两个分支） | §1–§2 记录现状 |
| **2.0.0** | **CONTRACT-CHANGE，等 Codex ACK** | §3–§8 是新增或修改的部分 |

约定：
- 所有网格都按行存储，row 0 在最下面，下标为 `row*warps + warp`。
- 竖直间隙数组的下标为 `row*(warps-1) + gap`，gap g 在 warp g 和 g+1 之间。
- 颜色就是 palette 下标。
- 所有函数都是纯函数，不修改输入；随机性只来自显式传入的 seed。

## 1. 现状（v1，供对照）

- `WeaveState`（`src/weave/state.ts`）的字段：
  - `warps`、`rows`、`cellAspect`；
  - `palette: Uint8Array`（sRGB，3·N 个字节，按 Lab L 从暗到亮排列，0 号最暗）；
  - `color: Uint8Array`、`flags: Uint8Array`、`woven: Uint8Array`、`segmentIndex: Uint16Array`；
  - `segments: Segment[][]`，`Segment = { start, end, color }`，end 不含。
- 状态纹理是 RGBA8UI：

| 通道 | 内容 |
| --- | --- |
| R | 颜色下标 |
| G | flags：bit 0–1 技法（Flat 0 / Outline 1 / Qiang 2 / Joined 3）；bit 2 SLIT_LEFT；bit 3 SLIT_RIGHT；bit 4 JOIN_LEFT；bit 5 JOIN_RIGHT；bit 6–7 空 |
| B | segmentIndex mod 256 |
| A | woven |

- 技法接口（Phase 4，Codex `df3dbfd`）：
  - `applyQiang(color, cellLab, paletteLab, warps, rows, cellAspect, opt) → { color, qiang, fallback }`
  - `applyOutline(color, paletteLab, warps, rows, opt) → { color, outline }`

## 2. v1 → v2 的不兼容改动

1. G 通道 bit 0–1 的技法字段放不下 v2 的技法，**改为不再使用**。技法挪到第二张纹理（§5）。过渡期里 Codex 继续按 v1 写这两位，渲染器在 Phase 4 迁移完以后不再读它们。
2. 缝的语义变了（§4.2）：`detectSlits` 的 minRun 默认改为 1。缝标记代表物理缝，不再代表「足够长的缝」。
3. `applyQiang` 和 `applyOutline` 的全局 ΔE 自动模式退为「图片起稿时的建议」。正式的技法来自用户的分配（§3.3）。

## 3. 输入

### 3.1 画布 Drawing（Claude 产出，Codex 消费）
```ts
interface Drawing {
  warps: number;            // 2..480
  rows: number;             // 1..300
  cellAspect: number;       // = 1 / rowRatio
  palette: Uint8Array;      // sRGB, 3·N, N ≤ 32；0 号槽 = 地色
  cells: Uint8Array;        // 每格的颜色下标
  source?: Float32Array;    // 可选：图片起稿时每格量化前的 Lab（3·warps·rows），给图片模式的戗算混合比用
}
```
- 画布的颜色顺序由用户决定，**不再保证按明度排序**。
- 「最深色」由 Codex 按 Lab L 计算，不再假设 0 号最深。0 号槽现在是地色。

### 3.2 色区与边界（Codex 产出，Claude 用来拾取和高亮）
```ts
interface Regions {
  regionId: Uint32Array;    // 每格一个，从 0 开始的稠密编号
  regions: Region[];
  boundaries: Boundary[];
}
interface Region { id: number; color: number; cellCount: number; bbox: [w0, r0, w1, r1] }
interface Boundary {
  id: number;
  a: number; b: number;     // 两个色区的 id，a < b
  vEdges: Uint32Array;      // 竖直边，每项为 row*(warps-1)+gap
  hEdges: Uint32Array;      // 水平边，每项为 row*warps+warp，表示 (row,warp) 和 (row+1,warp) 之间那条边
}
```
- 用四邻接连通。
- 同一对色区之间只有一条 Boundary，即使它们接触好几处。
- 色区和边界的 id 在同一张画布上是确定的；画布一改就重新编号。UI 要在重算以后按格子位置重新映射用户的分配（§3.3）。

### 3.3 技法分配（Claude 产出，Codex 消费）
```ts
type QiangSub = 'changduan' | 'mushu' | 'fengwei' | 'baoxin' | 'xushi' | 'hehua';

type RegionTechnique =
  | { kind: 'flat' }                                          // 平缂
  | { kind: 'guan'; colors: number[];                         // 2..5 种，由外往里
      stepWidth: number;                                      // 每级宽度，单位为经距
      from: number[] | 'all';                                 // 从哪些 Boundary id 开始量距离
      bias?: [number, number] }                               // 方向偏置，默认 [0,0]，TODO: verify
  | { kind: 'jie'; color: number; bandWidth: number; rings?: number }   // TODO: verify
  | { kind: 'qiang'; sub: 'baoxin'; edgeColor: number; coreColor: number;
      depth: number; tooth: number };                         // 包心戗：从轮廓往里过渡

type BoundaryTechnique =
  | { kind: 'outline'; color?: number; width: 1 | 2; side?: 'darker' | 'a' | 'b' }
  | { kind: 'qiang'; sub: Exclude<QiangSub, 'baoxin'>;
      bandWidth: number;                                      // 过渡带总宽，单位为经距
      tooth: number;                                          // 齿长或齿距的基准，单位为经距
      params?: Record<string, number> };                      // 各子类型自己的参数，见 §8

interface Assignments {
  regions: Map<number, RegionTechnique>;     // 没写的色区按平缂处理
  boundaries: Map<number, BoundaryTechnique[]>; // 一条边界可以同时有戗和勾
  seed: number;                              // 凤尾戗、虚实戗、线头的 hash 种子
}
```

## 4. 输出：BuildResult v2（Codex 产出）

### 4.1 结构
```ts
interface BuildResultV2 {
  state: WeaveState;                 // 沿用 v1 字段，color 为技法改色后的结果
  tech: TechLayer;                   // §5
  regions: Regions;                  // 来自原始画布（不是改色后的）
  runs: ThreadRun[];                 // §4.3
  tails: Tail[];                     // §4.4
  events: WeaveEvent[][];            // §6，按行
  stats: { segments: number; runs: number; tails: number; slits: number;
           slitsVisible: number; joins: number; perRow: Uint16Array };
}
export function buildWeave(drawing: Drawing, assign: Assignments, loom: LoomParams): BuildResultV2;
```

### 4.2 缝
- `slit[row*(warps-1)+g] = 1`，当且仅当这一行里 `color[w=g] ≠ color[w=g+1]`，并且这个位置没有被搭梭截断。
- `LoomParams.slitMinRun`（默认 1）只决定 `stats.slitsVisible` 怎么计数，以及标注里哪些缝算「长缝」，**不改变缝标记**。
- SLIT_LEFT 和 SLIT_RIGHT 的 flag 写法照旧。

### 4.3 梭子段 ThreadRun
```ts
interface ThreadRun {
  id: number;
  color: number;
  regionId: number;      // 改色之后的色区：一个掼级、一个戗齿、一段勾线都可能是单独的一段
  r0: number; r1: number; // 行范围，r1 不含
  segs: Uint32Array;     // 每行一项：这一行里的 segment 下标（对应 state.segments[r][k]），按行递增
}
```
- 第 r 行的某段和第 r+1 行的某段颜色相同、在横向上有重叠，就把它们连成同一段。
- 如果一段和上一行的好几段都重叠，只接横向重叠最多的那一段；平手时接左边的。这样每一段只属于一个梭子段。

### 4.4 线头 Tail
```ts
interface Tail {
  runId: number;
  end: 'start' | 'end';   // 梭子段的第一行或最后一行
  row: number;
  warp: number;           // 锚点在哪根经线：这一行那段的左端或右端，由梭子在这一行的走向决定
  color: number;
  seed: number;           // 由 hash(Assignments.seed, runId, end) 得到，决定长度、卷曲和方向
}
```
- `LoomParams.tailMode`：
  - `'run'`（默认）：每个梭子段 2 个线头。
  - `'segment'`：每一行的每一段 2 个线头。
- 默认值由用户确认，见 SPEC §3.5。

## 5. 第二张状态纹理 TechLayer（RGBA8UI，和主状态纹理同样尺寸）

```ts
interface TechLayer { data: Uint8Array }   // 4·warps·rows
```

| 通道 | 内容 |
| --- | --- |
| R | 技法种类：0 平缂、1 勾、2 戗、3 搭梭、4 掼、5 结 |
| G | 子信息：戗时是子类型（0 changduan、1 mushu、2 fengwei、3 baoxin、4 xushi、5 hehua）；掼时是级数下标（0 是最外一级）；结时是圈数下标 |
| B | 线头标记：bit 0 本格是某个梭子段起始线头的锚点；bit 1 本格是结束线头的锚点；bit 2 是戗 fallback（v1 的 `fallback` 掩码） |
| A | 这一格属于的 ThreadRun id mod 256。渲染器用它做沿线连续的染色抖动，取代 hash(row, segment)（VIDEO-ANALYSIS P2-02） |

主状态纹理的 R、B、A 通道不变；G 通道只保留缝和搭梭的位。

## 6. 决策事件 WeaveEvent

```ts
type WeaveEventKind =
  | 'run-start'      // 开一只新梭
  | 'run-end'        // 这只梭织完，剪线留线头
  | 'turn-slit'      // 在边界上折返，留下一个缝（1 行）
  | 'slit-long'      // 一条缝持续到 ≥ slitMinRun 行，也就是需要标注的长缝；每条缝只在开始的那一行记一次
  | 'join'           // 搭梭
  | 'qiang'          // 这一行进入或离开一段戗带（data.sub）
  | 'outline'        // 勾
  | 'guan-step'      // 掼换了一级（data.level）
  | 'jie';           // 结

interface WeaveEvent {
  row: number;
  pick?: 0 | 1;      // 这一行里的第几纬；不知道就省略
  kind: WeaveEventKind;
  warp: number;      // 事件发生在哪根经线（或 gap）上
  runId?: number;
  regionId?: number;
  data?: Record<string, number | string>;
}
```
- `events[row]` 先按 warp 从左到右排，再按 kind 在枚举里的顺序排。
- 数量上限：每行最多 64 条，超出的合并成 `{kind, count}` 汇总。合并规则由 Codex 定，在 ACK 时说明。
- 文案不在 weave 层。UI 用 `kind` 查中英文案。

## 7. 预览接口（技法卡片用）

```ts
export function previewTechnique(
  t: RegionTechnique | BoundaryTechnique,
  colors: [number, number] | number[],     // 预览用的颜色下标
  palette: Uint8Array,
  size?: { warps: number; rows: number },  // 默认 24×16
): BuildResultV2;
```
- Codex 内部生成一块小画布：左右两色、中间是一条斜边加一段曲边，这样台阶和缝都能看到。然后对它套用这个技法。
- 规则还没实现的子类型，返回平缂，并在 `stats` 里加上 `placeholder: true`。

## 8. 戗子类型参数（`BoundaryTechnique.params`）

| 子类型 | 键 | 默认（TODO: verify） |
| --- | --- | --- |
| changduan 长短戗 | `period`：长短一组的周期（经距）；`ratio`：短齿比长齿 | 6, 0.5 |
| mushu 木梳戗 | `pitch`：齿距（行数）；`length`：齿长（经距） | 2, 4 |
| fengwei 凤尾戗 | `minLen`、`maxLen`：笔触长度（经距）；`rootRows`：根部厚度（行数）；`density` | 6, 30, 3, 0.35 |
| xushi 虚实戗（P1） | `denseRows`、`sparseRows`：疏和密交替的行数 | 3, 3 |
| hehua 合花戗（P1） | `tooth` | 2 |

包心戗的参数在 `RegionTechnique` 里（§3.3）。

## 9. 变更记录

- 2026-12-18 · Claude · **CONTRACT-CHANGE 2.0.0**：新增 §3–§8，改动见 §2。请 Codex 在 `docs/HANDOFF.md` 里回复 ACK，或回复 NACK 加修改意见。没收到 ACK 之前，双方都不写依赖 2.0.0 的代码。

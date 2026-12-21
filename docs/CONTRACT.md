# KESI 数据契约 · 2.3.2

这份文件规定织造层（`src/weave/`）和渲染层、交互层、界面层（`render/`、`interact/`、`ui/`）之间交换的数据格式。目前是单 agent 模式（AGENTS.md）：改动不用等 ACK，但每次都要在下面的 CHANGELOG 里记一行，并写清理由。

## CHANGELOG

| 日期 | 版本 | 改了什么 | 理由 |
| --- | --- | --- | --- |
| 2026-12-18 | 1.x | 记录现状：main `58e5b55`，加上 Phase 4 的两个分支 | 第一次把接口写成文件 |
| 2026-12-18 | 2.0.0-draft | 新增画布、色区、技法分配、梭子段、线头、事件和第二张纹理 | v2 的使用流程与视频修正（SPEC v2） |
| 2026-12-18 | **2.0.0** | 定稿：① 格子状态从 `woven` 0/1 改成枚举 未织 / 已引纬 / 已压实；② 新增织造顺序 `order` 和调度 `Schedule`，织造顺序不再等于行号；③ 边界处理「留缝 / 搭梭」改成按边界指定；④ 统计口径按 SPEC §6.6；⑤ 新增事件 `wait-below`；⑥ 勾线颜色按 Lab L 计算，不再写死 0 号；⑦ 戗新增 `fallback` 输出 | 依据 Ali 的决定和 REGION-SCHEDULING 设计。⑥ 和 ⑦ 来自 Phase 4 的 review |
| 2026-12-18 | 2.0.1 | ① 代码层面的准绳改为 `src/contracts/`，这份文档只作说明；② 调度在「同一梭子段接着织」之后加「同色优先」；③ slitMinRun 范围 1–3；④ 新增 `previewTechnique` 的实现约定：已实现的规则跑真规则，其余返回占位 | Ali 对 C1–C11 的决定；分区推进设计已确认 |
| 2026-12-18 | 2.0.2 | ① `src/contracts/index.ts` 建立，类型与本文档逐项对齐；② 色区编号按首格扫描序（row 0 起、从左到右），边界按 (a, b) 排序编号；③ `previewTechnique` 改为接收九宫格卡片 `GridTechnique` 和两色 `[a, b]`，返回 `PreviewResult`（只含格子，不含整套 BuildResult），默认 24×11；④ 新增 `buildFromDrawing` 的 `pending` 输出与 `remapAssignments` | ③ 九宫格只需要格子图，跑整套 plan 浪费且预览格太高放不下；②④ 画稿改动后要让技法跟着色区走（Phase 2 实现时发现） |
| 2026-12-19 | 2.1.0 | ① `WeaveState.woven` 改为 `cellState`（0 未织 / 1 已引纬 / 2 已压实），主纹理 A 通道写 cellState；② 缝一律按物理缝标记（一行就算），`slitMinRun` 只过滤计数；渲染器删去「闭合边界」分支，只有搭梭会闭合；③ §9 戗参数改为由每条边界的 `bandWidth`、`tooth` 两个用户参数推出（见 §9 新表），`params` 只放专家参数；④ 戗齿和勾线格记录所属边界（owner），齿尖、勾线造成的缝按该边界的留缝 / 搭梭处理；⑤ `buildFromDrawing` 新增 `techKind`（TechLayer R 码）和 `counts`（SPEC §6.6 口径） | ③ SPEC §5.2 要求每格只露一到两个工艺参数（带宽、齿长）；新映射在默认值下与旧表的默认值一致（长短戗 长 6 短 3；凤尾戗 6–30）。木梳戗齿长由 4 改为齿长 3。①②④ 是第 3 阶段的规则实现。审查后补：齿按目标段共享（不再抹掉窄色区）；木梳戗齿长不受带宽限制；远景与 flat 模式也读 cellState |
| 2026-12-19 | 2.2.0 | ① §6 Schedule 已实现（`src/weave/schedule.ts`）：`buildSchedule` 返回 CONTRACT 的 Schedule 字段，另加 `runs`、每步的 `why` / `how`（为什么换梭、怎么选的下一步）、`blockedBy`、`stepRow/stepWarp/stepColor/stepRun`、CSR `cellStart/cells`、`events`；② H4 的「同一条戗带」落地为：同一行里，相邻两段之间的缝两侧任一格是戗格（TechLayer R = 2），这两段就是同一步组；③ 梭子段按 §4.3 实现（`src/weave/runs.ts`）；④ 动画时 cellState 由 CPU 按 order 和 k 改写主纹理 A 通道（§5.1 允许的两种做法之一），§5.3 的 R32UI 纹理暂不创建；⑤ 事件目前发 run-start、run-end、wait-below、join、slit-long，以及每个色区第一次出现的 qiang / outline / guan-step；turn-slit 太多，不发 | ①③ 第 4 阶段实现调度；② 原文「戗带范围」没有可计算的定义，用戗齿造成的边界是最小的可计算版本；④ 少一张纹理，远景和近景读同一个 A 通道，结果一致 |
| 2026-12-20 | 2.3.0 | ① §4.4 线头已实现（`src/weave/tails.ts`）：起点和终点都在该段的左端（每行 2 纬往返，梭子从左进、回到左），`seed = hash(Assignments.seed, runId, end)`；② HUD 显示「梭子段 runs / 线头 tails」（线头 = 梭子段 × 2，即 §4.5 `tails` 的口径；`WeaveStats` 对象本身还没有单独构建）；③ 线头的外形（长度、方向、卷曲、下垂、宽度）不进契约，是渲染层由 seed 推出的视觉选择 | ① 原文「第一纬引入的那一侧」需要定方向；计数口径 picks = 段数 × 2 已经假定每行往返一次；③ 外形没有出处，不能当数据 |
| 2026-12-20 | 2.3.1 | ① 界面②不再用 §8 的九宫格小预览：引导式选择的大图由 `src/weave/guide.ts` 把示范云连同所选技法整个跑一遍 `buildFromDrawing` 得到（格子颜色与缝 / 搭梭标记都取自 `WeaveState`），§8 `previewTechnique` 保留（测试仍用）；② 界面只列已实现的技法，结、包心戗、虚实戗、合花戗不出现，类型不变 | UX 简报第 4 步：大图对照必须由真实规则生成；未实现的技法藏起来 |
| 2026-12-20 | 2.3.2 | 界面②的边界对照图改用一块专门的小样 `SWATCH`（48×22，两色、一条笔直竖边界，`src/weave/guide.ts` `sampleSwatch` / `choicePreview`），同样跑 `buildFromDrawing`；色区对照仍用示范云。搭梭间隔与示范云不变。类型不变 | 文案调整：留缝 / 搭梭在示范云上几乎看不出差别；小样上照实对比，不夸大 |

约定：
- 所有网格都按行存储，**row 0 在最下面**，下标为 `row*warps + warp`。
- 竖直间隙数组的下标为 `row*(warps-1) + gap`，gap g 在 warp g 和 g+1 之间。
- 颜色就是 palette 下标。
- 所有函数都是纯函数，不修改输入；随机性只来自显式传入的 seed，结果是确定的。
- **代码层面的准绳是 `src/contracts/`**（C11）。这份文档是说明，两者不一致时以 `src/contracts/` 为准，同时要修文档。

## 1. v1 现状（供对照）

- `WeaveState`（`src/weave/state.ts`）的字段：
  - `warps`、`rows`、`cellAspect`；
  - `palette`：sRGB，3·N 个字节，按 Lab L 从暗到亮排列；
  - `color`、`flags`、`woven`（0/1）、`segmentIndex`；
  - `segments: Segment[][]`，`Segment = { start, end, color }`，end 不含。
- 主状态纹理是 RGBA8UI：

| 通道 | 内容 |
| --- | --- |
| R | 颜色下标 |
| G | bit 0–1 技法（Flat / Outline / Qiang / Joined）；bit 2 SLIT_LEFT；bit 3 SLIT_RIGHT；bit 4 JOIN_LEFT；bit 5 JOIN_RIGHT |
| B | segmentIndex mod 256 |
| A | woven |

- Phase 4 的技法函数：
  - `applyQiang(color, cellLab, paletteLab, warps, rows, cellAspect, opt) → { color, qiang, fallback }`
  - `applyOutline(color, paletteLab, warps, rows, opt) → { color, outline }`

## 2. v1 → v2 的不兼容改动

1. `woven: Uint8Array`（0/1）改成 `cellState: Uint8Array`（§5.1）。主纹理的 A 通道改放 cellState。渲染器里所有 `woven != 0` 的判断，都要改成 `cellState == BEATEN`，或者按状态分别处理。
2. G 通道的 bit 0–1 不再使用（写 0），技法挪到 TechLayer（§5.2）。
3. 缝的语义变了：缝标记代表物理缝，一行就算（§4.2）。`slitMinRun` 只影响计数。
4. 织造顺序不再等于行号，改由 `order` 决定（§5.3、§6）。
5. 戗和勾的全局 ΔE 自动模式，退为「图片起稿时的建议」。正式的技法来自用户的分配（§3.3）。
6. 0 号槽是地色，palette 不再保证按明度排序。所有「最深色」都按 Lab L 计算。

## 3. 输入

### 3.1 画布 Drawing（来自界面）
```ts
interface Drawing {
  warps: number;            // 2..480
  rows: number;             // 1..300
  cellAspect: number;       // = 1 / rowRatio
  palette: Uint8Array;      // sRGB，3·N，N ≤ 32；0 号槽 = 地色
  cells: Uint8Array;        // 每格的颜色下标
  source?: Float32Array;    // 可选：图片起稿时每格量化前的 Lab（3·warps·rows），给图片模式的戗算混合比用
}
```

### 3.2 色区与边界（织造层算出来，界面用来拾取和高亮）
```ts
interface Regions {
  regionId: Uint32Array;    // 每格一个，从 0 开始的稠密编号，四邻接连通
  regions: Region[];
  boundaries: Boundary[];
}
interface Region { id: number; color: number; cellCount: number; bbox: [w0: number, r0: number, w1: number, r1: number] }
interface Boundary {
  id: number;
  a: number; b: number;     // 两个色区的 id，a < b；一对色区只有一条 Boundary
  vEdges: Uint32Array;      // 竖直边，每项为 row*(warps-1)+gap
  hEdges: Uint32Array;      // 水平边，每项为 row*warps+warp，表示 (row,warp) 和 (row+1,warp) 之间那条边
}
```
- 色区和边界的 id 在同一张画布上是确定的；画布一改就重新编号。
- 界面要按格子位置重新映射用户已有的分配：拿原来那个色区（或边界）里的任意一格，看它现在属于哪个新 id。

### 3.3 技法分配（来自界面）
```ts
type QiangSub = 'changduan' | 'mushu' | 'fengwei' | 'baoxin' | 'xushi' | 'hehua';

type RegionTechnique =
  | { kind: 'flat' }                                            // 平缂
  | { kind: 'guan'; colors: number[];                           // 2..5 种，由外往里
      stepWidth: number;                                        // 每级宽度，单位为经距
      from: number[] | 'all';                                   // 从哪些 Boundary 开始量距离
      bias?: [number, number] }                                 // 方向偏置，默认 [0,0]；是否在界面上露出见 SPEC C2
  | { kind: 'jie'; color: number; bandWidth: number; rings?: number }   // TODO: verify（SPEC C3）
  | { kind: 'qiang'; sub: 'baoxin'; edgeColor: number; coreColor: number; depth: number; tooth: number };

type BoundaryTechnique =
  | { kind: 'outline'; color?: number;                          // 省略时用全幅 Lab L 最低的颜色
      width: 1 | 2; side?: 'darker' | 'a' | 'b' }               // 勾在哪一侧，默认画在较暗的一侧
  | { kind: 'qiang'; sub: Exclude<QiangSub, 'baoxin'>;
      bandWidth: number; tooth: number;                         // 单位为经距
      params?: Record<string, number> };                        // 见 §9

type EdgeHandling =
  | { kind: 'slit' }                                            // 留缝
  | { kind: 'join'; interval: number; minLength?: number };     // 搭梭；只有长度 ≥ minLength 的缝才搭，省略时全部都搭

interface Assignments {
  regions: Map<number, RegionTechnique>;          // 没写的色区按平缂处理
  boundaries: Map<number, BoundaryTechnique[]>;   // 一条边界可以同时有戗和勾
  edges: Map<number, EdgeHandling>;               // 每条边界的留缝 / 搭梭；没写的用 defaultEdge
  defaultEdge: EdgeHandling;                      // 全局开关
  seed: number;                                   // 给凤尾戗、虚实戗、线头的 hash 用
}
```
- `defaultEdge` 加上 `edges`，既能做成一个全局二选一开关，也能按边界单独设置。v1 的三种模式（关 / 全部 / 超长）对应 `slit`、`join`、`join + minLength`。界面怎么露出这些，等 SPEC C4 决定。

## 4. 输出：BuildResult

### 4.1 结构
```ts
interface LoomParams {
  slitMinRun: number;             // 默认 1；只影响计数和长缝标注
  tailMode: 'run';                // 已定：每个梭子段 2 个线头；'segment' 保留作调试
  schedule: 'regions' | 'rows';   // 默认 'regions'
  riseMax: number; pocketMinW: number; pocketMaxD: number;   // REGION-SCHEDULING §3，TODO: verify
}

interface BuildResult {
  state: WeaveState;              // 字段见 §5.1；color 是技法改色以后的结果
  tech: TechLayer;                // §5.2
  regions: Regions;               // 来自原始画布（不是改色后的）
  runs: ThreadRun[];              // §4.3
  tails: Tail[];                  // §4.4
  schedule: Schedule;             // §6
  events: WeaveEvent[][];         // §7，按行
  stats: WeaveStats;              // §4.5
}
export function buildWeave(drawing: Drawing, assign: Assignments, loom: LoomParams): BuildResult;
```

### 4.2 缝
- `slit[row*(warps-1)+g] = 1`，当且仅当这一行里 `color[g] ≠ color[g+1]`，并且这个位置没有被搭梭截断。
- 台阶缝、色区内部色阶交界的缝、戗齿尖的缝，都按这条规则自然算进来。
- SLIT_LEFT 和 SLIT_RIGHT 的 flag 写法照旧。

### 4.3 梭子段 ThreadRun
```ts
interface ThreadRun {
  id: number;
  color: number;
  regionId: number;     // 首段所在的色区（原始画布上的）
  r0: number; r1: number;   // 行范围，r1 不含
  segs: Uint32Array;    // 每行一项，r1−r0 项：这一行在 state.segments[r] 里的段下标
}
```
连接规则：
- 相邻两行（r−1 和 r）之间，把同色、而且横向有重叠的段两两配对。
- 先按重叠宽度从大到小，再按上段靠左、下段靠左排序，然后贪心地一对一匹配。配上的就接成同一个梭子段。
- 没配上的段开一个新梭子段。色区中断或分裂都属于这种情况（SPEC §6.5）。
- 跨区浮线不建模（TODO: verify）。

### 4.4 线头 Tail
```ts
interface Tail {
  runId: number;
  end: 'start' | 'end';     // 梭子段的第一行或最后一行
  row: number;
  warp: number;             // 锚点：这一行那段的左端（= Segment.start）。每行往返两纬，梭子从左进、回到左，所以起点和终点都在左端（TODO: verify 进梭方向）
  color: number;
  seed: number;             // = hash(Assignments.seed, runId, end)
}
```
每个梭子段正好 2 个线头。

### 4.5 统计 WeaveStats（口径按 SPEC §6.6）
```ts
interface WeaveStats {
  picks: number;            // 引纬次数 = 段数 × 2（单向引纬）
  slits: number;            // 长度 ≥ slitMinRun 的独立缝段数
  slitCells: number;        // 缝格总数（不受 slitMinRun 影响）
  longestSlit: number;      // 最长缝的行数
  joins: number;
  designRows: number;       // = rows
  segments: number;
  runs: number;             // 梭子段数
  shuttles: number;         // 物理梭子数，口径等 SPEC C7；暂定 = 用到的颜色数
  tails: number;            // = runs × 2
  colours: number;
  qiangCells: number; qiangFallbackCells: number; outlineCells: number; guanCells: number; jieCells: number;
  picksPerRow: Uint16Array; // 每个设计行的引纬次数
}
```
界面上只显示计数，不显示任何时长或长度换算（SPEC §2）。

## 5. 格子状态与纹理

### 5.1 WeaveState v2
```ts
const enum CellState { UNWOVEN = 0, LAID = 1, BEATEN = 2 }   // 未织 / 已引纬（松弛）/ 已压实
interface WeaveState {
  warps: number; rows: number; cellAspect: number;
  palette: Uint8Array;
  color: Uint8Array;
  flags: Uint8Array;           // 只用 bit 2–5（缝、搭梭）
  cellState: Uint8Array;       // CellState；buildWeave 的结果全部是 BEATEN（成品）
  segmentIndex: Uint16Array;
  segments: Segment[][];
}
```
- **成品视图**：所有格子都是 BEATEN。
- **织造动画**：cellState 由 `schedule.order` 和当前步号 k 推出来（REGION-SCHEDULING §7）。渲染器可以直接在 shader 里比较 `order` 和 `k`，不必每帧回传 cellState。
- **拖拽接管**：交互层改写 cellState，并且只能按 schedule 允许的顺序改（遵守 H1–H4）。
- 一个设计行有 2 个 pick。LAID 表示「这一步至少有一个 pick 已经引入，还没压实」。具体是哪一个 pick、松弛的弧度多少，是动画层按时间插值出来的，不写进状态。

### 5.2 主状态纹理（RGBA8UI）与 TechLayer（RGBA8UI，和主纹理同样尺寸）

主纹理：

| 通道 | 内容 |
| --- | --- |
| R | 颜色下标 |
| G | bit 2 SLIT_LEFT；bit 3 SLIT_RIGHT；bit 4 JOIN_LEFT；bit 5 JOIN_RIGHT（bit 0–1 写 0） |
| B | segmentIndex mod 256 |
| A | cellState |

TechLayer：

| 通道 | 内容 |
| --- | --- |
| R | 技法种类：0 平缂、1 勾、2 戗、3 搭梭、4 掼、5 结 |
| G | 戗时是子类型：0 changduan、1 mushu、2 fengwei、3 baoxin、4 xushi、5 hehua；掼时是级数下标，0 是最外一级；结时是圈数下标 |
| B | bit 0 起始线头锚点；bit 1 结束线头锚点；bit 2 戗 fallback（这里本来该戗，但带太窄，退回了平缂） |
| A | ThreadRun id mod 256：用来做沿着同一根线连续变化的染色差异 |

### 5.3 织造顺序纹理（R32UI，和主纹理同样尺寸）
- 值 = `schedule.order[cell]`，也就是这一格所在步组的步号。
- 渲染器拿当前步号 k 和它比较，判断这一格是未织、正在织还是已经织好。

## 6. 调度 Schedule（设计见 REGION-SCHEDULING；第 4 阶段已实现，`src/weave/schedule.ts`）

```ts
interface Schedule {
  mode: 'regions' | 'rows';
  stepCount: number;
  groupStart: Uint32Array;   // CSR：第 k 步包含 groupSegs[groupStart[k] .. groupStart[k+1]) 这些段
  groupSegs: Uint32Array;    // 段的全局 id = 第 r 行之前所有行的段数之和 + 段在本行的下标
  order: Uint32Array;        // 每格的步号，长度 warps*rows
  deps: { start: Uint32Array; ids: Uint32Array };   // CSR：每段依赖第 r−1 行的哪几段
}
```
- 硬规则 H1–H4 必须满足，会写成测试。软规则 S1、S2 尽量满足。
- 结果是确定的。`mode: 'rows'` 时，order 和 v1 的逐行顺序完全一致（order 存的是步号，不是行号；逐行时步号按行、再按左排列）。
- `wait-below` 事件的 row / warp 是被挡住的那一段；`data.wovenRow / wovenWarp` 是改织的那一段。
- 实现另外返回（`ScheduleResult`）：`runs`；每步 `why`（0 开始、1 同梭续织、2 梭子段织完、3 高差上限、4 窄沟、5 等下方、6 逐行）和 `how`（0 续织、1 同色优先、2 最低最左、3 兜底）；`blockedBy`（等下方时挡路的色区）；`stepRow/stepWarp/stepColor/stepRun`；CSR `cellStart/cells`（第 k 步的格子）；`events`。
- 选项：`mode`、`riseMax`、`pocketMinW`、`pocketMaxD`、`sameColour`（默认开，REGION-SCHEDULING §8.2）、`slitMinRun`。

## 7. 决策事件 WeaveEvent

```ts
type WeaveEventKind =
  | 'run-start' | 'run-end'      // 开一只新梭；织完一段，剪线留线头
  | 'turn-slit'                  // 在边界上折返，留下 1 行缝
  | 'slit-long'                  // 一条缝长到 ≥ slitMinRun 行；每条缝只记一次
  | 'join'                       // 搭梭
  | 'qiang' | 'outline' | 'guan-step' | 'jie'
  | 'wait-below';                // 被 H1 挡住：上方这一段要等下方的色区先织到这一行

interface WeaveEvent {
  step: number;                  // 发生在第几步（按织造顺序）
  row: number;
  pick?: 0 | 1;
  kind: WeaveEventKind;
  warp: number;                  // 事件发生在哪根经线或哪个间隙
  runId?: number;
  regionId?: number;
  data?: Record<string, number | string>;   // 例：{ sub: 'mushu' }、{ level: 2 }、{ count: 17 }
}
```
- `events[row]` 先按 step、再按 warp、最后按 kind 排序。
- 每一步最多保留 8 条事件。超出的同类事件合并成一条，在 `data.count` 里记数量。
- 织造层只给出事件码和参数，中英文案由界面层负责。

## 8. 预览接口（小格预览；界面②的大图见 2.3.1）
```ts
export type GridTechnique =
  | { kind: 'outline' } | { kind: 'guan' } | { kind: 'jie' }
  | { kind: 'qiang'; sub: QiangSub };

export function previewTechnique(
  t: GridTechnique,
  colors: [number, number],               // 预览用的两种颜色下标 (a, b)
  palette: Uint8Array,
  size?: { warps: number; rows: number },  // 默认 24×11
): PreviewResult;   // { warps, rows, cellAspect, palette, cells, placeholder }
```
- 织造层内部生成一块小画布：两种颜色，中间是一条斜边加一段曲边，这样台阶缝也能看到。然后对它套用这个技法。
- 跑真规则的（与织物同一套代码）：勾（`applyBoundaryOutlines`）、掼（`applyGuan`，颜色取 `guanDefaultColors`）、长短戗 / 木梳戗 / 凤尾戗（`applyBoundaryQiang`）。结、包心戗、虚实戗、合花戗的规则还没实现，返回 `placeholder: true`；界面不列这四种（2.3.1）。
- 小画布分不出恰好 2 个色区和 1 条边界时（极端尺寸）也返回 placeholder。

## 8.1 画稿到织物（Phase 2–3）
- `computeRegions(cells, warps, rows) → Regions`：色区按首格扫描序编号；边界一对色区一条，按 (a, b) 排序编号。
- `buildFromDrawing(drawing, assignments, { slitMinRun }, regions?) → BuildResult & { regions, pending, techKind, counts }`：
  - 顺序：掼（按色区）→ 戗（所有边界的齿先收集，再按目标段统一分配，每段至少留 1 格）→ 勾（按边界）。所以优先级 勾 > 戗 > 掼 > 平缂。
  - 缝：每一行颜色变化都标为物理缝；按格的 owner 找边界——戗齿、勾线格属于产生它的那条边界，其余按原画稿两侧色区。该边界的留缝 / 搭梭（全局开关 + 单条覆盖）决定是否搭梭；搭梭阈值是缝长 ≥ minLength。
  - `techKind`：每格的 TechLayer R 码（0 平缂 1 勾 2 戗 4 掼）。
  - `counts`：SPEC §6.6 口径（picks = segments × 2；slits = 长度 ≥ slitMinRun 的缝段；slitCells 全部缝格；longestSlit；joins；colours；各技法格数；qiangFallback；`qiangNoTeeth` = 没有竖直边、戗无处出齿的边界）。
  - 只记录、未织入：结、包心戗（色区），虚实戗、合花戗（边界），列在 `pending.regions` / `pending.boundaries`。
- `remapAssignments(a, before, after) → { assignments, dropped }`：画稿改动后，旧色区映射到与它重叠格数最多的同色新色区，边界跟随两侧色区；对不上的丢弃并计数。掼的 `from` 目前只用 `'all'`，不做映射。

## 9. 戗子类型参数（默认值都是 TODO: verify）

用户参数只有两个：`bandWidth`（戗带宽，经距）和 `tooth`（齿长，经距）。各子类型的齿长都由它们推出，`params` 只放专家参数。

| 子类型 | 规则 | 由 bandWidth / tooth 推出 | `params`（专家） |
| --- | --- | --- | --- |
| changduan 长短戗 | 行按 4 行循环：P→Q 长、Q→P 短、P→Q 短、Q→P 长（P、Q 为边界的 a、b 色区）。四行平均下来，P 的占比跨带宽按 1 → ¾ → ½ → ¼ → 0 分级下降，即齿长分布跟着线性混合比走（kesi-reference §6） | 长齿 = bandWidth / 2，短齿 = tooth（≤ 长齿）。默认 12 / 3 → 6 / 3 | — |
| mushu 木梳戗 | 每 `pitch` 行一齿，从较暗色区伸进较亮色区，齿长相等 | 齿长 = tooth | `pitch`（行），默认 2 |
| fengwei 凤尾戗 | 楔形笔触：根部跨 `rootRows` 行，中间一行最长，往外按 1 − |dr|/(h+1) 缩短；P→Q、Q→P 交替；每个根位以 `density` 的概率出笔，长度由 hash(seed, 边界, 行) 决定 | 长度 ∈ [2·tooth, 2.5·bandWidth]。默认 → [6, 30] | `rootRows` 默认 3；`density` 默认 0.35 |
| xushi 虚实戗（P1） | 未实现 | — | — |
| hehua 合花戗（P1） | 未实现，**TODO: verify** 定义 | — | — |

共同规则：
- 齿沿纬向（水平），从这一行的边界竖直边出发，颜色取起点一侧在边界处的颜色（已应用掼之后）。
- 齿不会穿透目标色区：同一行、同一段目标色区里，从两端进来的齿（同一条或不同边界）共享这段，至少留 1 格；放不下时按请求长度成比例分。分到 0 格的齿取消，计入 fallback。
- 只有竖直边出齿；纯水平的边界段没有齿（斜边、曲边的每级台阶都有竖直边）。整条边界都是水平的，九宫格里 戗 卡片不可选，统计里列出（`qiangNoTeeth`）。
- 长度系数（1/2、2、2.5）在 `craft-constants.ts`。凤尾戗的随机数按两侧颜色而不是边界编号取，改画稿别处时笔触不会重排。
- Codex 的 `long / short / comb`（`src/weave/qiang.ts`）留给 v1 的图片流程，v2 不再使用。

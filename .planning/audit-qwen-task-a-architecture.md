# 任务 A 报告：核心架构 & 地图渲染管线扫描

审查者：Qwen（只读审查，未修改任何源码）
范围：地图渲染管线（`DeckGLMap.ts`、`Map.ts`、`MapContainer.ts`、`MapPopup.ts`、`PlaybackControl.ts`）+ 数据面板（`NewsPanel.ts`、`MarketPanel.ts`、`LiveNewsPanel`/`live-news/*`、`MonitorPanel.ts`）。

**覆盖度说明（重要）：** `src/app/` 目录与 `Panel.ts`、`VirtualList.ts` 的专项扫描尚未完成 —— 负责该部分的子代理因上下文超限失败，重启后的任务在本次汇报截止时仍在运行。下文第三节列出该缺口的已知线索，建议作为后续补充任务。

已抽样复核（亲自打开源码确认，非仅采信子代理）：
- `DeckGLMap.ts:1236-1252` 昼夜图层逐字重复 —— **已确认**
- `Map.ts:247/258` ResizeObserver 为局部变量、`Map.ts:277-282` destroy() 仅清理两项 —— **已确认**
- `live-news/index.ts:433/538` 正则 `[w-]` 缺反斜杠 —— **已确认**（两处）
- `MapPopup.ts:2560` escapeHtml 包裹 URL —— **已确认**（同时列入任务 B）

---

## 一、地图渲染管线

## [DeckGLMap.ts:1236] 昼夜图层代码块被完整复制，重复推入同 id 图层

**类型：** 逻辑 Bug

**问题描述：**
`buildLayers()` 中第 1236-1244 行与第 1245-1253 行是逐字重复的两段代码：

```ts
// Day/night overlay (rendered first as background)
if (mapLayers.dayNight) {
  if (!this.dayNightIntervalId) this.startDayNightTimer()
  layers.push(this.createDayNightLayer())
} else { ... this.layerCache.delete('day-night-layer') }

// Day/night overlay (rendered first as background)   ← 完全相同
if (mapLayers.dayNight) { ... }
else { ... }
```

当 `dayNight` 打开时，`layers` 数组中会被压入两个 `id` 均为 `'day-night-layer'` 的 `PolygonLayer`。deck.gl 要求同一 `layers` 数组内 id 唯一，重复 id 会导致 deck.gl 报重复 id 警告或图层被丢弃；同时多余的 `createDayNightLayer()` 每帧多计算一次晨昏线多边形，纯属浪费。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:1236` 中的昼夜图层重复推入问题。在函数 `buildLayers` 中，删除第 1245-1253 行那段与第 1236-1244 行完全重复的 `if (mapLayers.dayNight) { ... } else { ... }` 代码块，只保留一份，确保 `layers` 中 `'day-night-layer'` 只出现一次。

---

## [Map.ts:247] ResizeObserver 只存于局部变量，destroy() 永远无法断开

**类型：** 内存泄漏

**问题描述：**
`setupResizeObserver()` 中：

```ts
const resizeObserver = new ResizeObserver((entries) => { ... requestAnimationFrame(() => this.render()) })
resizeObserver.observe(this.container)   // 258 行
```

`resizeObserver` 是**局部常量**，从未赋值到 `this`。而 `destroy()`（277-282 行）只做了：

```ts
document.removeEventListener('visibilitychange', this.boundVisibilityHandler)
if (this.healthCheckIntervalId) clearInterval(this.healthCheckIntervalId)
```

没有任何 `disconnect()` 的入口。组件销毁后 observer 仍持有 `this.container` 与 `this` 的强引用，回调继续触发 `this.render()`，整个 Map 实例（含 worldData、countryFeatures 等大对象）无法被 GC。

**修复提示词：**
请修复 `src/components/Map.ts:247` 中的 ResizeObserver 泄漏。在函数 `setupResizeObserver` 中，将 observer 保存为类字段（如 `private resizeObserver: ResizeObserver | null`），并在 `destroy()`（第 277 行）中调用 `this.resizeObserver?.disconnect()` 并置为 `null`。

---

## [Map.ts:277] destroy() 严重不完整：document 监听、window 监听、惯性 rAF 全部残留

**类型：** 内存泄漏

**问题描述：**
`destroy()` 仅有两行清理，但组件在初始化时注册了大量未被回收的资源：

- 第 238 行 `window.addEventListener('theme-changed', () => { this.baseRendered = false; this.render() })` —— 匿名函数，无法 remove；
- 第 832 行 `document.addEventListener('mousemove', (e) => { ... this.applyTransform() })`、第 846 行 `document.addEventListener('mouseup', () => {...})` —— 匿名闭包持有 `this`；
- 第 654 行 `document.addEventListener('click', closeHandler)`；
- 第 962 行惯性动画 `inertiaRaf = requestAnimationFrame(animate)` 只在下一次 `touchstart`（第 964 行 `cancelAnimationFrame`）时取消，`destroy()` 中从不取消，销毁后动画帧继续跑 `this.applyTransform()`；
- 容器上的 `wheel`/`mousedown`/`touchstart`/`touchmove`/`touchend`/`click` 监听同样全部残留。

在 SVG↔DeckGL 回退切换或页面视图切换时会反复创建 Map，造成监听器与 rAF 循环成倍累积。

**修复提示词：**
请修复 `src/components/Map.ts:277` 中 `destroy()` 清理不完整的问题。在函数 `destroy` 中，补充：把第 238 行的 `theme-changed`、第 832/846 行的 document mousemove/mouseup、第 654 行的 document click 全部改为具名的绑定字段（如 `this.boundThemeHandler`、`this.boundMouseMove`、`this.boundMouseUp`）并逐一 `removeEventListener`；把惯性动画的 `inertiaRaf` 提升为类字段并在 `destroy` 中 `cancelAnimationFrame`；同时断开 ResizeObserver 并调用 `this.popup?.hide()`。

---

## [DeckGLMap.ts:533] 构造函数注册的 window 'theme-changed' 匿名监听器在 destroy() 中未移除

**类型：** 内存泄漏

**问题描述：**
构造函数中：

```ts
window.addEventListener('theme-changed', (e: Event) => {
  const theme = (e as CustomEvent).detail?.theme as 'dark' | 'light'
  if (theme) { this.switchBasemap(theme); this.render() }
})
```

`destroy()`（5390-5412 行）清理了 `moveTimeoutId`、pulse 动画、dayNight 定时器、`resizeObserver`、`layerCache`、`deckOverlay.finalize()`、`maplibreMap.remove()`、`container.innerHTML = ''`，**唯独没有移除这个 window 监听器**。销毁后再切换主题，回调会在已 `remove()` 的 maplibre 实例上执行 `switchBasemap()`/`render()`，既泄漏整个 DeckGLMap 实例，又可能抛异常。此外 `(e as CustomEvent)` 与 `as 'dark' | 'light'` 都是无校验的强制断言。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:533` 中 `theme-changed` 监听器泄漏问题。在 `DeckGLMap` 构造函数中，将该匿名回调改为保存在类字段（如 `private boundThemeHandler = (e: Event) => {...}`），并在 `destroy()`（第 5390 行）中执行 `window.removeEventListener('theme-changed', this.boundThemeHandler)`；同时为 `detail?.theme` 增加 `theme === 'dark' || theme === 'light'` 的运行时校验，去掉 `as` 断言。

---

## [MapPopup.ts:318] MapPopup 无 destroy()，地图销毁时 document 级监听器与 body 节点全部残留

**类型：** 内存泄漏

**问题描述：**
`show()` 会注册三个 `document` 级监听器：

```ts
document.addEventListener('click', this.handleOutsideClick)      // 347
document.addEventListener('touchstart', this.handleOutsideClick) // 348
document.addEventListener('keydown', this.handleEscapeKey)       // 349
```

`hide()`（374-385 行）确实完整移除了它们，但整个类**不存在 `destroy()` 方法**。而 `DeckGLMap.destroy()`（5390 行）、`MapComponent.destroy()`（Map.ts:277）、`MapContainer.destroy()`（MapContainer.ts:673）都没有调用 `this.popup.hide()`。若地图在弹窗打开状态下被销毁（如 WebGL 回退、视图切换），这三个 document 监听器、popup 触摸监听器（324-327 行）以及挂在 `document.body` 上的 popup DOM 节点将永久残留，且闭包持有已销毁的地图实例。

**修复提示词：**
请修复 `src/components/MapPopup.ts:318` 起的弹窗生命周期问题。为 `MapPopup` 增加 `public destroy(): void` 方法，内部先调用 `this.hide()` 完成监听器解绑，再把 popup 节点从父节点移除并清空引用；同时在 `src/components/DeckGLMap.ts:5390` 的 `destroy()` 和 `src/components/Map.ts:277` 的 `destroy()` 中调用 `this.popup?.destroy()`。

---

## [DeckGLMap.ts:1019] 聚类回调中源数组下标使用非空断言，源数组被替换后必崩

**类型：** 类型错误

**问题描述：**
四处聚类展开代码都用了未校验的下标 + `!`：

```ts
const item = this.protestSuperclusterSource[f.properties.index]!   // 1019
const item = TECH_HQS[f.properties.index]!                          // 1077
const item = this.techEvents[f.properties.index]!                   // 1121
const item = activeDCs[f.properties.index]!                         // 1167
```

`f.properties.index` 是构建 supercluster 索引时写入的旧数组下标。当 `setProtests()` / `setTechEvents()` / `setDatacenters()` 用更短的新数组替换源数据、而 supercluster 索引尚未重建时，下标越界返回 `undefined`，`!` 让 TS 放行，紧随其后的 `item.xxx` 属性访问抛 `TypeError: Cannot read properties of undefined`，整帧图层构建失败。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:1019`、`1077`、`1121`、`1167` 中的越界下标非空断言。在这四处聚类展开逻辑中，去掉 `!`，改为 `const item = source[f.properties.index]; if (!item) return`（或 `continue`）的显式空值守卫，并确保源数组更新时同步重建对应的 supercluster 索引。

---

## [DeckGLMap.ts:4723] fetchServerBases 无销毁/过期守卫，moveend 高频触发导致响应乱序

**类型：** 状态管理

**问题描述：**

```ts
fetchMilitaryBases(sw.lat, sw.lng, ne.lat, ne.lng, zoom)
  .then((result) => {
    if (!result) return
    this.serverBases = result.bases
    this.serverBaseClusters = result.clusters
    this.serverBasesLoaded = true
    this.render()
  })
  .catch((err) => { console.error('[bases] fetch error', err) })
```

该方法通过 `this.debouncedFetchBases = debounce(() => this.fetchServerBases(), 300)`（4720 行）在每次 `moveend` 时触发。`.then` 回调里既没有"组件已销毁"守卫（`this.maplibreMap` 可能已在 `destroy()` 中置 `null`，随后 `this.render()` 会操作已销毁的 overlay），也没有请求序号校验 —— 快速平移时先发的请求可能后返回，用旧视口的基地数据覆盖新视口结果。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:4723` 中的请求竞态与销毁后写入问题。在函数 `fetchServerBases` 中引入自增的请求序号字段并在 `.then` 回调开头校验 `if (!this.maplibreMap || seq !== this.basesFetchSeq) return`，同时用 `AbortController` 取消被新请求取代的旧请求。

---

## [DeckGLMap.ts:5243] countryGeoJsonLoaded 在异步加载前就置 true，失败后永久无边界图层

**类型：** 错误处理

**问题描述：**

```ts
private loadCountryBoundaries(): void {
  if (!this.maplibreMap || this.countryGeoJsonLoaded) return
  this.countryGeoJsonLoaded = true          // 5243 行：await 之前就置位
  getCountriesGeoJson()
    .then((geojson) => { ...addSource / addLayer... })
    .catch((err) => console.warn(...))       // 仅打印
}
```

标志位在异步结果返回之前就被设为 `true`，一旦 `getCountriesGeoJson()` 或后续 `addSource`/`addLayer` 抛错，`catch` 只打印警告，标志位仍是 `true`，卫语句会让之后所有重试直接 `return` —— 国家边界与悬停高亮功能永久失效，且没有任何用户可见的错误反馈。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:5243` 中的加载标志位过早置位问题。在函数 `loadCountryBoundaries` 中，改为在 `.then` 成功分支末尾才把 `this.countryGeoJsonLoaded = true`，另用一个 `countryGeoJsonLoading` 布尔防止并发重入，并在 `.catch` 中把两个标志都复位以允许重试。

---

## [DeckGLMap.ts:4176] showLayerHelp 的 document click 监听器在多条关闭路径下泄漏并累积

**类型：** 事件处理

**问题描述：**

```ts
setTimeout(() => {
  const closeHandler = (e: MouseEvent) => {
    if (!popup.contains(e.target as Node)) {
      popup.remove()
      document.removeEventListener('click', closeHandler)
    }
  }
  document.addEventListener('click', closeHandler)
}, 100)
```

`closeHandler` 只有在"点击外部"这条路径上才会自我移除。若用户通过第 4166 行的 `.layer-help-close` 按钮关闭（`popup.remove()`），或组件走 `destroy()`，该 document 监听器仍然挂在 `document` 上且闭包持有已移除的 `popup` 节点。每次打开帮助面板都会新增一个，反复开关后 document click 上会堆积多个僵尸 handler。此外这个 100ms 的 `setTimeout` 句柄未保存，`destroy()` 中也无法清除。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:4176` 中帮助面板监听器的泄漏。在函数 `showLayerHelp` 中，把 `closeHandler` 与 `setTimeout` 句柄保存为类字段，抽出统一的 `closeLayerHelp()` 负责 `popup.remove()` + `document.removeEventListener('click', ...)` + `clearTimeout`，让 `.layer-help-close` 点击和 `destroy()` 都走这条统一路径；或改用 `{ once: true }` 配合 `AbortController`。

---

## [DeckGLMap.ts:5028] flashAssets / flashLocation 的 setTimeout 未记录，destroy() 后仍会触发

**类型：** 内存泄漏

**问题描述：**

```ts
setTimeout(() => {
  ids.forEach((id) => this.highlightedAssets[assetType].delete(id))
  this.render()
}, 3000)
```

句柄未保存，`destroy()`（5390 行）也未清除。组件销毁后这个 3 秒回调仍会执行 `this.render()`，操作已 `finalize()` 的 deck 实例。第 5206 行 `setTimeout(() => flashMarker.remove(), durationMs)` 同样未记录；第 5191-5193 行还向 `document.head` 注入了 `<style id="flash-animation-styles">`，从未在销毁时移除。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:5028` 与 `5206` 中未追踪的定时器。在 `flashAssets` 和 `flashLocation` 中把 `setTimeout` 返回值收集到类字段（如 `private flashTimeouts: number[] = []`），并在 `destroy()`（第 5390 行）中遍历 `clearTimeout` 后清空数组，同时移除注入的 `#flash-animation-styles` 样式节点。

---

## [DeckGLMap.ts:4952] highlightAssets 未校验 asset.type 是否为合法键

**类型：** 类型错误

**问题描述：**

```ts
assets.forEach((asset) => {
  this.highlightedAssets[asset.type].add(asset.id)
})
```

`this.highlightedAssets` 是按固定资产类型建立的 `Set` 字典。若上游（关联资产接口/后端）传入一个字典中不存在的 `asset.type`，`this.highlightedAssets[asset.type]` 为 `undefined`，`.add()` 直接抛 `TypeError: Cannot read properties of undefined (reading 'add')`，导致整个高亮流程中断。`Map.ts:3538` 存在完全相同的代码与缺陷。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:4952` 与 `src/components/Map.ts:3538` 中的资产类型未校验问题。在两处 `highlightAssets` 函数中，改为先取出 `const set = this.highlightedAssets[asset.type]`，`if (!set) return`（可加一条 `console.warn`）后再 `set.add(asset.id)`。

---

## [DeckGLMap.ts:4484] 位移弧层只校验了纬度，经度用非空断言可产出 NaN 坐标

**类型：** 类型错误

**问题描述：**
过滤条件只检查纬度：

```ts
const withCoords = this.displacementFlows.filter(
  (f) => f.originLat != null && f.asylumLat != null,
)
```

但取值时对经度也使用了非空断言：

```ts
getSourcePosition: (d) => [d.originLon!, d.originLat!],
getTargetPosition: (d) => [d.asylumLon!, d.asylumLat!],
```

若某条流的 `originLat` 有值而 `originLon` 为 `null`/`undefined`，它会通过过滤，随后被断言成 `number` 送进 deck.gl，产生 `NaN` 坐标 —— deck.gl 拿到 NaN 顶点可能导致该 `ArcLayer` 整层渲染异常。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:4484` 中的经度未校验问题。在函数 `createDisplacementArcsLayer` 中，把过滤条件补全为同时校验四个坐标 `f.originLat != null && f.originLon != null && f.asylumLat != null && f.asylumLon != null`（建议用 `Number.isFinite`），并去掉 `getSourcePosition`/`getTargetPosition` 中的 `!` 断言。

---

## [DeckGLMap.ts:1889] 地震坐标缺失时静默降级为 (0,0) 渲染到几内亚湾

**类型：** 逻辑 Bug

**问题描述：**

```ts
getPosition: (d) => [d.location?.longitude ?? 0, d.location?.latitude ?? 0],
```

当接口返回的地震缺少 `location` 时，`?? 0` 把它渲染到经纬度 (0, 0)，即几内亚湾海面上，用户会看到一个位置完全错误的"地震"标记。`Map.ts` 的 `renderOverlays` 中 `projection([eq.location?.longitude ?? 0, eq.location?.latitude ?? 0])` 与 `MapPopup.ts` 的 `(earthquake.location?.latitude ?? 0).toFixed(2)` 都是同一模式 —— 缺失数据被伪装成有效的 0 值而非被过滤掉。

**修复提示词：**
请修复 `src/components/DeckGLMap.ts:1889` 中坐标缺失降级为 (0,0) 的问题。在 `createEarthquakesLayer` 中，先用 `Number.isFinite(d.location?.longitude) && Number.isFinite(d.location?.latitude)` 过滤掉无坐标的数据再传给 `data`，而不是在 `getPosition` 里用 `?? 0` 兜底；`src/components/Map.ts` 的 `renderOverlays` 中同类写法请一并处理。

---

## [Map.ts:1001] fetch 无 response.ok 检查，topojson 解析前无数据结构校验

**类型：** 错误处理

**问题描述：**

```ts
const worldResponse = await fetch(MAP_URLS.world)
this.worldData = await worldResponse.json()
if (this.worldData) {
  const countries = topojson.feature(this.worldData, this.worldData.objects.countries)
  ...
}
this.baseRendered = false
this.render()
```

三个问题：① 未检查 `worldResponse.ok`，404/500 返回的 HTML 错误页会让 `.json()` 抛解析异常；② `this.worldData.objects.countries` 直接下钻，若 JSON 结构不符（`objects` 为 undefined）立刻 `TypeError`；③ `await` 之后的 `this.render()` 没有"组件已销毁"守卫。catch 分支只有 `console.error`，用户面对的是一张永久空白的地图。

**修复提示词：**
请修复 `src/components/Map.ts:1001` 中的 fetch 错误处理。在函数 `loadMapData` 中，`await fetch` 后增加 `if (!worldResponse.ok) throw new Error(...)`；调用 `topojson.feature` 前校验 `this.worldData?.objects?.countries` 是否存在；`await` 之后、`this.render()` 之前增加已销毁守卫（如 `if (this.destroyed) return`），并在 catch 分支向容器渲染可见的错误提示。

---

## [Map.ts:703] 缩放阈值静默覆写用户手动开关的图层状态

**类型：** 状态管理

**问题描述：**
`updateLayersByZoom()` 中：

```ts
this.state.layers[layerKey] = visible as boolean
this.onLayerChange?.(layerKey, visible as boolean, 'programmatic')
```

`visible` 完全由当前缩放级别的阈值推导。用户手动关掉某图层后，只要缩放跨过阈值，该图层就会被重新打开（或反之被关掉），用户的显式意图被静默丢弃且无任何"用户已覆写"的标记。此外两处 `visible as boolean` 是绕过类型检查的强制断言，说明 `visible` 的推导类型本身并不确定为 boolean。

**修复提示词：**
请修复 `src/components/Map.ts:703` 中缩放逻辑覆盖用户图层设置的问题。在函数 `updateLayersByZoom` 中，维护一个记录用户手动切换过的图层集合（如 `private userOverriddenLayers = new Set<keyof MapLayers>()`），在按缩放阈值写回状态前跳过集合内的图层；同时把 `visible` 的类型收窄为 `boolean` 以移除 `as boolean` 断言。

---

## [PlaybackControl.ts:58] 滑块 input 事件并发调用 loadSnapshot，无序号守卫导致快照错乱

**类型：** 状态管理

**问题描述：**

```ts
slider.addEventListener('input', () => {
  const idx = parseInt(slider.value)
  this.currentIndex = idx
  this.loadSnapshot(idx)
})
```

`loadSnapshot` 是 `async`（84 行），内部 `await getSnapshotAt(timestamp)`（89 行）。拖动滑块会以每像素一次的频率触发 `input`，同时发起多个请求，而代码没有任何请求序号/generation 校验，也没有 `AbortController`。若较早发出的请求较晚返回，它会最后调用 `this.onSnapshotChange?.(snapshot)`，导致地图最终显示的快照与滑块位置不一致。同时这里是**浮动 Promise**（无 `.catch`），网络失败即产生 unhandled rejection；第 141 行 `this.loadSnapshot(this.currentIndex)` 同样是浮动 Promise。

**修复提示词：**
请修复 `src/components/PlaybackControl.ts:58` 中的快照竞态与浮动 Promise 问题。在 `setupEventListeners` 的 slider `input` 回调中，加入防抖（如 150ms）并引入自增的请求序号字段（如 `private loadSeq = 0`）；在 `loadSnapshot` 内记录本次序号，`await getSnapshotAt` 返回后若序号已过期则直接 return，同时为所有 `loadSnapshot(...)` 调用点（第 61、141 行）补上 `.catch()` 错误处理。

---

## [PlaybackControl.ts:46] 异步 click 监听器无 try/catch，getSnapshotTimestamps 失败即 unhandled rejection

**类型：** 错误处理

**问题描述：**

```ts
toggle.addEventListener('click', async () => {
  panel.classList.toggle('hidden')
  if (!panel.classList.contains('hidden')) {
    await this.loadTimestamps()
  }
})
```

`async` 事件监听器的返回 Promise 无人接收。`loadTimestamps()`（72 行）内部 `this.timestamps = await getSnapshotTimestamps()` 同样没有 try/catch，接口报错时异常直接冒泡成 unhandled promise rejection，用户看到的是一个空白且无任何提示的回放面板。

**修复提示词：**
请修复 `src/components/PlaybackControl.ts:46` 中异步监听器的未捕获异常。在 `setupEventListeners` 的 toggle click 回调内用 `try/catch` 包裹 `await this.loadTimestamps()`，并在 `loadTimestamps` 内部对 `getSnapshotTimestamps()` 做 try/catch，失败时在面板中展示错误占位文案而不是静默抛出。

---

## [PlaybackControl.ts:79] 时间戳为空时 currentIndex 被置为 -1

**类型：** 逻辑 Bug

**问题描述：**
`loadTimestamps()` 中滑块 max 正确做了兜底：

```ts
slider.max = String(Math.max(0, this.timestamps.length - 1))
```

但紧随其后的索引赋值没有：

```ts
this.currentIndex = this.timestamps.length - 1   // 79 行，空数组时 = -1
```

`goLive()`（108 行）和 `handleAction` 的 `end` 分支（132 行）也是同样写法。当接口返回空数组时 `currentIndex` 为 `-1`，随后 `updateTimeDisplay()`/`loadSnapshot(-1)` 访问 `this.timestamps[-1]` 得到 `undefined`。

**修复提示词：**
请修复 `src/components/PlaybackControl.ts:79`、`108`、`132` 中 `currentIndex` 可能为 -1 的问题。在 `loadTimestamps`、`goLive`、`handleAction` 中统一改用 `Math.max(0, this.timestamps.length - 1)`，并在 `loadSnapshot` 开头增加 `if (this.timestamps.length === 0) return` 以及索引范围校验。

---

## [PlaybackControl.ts:41] 大量非空断言与不安全 DOM 断言，且类无任何清理接口

**类型：** 类型错误

**问题描述：**

```ts
const toggle = this.element.querySelector('.playback-toggle')!
const panel = this.element.querySelector('.playback-panel')!
const closeBtn = this.element.querySelector('.playback-close')!
const slider = this.element.querySelector('.playback-slider') as HTMLInputElement
```

四处均无空值校验：`!` 与 `as HTMLInputElement` 在模板变更或 DOM 未就绪时会让错误延后到 `slider.max = ...`（77 行）才以 `Cannot read properties of null` 形式爆出；第 67 行 `this.handleAction(action!)` 也对 `dataset.action` 做了非空断言，`data-action` 缺失时会把 `undefined` 传入 `handleAction(action: string)`。此外该类完全没有 `destroy()`，第 102 行 `document.body.classList.add('playback-mode')` 在组件被丢弃时没有确定的移除路径，会让全局 body 类残留。

**修复提示词：**
请修复 `src/components/PlaybackControl.ts:41-44`、`67` 中的不安全断言。在 `setupEventListeners` 中，改用 `querySelector<HTMLInputElement>(...)` 并对每个元素做 `if (!el) return` 的显式判空，`action` 改为 `if (!action) return` 后再调用 `handleAction`；同时为该类新增 `destroy()`，负责移除已绑定的监听器并执行 `document.body.classList.remove('playback-mode')`。

---

## [MapContainer.ts:104] 用 (navigator as any) 读取非标准 deviceMemory 决定渲染后端

**类型：** 类型错误

**问题描述：**

```ts
const mem = (navigator as any).deviceMemory
```

`deviceMemory` 是非标准属性（仅部分 Chromium 实现，Safari/Firefox 均为 `undefined`），用 `as any` 绕过类型系统后直接参与 `shouldUseDeckGL()` 的判定。在不支持该属性的浏览器上 `mem` 为 `undefined`，参与数值比较会得到 `false`，可能把有足够能力的设备错误降级到 SVG 回退地图。

**修复提示词：**
请修复 `src/components/MapContainer.ts:104` 中的 `any` 断言。在函数 `shouldUseDeckGL` 中，定义一个明确的窄接口（如 `interface NavigatorWithMemory extends Navigator { deviceMemory?: number }`）替代 `as any`，并显式处理 `deviceMemory === undefined` 的分支，避免把不支持该 API 的浏览器误判为低内存设备。

---

## 二、数据面板（NewsPanel / MarketPanel / LiveNews / MonitorPanel）

## [live-news/index.ts:433] YouTube videoId 校验正则写错，导致所有正常频道被判为离线

**类型：** 逻辑 Bug

**问题描述：**
第 433 行与第 538 行使用了同一个错误的正则：

```ts
if (!channel.videoId || !/^[w-]{10,12}$/.test(channel.videoId)) { this.showOfflineMessage(channel); return }
```

`[w-]` 是字面字符类（只匹配字符 `w` 和 `-`），作者本意应为 `[\w-]`（缺少反斜杠）。`channel-data.ts` 中的真实 fallbackVideoId（如 `iEpJwprxDdk`、`uvviIF4725I`、`9NyxcX3rhQs`）全部含有其它字母，必然测试失败。结果是 `switchChannel`（433）和 `initializePlayer`（538）在走到 YouTube 播放分支前就直接 `showOfflineMessage()`，YouTube 嵌入播放器实际永远无法启动，用户只能看到"📺 未直播"。

**修复提示词：**
请修复 `src/components/live-news/index.ts:433` 和 `src/components/live-news/index.ts:538` 中的 videoId 校验正则错误。在方法 `switchChannel` 和 `initializePlayer` 中，将 `/^[w-]{10,12}$/` 改为 `/^[\w-]{10,12}$/`，并抽取为模块级常量（如 `const YOUTUBE_ID_RE = /^[\w-]{10,12}$/`）供两处复用，避免再次出现两处不一致的手写正则。

---

## [player-renderer.ts:99] attachVideoStateListeners 的三个监听器因 ctx 快照永久失效

**类型：** 逻辑 Bug

**问题描述：**
`LiveNewsPanel.playerCtx` 是一个 getter，每次访问都**新建一个对象字面量快照**。`renderNativeHlsPlayer`（index.ts:470-478）的调用顺序是：先 `destroyPlayer()`（把 `nativeVideoElement` 置为 `null`）→ 第 474 行 `const ctx = this.playerCtx` 抓快照（此时 `ctx.nativeVideoElement === null`）→ 第 477 行 `attachVideoStateListeners(video, ctx, cb)` → 第 478 行 `mountVideo` 才通过 `cb.setNativeVideo(video)` 赋值。

于是 player-renderer.ts 第 99/104/108 行的三个守卫：

```ts
video.addEventListener("volumechange", () => {
  if (!ctx.nativeVideoElement) return
```

闭包捕获的 `ctx` 是不可变快照，`ctx.nativeVideoElement` 永远是 `null`，`volumechange` / `pause` / `play` 三个处理器**每次都在第一行 return**。后果：原生 HLS 播放时静音图标、Live 指示器永远不与真实视频状态同步（用户点视频自带 controls 暂停，头部仍显示 "Live"）。同理 `ctx.isMuted`、`ctx.isPlaying`（第 101/105/109 行）读到的也是陈旧值。

**修复提示词：**
请修复 `src/components/live-news/player-renderer.ts:97` 中 `attachVideoStateListeners` 因 ctx 快照导致监听器永久失效的问题。把 `PlayerContext` 从"值快照对象"改为惰性访问接口（例如把 `nativeVideoElement`、`isPlaying`、`isMuted`、`activeChannel`、`hlsInstance` 改成 getter，或让 `PlayerContext` 定义为 `getNativeVideo(): HTMLVideoElement | null` 这类取值函数），并在 `index.ts` 的 `playerCtx` getter 中返回指向 `this` 的实时视图；同时在监听器内改用实时取值而不是闭包中的快照字段。

---

## [player-renderer.ts:159] renderDesktopEmbedAsync 的并发 token 守卫完全无效

**类型：** 状态管理

**问题描述：**
第 159-170 行：

```ts
const renderToken = ++ctx.desktopEmbedRenderToken
cb.setDesktopEmbedRenderToken(renderToken)
...
if (renderToken !== ctx.desktopEmbedRenderToken) return
```

`ctx` 是 `playerCtx` getter 返回的**一次性对象字面量**，`++ctx.desktopEmbedRenderToken` 只自增了这份拷贝的字段，然后第 170 行又拿 `renderToken` 与同一份拷贝比较——两者恒等，守卫永远为真。这意味着 `destroyPlayer()`（index.ts:255）里的 `this.desktopEmbedRenderToken += 1` 作废令牌的机制彻底失效：`destroyPlayer` 之后仍在途的 `renderDesktopEmbedAsync` 会照常把 iframe 挂进已被清空/替换的容器，并调用 `cb.startBotCheckTimeout()`，产生游离 iframe 与幽灵定时器。

**修复提示词：**
请修复 `src/components/live-news/player-renderer.ts:159` 中 `renderDesktopEmbedAsync` 的 render token 守卫失效问题。在该函数中，不要对 `ctx` 快照做 `++`，改为向 `PlayerCallbacks` 增加一个读取当前 token 的方法（如 `getDesktopEmbedRenderToken(): number`）并由 `index.ts` 的 `playerCb` 返回 `this.desktopEmbedRenderToken`；自增通过 `cb.setDesktopEmbedRenderToken(cb.getDesktopEmbedRenderToken() + 1)` 完成，第 170 行的比较改为与 `cb.getDesktopEmbedRenderToken()` 比较。

---

## [player-renderer.ts:73] HLS 错误恢复用陈旧的 ctx.activeChannel 判断当前频道，会为已切走的频道重启播放器

**类型：** 状态管理

**问题描述：**
`attachHlsJs`（第 73 行）与 `attachNativeSrc`（第 90 行）都用下面这行判断"出错的频道是否仍是当前频道"：

```ts
if (ctx.activeChannel.id === channel.id) {
```

`ctx` 是 `playerCtx` getter 在挂载时抓取的一次性快照，`ctx.activeChannel` 与形参 `channel` 在挂载那一刻本来就是同一个对象（index.ts:474 / 487 的 `const channel = this.activeChannel; const ctx = this.playerCtx`）。因此该条件**恒为真**，无法反映用户在错误发生前已经切换频道的事实。后果：用户切到频道 B 后，频道 A 的延迟 HLS 错误仍会执行 `cb.ensurePlayerContainer(); cb.initializePlayer()`（第 75 行）或 `cb.showOfflineMessage(channel)`，把 B 的播放器清掉、显示 A 的离线提示。

**修复提示词：**
请修复 `src/components/live-news/player-renderer.ts:73` 和 `src/components/live-news/player-renderer.ts:90` 中用 ctx 快照判断当前频道导致守卫恒真的问题。在 `attachHlsJs` 与 `attachNativeSrc` 的错误处理器中，改为通过 `PlayerCallbacks` 新增的实时取值方法（如 `getActiveChannelId(): string`）与形参 `channel.id` 比较，确保只有仍处于活动状态的频道才会触发重建播放器或显示离线提示。

---

## [MarketPanel.ts:29] renderMarkets 对 price: number | null 做非空断言，null 会抛 TypeError

**类型：** 类型错误

**问题描述：**
`MarketData` 明确声明 `price: number | null` / `change: number | null`（`src/types/market.ts:22-23`）。`HeatmapPanel.renderHeatmap`（第 47 行）和 `CommoditiesPanel.renderCommodities`（第 85 行）都先 `filter` 掉 null，但 `renderMarkets` 只判断了 `data.length === 0`，随后直接断言：

```ts
<span class="market-price">${formatPrice(stock.price!)}</span>
<span class="market-change ${getChangeClass(stock.change!)}">${formatChange(stock.change!)}</span>
```

`formatPrice(null)` 内部执行 `price.toLocaleString(...)`、`formatChange(null)` 执行 `change.toFixed(2)`，都会抛 `TypeError: Cannot read properties of null`。null 是真实可达状态：`src/services/market/index.ts:47-48` 的 `toMarketData` 在 `proto.price == null` 时返回 `price: null`，第 126 行的 `fetchStockQuote` 兜底也返回 `price: null, change: null`。异常会从 `renderMarkets` 抛出到 `market-loader.ts:41` 的 `onBatch` 回调，被第 111 行的空 `catch {}` 吞掉，导致整个 `loadMarkets` 后续（sectors / commodities）全部中断。

**修复提示词：**
请修复 `src/components/MarketPanel.ts:29` 中对可空字段的非空断言问题。在方法 `renderMarkets` 中，参照同文件 `renderCommodities` 的做法先 `const validData = data.filter((d) => d.price !== null && d.change !== null)`，用 `validData` 渲染并在其为空时 `showError`，删除 `stock.price!` / `stock.change!` 的 `!` 断言。

---

## [MarketPanel.ts:133] renderCrypto 直接解引用未经运行时校验的外部 API 字段

**类型：** 类型错误

**问题描述：**

```ts
<span class="market-price">$${coin.price.toLocaleString()}</span>
<span class="market-change ${getChangeClass(coin.change)}">${formatChange(coin.change)}</span>
```

`CryptoData.price` / `.change` 在类型上是必填 `number`，但这个类型完全来自对 HTTP 响应体的无校验断言：`service_client.ts` 的 RPC 方法以 `return await resp.json() as ListCryptoQuotesResponse` 结束，`toCryptoData`（`src/services/market/index.ts:53-60`）也只是原样搬运 `proto.price` / `proto.change`。若上游返回 `null`、缺字段或字符串，`coin.price.toLocaleString()` 抛 TypeError、`formatChange` 的 `change.toFixed(2)` 抛 TypeError，异常冒泡到 `market-loader.ts:123`，被第 125 行的空 `catch {}` 吞掉，用户只看到加密面板一直停在 loading 态且无任何错误信息。

**修复提示词：**
请修复 `src/components/MarketPanel.ts:133-134` 中对外部 API 字段缺少运行时校验的问题。在方法 `renderCrypto` 中先过滤出 `typeof coin.price === 'number' && Number.isFinite(coin.price) && typeof coin.change === 'number' && Number.isFinite(coin.change)` 的条目，用过滤后的数组渲染，并在结果为空时调用 `showError(t('common.failedCryptoData'))`。

---

## [NewsPanel.ts:393] 防抖的 setContent 会在聚类渲染完成后覆盖掉聚类视图

**类型：** 状态管理

**问题描述：**
`renderNews`（第 331-337 行）先同步调用 `renderFlat(items)`，`renderFlat` 结尾第 393 行 `this.setContent(html)`。`Panel.setContent`（Panel.ts:640-654）并不立即写 DOM，而是把 HTML 存入 `pendingContentHtml` 并设置 150ms 防抖定时器。

随后 `renderClustersAsync` → `renderClusters` 在大列表分支执行 `this.windowedList.setItems(prepared)`（第 447 行），`WindowedList.setItems` 直接 `this.container.innerHTML = ''` 并 append chunk 占位元素——**绕过了防抖队列**。若聚类在 150ms 内完成（Web Worker 命中缓存时很常见），那个仍在排队的定时器随后触发 `setContentImmediate(flatHtml)`，把 `content.innerHTML` 整体替换为扁平列表，`WindowedList` 的 `chunkElements` 全部变成游离节点，`renderedChunks` 却仍标记为已渲染，之后滚动只会往游离节点里写内容，面板永久停留在扁平视图。

**修复提示词：**
请修复 `src/components/NewsPanel.ts:393` 与 `src/components/NewsPanel.ts:447` 之间的渲染竞态。在 `renderClusters` 写入 DOM 之前，先取消 `Panel` 中在途的内容防抖（在 `Panel` 上新增一个 `protected cancelPendingContent(): void` 清掉 `contentDebounceTimer` 并把 `pendingContentHtml` 置 null，在 `renderClusters` 开头调用它）；`WindowedList.setItems` 路径与直接渲染路径都要走同一套内容写入机制，避免防抖队列与直接 innerHTML 写入互相覆盖。

---

## [NewsPanel.ts:628] bindRelatedAssetEvents 每次分块渲染都重复绑定，监听器随滚动线性累积

**类型：** 内存泄漏

**问题描述：**
`WindowedList` 的 `onRendered` 回调就是 `bindRelatedAssetEvents`（第 83 行）。`WindowedList.updateVisibleChunks` 每渲染一批新 chunk 就触发一次 `onRendered`，但 `bindRelatedAssetEvents` 第 628、641、661 行是对 `this.content` 下**全部**匹配元素无条件 `addEventListener`：

```ts
const containers = this.content.querySelectorAll<HTMLDivElement>('.related-assets')
containers.forEach((container) => {
  ...
  container.addEventListener('mouseenter', () => {...})
```

已渲染 chunk 中的元素在每次滚动触发新 chunk 渲染时被重复绑定。滚过 N 个 chunk 后，最早的元素上就挂了 N 份相同的 `mouseenter`/`mouseleave`/`click` 监听器，`onRelatedAssetsFocus`、`onRelatedAssetClick` 会被重复调用 N 次；同时这些闭包无法被回收。且 `destroy()`（第 685-705 行）只解绑了 `boundScrollHandler` / `boundClickHandler`，从未清理这些监听器。

**修复提示词：**
请修复 `src/components/NewsPanel.ts:628` 中 `bindRelatedAssetEvents` 重复绑定的问题。改为事件委托：在 `setupActivityTracking` 或构造函数中对 `this.content` 一次性绑定 `mouseover`/`mouseout`/`click` 处理器，内部用 `event.target.closest('.related-assets' / '.related-asset' / '.item-translate-btn')` 分派，并把这些处理器保存为字段在 `destroy()` 中 `removeEventListener`；随后删除 `bindRelatedAssetEvents` 中的 per-element `addEventListener` 与它在 `WindowedList` `onRendered`、`renderClusters` 中的调用。

---

## [NewsPanel.ts:454] bindRelatedAssetEvents 在防抖内容落地前调用，小列表的交互监听全部丢失

**类型：** 事件处理

**问题描述：**
小列表（≤15 条）直接渲染分支：

```ts
this.setContent(html)
this.bindRelatedAssetEvents()
```

`setContent` 是 150ms 防抖，此刻 `this.content` 里还是旧 DOM。`bindRelatedAssetEvents`（第 628、641、661 行）用 `this.content.querySelectorAll('.related-assets' / '.related-asset' / '.item-translate-btn')` 查找元素，查到的是即将被替换的旧节点（或首次渲染时为空集）。结果：≤15 条聚类时"相关资产"的 hover 聚焦、点击回调、以及翻译按钮全部无监听器，用户点击无任何反应。

**修复提示词：**
请修复 `src/components/NewsPanel.ts:453-454` 中事件绑定早于 DOM 落地的问题。在 `renderClusters` 的直接渲染分支中，不要在防抖的 `setContent` 之后立即调用 `bindRelatedAssetEvents()`；改为让 `Panel` 的内容写入支持一个"写入完成后回调"（或在此分支改用同步写入 API），确保 `bindRelatedAssetEvents()` 在新 HTML 真正插入 `this.content` 之后执行。

---

## [NewsPanel.ts:386] 扁平列表渲染出的翻译按钮从未绑定事件，聚类失败时该按钮完全失效

**类型：** 事件处理

**问题描述：**
`renderFlat` 第 386 行会为每条新闻渲染翻译按钮：

```ts
${getCurrentLanguage() !== 'en' ? `<button class="item-translate-btn" title="Translate" data-text="${escapeHtml(item.title)}">文</button>` : ''}
```

但绑定这些按钮的 `bindRelatedAssetEvents`（第 661-668 行）只在聚类分支被调用（第 83 行的 `WindowedList.onRendered` 与第 454 行），`renderFlat` 之后从不调用。而 `renderClustersAsync` 的 catch 分支（第 358-361 行）明确注释"Keep already-rendered flat list visible when clustering fails"——即聚类失败/超时（`analysis-worker.ts:182` 有 30 秒超时会 reject）时扁平列表就是最终态。此时非英文界面下每条新闻都显示一个点击无反应的"文"按钮。

**修复提示词：**
请修复 `src/components/NewsPanel.ts:386` 渲染的翻译按钮在扁平列表模式下无监听器的问题。配合前述事件委托改造，把 `.item-translate-btn` 的点击处理下沉到 `this.content` 上的一次性委托监听器中，使 `renderFlat` 与 `renderClusters` 两条渲染路径都能正常触发 `handleTranslate`。

---

## [NewsPanel.ts:169] handleSummarize 的异步结果与善后定时器在 destroy 后仍写入已销毁的 DOM

**类型：** 状态管理

**问题描述：**
第 169-198 行的 `handleSummarize` 中 `await generateSummary(...)` 没有传入取消信号（`Panel` 已经提供了 `protected get signal(): AbortSignal`，Panel.ts:806，此处未使用），且 `finally` 块无条件回写 UI：

```ts
} finally {
  this.isSummarizing = false
  this.summaryBtn.innerHTML = '✨'
  this.summaryBtn.disabled = false
}
```

`NewsPanel.destroy()`（第 685-705 行）不设置任何"已销毁"标志，也不中止在途的摘要请求。请求在 destroy 之后 resolve 时，`showSummary`（第 241 行）/ `hideSummary` 会继续写入已从文档树移除的 `summaryContainer`。第 191、195 行的 `setTimeout(() => this.hideSummary(), 3000)` 同样未被记录到字段、destroy 时未 `clearTimeout`，构成两个游离定时器，会让整个 panel 实例（含 `relatedAssetContext`、`windowedList` 闭包）在定时器到期前无法被回收。

**修复提示词：**
请修复 `src/components/NewsPanel.ts:169` 中摘要请求与定时器缺少销毁保护的问题。在 `handleSummarize` 中把 `this.signal` 传给 `generateSummary`（若其不支持则在 resolve 后先检查一个新增的 `private isDestroyed` 标志再写 DOM）；把第 191、195 行的 `setTimeout` 句柄保存到实例字段，并在 `destroy()` 中 `clearTimeout` 并将 `isDestroyed` 置为 true。

---

## [player-renderer.ts:69] HLS 致命错误时先清空 nativeVideo 引用，导致视频元素无法被暂停/卸载

**类型：** 内存泄漏

**问题描述：**
`attachHlsJs` 的致命错误分支（第 66-76 行）：

```ts
hls.destroy()
cb.setHlsInstance(null)
cb.setNativeVideo(null)
```

`cb.setNativeVideo(null)` 把面板的 `this.nativeVideoElement` 置空，但那个 `<video>` 元素仍挂在 `playerContainer` 里且 `src` 未清除。此后 `destroyPlayer()`（index.ts:253）中的 `this.nativeVideoElement.pause(); removeAttribute("src"); load()` 因为引用已为 null 而整段跳过，video 元素只被 `innerHTML = ""` / `replaceChildren` 从 DOM 摘除。游离的 media element 在 `pause()`+`removeAttribute('src')`+`load()` 之前会继续持有网络连接和解码缓冲区，反复切换失败频道时会累积多个后台下载的 video。`tryNextBackupUrl`（第 141 行 `ctx.playerContainer.innerHTML = ""`）同样只清 DOM 不卸载媒体，且第 138 行读的是陈旧的 `ctx.nativeVideoElement`。

**修复提示词：**
请修复 `src/components/live-news/player-renderer.ts:69` 与 `src/components/live-news/player-renderer.ts:138,141` 中视频元素未卸载即丢弃引用的内存泄漏。在 `attachHlsJs` 的致命错误分支和 `tryNextBackupUrl` 中，调用 `cb.setNativeVideo(null)` / 清空容器**之前**，先对当前 video 元素执行 `pause()`、`removeAttribute("src")`、`load()`；`tryNextBackupUrl` 第 138 行应改用实时的 native video 引用而非 ctx 快照。

---

## [youtube-api.ts:58] loadYouTubeApi 在多条路径上可能永不 settle，调用方无限挂起

**类型：** 错误处理

**问题描述：**
`loadYouTubeApi` 返回的 Promise 只有 `resolve`、没有超时也没有 reject。两条路径可能永不 settle：

1. 第 58-67 行 `existingScript` 分支：若脚本标签已存在但加载失败（广告拦截器把请求 abort，或上一次尝试留下了残标签），`window.YT?.Player` 为 undefined，代码只是改写 `window.onYouTubeIframeAPIReady` 后 `return`，没有任何 `script.onerror` 兜底——回调永不触发，Promise 永挂。
2. 第 73-85 行首次注入分支：只处理了 `script.onerror`。若脚本请求成功返回但被 CSP 拦截执行、或返回的是拦截器的空响应体（HTTP 200），`onerror` 不会触发，`onYouTubeIframeAPIReady` 也永不调用，Promise 同样永挂。

调用方 `index.ts:540` 是 `const apiLoaded = await loadYouTubeApi()`，一挂就意味着 `initializePlayer` 永不返回：`showEmbedError` 不会执行，`startBotCheckTimeout()`（第 570 行）也不会被设置，用户面对空白播放器且没有任何错误提示或重试入口。

**修复提示词：**
请修复 `src/components/live-news/youtube-api.ts:44` 中 `loadYouTubeApi` 可能永不 settle 的问题。在该函数中为整个 Promise 增加超时兜底（例如 10 秒后 `resolve(false)` 并设置 `apiLoadFailed = true`、`apiPromise = null`），并为 `existingScript` 分支补上 `existingScript.addEventListener('error', ...)` 以及"脚本已 complete 但 `window.YT` 仍缺失"的即时判定，确保任何路径下调用方都能拿到 boolean 结果。

---

## [live-news/index.ts:208] 标签页隐藏时只清除空闲定时器而不暂停播放，后台直播永久持续

**类型：** 逻辑 Bug

**问题描述：**
`setupIdleDetection` 的可见性处理器（第 208-210 行）：

```ts
this.boundVisibilityHandler = () => {
  if (document.hidden) { if (this.idleTimeout) clearTimeout(this.idleTimeout) }
  else { this.resumeFromIdle(); this.boundIdleResetHandler() }
}
```

隐藏时清掉了 `idleTimeout` 却**没有**调用 `pauseForIdle()`。而 `boundIdleResetHandler`（第 212-217 行）依赖 `mousedown/keydown/scroll/touchstart/mousemove` 事件重设定时器——标签页隐藏后这些事件不再产生，唯一能触发暂停的 5 分钟定时器又被主动清除了。结果是切到后台的标签页会**无限期继续拉流**（HLS 分片下载或 YouTube iframe 播放），与 `IDLE_PAUSE_MS = 5 * 60 * 1000` 的节流意图完全相反，正是最需要省流量/CPU 的场景反而不省。

**修复提示词：**
请修复 `src/components/live-news/index.ts:208` 中标签页隐藏时不暂停播放的逻辑错误。在 `setupIdleDetection` 的 `boundVisibilityHandler` 内，`document.hidden` 分支应在清除 `idleTimeout` 之后主动调用 `this.pauseForIdle()`（或设置一个较短的隐藏态暂停定时器），使后台标签页能真正停止拉流；恢复可见时保持现有的 `resumeFromIdle()` 行为。

---

## [live-news/index.ts:330] switchChannel 的 Promise 未处理，拒绝时静默失败

**类型：** 错误处理

**问题描述：**
`createChannelButton` 的点击处理器（第 330 行）：

```ts
e.preventDefault(); this.switchChannel(channel)
```

`switchChannel` 是 `async`（第 419 行）却既未 `await`、未 `void`、也没有 `.catch()`。函数体内 `await this.resolveChannelVideo(channel)`（第 426 行）之后紧接着操作 DOM 与播放器，全程没有 `try/catch`。同类调用第 607 行虽然写了 `void this.switchChannel(...)`，但 `void` 只是消除 lint 警告，同样不捕获拒绝。任何来自 `resolveChannelVideo` 之后逻辑（如 `renderNativeHlsPlayer`、`renderDesktopEmbedAsync`）的同步抛错都会变成未处理的 Promise rejection：频道按钮的 `loading` class 永不清除（清除逻辑在第 427-430 行的后续代码里），用户界面卡在"正在加载"且控制台之外没有任何反馈。

**修复提示词：**
请修复 `src/components/live-news/index.ts:330` 中 `switchChannel` 未处理 Promise 拒绝的问题。在方法 `switchChannel` 内部用 `try/catch/finally` 包裹 `resolveChannelVideo` 之后的逻辑，`finally` 中确保移除所有频道按钮的 `loading` class，`catch` 中调用 `this.showOfflineMessage(channel)` 或显示错误态；同时把第 330 行与第 607 行的调用改为 `void this.switchChannel(channel).catch(...)` 形式以避免未处理拒绝。

---

## [live-news/index.ts:103] channels[0] 断言后无兜底，空频道列表会让构造函数抛异常

**类型：** 逻辑 Bug

**问题描述：**

```ts
this.channels = loadChannelsFromStorage()
if (this.channels.length === 0) this.channels = getDefaultLiveChannels()
this.activeChannel = this.channels[0] as LiveChannel
```

`as LiveChannel` 抹掉了索引访问返回 `undefined` 的可能性，且 `getDefaultLiveChannels()` 的返回结果没有再做一次长度检查（该函数依 `SITE_VARIANT` 分支返回不同数组，见 `channel-data.ts`）。若默认列表也为空，`this.activeChannel` 为 `undefined`，紧随其后的 `this.renderPlaceholder()`（第 108 行）读取 `this.activeChannel.name`（第 120 行）立刻抛 TypeError，整个 panel 构造失败。第 607 行的 `refreshChannelsFromStorage` 有同样的 `this.channels[0]!` 断言。

**修复提示词：**
请修复 `src/components/live-news/index.ts:103` 与 `src/components/live-news/index.ts:607` 中对 `channels[0]` 的不安全断言。在构造函数与 `refreshChannelsFromStorage` 中，取首个频道后显式判空；若 `channels` 与默认列表均为空，渲染一条"无可用频道"的提示并跳过播放器初始化，而不是依赖 `as LiveChannel` / `!` 断言。

---

## [MonitorPanel.ts:54] addMonitor 对 getElementById 结果做 as 断言后直接取值，无 null 守卫

**类型：** 类型错误

**问题描述：**

```ts
const input = document.getElementById('monitorKeywords') as HTMLInputElement
const keywords = input.value.trim()
```

第 54 行的 `as HTMLInputElement` 抹掉了 `HTMLElement | null` 的可空性，第 55 行随即解引用。`monitorKeywords` 是靠 `renderInput()`（第 19-49 行）写入 `this.content` 的全局 id，而 `renderResults`（第 105 行）、`renderMonitorsList`（第 80 行）都通过全局 `document.getElementById` 定位子节点——一旦 panel 被 `hide()`/重建，或父容器 `Panel.setContent` / `showError`（Panel.ts:596 的 `replaceChildren`）清空过 `this.content`，输入框就不存在了，此时用户按 Enter 触发 `addMonitor` 会抛 `TypeError: Cannot read properties of null (reading 'value')`。同样第 68 行 `input.value = ''` 也无保护。

**修复提示词：**
请修复 `src/components/MonitorPanel.ts:54` 中对 `getElementById` 结果的不安全断言。在方法 `addMonitor` 中改为 `const input = document.getElementById('monitorKeywords'); if (!(input instanceof HTMLInputElement)) return`，再访问 `input.value`；同时把 `renderInput` 中创建的 input / monitorsList / monitorsResults 元素保存为实例字段，让 `renderMonitorsList`（第 80 行）和 `renderResults`（第 105 行）改用字段引用而不是全局 `document.getElementById`。

---

## [MonitorPanel.ts:130] 关键词匹配用 \b 词边界，中文关键词永远匹配不上

**类型：** 逻辑 Bug

**问题描述：**

```ts
const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const regex = new RegExp(`\\b${escaped}\\b`, 'i')
return regex.test(searchText)
```

JS 的 `\b` 定义为 `\w`（`[A-Za-z0-9_]`）与非 `\w` 的交界。中文/日文/阿拉伯文等字符全部属于非 `\w`，因此当关键词为中文（如"台海"）时，`\b台海\b` 要求其两侧出现 `\w` 字符，在纯中文标题里恒不成立——匹配永久失败。本项目存在 `README.zh.md`、`src/config/live-china.ts` 与 `.env.china.example`，明确支持中文场景，因此这是实际可触发的功能失效。此外该正则在 `news × monitors × keywords` 三重循环内每次都重新编译（第 118-132 行），列表规模上去后是纯粹的重复开销。

**修复提示词：**
请修复 `src/components/MonitorPanel.ts:130` 中 `\b` 词边界导致非拉丁字符关键词无法匹配的问题。在方法 `renderResults` 中，对仅含 `[\w]` 的关键词保留 `\b...\b`，对包含非 ASCII 字符的关键词退化为直接 `includes` 子串匹配；同时把每个 monitor 的关键词正则在进入 `news.forEach` 循环之前预编译并缓存，避免在三重循环内反复 `new RegExp`。

---

## 三、覆盖缺口与待补事项

以下内容本次**未能完成扫描**，建议作为后续任务补充：

1. **`src/app/` 目录整体**（面板生命周期、事件处理、状态管理、刷新调度器）—— 负责该部分的子代理两次遭遇上下文超限，第二次任务在汇报截止时仍在运行。已知线索：`src/app/event-handlers.ts:421/424` 存在 `href="${b.href}"` / `${b.label}` 未转义插值（数据源为本地 `buttonsForPlatform()`，低危，已列入任务 B 的批量清理项）。
2. **`Panel.ts` 与 `VirtualList.ts` 的专项扫描** —— 本次仅在追查其他线索时确认了三点：`Panel.ts:825-827` 的 `tooltipCloseHandler` 在 `destroy()` 中**已正确移除**（无泄漏）；`Panel.ts:709/733` 的 `innerHTML` 字符串 diff 渲染路径是全部面板共用的写入点，也是上文 NewsPanel 三处渲染竞态的共同根因；`Panel.ts:806` 已提供 `protected get signal(): AbortSignal` 但多数面板（如 NewsPanel）未使用它做请求取消。
3. **建议的根因级修复优先级** —— NewsPanel 的三个渲染/绑定缺陷（`:393`、`:454`、`:628`）本质都源于 `Panel.setContent` 的 150ms 防抖写入与直接 `innerHTML` 写入两条路径并存。修复 `Panel` 的内容写入契约（提供取消 + 写入完成回调）比逐个面板打补丁更根本，建议先做 `Panel.ts` 的这项改造再回头处理面板层。

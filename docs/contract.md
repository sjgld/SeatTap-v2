# SeatTap 三端整体方案与接口契约（v2.0 · 最终定稿）

> 本文档为 **服务端（Node-RED 4.1.15）**、**手机端（React Native / Expo SDK 57）**、**桌面硬件端（ESP32 + RC522 + ILI9341 + WS2812B）** 三端并行开发与联调验收的**唯一真相来源**。
> 严格遵循 **CPD（创新程序设计）** 与 **CTCP（互联网产品与通讯技术）** 两门课程要求。

---

## 一、三端架构与课程合规边界

```
┌───────────────────────────┐   MQTT (1883, QoS 1)   ┌────────────────────────────────────┐
│  ESP32 桌面硬件（CTCP）    │ ─────────────────────▶ │      Node-RED 4.1.15（CTCP）        │
│  RC522 + ILI9341 + WS2812 │ ◀───────────────────── │  4 Tab 标准 flows.json 可直接导入   │
│  实机：A-01（isLive=true） │   retained state JSON  │  fn-apply 唯一状态机 + global 存储  │
└───────────────────────────┘                        └──────────┬───────────────▲─────────┘
                                                                │               │
                                              WS /ws/seats 推送 │               │ HTTP REST (1880)
                                              (实时同步快照/增量) │               │ fetch 读写 / 绑卡
                                                                ▼               │
                                                     ┌──────────────────────────┴─────────┐
                                                     │   React Native App（CPD）           │
                                                     │   Expo SDK 57（官方 cpd-starter）   │
                                                     │   3 Tab（Zone/My Seat/Verify）      │
                                                     │   + SeatDetail Stack + 独立 Debug   │
                                                     └────────────────────────────────────┘
```

### 课程硬要求对照
- **CPD（创新程序设计）**：
  - 基于官方 `W4S2_cpd-starter.zip`（Expo SDK 57 / React Native 0.86.3 / React 19.2.3），**零新增原生依赖**，同一套代码支持 Android 课程 APK（`npx expo start`）与 iPhone / HarmonyOS NEXT 浏览器（`npx expo start --web`）。
  - 目录结构严格按 `CPD_W6S1`：`App.js`、`theme.js`、`data/mock.js`、`components/`、`screens/`、`services/`。
  - 函数组件 + Hooks（`useState` / `useEffect`），列表用 `FlatList`，导航用 **Tabs + Stack**（列表进详情**只传 `seatId`**），补齐 **Loading / Error(含 Retry) / Empty** 三态。
- **CTCP（互联网产品与通讯技术）**：
  - 标准 **Node-RED 4.1.15**（`npx node-red@4.1.15`），`flows.json` 可直接 Import + Deploy 并在编辑器中展示全部节点。
  - `http in` + `http response` + JSON + `file` 访问日志 + `global.seattap` + MQTT 双向通信 + Tab 4 模拟桌面。
  - 硬件侧不暴露任何 HTTP 服务，全部走 MQTT。

---

## 二、基础约定与固定参数

| 项目 | 固定值 | 说明 |
|---|---|---|
| HTTP Base URL | `http://<LAPTOP_IP>:1880` | 需在 Node-RED `settings.js` 开启 `uiHost: "0.0.0.0"` 与 CORS |
| WebSocket URL | `ws://<LAPTOP_IP>:1880/ws/seats` | 服务端主动推送全量快照与增量变化 |
| MQTT Broker | `mqtt://<LAPTOP_IP>:1883` | Mosquitto，QoS 1 |
| 区域与座位 | **3 区 × 4 座 = 12 座** | `A-01~A-04`（Level 3 · Quiet Zone）、`B-01~B-04`（Level 3 · Group Zone）、`C-01~C-04`（Level 4 · Window Zone）；仅 `A-01` 为实机（`isLive: true`） |
| 四状态枚举 | `AVAILABLE` / `OCCUPIED` / `AWAY` / `VERIFY` | 严格大写 |
| 状态色值 | `#22C55E` / `#3B82F6` / `#F59E0B` / `#EF4444` | 绿 / 蓝 / 琥珀 / 红 |
| 暂离默认 / 上限 | `awayDefaultMin = 15` / **`awayMaxMin = 45`** | 整数分钟，1–45；App 提供 `15m / 30m / 45m` 快捷项，环境变量 `SEATTAP_AWAY_MAX_MIN` 可覆盖 |
| 核验宽限期 | **`verifyGraceSec = 600`**（10 分钟） | 环境变量 `SEATTAP_VERIFY_GRACE_SEC` 可覆写（如 `15` 秒用于答辩速演） |
| 占座防抖 | `tapDebounceMs = 2500`（2.5 秒） | 刚占座/返回/核验后 2.5 秒内防抖忽略 |
| 二次刷卡确认离座 | **方案 1**：确认窗 **`releaseConfirmSec = 8`**（8 秒），确认第 2 刷最短间隔 `releaseConfirmDebounceMs = 800`（0.8 秒） | 配合硬件移卡连续 ≥ 500ms，彻底避免误触释放，**不增加第 5 状态** |
| 陌生卡与一卡一座 | **严格绑卡**（未知卡拒绝 `UNKNOWN_CARD`）+ **一卡同时最多占 1 座**（`USER_ALREADY_SEATED`） | 预置 5 位组员卡号，并支持通过 `POST /cards/bind` 动态绑定新校园卡 |
| 时间与空值 | Unix 毫秒整数；空值一律 `null` | JSON UTF-8，所有约定字段稳定输出 |
| 隐私原则 | 任何公开接口/WS/MQTT/日志**绝不返回完整 `cardUid`** | 仅内部比对与 `X-Card-UID` 请求头使用；个人绑卡接口仅回脱敏 `cardLast4` |

### 预置组员卡片映射（可在 `00-boot.js` 替换为实测校园卡 UID）
| `userId` | `name` | 默认演示 `cardUid` |
|---|---|---|
| `u-04a1b2c3` | `Jinshan` | `04A1B2C3` |
| `u-04d4e5f6` | `Haoyang` | `04D4E5F6` |
| `u-04a7b8c9` | `Xiaoxin` | `04A7B8C9` |
| `u-04dadbdc` | `Leyan` | `04DADBDC` |
| `u-04c1d2e3` | `Hanyu` | `04C1D2E3` |

---

## 三、统一数据模型（Server / App / `data/mock.js` 字段完全一致）

### 1. `Seat`（单个工位公开对象）
```json
{
  "seatId": "A-01",
  "zone": "A",
  "isLive": true,
  "state": "AWAY",
  "owner": {
    "userId": "u-04a1b2c3",
    "name": "Jinshan",
    "since": 1764740000000
  },
  "since": 1764740600000,
  "updatedAt": 1764740600000,
  "awayDeadline": 1764741500000,
  "awayReason": "Lunch",
  "verifyDeadline": null,
  "releaseConfirmUntil": null,
  "lastSeenAt": 1764740590000,
  "version": 4
}
```
- `isLive`：`A-01` 为 `true`，其余 11 座为 `false`。
- `releaseConfirmUntil`：仅在 `OCCUPIED` 状态触发「第 1 次刷卡待确认离座」的 8 秒窗口内为 Unix ms 截止时间戳，其余时间均为 `null`（状态仍严格为 `OCCUPIED`）。
- 状态字段不变量：
  - `AVAILABLE`：`owner=null`, `awayDeadline=null`, `awayReason=null`, `verifyDeadline=null`, `releaseConfirmUntil=null`
  - `OCCUPIED`：`owner!=null`, `awayDeadline=null`, `awayReason=null`, `verifyDeadline=null`
  - `AWAY`：`owner!=null`, `awayDeadline!=null`, `verifyDeadline=null`, `releaseConfirmUntil=null`
  - `VERIFY`：`owner!=null`, `awayDeadline=null`, `awayReason=null`, `verifyDeadline!=null`, `releaseConfirmUntil=null`

### 2. `RecentItem`（最近业务动态，保留最近 20 条，按 `id` 降序）
```json
{
  "id": 18,
  "seatId": "A-01",
  "from": "OCCUPIED",
  "to": "AVAILABLE",
  "reason": "TAP_RELEASED",
  "owner": "Jinshan",
  "awayReason": null,
  "ts": 1764741200000
}
```
- `owner`：记录本次变化关联的座主姓名（释放或超时释放时保留原座主姓名）。
- `reason` 固定枚举（9 种）：
  - `CLAIMED`（空位刷卡占座）
  - `TAP_RELEASED`（在座本人二次刷卡确认离座）
  - `AWAY_SET`（App 设置或更新暂离）
  - `RETURNED`（暂离中本人刷卡返回）
  - `CHECK_REQUESTED`（App 发起在座核验）
  - `VERIFIED`（核验中本人刷卡保座）
  - `AWAY_TIMEOUT`（暂离到期转入核验）
  - `VERIFY_TIMEOUT`（核验到期自动释放）
  - `RELEASED`（App 主动释放）

### 3. `Snapshot`（`GET /seats` 的 `data` 与 WS `snapshot` 共用）
```json
{
  "zones": [
    { "id": "A", "name": "Level 3 · Quiet Zone" },
    { "id": "B", "name": "Level 3 · Group Zone" },
    { "id": "C", "name": "Level 4 · Window Zone" }
  ],
  "seats": [ /* 12 个 Seat，按 seatId 升序 */ ],
  "counts": { "total": 12, "free": 10, "occupied": 1, "away": 1, "verify": 0 },
  "recent": [ /* 最近 20 条 RecentItem，按 id 降序 */ ],
  "config": {
    "awayDefaultMin": 15,
    "awayMaxMin": 45,
    "verifyGraceSec": 600,
    "releaseConfirmSec": 8,
    "debugEnabled": true
  },
  "serverTime": 1764741200000
}
```

---

## 四、四状态机与防误触二次刷卡确认规则

| 当前状态 | 触发事件 | 条件 | 目标状态 | `reason` | 说明 / 副作用 |
|---|---|---|---|---|---|
| `AVAILABLE` | 刷卡 `TAP` | 未知未绑定卡 | 不变 | — | 拒绝 `UNKNOWN_CARD`（401），屏闪红 1 秒 |
| `AVAILABLE` | 刷卡 `TAP` | 已绑定卡，但本人已在另一工位占座 | 不变 | — | 拒绝 `USER_ALREADY_SEATED`（409），屏闪红 1 秒 |
| `AVAILABLE` | 刷卡 `TAP` | 已绑定卡且未占其他工位 | `OCCUPIED` | `CLAIMED` | 绑定 `owner`，写 `recent`，屏变蓝 `{name} / IN USE` |
| `OCCUPIED` | 刷卡 `TAP` | 他人卡 | 不变 | — | 拒绝 `SEAT_OCCUPIED`（409），屏闪红 1 秒 |
| `OCCUPIED` | 刷卡 `TAP` | 本人卡，距上次刷卡 `< 2500ms` 且未处于确认窗 | 不变 | — | 静默防抖忽略 |
| `OCCUPIED` | 刷卡 `TAP` | 本人卡，**第 1 次刷卡**（`releaseConfirmUntil` 为空或已过期） | `OCCUPIED`（不变） | —（不写 `recent`） | 开启 8 秒确认窗 `releaseConfirmUntil = now + 8000`；桌面屏切提示 **`TAP AGAIN` / `TO LEAVE 00:08`**（琥珀提示色 + 呼吸灯）；WS 下发 `seat` 更新提示态 |
| `OCCUPIED` | 刷卡 `TAP` | 本人卡，**8 秒确认窗内第 2 次刷卡**（距第 1 刷 ≥ `800ms`） | **`AVAILABLE`** | **`TAP_RELEASED`** | **确认离座**：清空 `owner` 与 `releaseConfirmUntil`，写 `recent`，屏变绿 `FREE / TAP TO CLAIM` |
| `OCCUPIED` | `TICK` | `releaseConfirmUntil` 8 秒到期未再刷 | `OCCUPIED`（不变） | — | 清空 `releaseConfirmUntil`，桌面屏自动恢复蓝色 `{name} / IN USE` |
| `OCCUPIED` / `AWAY` | `POST /seats/:id/away` | 本人 `X-Card-UID` 匹配 | `AWAY` | `AWAY_SET` | 清空 `releaseConfirmUntil`，设置 `awayDeadline = now + minutes*60000`、`awayReason` |
| `OCCUPIED` | `POST /seats/:id/verify` | 任意人 | `VERIFY` | `CHECK_REQUESTED` | 清空 `releaseConfirmUntil`，设置 `verifyDeadline = now + verifyGraceSec*1000` |
| `AWAY` | 刷卡 `TAP` | 本人卡 | `OCCUPIED` | `RETURNED` | 清空 `awayDeadline`、`awayReason`，保留 `owner.since` |
| `AWAY` | `TICK` | `now >= awayDeadline` | `VERIFY` | `AWAY_TIMEOUT` | 转入核验倒计时，清空 `awayReason` |
| `VERIFY` | 刷卡 `TAP` | 本人卡 | `OCCUPIED` | `VERIFIED` | 清空 `verifyDeadline`，保住座位，保留 `owner.since` |
| `VERIFY` | `TICK` | `now >= verifyDeadline` | `AVAILABLE` | `VERIFY_TIMEOUT` | 自动释放，清空 `owner` |
| `OCCUPIED` / `AWAY` / `VERIFY` | `POST /seats/:id/release` | 本人 `X-Card-UID` 匹配 | `AVAILABLE` | `RELEASED` | 主动释放，清空 `owner` 与全部倒计时 |
| `AVAILABLE` | `POST /seats/:id/release` | 任意 | `AVAILABLE` | — | 幂等返回 200，无状态变化 |
| `AWAY` / `VERIFY` | 刷卡 `TAP` | 他人卡 | 不变 | — | 拒绝 `NOT_OWNER`（403），屏闪红 1 秒 |

---

## 五、端到端接口契约

### 1. App ↔ Node-RED：HTTP REST（`http://<LAPTOP_IP>:1880`）

- **统一信封**：
  - 成功：`{ "ok": true, "data": { ... }, "error": null, "ts": 1764741200000 }`
  - 失败：`{ "ok": false, "data": null, "error": { "code": "...", "message": "..." }, "ts": 1764741200000 }`
- **请求头**：POST 带 `Content-Type: application/json`；需要本人校验的接口带 `X-Card-UID: <大写HEX>`（也兼容 body 中 `cardUid`）。
- **CORS**：`origin: "*"`，允许 `GET, POST, OPTIONS` 与 `Content-Type, X-Card-UID`。

#### 正式业务端点
| 方法与路径 | 请求头 / Body | 成功 `data` | 权限与校验 |
|---|---|---|---|
| `GET /health` | 无 | `{ status:"up", uptimeSec, seats:12, stats, serverTime }` | 公开 |
| `GET /seats` | 可选 `?zone=A\|B\|C` | `Snapshot` | 公开；带 `?zone=` 时 `seats` 与 `counts` 按区过滤，`recent` 返回全局最新 20 条 |
| `GET /seats/:id` | 无 | `{ seat, serverTime }` | 公开；不存在返回 404 |
| `POST /cards/bind` | `{ "cardUid": "04A1B2C3", "name": "Jinshan" }`（已登记卡可省 `name`） | `{ user: { userId, name, cardLast4 }, seat, serverTime }` | 校验卡号为 8/14/20 位十六进制；新卡必须提供非空 `name`（≤ 24 字）；返回用户与当前占用座位 |
| `GET /cards/me` | `X-Card-UID: <HEX>` | `{ user: { userId, name, cardLast4 }, seat, serverTime }` | 缺头返回 `401 CARD_REQUIRED`；未登记卡返回 `401 UNKNOWN_CARD` |
| `POST /seats/:id/away` | `X-Card-UID` + `{ "minutes": 30, "reason": "Lunch" }` | `{ seat, deadline, minutes, serverTime }` | 仅座主本人（缺卡 `401 CARD_REQUIRED`，非本人 `403 NOT_OWNER`）；`minutes` 默认 15，限制在 `1..awayMaxMin`；`reason` 最多 24 字 |
| `POST /seats/:id/verify` | `{}`（可选 `X-Card-UID`） | `{ seat, deadline, serverTime }` | 任意人可对 `OCCUPIED` 发起查岗；非 `OCCUPIED` 返回 `409 INVALID_STATE` |
| `POST /seats/:id/release` | `X-Card-UID` + `{}` | `{ seat, serverTime }` | 空位幂等 200；非空位仅座主本人（缺卡 `401`，非本人 `403`） |

#### 独立调试端点（由环境变量 `SEATTAP_DEBUG` 控制，默认开启；设为 `"false"` 返回 `404 DEBUG_DISABLED`；使用 `/sim/*` 前缀以避开 Node-RED 内置 `/debug/*` 保留路由）
| 方法与路径 | 请求体 | 成功 `data` | 说明 |
|---|---|---|---|
| `POST /sim/seats/:id/tap` | `{ "cardUid": "04A1B2C3" }` | `{ seat, result: "CLAIMED"\|"CONFIRM_PENDING"\|"TAP_RELEASED"\|"RETURNED"\|"VERIFIED"\|"DEBOUNCED", serverTime }` | 直接进入与真机 MQTT 相同的 `fn-apply TAP` 逻辑 |
| `POST /sim/reset` | `{}` | `{ reset: true, count: 12, serverTime }` | 清空全部 12 座状态与 `recent` |

#### 错误码总表
| HTTP | `error.code` | 含义 |
|---|---|---|
| 400 | `INVALID_ARGUMENT` / `UNKNOWN_ACTION` | 参数格式错误（如非法卡号、新卡缺姓名） |
| 401 | `CARD_REQUIRED` / `UNKNOWN_CARD` | 缺少 `X-Card-UID` 或卡号尚未绑定 |
| 403 | `NOT_OWNER` | 非当前座主本人 |
| 404 | `SEAT_NOT_FOUND` / `UNKNOWN_ENDPOINT` / `DEBUG_DISABLED` | 工位/路径不存在或调试模式已关闭 |
| 409 | `INVALID_STATE` / `SEAT_OCCUPIED` / `USER_ALREADY_SEATED` | 状态不允许、座位已被他人占用、该卡已占用另一座位 |
| 503 | `NOT_READY` | Node-RED 尚未初始化 |
| 500 | `INTERNAL_ERROR` | 未捕获服务端异常 |

---

### 2. Node-RED ↔ App：WebSocket（`ws://<LAPTOP_IP>:1880/ws/seats`）

| 方向 | `type` | Payload |
|---|---|---|
| App → 服务端 | `hello` | `{ "type": "hello" }` |
| App → 服务端 | `ping` | `{ "type": "ping" }` |
| 服务端 → App | `snapshot` | `{ "type": "snapshot", ...Snapshot, "ts": 1764741200000 }` |
| 服务端 → App | `seat` | `{ "type": "seat", "seat": Seat, "counts": Counts, "recentItem": RecentItem \| null, "from": "...", "to": "...", "reason": "...", "serverTime": 1764741200000, "ts": 1764741200000 }` |
| 服务端 → App | `pong` | `{ "type": "pong", "serverTime": 1764741200000, "ts": 1764741200000 }` |

- **客户端合并规则**：
  - `snapshot` 直接整体替换本地快照并更新 `clockOffset`。
  - `seat` 按 `seatId` 局部合并，若 `incoming.version <= local.version` 且非确认窗状态变化则丢弃（确认窗开关也会递增 `version`，保证绝不乱序）。
  - `recentItem != null` 时按 `id` 去重插入本地 `recent` 顶部并截断至 20 条。
  - `reason === "RESET"` 时清空本地 `recent` 并重拉快照。
  - 断线后指数退避重连（1/2/4/8/15s），并保留 HTTP 下拉/手动刷新兜底。

---

### 3. ESP32 桌牌 ↔ Node-RED：MQTT（`<LAPTOP_IP>:1883`，QoS 1）

| Topic | 方向 | `retain` | Payload |
|---|---|---|---|
| `seattap/desk/<seatId>/event` | 设备 → 服务端 | `false` | 刷卡：`{"type":"tap","uid":"04A1B2C3"}`<br>心跳（30s）：`{"type":"heartbeat"}`<br>上电：`{"type":"boot"}`（服务端立刻补发最新 `state`） |
| `seattap/desk/<seatId>/state` | 服务端 → 设备 | 正常 `true`<br>闪红/确认提示 `false` | 见下方 JSON（变化即推；`AWAY`/`VERIFY` 每 10 秒校时；确认窗内每秒或倒数显示） |
| `seattap/zone/<zone>/summary` | 服务端 → 订阅者 | `true` | `{"zone":"A","total":4,"free":2,"occupied":1,"away":1,"verify":0,"ts":...}` |

`seattap/desk/<seatId>/state` Payload：
```json
{
  "seatId": "A-01",
  "zone": "A",
  "state": "OCCUPIED",
  "color": "#F59E0B",
  "line1": "TAP AGAIN",
  "line2": "TO LEAVE 00:08",
  "owner": "Jinshan",
  "awayReason": null,
  "confirmRelease": true,
  "remainingSec": 8,
  "deadline": 1764741208000,
  "version": 5,
  "ts": 1764741200000,
  "flash": null
}
```
- `confirmRelease`：`boolean`，为 `true` 时 ESP32 灯带呼吸闪烁琥珀色提示"再次刷卡确认离座"，本地倒数 8 秒；8 秒后服务端下发 `confirmRelease: false`、`color: "#3B82F6"`、`line1: "Jinshan"`、`line2: "IN USE"` 恢复蓝色常亮。
- `flash`：刷卡被拒时为 `"#EF4444"`（且消息不设 `retain`），ESP32 闪红灯 1 秒并短暂显示错误提示后恢复当前状态。
- **硬件接线锁定**：
  - 2.4" ILI9341 SPI TFT (VSPI)：`SCK=18, MOSI=23, CS=5, DC=2, RST=4, LED/VCC=3.3V`
  - RC522 RFID (HSPI)：`SCK=14, MOSI=13, MISO=12, SS=15, RST=27, VCC=3.3V（严禁5V）`
  - WS2812B 灯带：`DIN=26, VCC=5V(VIN), GND共地`，默认 12 颗灯，代码限亮度 ≤ 50/255
  - 固件防连触：同一卡片贴卡只发 1 次 `tap`，必须检测到连续离开 `≥ 500ms` 才允许下一次读卡上报。

---

## 六、App 导航图与目录约定（CPD 课程标准）

```
SeatTap-v2/
├── docs/contract.md            # 本契约（唯一真相）
├── server/                     # Node-RED 4.1.15 标准服务端（含 flows.json 与单测/冒烟测试）
├── app/                        # Expo SDK 57 React Native App（基于官方 cpd-starter）
│   ├── App.js                  # RootStack (MainTabs + Debug) + 全局 SeatContext
│   ├── theme.js                # 统一深色设计令牌（Proposal v6 视觉）
│   ├── data/mock.js            # 与契约字段 100% 一致的 3区12座 Mock 数据
│   ├── components/             # SeatCard / StatusBadge / CountdownText / RecentRow / StateView
│   ├── screens/                # ZoneScreen / SeatDetailScreen / MySeatScreen / VerifyScreen / DebugScreen
│   └── services/               # api.js (HTTP REST) / ws.js (WebSocket 实时同步)
└── firmware/                   # ESP32 PlatformIO 固件（对齐本 MQTT 契约）
```

- **导航流转**：
  - `MainTabs`（底部 3 Tab：`Zone` / `My Seat` / `Verify`，`headerShown: false`）
  - `Zone` Tab 内嵌 Stack：`ZoneList` → 点击任意座位只传 `{ seatId }` → `SeatDetail`
  - 顶栏右侧独立 `Debug` 按钮 → `RootStack` 推入 `DebugScreen`（Mock/Live 切换、IP 配置与 `/health` 检测、绑卡/切换测试卡、模拟刷卡 `/sim/seats/:id/tap`、一键清场 `/sim/reset`）。

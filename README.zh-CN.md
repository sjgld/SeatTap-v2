<div align="center">

<h1>SeatTap</h1>

<p><strong>智能 RFID 桌面终端与实时图书馆座位生态系统</strong></p>

<p>
  <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
</p>

<p>
  <a href="#demo">
    <img src="https://img.shields.io/badge/%E6%BC%94%E7%A4%BA%E8%A7%86%E9%A2%91-80s_MP4-F59E0B?style=for-the-badge&logo=youtube&logoColor=white" alt="演示视频" />
  </a>
  <img src="https://img.shields.io/badge/%E7%B1%B3%E5%85%B0%E7%90%86%E5%B7%A5_%C3%97_%E8%A5%BF%E5%AE%89%E4%BA%A4%E5%A4%A7-%E7%AC%AC_16_%E7%BB%84-111827?style=for-the-badge" alt="米兰理工 x 西安交大 第16组" />
  <img src="https://img.shields.io/badge/ESP32-PlatformIO-0F766E?style=for-the-badge&logo=espressif&logoColor=white" alt="ESP32 PlatformIO" />
  <img src="https://img.shields.io/badge/Node--RED-4.1.15-8F0000?style=for-the-badge&logo=nodered&logoColor=white" alt="Node-RED 4.1.15" />
  <img src="https://img.shields.io/badge/MQTT-QoS_1_%2B_%E4%BF%9D%E7%95%99%E6%80%81-660066?style=for-the-badge&logo=eclipsemosquitto&logoColor=white" alt="MQTT QoS 1" />
  <img src="https://img.shields.io/badge/React_Native-Expo_SDK_57-C2410C?style=for-the-badge&logo=react&logoColor=white" alt="React Native Expo SDK 57" />
</p>

<p>
  <a href="#demo">演示视频</a> &nbsp;&bull;&nbsp;
  <a href="#overview">四状态引擎</a> &nbsp;&bull;&nbsp;
  <a href="#architecture">系统架构</a> &nbsp;&bull;&nbsp;
  <a href="#app">移动应用</a> &nbsp;&bull;&nbsp;
  <a href="#hardware">硬件设计</a> &nbsp;&bull;&nbsp;
  <a href="#quickstart">快速启动</a> &nbsp;&bull;&nbsp;
  <a href="#team">团队信息</a>
</p>

<br />

<img src="docs/media/hero_poster.jpg" alt="SeatTap 概念展板" width="100%" />

</div>

<br />

<a id="demo"></a>

## 🎬 演示视频

下方动态预览在主页自动循环展示核心画面，点击即可观看 **80 秒完整有声实机演示视频**（`docs/media/seattap_demo.mp4`）。

<div align="center">
  <a href="https://github.com/sjgld/SeatTap-v2/blob/main/docs/media/seattap_demo.mp4">
    <img src="docs/media/demo_preview.gif" alt="SeatTap 演示精华动态预览" width="84%" />
  </a>
  <br /><br />
  <a href="https://github.com/sjgld/SeatTap-v2/blob/main/docs/media/seattap_demo.mp4">
    <img src="https://img.shields.io/badge/%E2%96%B6%20%E8%A7%82%E7%9C%8B%E5%AE%8C%E6%95%B4_80s_%E6%BC%94%E7%A4%BA%E8%A7%86%E9%A2%91_(MP4)-F59E0B?style=for-the-badge" alt="观看完整80秒演示视频" />
  </a>
  &nbsp;
  <a href="https://raw.githubusercontent.com/sjgld/SeatTap-v2/main/docs/media/seattap_demo.mp4">
    <img src="https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD_MP4_(13.4_MB)-1F2937?style=for-the-badge" alt="下载 MP4" />
  </a>
</div>

---

<a id="overview"></a>

## 💡 项目概述与四状态公平引擎

高峰期约 **30% 的图书馆自习座位**被无人看管的书包长期霸占，离开时长对外完全不可见，不仅引发同学间摩擦，管理员也难以逐层巡逻。**SeatTap** 将 100% 静音的 **RFID 智能桌面终端**、**单写入者 Node-RED 后端引擎**与 **实时移动配套应用**联动，让每一个座位的状态清晰、公平、可核验。

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/media/state_open.jpg" alt="空闲状态" width="100%" /><br />
      <strong>🟢 空闲（OPEN）</strong><br />
      <sub>暖瓷白高对比待机屏，轻刷已登记校园卡即可占座。</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/state_inuse.jpg" alt="使用中状态" width="100%" /><br />
      <strong>🔵 使用中（IN USE）</strong><br />
      <sub>同步占座人深浅主题正计时，8 秒二次刷卡防误触保护。</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/state_away.jpg" alt="暂离状态" width="100%" /><br />
      <strong>🟠 暂离（AWAY）</strong><br />
      <sub>手机端设 15–45 分钟暂离事由，琥珀倒计时且禁止远程续时。</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/state_verify.jpg" alt="核验中状态" width="100%" /><br />
      <strong>🔴 核验中（VERIFY）</strong><br />
      <sub>同伴查岗或暂离到期触发 10 分钟红光宽限，无人刷卡自动释放。</sub>
    </td>
  </tr>
</table>

### ✨ 核心工程亮点

- **推送优先的 MQTT 架构（ESP32 零 HTTP）：** 基于 Mosquitto `MQTT QoS 1` 实现亚秒级双向推送、30 秒设备心跳以及 **保留消息（Retain）** 断电重启秒级自愈。
- **单写入者公平用座引擎：** `Node-RED 4.1.15`（`fn-apply`）统一托管全部 **12 个座位**（`A-01` 实机终端 + 11 个模拟座位），单调递增版本号防冲突、强制一卡一座，完整卡号严格留存服务端（对外仅显后 4 位）。
- **软硬件多重防误触：** 固件 `600 ms` 移卡检测 + `1.2 s` 硬件冷却 + `2.5 s` 服务端去抖 + `8 s` 二次刷卡确认离座窗口，彻底杜绝碰卡误退座。
- **双核双 SPI 静音桌面终端：** ESP32 Core 0 独立处理 MQTT 通信，Core 1 驱动 25 FPS 丝滑进度条；VSPI（2.4 寸 ILI9341）与 HSPI（3.3 V RC522）总线隔离零冲突，配 360° 21 颗灯珠柔光环。
- **跨端深浅主题实时联动：** 在手机端 `Profile` 页切换深色/浅色主题，实体桌面 TFT 屏经 MQTT 实时同步切换。

---

<a id="architecture"></a>

## 🏗️ 系统架构

```mermaid
flowchart LR
  subgraph DESK["ESP32 桌面终端（座位 A-01）"]
    RFID["RC522 13.56 MHz 读卡器（HSPI）"]
    UI["2.4 寸 IPS 屏（VSPI）+ 21 颗 WS2812B 灯珠"]
  end

  subgraph SERVER["Node-RED 4.1.15 + Mosquitto（:1883 / :1880）"]
    BROKER["Mosquitto MQTT 代理"]
    FSM["单写入者 fn-apply（12 座 · 四状态机）"]
    API["11 个 REST 接口 + /ws/seats"]
    BROKER <--> FSM <--> API
  end

  subgraph APP["React Native 应用（Expo SDK 57）"]
    TABS["图书馆（2x2 网格）/ 我的座位 / 个人"]
  end

  DESK <-- "MQTT QoS 1 + Retain<br/>发布 .../event | 订阅 .../state" --> BROKER
  API <-- "WebSocket 实时推送<br/>+ 5 秒 REST 轮询兜底" --> APP
```

| 接口层级 | 主题 / 路径 | 说明 |
| :--- | :--- | :--- |
| **终端上行** | `seattap/desk/<id>/event` | 刷卡事件（`uid`）、开机自检与 `30 s` 心跳（`QoS 1`） |
| **终端下行** | `seattap/desk/<id>/state` | 完整渲染帧与用户主题（`QoS 1`，**保留态**断电自愈） |
| **分区汇总** | `seattap/zone/<z>/summary` | 分区实时占用汇总（`QoS 1`，**保留态**） |
| **移动实时推送** | `ws://<host>:1880/ws/seats` | 亚秒级状态广播，内置 `clockOffset` 校时与 `3 s` 断线重连 |
| **移动操作接口** | `11 个 REST API`（`/seats`、`/away`、`/verify`、`/release`、`/theme`、`/health`） | 权威状态变更接口，离线时 `5 s` REST 自动兜底 |

---

<a id="app"></a>

## 📱 移动应用

严格基于官方 **CPD 启动模板（`Expo SDK 57`、React Native `0.86`、零新增原生依赖）** 开发，同一份代码直接运行于课程 Android APK 与手机/桌面浏览器。全局状态集中托管于 `App.js` 单一数据源，页面跳转仅传递 `{ seatId }`。

<div align="center">
  <table>
    <tr>
      <td align="center" width="33%">
        <img src="docs/media/app_library.png" alt="图书馆页" width="76%" /><br />
        <strong>图书馆（Library）</strong><br />
        <sub>实时 2&times;2 颜色编码视图网格与顶部全局核验条</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/media/app_myseat.png" alt="我的座位页" width="76%" /><br />
        <strong>我的座位（My Seat）</strong><br />
        <sub>在座计时、15–45 分钟暂离预设与一键释放</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/media/app_profile.png" alt="个人页" width="76%" /><br />
        <strong>个人（Profile）</strong><br />
        <sub>校园卡切换、桌面主题实时同步与调试控制台</sub>
      </td>
    </tr>
  </table>
</div>

---

<a id="hardware"></a>

## 🔧 硬件与工业设计

四件套可 3D 打印模块化外壳（`OpenChassis_Base`、`OuterShell_Hood`、`DiffuserCollar`、`TopCap_NFC`），配备顶部下沉式 NFC 刷卡区与背部齐平 USB-C 接口，下方渲染图均由真实 STL 装配体本地 PBR 渲染生成。

<div align="center">
  <table>
    <tr>
      <td align="center" width="52%">
        <img src="docs/media/cad_rear.jpg" alt="背部 USB-C 与嵌入式 NFC 顶盖" width="96%" /><br />
        <strong>背部 USB-C 接口与嵌入式 NFC 顶盖</strong>
      </td>
      <td align="center" width="48%">
        <img src="docs/media/cad_exploded.jpg" alt="3D 打印外壳爆炸装配图" width="84%" /><br />
        <strong>3D 打印外壳爆炸装配图</strong>
      </td>
    </tr>
  </table>
</div>

### ESP32-WROOM-32 双 SPI 引脚定义

完整接线图与装机手册：[`docs/wiring-diagram.png`](docs/wiring-diagram.png) &nbsp;|&nbsp; [`docs/SeatTap_v2_硬件搭建与高清接线手册.pdf`](docs/SeatTap_v2_硬件搭建与高清接线手册.pdf)

| 模块 | 总线与引脚 | 供电规范 |
| :--- | :--- | :--- |
| **2.4 寸 ILI9341 彩屏** | **VSPI** — `SCK 18`、`MOSI 23`、`CS 5`、`DC 2`、`RST 4`、`BL 25`（PWM） | `5 V` |
| **RC522 13.56 MHz 读卡器** | **HSPI** — `SCK 14`、`MOSI 13`、`MISO 12`、`SS 15`、`RST 27` | **严格 `3.3 V`（严禁接 `5 V`）** |
| **21 颗 WS2812B 环形灯带** | `DIN GPIO 26` | `5 V`（`VIN`，共地） |

---

## 🗂️ 目录结构

```text
SeatTap-v2/
├── app/                     # React Native + Expo SDK 57 手机端（零新增原生依赖）
│   ├── App.js               # 单一数据源、根堆栈与底部标签导航
│   ├── theme.js             # 高对比度深浅色主题令牌
│   ├── data/mock.js         # 统一座位数据契约（离线 Mock 与实机同构）
│   ├── components/          # SeatCard、SeatHeroCard、RecentRow、StateView、CommonUI
│   ├── screens/             # ZoneScreen、MySeatScreen、ProfileScreen、SeatDetailScreen、DebugScreen
│   └── services/            # api.js（REST + clockOffset 校时）与 ws.js（断线自动重连）
├── server/                  # Node-RED 4.1.15 后端（4 个模块化英文流程标签页）
│   ├── flows.json           # 可直接导入部署的完整 Node-RED 流程包
│   ├── src/functions/       # 模块化节点源码（fn-boot、fn-apply、MQTT 与 WS 渲染）
│   └── tools/               # build-flows.mjs、unit-test.mjs（10/10）、smoke-test.mjs（11/11）
├── firmware/                # ESP32 PlatformIO C++ 固件（Core 0 MQTT / Core 1 界面）
│   ├── src/main.cpp         # 双 SPI 彩屏 + RC522 + 21 颗灯珠 + 防误触状态机渲染
│   └── include/             # secrets.example.h（本地复制为 secrets.h）与抗锯齿字库
└── docs/                    # 接口契约、高清接线图、装机手册与展示媒体素材
```

---

<a id="quickstart"></a>

## 🚀 快速启动

### 1. 服务端（Mosquitto + Node-RED 4.1.15）

确保本机 **Eclipse Mosquitto** 已监听 `0.0.0.0:1883`（演示局域网开启 `allow_anonymous true`），然后执行：

```bash
cd server
npm test                 # 运行 10/10 纯逻辑单元测试
npx node-red@4.1.15      # 在 1880 端口启动 Node-RED
```

浏览器打开 `http://localhost:1880`，点击右上角 **Menu → Import** 导入 [`server/flows.json`](server/flows.json) 并点击 **Deploy**，再执行联调冒烟检查：

```bash
npm run smoke            # 运行 11/11 实时端到端冒烟验证
```

### 2. 移动端应用（Expo SDK 57）

```bash
cd app
npm install
npx expo start                     # 使用课程 Android APK 扫码运行
# 或在任意手机/电脑浏览器直接打开：
npx expo start --web --port 8088
```

进入应用 **Profile → Debug Console → Server URL** 即可随时修改后端局域网 IP 并一键测通 `/health`。

### 3. ESP32 桌面固件（PlatformIO）

```bash
cd firmware
cp include/secrets.example.h include/secrets.h
# 在本地编辑 include/secrets.h 填入 2.4 GHz Wi-Fi 信息与电脑局域网 IP（已加入 .gitignore）
pio run -t upload
```

---

<a id="team"></a>

## 👥 团队与课程

**互联网产品与通讯技术（CTCP）** × **创新程序设计（CPD）** 联合课程终期项目  
**米兰理工大学 × 西安交通大学** · **第 16 组（Group 16）** · 2026 年 12 月

| 陈劲杉 | 周乐岩 | 徐浩洋 | 吴涵宇 | 马晓昕 |
| :---: | :---: | :---: | :---: | :---: |

<div align="center">
  <br />
  <sub>基于 ESP32、Mosquitto、Node-RED 4.1.15 与 React Native（Expo SDK 57）构建。</sub>
</div>

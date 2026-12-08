# SeatTap v2

图书馆自习室座位管理系统（Group 16，CPD 与 CTCP 课程项目）。

整套系统分三部分：桌上的 ESP32 刷卡桌牌、电脑上跑的 Node-RED 后端、以及手机/浏览器端 React Native (Expo) 应用。目前一共 3 个区 12 个座位（`A-01` ~ `C-04`），其中 `A-01` 接了真机硬件，其余 11 个用虚拟座位联调。

## 目录说明

```text
SeatTap-v2/
├── app/          # React Native + Expo SDK 57 客户端（支持课程 Android APK 和浏览器）
├── server/       # Node-RED 4.1.15 服务端（含 flows.json、节点源码和单测）
├── firmware/     # ESP32 PlatformIO 固件（ILI9341 彩屏 + RC522 NFC + WS2812B 灯带）
└── docs/         # 接口契约 contract.md、接线图和硬件手册
```

## 工作方式

三端数据流向：

```text
ESP32 桌牌 (A-01)  <── MQTT :1883 ──>  Node-RED 服务端 (:1880)  <── HTTP / WebSocket ──>  手机 App
```

几个主要规则：

- **四种座位状态**：`OPEN`（空位，绿）、`IN USE`（在座，蓝）、`AWAY`（暂离，黄）、`VERIFY`（查岗，红）。
- **刷卡与防误触**：
  - 未登记的校园卡会被拒绝（桌牌弹 1.5 秒红卡提示）；同一张卡同时只能占一个座位。
  - 在座时离开需要**连续刷两次卡**：第 1 刷进入 8 秒确认倒计时，8 秒内再刷第 2 下才真正离座，防止手碰到就退座。
  - 硬件端用 ISO-14443A `WUPA` 检测卡片是否在场，必须真正移开 ≥ 600ms 且超过 1.2 秒冷却后才会发下一次刷卡事件，按着卡不放不会连刷。
- **暂离与查岗**：
  - 只有在座状态可以在 App 的 `My Seat` 里发起暂离（15 / 30 / 45 分钟或自定义原因）；进入暂离后不能在手机上续时间，必须回桌刷卡恢复。
  - 暂离超时自动转入 `VERIFY`（默认 10 分钟宽限），别人也可以对在座的座位发起查岗；宽限期内本人回桌刷卡保座，超时自动释放。
- **深浅主题联动**：
  - 空位（`OPEN`）固定显示亮色暖瓷白，方便远距离看清；
  - 深色 / 亮色偏好绑定在用户的校园卡账号上，谁刷卡入座，桌牌就自动切成谁的主题，离座后再恢复亮色空位。在手机上切主题只会同步刷新自己当前坐着的桌牌。

## 硬件接线（ESP32-WROOM-32）

彩屏和读卡器分别走 VSPI 和 HSPI 两条独立总线，避免冲突。详细接线图见 [docs/wiring-diagram.png](docs/wiring-diagram.png)。

| 模块 | 引脚定义 | 供电注意 |
| :--- | :--- | :--- |
| 2.4" ILI9341V SPI 彩屏 (VSPI) | `SCK=18`, `MOSI=23`, `CS=5`, `DC=2`, `RST=4`, `BL=25(PWM)` | `VCC=5V` |
| RC522 NFC 读卡器 (HSPI) | `SCK=14`, `MOSI=13`, `MISO=12`, `SS=15`, `RST=27` | **必须接 3.3V，严禁 5V** |
| WS2812B 灯带（21 颗） | `DIN=26` | `VCC=5V(VIN)`，与 ESP32 共地 |

## 启动步骤

### 1. 服务端（Node-RED + Mosquitto）

需要本机安装 Node.js 和 Mosquitto（1883 端口，如果 ESP32 通过局域网连电脑，请让 Mosquitto 监听局域网网卡 IP）。

```powershell
cd server
npm test                # 跑一遍 10 项纯逻辑单测
npx node-red@4.1.15     # 启动 Node-RED（端口 1880）
```

打开 `http://localhost:1880`，右上角菜单选 **Import** 导入 `server/flows.json` 并点击 **Deploy**。

修改了 `server/src/functions/*.js` 后，运行 `npm run build` 重新生成 `flows.json`。常用测试环境变量见 [server/README.md](server/README.md)。

### 2. 手机端（Expo / React Native）

基于课程模板 `W4S2_cpd-starter`，没有加额外原生依赖，可直接跑在课程 APK 或浏览器上。

```powershell
cd app
npm install
npx expo start                  # Android 课程 APK 扫码
# 或
npx expo start --web --port 8088   # iPhone / 鸿蒙 / 电脑浏览器直接访问
```

应用底部有三个页面：`Library`（分区找座）、`My Seat`（管理当前座位和暂离）、`Profile`（切换校园卡、深浅主题、个人记录和唯一的 `Debug Console` 入口）。服务器地址可在 `Profile -> Debug Console` 里随时修改并测试连通性。

### 3. 桌面固件（PlatformIO）

```powershell
cd firmware
Copy-Item include\secrets.example.h include\secrets.h
```

编辑 `firmware/include/secrets.h`，填上自己的 2.4GHz Wi-Fi 账号密码和运行 Mosquitto 的电脑局域网 IP（这个文件已在 `.gitignore` 中忽略，不会被提交），然后编译烧录：

```powershell
pio run
pio run -t upload
```

如果修改了屏幕字体大小，可以用 `firmware/tools/gen_aa_fonts.py` 重新生成 `include/fonts_aa.h`。

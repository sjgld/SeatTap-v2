<div align="center">

<h1>SeatTap</h1>

<p><strong>Smart RFID desk terminal and real-time library seat ecosystem.</strong></p>

<p>
  <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="#demo">
    <img src="https://img.shields.io/badge/Demo_Video-80s_MP4-F59E0B?style=for-the-badge&logo=youtube&logoColor=white" alt="Demo Video" />
  </a>
  <img src="https://img.shields.io/badge/PoliMi_%C3%97_XJTU-Group_16-111827?style=for-the-badge" alt="PoliMi x XJTU Group 16" />
  <img src="https://img.shields.io/badge/ESP32-PlatformIO-0F766E?style=for-the-badge&logo=espressif&logoColor=white" alt="ESP32 PlatformIO" />
  <img src="https://img.shields.io/badge/Node--RED-4.1.15-8F0000?style=for-the-badge&logo=nodered&logoColor=white" alt="Node-RED 4.1.15" />
  <img src="https://img.shields.io/badge/MQTT-QoS_1_%2B_Retain-660066?style=for-the-badge&logo=eclipsemosquitto&logoColor=white" alt="MQTT QoS 1" />
  <img src="https://img.shields.io/badge/React_Native-Expo_SDK_57-C2410C?style=for-the-badge&logo=react&logoColor=white" alt="React Native Expo SDK 57" />
</p>

<p>
  <a href="#demo">Demo Video</a> &nbsp;&bull;&nbsp;
  <a href="#overview">4-State Engine</a> &nbsp;&bull;&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;&bull;&nbsp;
  <a href="#app">Mobile App</a> &nbsp;&bull;&nbsp;
  <a href="#hardware">Hardware</a> &nbsp;&bull;&nbsp;
  <a href="#quickstart">Quick Start</a> &nbsp;&bull;&nbsp;
  <a href="#team">Team</a>
</p>

<br />

<img src="docs/media/hero_poster.jpg" alt="SeatTap Poster Showcase" width="100%" />

</div>

<br />

<a id="demo"></a>

## 🎬 Demo Video

Watch the live preview loop below, or click to play the **full 80-second film with audio** (`docs/media/seattap_demo.mp4`).

<!-- Optional: To enable GitHub's native inline audio video player directly in README,
     edit this file on github.com, drag docs/media/seattap_demo.mp4 into the editor box,
     and replace the GIF block below with the generated https://github.com/user-attachments/assets/... link. -->

<div align="center">
  <a href="https://github.com/sjgld/SeatTap-v2/blob/main/docs/media/seattap_demo.mp4">
    <img src="docs/media/demo_preview.gif" alt="SeatTap Demo Highlight Preview" width="84%" />
  </a>
  <br /><br />
  <a href="https://github.com/sjgld/SeatTap-v2/blob/main/docs/media/seattap_demo.mp4">
    <img src="https://img.shields.io/badge/%E2%96%B6%20Watch_Full_80s_Demo_(MP4)-F59E0B?style=for-the-badge" alt="Watch Full 80s Demo MP4" />
  </a>
  &nbsp;
  <a href="https://raw.githubusercontent.com/sjgld/SeatTap-v2/main/docs/media/seattap_demo.mp4">
    <img src="https://img.shields.io/badge/Download_MP4_(13.4_MB)-1F2937?style=for-the-badge" alt="Download MP4" />
  </a>
</div>

---

<a id="overview"></a>

## 💡 Overview & 4-State Engine

Roughly **30% of peak library study seats** are blocked by unattended backpacks with invisible break times, creating peer friction while staff cannot patrol every floor. **SeatTap** pairs a silent, ambient **RFID desk terminal** with a **real-time mobile companion app** coordinated by a single-writer **Node-RED** engine.

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/media/state_open.jpg" alt="OPEN State" width="100%" /><br />
      <strong>🟢 OPEN</strong><br />
      <sub>Warm Porcelain standby screen. Tap any registered campus card to claim.</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/state_inuse.jpg" alt="IN USE State" width="100%" /><br />
      <strong>🔵 IN USE</strong><br />
      <sub>Elapsed timer in owner's theme. 8 s double-tap anti-mistap guard.</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/state_away.jpg" alt="AWAY State" width="100%" /><br />
      <strong>🟠 AWAY</strong><br />
      <sub>15–45 min leave countdown set in app. No remote extension allowed.</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/state_verify.jpg" alt="VERIFY State" width="100%" /><br />
      <strong>🔴 VERIFY</strong><br />
      <sub>10-min tap-back grace triggered by peers or expired Away; auto-frees if absent.</sub>
    </td>
  </tr>
</table>

### ✨ Key Engineering Highlights

- **Push-First MQTT (Zero HTTP on ESP32):** Bidirectional Mosquitto `MQTT QoS 1` delivers sub-second desk updates, `30 s` heartbeats, and **Retained** power-cycle self-healing.
- **Single-Writer Fair-Use Engine:** `Node-RED 4.1.15` (`fn-apply`) owns all **12 seats** (`A-01` physical desk + 11 simulated) with monotonic `version++` protection, `1 card = 1 seat`, and server-only UID privacy (`cardLast4` exposed).
- **Hardware & Server Anti-Mistap:** `600 ms` ISO-14443A card-removal detection + `1.2 s` cooldown + `2.5 s` server debounce + `8 s` double-tap release confirmation.
- **Dual-Core Dual-SPI Silent Hardware:** ESP32 Core 0 runs MQTT while Core 1 drives 25 FPS smooth UI updates on VSPI (`2.4-inch ILI9341`) and HSPI (`3.3 V RC522`) with zero bus contention and a 360° 21-LED ambient halo.
- **Live Cross-Device Theme Sync:** Toggling Dark or Light mode in the mobile `Profile` tab updates the physical desk TFT screen live over MQTT.

---

<a id="architecture"></a>

## 🏗️ System Architecture

```mermaid
flowchart LR
  subgraph DESK["ESP32 Desk Terminal (Seat A-01)"]
    RFID["RC522 13.56 MHz (HSPI)"]
    UI["2.4-inch IPS TFT (VSPI) + 21 WS2812B LEDs"]
  end

  subgraph SERVER["Node-RED 4.1.15 + Mosquitto (:1883 / :1880)"]
    BROKER["Mosquitto MQTT Broker"]
    FSM["Single-Writer fn-apply (12 Seats, 4 States)"]
    API["11 REST Endpoints + /ws/seats"]
    BROKER <--> FSM <--> API
  end

  subgraph APP["React Native App (Expo SDK 57)"]
    TABS["Library (2x2 Grid) / My Seat / Profile"]
  end

  DESK <-- "MQTT QoS 1 + Retain<br/>Pub .../event | Sub .../state" --> BROKER
  API <-- "Live WebSocket Push<br/>+ 5 s REST Fallback" --> APP
```

| Interface | Channel / Endpoint | Role |
| :--- | :--- | :--- |
| **Desk Uplink** | `seattap/desk/<id>/event` | Tap events (`uid`), boot sync, and `30 s` heartbeat (`QoS 1`) |
| **Desk Downlink** | `seattap/desk/<id>/state` | Full render frame + owner theme (`QoS 1`, **Retained** self-healing) |
| **Zone Summary** | `seattap/zone/<z>/summary` | Aggregated zone availability (`QoS 1`, **Retained**) |
| **Mobile Live Push** | `ws://<host>:1880/ws/seats` | Sub-second state broadcasts with `clockOffset` & `3 s` auto-reconnect |
| **Mobile Actions** | `11 REST APIs` (`/seats`, `/away`, `/verify`, `/release`, `/theme`, `/health`) | Authoritative mutations with `5 s` offline REST fallback |

---

<a id="app"></a>

## 📱 Mobile Application

Built strictly on the official **CPD Starter (`Expo SDK 57`, React Native `0.86`, zero added native dependencies)** — runs identically on the Course Android APK and Web browsers. State lives in a single source of truth (`App.js`), passing only `{ seatId }` into `SeatDetail`.

<div align="center">
  <table>
    <tr>
      <td align="center" width="33%">
        <img src="docs/media/app_library.png" alt="Library Screen" width="76%" /><br />
        <strong>Library</strong><br />
        <sub>Live 2&times;2 color-coded View grid &amp; global Verify bar</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/media/app_myseat.png" alt="My Seat Screen" width="76%" /><br />
        <strong>My Seat</strong><br />
        <sub>Live timer, 15–45m Away presets &amp; instant release</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/media/app_profile.png" alt="Profile Screen" width="76%" /><br />
        <strong>Profile</strong><br />
        <sub>Card switcher, live desk theme sync &amp; Debug Console</sub>
      </td>
    </tr>
  </table>
</div>

---

<a id="hardware"></a>

## 🔧 Hardware & Industrial Design

Custom 4-piece 3D-printed enclosure rendered locally from our printable STL assembly (`OpenChassis_Base`, `OuterShell_Hood`, `DiffuserCollar`, `TopCap_NFC`) with recessed NFC landing pad and flush rear USB-C port.

<div align="center">
  <table>
    <tr>
      <td align="center" width="52%">
        <img src="docs/media/cad_rear.jpg" alt="Rear USB-C and Recessed NFC Lid" width="96%" /><br />
        <strong>Rear USB-C &amp; Recessed NFC Lid</strong>
      </td>
      <td align="center" width="48%">
        <img src="docs/media/cad_exploded.jpg" alt="Exploded 3D-Printed CAD Assembly" width="84%" /><br />
        <strong>Exploded 3D-Printed CAD Assembly</strong>
      </td>
    </tr>
  </table>
</div>

### ESP32-WROOM-32 Dual-SPI Pinout

Full wiring guide: [`docs/wiring-diagram.png`](docs/wiring-diagram.png) &nbsp;|&nbsp; [`docs/SeatTap_v2_硬件搭建与高清接线手册.pdf`](docs/SeatTap_v2_硬件搭建与高清接线手册.pdf)

| Module | Bus / Pins | Power Rail |
| :--- | :--- | :--- |
| **2.4" ILI9341 TFT** | **VSPI** — `SCK 18`, `MOSI 23`, `CS 5`, `DC 2`, `RST 4`, `BL 25` (PWM) | `5 V` |
| **RC522 13.56 MHz RFID** | **HSPI** — `SCK 14`, `MOSI 13`, `MISO 12`, `SS 15`, `RST 27` | **`3.3 V` strictly (never `5 V`)** |
| **21&times; WS2812B LED Halo** | `DIN GPIO 26` | `5 V` (`VIN`, common GND) |

---

## 🗂️ Repository Structure

```text
SeatTap-v2/
├── app/                     # React Native + Expo SDK 57 companion app (0 added native deps)
│   ├── App.js               # Single source of truth, RootStack + Tab.Navigator
│   ├── theme.js             # High-contrast Dark / Light design tokens
│   ├── data/mock.js         # Unified seat schema for offline / mock development
│   ├── components/          # SeatCard, SeatHeroCard, RecentRow, StateView, CommonUI
│   ├── screens/             # ZoneScreen, MySeatScreen, ProfileScreen, SeatDetailScreen, DebugScreen
│   └── services/            # api.js (REST + clockOffset) & ws.js (auto-reconnect WebSocket)
├── server/                  # Node-RED 4.1.15 backend (4 modular English tabs)
│   ├── flows.json           # Ready-to-import Node-RED flow bundle
│   ├── src/functions/       # Modular function nodes (fn-boot, fn-apply, MQTT & WS renderers)
│   └── tools/               # build-flows.mjs, unit-test.mjs (10/10), smoke-test.mjs (11/11)
├── firmware/                # ESP32 PlatformIO C++ firmware (Core 0 MQTT / Core 1 Display)
│   ├── src/main.cpp         # Dual-SPI TFT + RC522 + 21-LED halo + anti-mistap state renderer
│   └── include/             # secrets.example.h (copy to secrets.h locally) & anti-aliased fonts
└── docs/                    # Technical contract, wiring diagrams, hardware guide & media assets
```

---

<a id="quickstart"></a>

## 🚀 Quick Start

### 1. Backend Server (Mosquitto + Node-RED 4.1.15)

Ensure **Eclipse Mosquitto** listens on `0.0.0.0:1883` (`allow_anonymous true` on local demo LAN), then run:

```bash
cd server
npm test                 # Run 10/10 pure-logic unit tests
npx node-red@4.1.15      # Start Node-RED on port 1880
```

Open `http://localhost:1880`, click **Menu → Import** → select [`server/flows.json`](server/flows.json) → click **Deploy**, then verify live endpoints:

```bash
npm run smoke            # Run 11/11 live end-to-end smoke checks
```

### 2. Mobile Companion App (Expo SDK 57)

```bash
cd app
npm install
npx expo start                     # Scan QR in Course Android APK
# or launch in any mobile/desktop browser:
npx expo start --web --port 8088
```

Configure the backend LAN IP anytime inside **Profile → Debug Console → Server URL** and tap **Test `/health`**.

### 3. ESP32 Desk Firmware (PlatformIO)

```bash
cd firmware
cp include/secrets.example.h include/secrets.h
# Edit include/secrets.h with your 2.4 GHz Wi-Fi credentials & Mosquitto LAN IP (git-ignored)
pio run -t upload
```

---

<a id="team"></a>

## 👥 Team & Credits

Joint Course Final Project — **Communication Technologies for Connected Products (CTCP)** & **Creative Programming Design (CPD)**  
**Politecnico di Milano &times; Xi'an Jiaotong University** · **Group 16** · December 2026

| Chen Jinshan | Zhou Leyan | Xu Haoyang | Wu Hanyu | Ma Xiaoxin |
| :---: | :---: | :---: | :---: | :---: |

<div align="center">
  <br />
  <sub>Built with ESP32, Mosquitto, Node-RED 4.1.15, and React Native (Expo SDK 57).</sub>
</div>

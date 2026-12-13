<div align="center">

<h1>SeatTap</h1>

<p><strong>Smart RFID desk terminal and real-time library seat ecosystem.</strong></p>

<p>
  <a href="#-demo-video">
    <img src="https://img.shields.io/badge/Demo_Video-80s_720p-F59E0B?style=for-the-badge&logo=youtube&logoColor=white" alt="Demo Video" />
  </a>
  <img src="https://img.shields.io/badge/PoliMi_%C3%97_XJTU-Group_16-111827?style=for-the-badge" alt="PoliMi x XJTU Group 16" />
  <img src="https://img.shields.io/badge/ESP32-PlatformIO-0F766E?style=for-the-badge&logo=espressif&logoColor=white" alt="ESP32 PlatformIO" />
  <img src="https://img.shields.io/badge/Node--RED-4.1.15-8F0000?style=for-the-badge&logo=nodered&logoColor=white" alt="Node-RED 4.1.15" />
  <img src="https://img.shields.io/badge/MQTT-QoS_1_%2B_Retain-660066?style=for-the-badge&logo=eclipsemosquitto&logoColor=white" alt="MQTT QoS 1" />
  <img src="https://img.shields.io/badge/React_Native-Expo_SDK_57-C2410C?style=for-the-badge&logo=react&logoColor=white" alt="React Native Expo SDK 57" />
</p>

<p>
  <a href="#-demo-video">Demo Video</a> &nbsp;&bull;&nbsp;
  <a href="#-overview--4-state-engine">4-State Engine</a> &nbsp;&bull;&nbsp;
  <a href="#-system-architecture">Architecture</a> &nbsp;&bull;&nbsp;
  <a href="#-mobile-application">Mobile App</a> &nbsp;&bull;&nbsp;
  <a href="#-hardware--industrial-design">Hardware</a> &nbsp;&bull;&nbsp;
  <a href="#-quick-start">Quick Start</a> &nbsp;&bull;&nbsp;
  <a href="#-team">Team</a>
</p>

<br />

<img src="docs/media/hero_poster.jpg" alt="SeatTap Hero Poster" width="100%" />

</div>

<br />

## 🎬 Demo Video

Click the preview below to watch our **80-second live demonstration** showing physical RFID check-in on Seat `A-01`, real-time mobile sync, remote `Away` countdown, peer `Verify`, live Dark/Light desk theme switching, and USB-C power-cycle self-healing via MQTT Retain.

<div align="center">
  <a href="https://github.com/sjgld/SeatTap-v2/blob/main/docs/media/seattap_demo.mp4">
    <img src="docs/media/demo_thumbnail.jpg" alt="Watch SeatTap 80s Demo Video" width="88%" />
  </a>
  <p>
    <sub>
      <a href="https://github.com/sjgld/SeatTap-v2/blob/main/docs/media/seattap_demo.mp4">Open video on GitHub</a>
      &nbsp;&middot;&nbsp;
      <a href="https://raw.githubusercontent.com/sjgld/SeatTap-v2/main/docs/media/seattap_demo.mp4">Direct MP4 stream / download</a>
    </sub>
  </p>
</div>

---

## 💡 Overview & 4-State Engine

Roughly **30% of peak library study seats** are blocked by unattended backpacks with invisible break times, creating peer friction without giving staff a practical way to patrol every floor. **SeatTap** pairs a silent, 100% visual **RFID desk terminal** with a **real-time mobile companion app** backed by a single-writer **Node-RED** state engine.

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
      <sub>Elapsed timer synced with owner's theme. 8 s double-tap anti-mistap guard.</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/state_away.jpg" alt="AWAY State" width="100%" /><br />
      <strong>🟠 AWAY</strong><br />
      <sub>15–45 min reason countdown set from the app. No remote extension allowed.</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/media/state_verify.jpg" alt="VERIFY State" width="100%" /><br />
      <strong>🔴 VERIFY</strong><br />
      <sub>10-min tap-back grace triggered by peers or expired Away; auto-frees if absent.</sub>
    </td>
  </tr>
</table>

### ✨ Key Engineering Highlights

- **Push-First MQTT Architecture (Zero HTTP on ESP32):** Bidirectional Mosquitto `MQTT QoS 1` delivers sub-second desk updates, 30 s online heartbeats, and **Retained** state recovery immediately after power loss.
- **Fair-Use Single-Writer State Engine:** `Node-RED 4.1.15` (`fn-apply`) owns all **12 seats** (`A-01` physical desk + 11 simulated seats) with monotonic `version++` conflict protection, `1 card = 1 seat` enforcement, and server-side UID privacy (`cardLast4` only).
- **Hardware & Firmware Anti-Mistap:** `600 ms` ISO-14443A card-removal detection + `1.2 s` cooldown + `2.5 s` server debounce + `8 s` double-tap confirmation window eliminate accidental check-outs.
- **Dual-Core Dual-SPI Silent Hardware:** ESP32 Core 0 handles MQTT I/O while Core 1 drives 25 FPS smooth progress bars on VSPI (`2.4" ILI9341`) and HSPI (`3.3 V RC522`) with zero bus contention and a 360° 21-LED ambient halo.
- **Live Cross-Device Theme Sync:** Toggling Dark or Light mode in the mobile `Profile` tab switches the physical desk TFT screen live over MQTT.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
  subgraph DESK["ESP32 Desk Terminal (Seat A-01)"]
    RFID["RC522 13.56 MHz (HSPI)"]
    UI["2.4&quot; IPS TFT (VSPI) + 21 WS2812B LEDs"]
  end

  subgraph SERVER["Node-RED 4.1.15 + Mosquitto (:1883 / :1880)"]
    BROKER["Mosquitto MQTT Broker"]
    FSM["Single-Writer fn-apply (12 Seats · 4 States)"]
    API["11 REST Endpoints + /ws/seats"]
    BROKER <--> FSM <--> API
  end

  subgraph APP["React Native App (Expo SDK 57)"]
    TABS["Library (2x2 Grid) · My Seat · Profile"]
  end

  DESK <-- "MQTT QoS 1 + Retain<br/>Pub .../event | Sub .../state" --> BROKER
  API <-- "Live WebSocket Push<br/>+ 5 s REST Fallback" --> APP
```

| Layer / Interface | Channel / Endpoint | Behavior |
| :--- | :--- | :--- |
| **Desk Uplink** | `seattap/desk/<id>/event` | Tap events (`uid`), boot sync, and `30 s` heartbeat (`QoS 1`) |
| **Desk Downlink** | `seattap/desk/<id>/state` | Full render frame + owner theme (`QoS 1`, **Retained** for power-cycle self-heal) |
| **Zone Summary** | `seattap/zone/<z>/summary` | Aggregated zone availability (`QoS 1`, **Retained**) |
| **Mobile Live Push** | `ws://<host>:1880/ws/seats` | Sub-second state broadcasts with `clockOffset` sync & `3 s` auto-reconnect |
| **Mobile Actions** | `11 REST APIs` (`/seats`, `/away`, `/verify`, `/release`, `/theme`, `/health`) | Authoritative mutations with `5 s` offline REST fallback |

---

## 📱 Mobile Application

Built strictly on the official **CPD Starter (`Expo SDK 57`, React Native `0.86`, zero added native dependencies)** — runs identically on the Course Android APK and Web browsers. State lives in a single source of truth (`App.js`), passing only `{ seatId }` into `SeatDetail`.

<div align="center">
  <table>
    <tr>
      <td align="center" width="33%">
        <img src="docs/media/app_library.jpg" alt="Library Screen" width="82%" /><br />
        <strong>Library</strong><br />
        <sub>Live 2&times;2 color-coded View grid &amp; global Verify alert bar</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/media/app_myseat.jpg" alt="My Seat Screen" width="82%" /><br />
        <strong>My Seat</strong><br />
        <sub>Live elapsed timer, 15–45m Away reasons &amp; instant release</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/media/app_profile.jpg" alt="Profile Screen" width="82%" /><br />
        <strong>Profile</strong><br />
        <sub>Card switcher, live Dark/Light desk theme sync &amp; Debug Console</sub>
      </td>
    </tr>
  </table>
</div>

---

## 🔧 Hardware & Industrial Design

Custom 4-piece 3D-printed enclosure rendered directly from our printable STL assembly (`OpenChassis_Base`, `OuterShell_Hood`, `DiffuserCollar`, `TopCap_NFC`) with recessed NFC landing pad and flush rear USB-C port.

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

### ESP32-WROOM-32 Dual-SPI Wiring

See the full illustrated diagram in [`docs/wiring-diagram.png`](docs/wiring-diagram.png) and [`docs/SeatTap_v2_硬件搭建与高清接线手册.pdf`](docs/SeatTap_v2_硬件搭建与高清接线手册.pdf).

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

## 🚀 Quick Start

### 1. Backend Server (Mosquitto + Node-RED 4.1.15)

Ensure **Eclipse Mosquitto** listens on `0.0.0.0:1883` (`allow_anonymous true` for local lab/demo networks), then run:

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
# or run in any mobile/desktop browser:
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

## 👥 Team

Joint Course Final Project — **Communication Technologies for Connected Products (CTCP)** & **Creative Programming Design (CPD)**  
**Politecnico di Milano &times; Xi'an Jiaotong University** · **Group 16** · December 2026

| Member | Team | Courses |
| :--- | :---: | :---: |
| **Chen Jinshan** · **Zhou Leyan** · **Xu Haoyang** · **Wu Hanyu** · **Ma Xiaoxin** | Group 16 | CTCP &times; CPD |

<div align="center">
  <sub>Built with ESP32, Mosquitto, Node-RED 4.1.15, and React Native (Expo SDK 57).</sub>
</div>

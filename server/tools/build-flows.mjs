/**
 * SeatTap v2 Node-RED 流程构建脚本
 *
 * 读取 src/functions/*.js 并组装成可直接导入标准 Node-RED 4.1.15 的 flows.json。
 * 用法：node tools/build-flows.mjs
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const FUNCTIONS_DIR = path.join(ROOT, "src", "functions");
const OUTPUT_FILE = path.join(ROOT, "flows.json");

function readFunctionFile(fileName) {
  return fs.readFileSync(path.join(FUNCTIONS_DIR, fileName), "utf8");
}

function makeId(key) {
  return crypto.createHash("md5").update(`seattap-v2:${key}`).digest("hex").slice(0, 16);
}

function makeTab(id, label, info = "") {
  return { id, type: "tab", label, disabled: false, info };
}
function makeComment(opts) {
  return { type: "comment", info: "", wires: [], ...opts };
}
function makeInject(opts) {
  return { type: "inject", repeat: "", crontab: "", once: false, onceDelay: 0.1, topic: "", props: [], ...opts };
}
function makeFunc(opts) {
  return { type: "function", outputs: 1, timeout: 0, noerr: 0, initialize: "", finalize: "", libs: [], ...opts };
}
function makeHttpIn(opts) {
  return { type: "http in", upload: false, swaggerDoc: "", ...opts };
}
function makeHttpRes(opts) {
  return { type: "http response", statusCode: "", headers: {}, wires: [], ...opts };
}
function makeMqttIn(opts) {
  return { type: "mqtt in", qos: "1", datatype: "json", nl: false, rap: false, rh: 0, inputs: 0, ...opts };
}
function makeMqttOut(opts) {
  return {
    type: "mqtt out",
    topic: "",
    qos: "1",
    retain: "",
    respTopic: "",
    contentType: "",
    userProps: "",
    correl: "",
    expiry: "",
    wires: [],
    ...opts
  };
}
function makeWsIn(opts) {
  return { type: "websocket in", client: "", ...opts };
}
function makeWsOut(opts) {
  return { type: "websocket out", client: "", wires: [], ...opts };
}
function makeLinkIn(opts) {
  return { type: "link in", links: [], ...opts };
}
function makeLinkOut(opts) {
  return { type: "link out", mode: "link", links: [], wires: [], ...opts };
}
function makeCatch(opts) {
  return { type: "catch", scope: null, uncaught: false, ...opts };
}
function makeDebug(opts) {
  return {
    type: "debug",
    active: true,
    tosidebar: true,
    console: false,
    tostatus: false,
    complete: "payload",
    targetType: "msg",
    statusVal: "",
    statusType: "auto",
    wires: [],
    ...opts
  };
}

const TABS = {
  core: makeId("tab-core"),
  api: makeId("tab-api"),
  mqtt: makeId("tab-mqtt"),
  sim: makeId("tab-sim")
};

const IDS = {
  // ① 状态引擎
  injectBoot: makeId("inject-boot"),
  fnBoot: makeId("fn-boot"),
  injectReset: makeId("inject-reset"),
  injectTick: makeId("inject-tick"),
  fnApply: makeId("fn-apply"),
  fnRenderDesk: makeId("fn-render-desk"),
  fnRenderWs: makeId("fn-render-ws"),
  catchCore: makeId("catch-core"),
  linkInAction: makeId("link-in-action"),
  linkOutHttpRes: makeId("link-out-http-res"),
  linkOutDeskMqtt: makeId("link-out-desk-mqtt"),
  linkOutZoneMqtt: makeId("link-out-zone-mqtt"),
  linkOutWsPush: makeId("link-out-ws-push"),
  linkOutErrCore: makeId("link-out-err-core"),

  // ② REST + WebSocket
  httpGetSeats: makeId("http-get-seats"),
  httpGetSeat: makeId("http-get-seat"),
  httpGetHealth: makeId("http-get-health"),
  httpGetCardsMe: makeId("http-get-cards-me"),
  httpPostCardsBind: makeId("http-post-cards-bind"),
  httpPostTheme: makeId("http-post-theme"),
  httpPostAway: makeId("http-post-away"),
  httpPostVerify: makeId("http-post-verify"),
  httpPostRelease: makeId("http-post-release"),
  httpPostDebugTap: makeId("http-post-debug-tap"),
  httpPostDebugReset: makeId("http-post-debug-reset"),
  fnHttpRead: makeId("fn-http-read"),
  fnHttpAction: makeId("fn-http-action"),
  httpResponse: makeId("http-response"),
  switchIsHttp: makeId("switch-res"),
  fnAccessLog: makeId("fn-access-log"),
  fileAccessLog: makeId("file-access-log"),
  catchApi: makeId("catch-all"),
  fnError: makeId("fn-error"),
  wsIn: makeId("ws-in"),
  fnWsIn: makeId("fn-ws-in"),
  wsOut: makeId("ws-out"),
  wsListener: makeId("ws-listener"),
  linkOutHttpAction: makeId("link-out-http-action"),
  linkInHttpRes: makeId("link-in-http-res"),
  linkInWsPush: makeId("link-in-ws-push"),
  linkInErr: makeId("link-in-err"),

  // ③ MQTT 桥
  mqttBroker: makeId("mqtt-broker"),
  mqttInDesk: makeId("mqtt-in-desk"),
  fnMqttAction: makeId("fn-mqtt-action"),
  mqttOutDesk: makeId("mqtt-out-desk"),
  mqttOutZone: makeId("mqtt-out-zone"),
  catchMqtt: makeId("catch-mqtt"),
  linkOutMqttAction: makeId("link-out-mqtt-action"),
  linkInDeskMqtt: makeId("link-in-desk-mqtt"),
  linkInZoneMqtt: makeId("link-in-zone-mqtt"),
  linkOutErrMqtt: makeId("link-out-err-mqtt"),

  // ④ 模拟桌面
  simTapJinshan: makeId("sim-tap-1"),
  simTapConflict: makeId("sim-tap-2"),
  simTapHaoyang: makeId("sim-tap-3"),
  simTapUnknown: makeId("sim-tap-unknown"),
  simHeartbeat: makeId("sim-heartbeat"),
  fnSimTap: makeId("fn-sim-tap"),
  simMqttOut: makeId("sim-mqtt-out"),
  simMqttIn: makeId("sim-mqtt-in"),
  fnScreen: makeId("fn-screen"),
  simDebug: makeId("sim-debug")
};

function buildCoreTab() {
  return [
    makeTab(TABS.core, "1 · Core State Engine", "Single-writer fn-apply state machine (3 zones, 12 seats, card binding, 8s double-tap anti-mistap), fn-boot, and desk/WS renderers."),
    makeComment({ id: makeId("c-core"), z: TABS.core, name: "Boot initialization (runs once on Deploy)", x: 220, y: 40 }),
    makeInject({
      id: IDS.injectBoot,
      z: TABS.core,
      name: "Boot Init",
      once: true,
      onceDelay: 0.3,
      props: [{ p: "payload" }],
      payload: "",
      payloadType: "date",
      x: 140,
      y: 100,
      wires: [[IDS.fnBoot]]
    }),
    makeFunc({
      id: IDS.fnBoot,
      z: TABS.core,
      name: "fn-boot (init 12 seats)",
      func: readFunctionFile("00-boot.js"),
      x: 420,
      y: 100,
      wires: [[IDS.fnRenderDesk]]
    }),
    makeComment({ id: makeId("c-tick"), z: TABS.core, name: "1s Tick + HTTP/MQTT Actions -> fn-apply State Machine", x: 240, y: 180 }),
    makeInject({
      id: IDS.injectTick,
      z: TABS.core,
      name: "1s Tick",
      repeat: "1",
      props: [{ p: "action", pt: "msg", v: '{"type":"TICK"}', vt: "json" }],
      x: 140,
      y: 240,
      wires: [[IDS.fnApply]]
    }),
    makeInject({
      id: IDS.injectReset,
      z: TABS.core,
      name: "Reset All Seats",
      props: [{ p: "action", pt: "msg", v: '{"type":"RESET"}', vt: "json" }],
      x: 140,
      y: 310,
      wires: [[IDS.fnApply]]
    }),
    makeLinkIn({
      id: IDS.linkInAction,
      z: TABS.core,
      name: "<- HTTP / MQTT Actions",
      links: [IDS.linkOutHttpAction, IDS.linkOutMqttAction],
      x: 160,
      y: 380,
      wires: [[IDS.fnApply]]
    }),
    makeFunc({
      id: IDS.fnApply,
      z: TABS.core,
      name: "fn-apply (state engine)",
      func: readFunctionFile("01-apply.js"),
      outputs: 2,
      x: 440,
      y: 300,
      wires: [[IDS.linkOutHttpRes], [IDS.fnRenderDesk, IDS.fnRenderWs]]
    }),
    makeLinkOut({
      id: IDS.linkOutHttpRes,
      z: TABS.core,
      name: "-> HTTP Response",
      links: [IDS.linkInHttpRes],
      x: 740,
      y: 210
    }),
    makeComment({ id: makeId("c-render"), z: TABS.core, name: "State Events -> Desk MQTT / App WebSocket", x: 700, y: 140 }),
    makeFunc({
      id: IDS.fnRenderDesk,
      z: TABS.core,
      name: "fn-render-desk (MQTT payload)",
      func: readFunctionFile("02-render-desk.js"),
      outputs: 2,
      x: 780,
      y: 300,
      wires: [[IDS.linkOutDeskMqtt], [IDS.linkOutZoneMqtt]]
    }),
    makeLinkOut({
      id: IDS.linkOutDeskMqtt,
      z: TABS.core,
      name: "-> Desk MQTT",
      links: [IDS.linkInDeskMqtt],
      x: 1060,
      y: 270
    }),
    makeLinkOut({
      id: IDS.linkOutZoneMqtt,
      z: TABS.core,
      name: "-> Zone Summary MQTT",
      links: [IDS.linkInZoneMqtt],
      x: 1060,
      y: 330
    }),
    makeFunc({
      id: IDS.fnRenderWs,
      z: TABS.core,
      name: "fn-render-ws (WS push)",
      func: readFunctionFile("03-render-ws.js"),
      x: 780,
      y: 420,
      wires: [[IDS.linkOutWsPush]]
    }),
    makeLinkOut({
      id: IDS.linkOutWsPush,
      z: TABS.core,
      name: "-> App WebSocket",
      links: [IDS.linkInWsPush],
      x: 1060,
      y: 420
    }),
    makeCatch({
      id: IDS.catchCore,
      z: TABS.core,
      name: "Catch Core Errors",
      x: 150,
      y: 480,
      wires: [[IDS.linkOutErrCore]]
    }),
    makeLinkOut({
      id: IDS.linkOutErrCore,
      z: TABS.core,
      name: "-> Error Handler",
      links: [IDS.linkInErr],
      x: 400,
      y: 480
    })
  ];
}

function buildApiTab() {
  const routes = [
    { id: IDS.httpGetSeats, name: "GET /seats", url: "/seats", method: "get", y: 100, target: IDS.fnHttpRead },
    { id: IDS.httpGetSeat, name: "GET /seats/:id", url: "/seats/:id", method: "get", y: 150, target: IDS.fnHttpRead },
    { id: IDS.httpGetHealth, name: "GET /health", url: "/health", method: "get", y: 200, target: IDS.fnHttpRead },
    { id: IDS.httpGetCardsMe, name: "GET /cards/me", url: "/cards/me", method: "get", y: 250, target: IDS.fnHttpRead },
    { id: IDS.httpPostCardsBind, name: "POST /cards/bind", url: "/cards/bind", method: "post", y: 310, target: IDS.fnHttpAction },
    { id: IDS.httpPostTheme, name: "POST /theme", url: "/theme", method: "post", y: 620, target: IDS.fnHttpAction },
    { id: IDS.httpPostAway, name: "POST /seats/:id/away", url: "/seats/:id/away", method: "post", y: 360, target: IDS.fnHttpAction },
    { id: IDS.httpPostVerify, name: "POST /seats/:id/verify", url: "/seats/:id/verify", method: "post", y: 410, target: IDS.fnHttpAction },
    { id: IDS.httpPostRelease, name: "POST /seats/:id/release", url: "/seats/:id/release", method: "post", y: 460, target: IDS.fnHttpAction },
    { id: IDS.httpPostDebugTap, name: "POST /sim/seats/:id/tap", url: "/sim/seats/:id/tap", method: "post", y: 520, target: IDS.fnHttpAction },
    { id: IDS.httpPostDebugReset, name: "POST /sim/reset", url: "/sim/reset", method: "post", y: 570, target: IDS.fnHttpAction }
  ];

  const httpNodes = routes.map((route) => makeHttpIn({
    id: route.id,
    z: TABS.api,
    name: route.name,
    url: route.url,
    method: route.method,
    x: 180,
    y: route.y,
    wires: [[IDS.fnAccessLog, route.target]]
  }));

  return [
    makeTab(TABS.api, "2 · REST API + WebSocket", "App-side REST endpoints, card binding, isolated /sim/* debug endpoints, WebSocket push, sanitized access log, and error handling."),
    makeComment({
      id: makeId("c-api"),
      z: TABS.api,
      name: "REST API Entrypoints (Production + Isolated /sim/* Debug)",
      x: 100,
      y: 40
    }),
    ...httpNodes,
    makeFunc({
      id: IDS.fnHttpRead,
      z: TABS.api,
      name: "fn-http-read (query)",
      func: readFunctionFile("04-http-read.js"),
      x: 490,
      y: 170,
      wires: [[IDS.httpResponse]]
    }),
    makeFunc({
      id: IDS.fnHttpAction,
      z: TABS.api,
      name: "fn-http-action (build action)",
      func: readFunctionFile("05-http-action.js"),
      outputs: 2,
      x: 490,
      y: 420,
      wires: [[IDS.linkOutHttpAction], [IDS.httpResponse]]
    }),
    makeLinkOut({
      id: IDS.linkOutHttpAction,
      z: TABS.api,
      name: "-> State Engine",
      links: [IDS.linkInAction],
      x: 740,
      y: 380
    }),
    makeLinkIn({
      id: IDS.linkInHttpRes,
      z: TABS.api,
      name: "<- Engine Reply",
      links: [IDS.linkOutHttpRes],
      x: 490,
      y: 560,
      wires: [[IDS.switchIsHttp]]
    }),
    {
      id: IDS.switchIsHttp,
      type: "switch",
      z: TABS.api,
      name: "Is HTTP Request (msg.res)?",
      property: "res",
      propertyType: "msg",
      rules: [{ t: "nnull" }, { t: "null" }],
      checkall: "false",
      repair: false,
      outputs: 2,
      x: 720,
      y: 560,
      wires: [[IDS.httpResponse], []]
    },
    makeHttpRes({ id: IDS.httpResponse, z: TABS.api, name: "Send JSON", x: 980, y: 560 }),
    makeFunc({
      id: IDS.fnAccessLog,
      z: TABS.api,
      name: "fn-access-log (sanitized)",
      func: readFunctionFile("08-access-log.js"),
      x: 490,
      y: 670,
      wires: [[IDS.fileAccessLog]]
    }),
    {
      id: IDS.fileAccessLog,
      type: "file",
      z: TABS.api,
      name: "Append Access Log",
      filename: "filename",
      filenameType: "msg",
      appendNewline: true,
      createDir: true,
      overwriteFile: "false",
      encoding: "none",
      x: 760,
      y: 670,
      wires: []
    },
    makeCatch({
      id: IDS.catchApi,
      z: TABS.api,
      name: "Catch API Errors",
      x: 180,
      y: 740,
      wires: [[IDS.fnError]]
    }),
    makeLinkIn({
      id: IDS.linkInErr,
      z: TABS.api,
      name: "<- Other Tab Errors",
      links: [IDS.linkOutErrCore, IDS.linkOutErrMqtt],
      x: 180,
      y: 790,
      wires: [[IDS.fnError]]
    }),
    makeFunc({
      id: IDS.fnError,
      z: TABS.api,
      name: "fn-error (HTTP 500)",
      func: readFunctionFile("09-error.js"),
      x: 470,
      y: 760,
      wires: [[IDS.httpResponse]]
    }),
    makeComment({ id: makeId("c-ws"), z: TABS.api, name: "WebSocket Live Push (/ws/seats)", x: 100, y: 860 }),
    { id: IDS.wsListener, type: "websocket-listener", path: "/ws/seats", wholemsg: "false" },
    makeWsIn({
      id: IDS.wsIn,
      z: TABS.api,
      name: "WS In (hello / ping)",
      server: IDS.wsListener,
      x: 190,
      y: 930,
      wires: [[IDS.fnWsIn]]
    }),
    makeFunc({
      id: IDS.fnWsIn,
      z: TABS.api,
      name: "fn-ws-in (snapshot / pong)",
      func: readFunctionFile("06-ws-in.js"),
      x: 470,
      y: 930,
      wires: [[IDS.wsOut]]
    }),
    makeLinkIn({
      id: IDS.linkInWsPush,
      z: TABS.api,
      name: "<- Seat State Push",
      links: [IDS.linkOutWsPush],
      x: 470,
      y: 990,
      wires: [[IDS.wsOut]]
    }),
    makeWsOut({ id: IDS.wsOut, z: TABS.api, name: "Push to App", server: IDS.wsListener, x: 740, y: 950 })
  ];
}

function buildMqttTab() {
  return [
    makeTab(TABS.mqtt, "3 · MQTT Bridge (Desk)", "Desk devices communicate exclusively via MQTT: uplink seattap/desk/+/event, downlink seattap/desk/+/state."),
    {
      id: IDS.mqttBroker,
      type: "mqtt-broker",
      name: "Mosquitto 127.0.0.1:1883",
      broker: "127.0.0.1",
      port: "1883",
      clientid: "seattap-server",
      autoConnect: true,
      usetls: false,
      protocolVersion: "4",
      keepalive: "60",
      cleansession: true,
      autoUnsubscribe: true,
      birthTopic: "",
      birthQos: "0",
      birthRetain: false,
      birthPayload: "",
      closeTopic: "",
      closeQos: "0",
      closeRetain: false,
      closePayload: "",
      willTopic: "",
      willQos: "0",
      willRetain: false,
      willPayload: ""
    },
    makeComment({ id: makeId("c-mqtt"), z: TABS.mqtt, name: "Desk -> Server (tap / heartbeat / boot)", x: 210, y: 60 }),
    makeMqttIn({
      id: IDS.mqttInDesk,
      z: TABS.mqtt,
      name: "Sub seattap/desk/+/event",
      topic: "seattap/desk/+/event",
      broker: IDS.mqttBroker,
      x: 230,
      y: 120,
      wires: [[IDS.fnMqttAction]]
    }),
    makeFunc({
      id: IDS.fnMqttAction,
      z: TABS.mqtt,
      name: "fn-mqtt-action (parse event)",
      func: readFunctionFile("07-mqtt-action.js"),
      x: 520,
      y: 120,
      wires: [[IDS.linkOutMqttAction]]
    }),
    makeLinkOut({
      id: IDS.linkOutMqttAction,
      z: TABS.mqtt,
      name: "-> State Engine",
      links: [IDS.linkInAction],
      x: 760,
      y: 120
    }),
    makeComment({ id: makeId("c-mqtt-out"), z: TABS.mqtt, name: "Server -> Desk TFT/LED (state downlink)", x: 210, y: 210 }),
    makeLinkIn({
      id: IDS.linkInDeskMqtt,
      z: TABS.mqtt,
      name: "<- Desk Display Payload",
      links: [IDS.linkOutDeskMqtt],
      x: 190,
      y: 270,
      wires: [[IDS.mqttOutDesk]]
    }),
    makeMqttOut({ id: IDS.mqttOutDesk, z: TABS.mqtt, name: "Pub Desk State (QoS 1)", qos: "1", broker: IDS.mqttBroker, x: 460, y: 270 }),
    makeLinkIn({
      id: IDS.linkInZoneMqtt,
      z: TABS.mqtt,
      name: "<- Zone Summary Payload",
      links: [IDS.linkOutZoneMqtt],
      x: 190,
      y: 340,
      wires: [[IDS.mqttOutZone]]
    }),
    makeMqttOut({ id: IDS.mqttOutZone, z: TABS.mqtt, name: "Pub Zone Summary", qos: "0", broker: IDS.mqttBroker, x: 460, y: 340 }),
    makeCatch({
      id: IDS.catchMqtt,
      z: TABS.mqtt,
      name: "Catch MQTT Errors",
      x: 190,
      y: 430,
      wires: [[IDS.linkOutErrMqtt]]
    }),
    makeLinkOut({
      id: IDS.linkOutErrMqtt,
      z: TABS.mqtt,
      name: "-> Error Handler",
      links: [IDS.linkInErr],
      x: 440,
      y: 430
    })
  ];
}

function buildSimTab() {
  const buttons = [
    { id: IDS.simTapJinshan, name: "Tap A-01 (Jinshan)", json: '{"seatId":"A-01","uid":"04A1B2C3"}', x: 170, y: 110 },
    { id: IDS.simTapConflict, name: "Tap A-01 (Haoyang conflict)", json: '{"seatId":"A-01","uid":"04D4E5F6"}', x: 190, y: 165 },
    { id: IDS.simTapHaoyang, name: "Tap A-02 (Haoyang)", json: '{"seatId":"A-02","uid":"04D4E5F6"}', x: 180, y: 220 },
    { id: IDS.simTapUnknown, name: "Tap A-01 (Unknown card)", json: '{"seatId":"A-01","uid":"DEADBEEF"}', x: 180, y: 275 },
    { id: IDS.simHeartbeat, name: "A-01 Power-On Boot", json: '{"seatId":"A-01","type":"boot"}', x: 170, y: 330 }
  ];

  const injectNodes = buttons.map((btn) => makeInject({
    id: btn.id,
    z: TABS.sim,
    name: btn.name,
    props: [{ p: "payload", pt: "msg", v: btn.json, vt: "json" }],
    x: btn.x,
    y: btn.y,
    wires: [[IDS.fnSimTap]]
  }));

  return [
    makeTab(TABS.sim, "4 · Simulated Desk (Demo)", "Emulate card taps/boot without hardware and preview desk TFT frame output."),
    makeComment({ id: makeId("c-sim"), z: TABS.sim, name: "Simulated RFID Card Reader Uplink", x: 100, y: 40 }),
    ...injectNodes,
    makeFunc({
      id: IDS.fnSimTap,
      z: TABS.sim,
      name: "fn-sim-tap (build event)",
      func: readFunctionFile("11-sim-tap.js"),
      x: 490,
      y: 210,
      wires: [[IDS.simMqttOut]]
    }),
    makeMqttOut({
      id: IDS.simMqttOut,
      z: TABS.sim,
      name: "Emulated ESP32 Uplink",
      qos: "1",
      retain: "false",
      broker: IDS.mqttBroker,
      x: 740,
      y: 210
    }),
    makeComment({ id: makeId("c-sim-view"), z: TABS.sim, name: "Simulated Desk TFT Display Preview", x: 100, y: 410 }),
    makeMqttIn({
      id: IDS.simMqttIn,
      z: TABS.sim,
      name: "Sub seattap/desk/+/state",
      topic: "seattap/desk/+/state",
      broker: IDS.mqttBroker,
      x: 240,
      y: 480,
      wires: [[IDS.fnScreen]]
    }),
    makeFunc({
      id: IDS.fnScreen,
      z: TABS.sim,
      name: "fn-screen (render frame)",
      func: readFunctionFile("10-screen.js"),
      x: 540,
      y: 480,
      wires: [[IDS.simDebug]]
    }),
    makeDebug({ id: IDS.simDebug, z: TABS.sim, name: "Desk TFT Frame", x: 780, y: 480 })
  ];
}

function validateFlow(nodes) {
  const nodeMap = new Map();
  for (const node of nodes) {
    if (nodeMap.has(node.id)) {
      throw new Error(`发现重复节点 ID：${node.id}`);
    }
    nodeMap.set(node.id, node);
  }

  let wireCount = 0;
  let linkCount = 0;
  const tabIds = new Set(nodes.filter((n) => n.type === "tab").map((n) => n.id));
  const configNodeTypes = new Set(["mqtt-broker", "websocket-listener"]);

  for (const node of nodes) {
    if (node.type !== "tab" && !configNodeTypes.has(node.type)) {
      if (!node.z || !tabIds.has(node.z)) {
        throw new Error(`节点 ${node.name} 所属 Tab 无效：${node.z}`);
      }
    }

    const wires = node.wires || [];
    if (node.type === "function" && wires.length !== node.outputs) {
      throw new Error(`节点 ${node.name} 的 outputs=${node.outputs} 与 wires 数量 ${wires.length} 不一致`);
    }

    for (const group of wires) {
      for (const targetId of group) {
        wireCount += 1;
        const target = nodeMap.get(targetId);
        if (!target) {
          throw new Error(`节点 ${node.name} 连向了不存在的节点：${targetId}`);
        }
        if (node.z !== target.z) {
          throw new Error(`禁止跨 Tab 直连：${node.name} → ${target.name}`);
        }
      }
    }

    if (node.type === "link out" || node.type === "link in") {
      const expectedPeerType = node.type === "link out" ? "link in" : "link out";
      for (const peerId of node.links || []) {
        const peer = nodeMap.get(peerId);
        if (!peer) {
          throw new Error(`链路节点 ${node.name} 指向不存在的节点：${peerId}`);
        }
        if (peer.type !== expectedPeerType) {
          throw new Error(`链路节点 ${node.name} 目标类型错误：${peer.type}`);
        }
        if (!(peer.links || []).includes(node.id)) {
          throw new Error(`链路配对不对称：${node.name} ↔ ${peer.name}`);
        }
        if (node.type === "link out") linkCount += 1;
      }
    }
  }

  return { tabCount: tabIds.size, wireCount, linkCount };
}

const allNodes = [
  ...buildCoreTab(),
  ...buildApiTab(),
  ...buildMqttTab(),
  ...buildSimTab()
];

const summary = validateFlow(allNodes);
fs.writeFileSync(OUTPUT_FILE, JSON.stringify(allNodes, null, 2), "utf8");

const functionCount = allNodes.filter((n) => n.type === "function").length;
console.log(`OK: generated ${path.relative(ROOT, OUTPUT_FILE)}`);
console.log(
  `    tabs=${summary.tabCount} | nodes=${allNodes.length} | functions=${functionCount} | wires=${summary.wireCount} | links=${summary.linkCount}`
);

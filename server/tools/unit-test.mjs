/**
 * SeatTap v2 服务端纯逻辑单元测试（无需 Node-RED 或 Mosquitto）
 *
 * 覆盖：3区12座初始化、陌生卡拒绝、动态绑卡、一卡一座、防误触二次刷卡确认离座（含 8s 超时恢复与确认期防抖）、
 * 暂离/核验/超时自动释放、recent 日志归属与 id 递增、权限校验、独立调试入口、访问日志脱敏、MQTT/WS 渲染。
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FN_DIR = path.resolve(HERE, "..", "src", "functions");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err.message}`);
  }
}

function loadFn(fileName) {
  const code = fs.readFileSync(path.join(FN_DIR, fileName), "utf8");
  return new Function("msg", "global", "env", "node", "Date", code);
}

const fnBoot = loadFn("00-boot.js");
const fnApply = loadFn("01-apply.js");
const fnRenderDesk = loadFn("02-render-desk.js");
const fnRenderWs = loadFn("03-render-ws.js");
const fnHttpRead = loadFn("04-http-read.js");
const fnHttpAction = loadFn("05-http-action.js");
const fnWsIn = loadFn("06-ws-in.js");
const fnMqttAction = loadFn("07-mqtt-action.js");
const fnAccessLog = loadFn("08-access-log.js");
const fnScreen = loadFn("10-screen.js");

function createRuntime(envOverrides = {}) {
  const storeMap = new Map();
  let fakeNow = 1764740000000;

  class FakeDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(fakeNow);
      else super(...args);
    }
    static now() {
      return fakeNow;
    }
  }

  const globalApi = {
    get: (k) => storeMap.get(k),
    set: (k, v) => storeMap.set(k, v)
  };
  const envApi = {
    get: (k) => (k in envOverrides ? envOverrides[k] : undefined)
  };
  const nodeApi = {
    status: () => {},
    warn: () => {},
    error: () => {}
  };

  function boot(payload = {}) {
    return fnBoot({ payload }, globalApi, envApi, nodeApi, FakeDate);
  }

  function apply(action, withHttp = true) {
    const msg = { action };
    if (withHttp) msg.res = { headersSent: false };
    const [httpRes, events] = fnApply(msg, globalApi, envApi, nodeApi, FakeDate) || [null, []];
    return { httpRes, events: events || [] };
  }

  function httpGet(reqPath, { params = {}, query = {}, headers = {} } = {}) {
    const msg = { req: { path: reqPath, params, query, headers } };
    return fnHttpRead(msg, globalApi, envApi, nodeApi, FakeDate);
  }

  function httpPost(reqPath, { params = {}, body = {}, headers = {} } = {}) {
    const msg = {
      req: { path: reqPath, params, headers },
      res: { headersSent: false },
      payload: body
    };
    const [toApply, earlyErr] = fnHttpAction(msg, globalApi, envApi, nodeApi, FakeDate);
    if (earlyErr) return { httpRes: earlyErr, events: [] };
    const [httpRes, events] = fnApply(toApply, globalApi, envApi, nodeApi, FakeDate);
    return { httpRes, events: events || [] };
  }

  function mqttEvent(topic, payload) {
    const translated = fnMqttAction({ topic, payload }, globalApi, envApi, nodeApi, FakeDate);
    if (!translated) return null;
    return apply(translated.action, false);
  }

  function renderDesk(eventMsg) {
    return fnRenderDesk(eventMsg, globalApi, envApi, nodeApi, FakeDate);
  }

  function renderWs(eventMsg) {
    return fnRenderWs(eventMsg, globalApi, envApi, nodeApi, FakeDate);
  }

  function wsIn(payload) {
    return fnWsIn({ payload }, globalApi, envApi, nodeApi, FakeDate);
  }

  function advanceMs(ms) {
    fakeNow += ms;
  }

  return {
    boot,
    apply,
    httpGet,
    httpPost,
    mqttEvent,
    renderDesk,
    renderWs,
    wsIn,
    advanceMs,
    now: () => fakeNow,
    store: () => storeMap.get("seattap"),
    FakeDate,
    envApi,
    nodeApi
  };
}

console.log("Running SeatTap v2 server unit tests...");

test("1. 启动初始化生成 3 区 12 座，仅 A-01 为 isLive=true，默认参数符合契约", () => {
  const rt = createRuntime();
  const [events] = rt.boot();
  assert.equal(events.length, 12);

  const res = rt.httpGet("/seats");
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.ok, true);
  assert.equal(res.payload.data.zones.length, 3);
  assert.equal(res.payload.data.seats.length, 12);
  assert.equal(res.payload.data.counts.total, 12);
  assert.equal(res.payload.data.counts.free, 12);
  assert.equal(res.payload.data.config.awayDefaultMin, 15);
  assert.equal(res.payload.data.config.awayMaxMin, 45);
  assert.equal(res.payload.data.config.verifyGraceSec, 600);
  assert.equal(res.payload.data.config.releaseConfirmSec, 8);

  const liveSeats = res.payload.data.seats.filter((s) => s.isLive);
  assert.deepEqual(liveSeats.map((s) => s.seatId), ["A-01"]);
});

test("2. 陌生未绑定卡刷卡被拒绝 UNKNOWN_CARD 且桌牌闪红（不 retain）", () => {
  const rt = createRuntime();
  rt.boot();
  const { httpRes, events } = rt.httpPost("/sim/seats/A-01/tap", {
    params: { id: "A-01" },
    body: { cardUid: "DEADBEEF" }
  });
  assert.equal(httpRes.statusCode, 401);
  assert.equal(httpRes.payload.error.code, "UNKNOWN_CARD");
  assert.equal(events.length, 1);
  assert.equal(events[0].payload.kind, "REJECT");

  const [deskMsg, zoneMsg] = rt.renderDesk(events[0]);
  assert.equal(deskMsg.retain, false);
  assert.equal(deskMsg.payload.flash, "#EF4444");
  assert.equal(zoneMsg, null);
});

test("3. 动态绑卡 POST /cards/bind 与 GET /cards/me，且公开接口不泄露卡号", () => {
  const rt = createRuntime();
  rt.boot();

  // 新卡无姓名应返回 400
  const bad = rt.httpPost("/cards/bind", { body: { cardUid: "11223344" } });
  assert.equal(bad.httpRes.statusCode, 400);

  // 新卡带姓名绑定成功
  const bound = rt.httpPost("/cards/bind", { body: { cardUid: "11:22:33:44", name: "Alice" } });
  assert.equal(bound.httpRes.statusCode, 200);
  assert.equal(bound.httpRes.payload.data.user.name, "Alice");
  assert.equal(bound.httpRes.payload.data.user.cardLast4, "3344");
  assert.equal(bound.httpRes.payload.data.seat, null);

  // 用新卡刷 A-02 占座
  const tap = rt.httpPost("/sim/seats/A-02/tap", {
    params: { id: "A-02" },
    body: { cardUid: "11223344" }
  });
  assert.equal(tap.httpRes.statusCode, 200);
  assert.equal(tap.httpRes.payload.data.result, "CLAIMED");

  // GET /cards/me 返回该卡当前占用座位，且不包含 uid
  const me = rt.httpGet("/cards/me", { headers: { "x-card-uid": "11223344" } });
  assert.equal(me.statusCode, 200);
  assert.equal(me.payload.data.seat.seatId, "A-02");
  assert.equal("uid" in me.payload.data.seat.owner, false);
});

test("4. 一卡一座：同一张卡不能同时占两个座位（USER_ALREADY_SEATED）", () => {
  const rt = createRuntime();
  rt.boot();
  const r1 = rt.mqttEvent("seattap/desk/A-01/event", { type: "tap", uid: "04A1B2C3" });
  assert.equal(r1.events[0].payload.reason, "CLAIMED");

  rt.advanceMs(3000);
  const r2 = rt.httpPost("/sim/seats/B-01/tap", {
    params: { id: "B-01" },
    body: { cardUid: "04A1B2C3" }
  });
  assert.equal(r2.httpRes.statusCode, 409);
  assert.equal(r2.httpRes.payload.error.code, "USER_ALREADY_SEATED");
});

test("5. 方案1 防误触二次刷卡离座：第1刷进入8s确认窗，不释放；超时恢复蓝色；8s内第2刷确认离座", () => {
  const rt = createRuntime();
  rt.boot();

  // 占座 A-01
  rt.mqttEvent("seattap/desk/A-01/event", { type: "tap", uid: "04A1B2C3" });

  // 1 秒后手抖再刷 → 2.5s 防抖忽略
  rt.advanceMs(1000);
  const deb = rt.httpPost("/sim/seats/A-01/tap", {
    params: { id: "A-01" },
    body: { cardUid: "04A1B2C3" }
  });
  assert.equal(deb.httpRes.payload.data.result, "DEBOUNCED");
  assert.equal(deb.httpRes.payload.data.seat.releaseConfirmUntil, null);

  // 3 秒后第 1 刷 → 进入 8s 确认窗，状态仍为 OCCUPIED，不写 recent
  rt.advanceMs(3000);
  const c1 = rt.httpPost("/sim/seats/A-01/tap", {
    params: { id: "A-01" },
    body: { cardUid: "04A1B2C3" }
  });
  assert.equal(c1.httpRes.statusCode, 200);
  assert.equal(c1.httpRes.payload.data.result, "CONFIRM_PENDING");
  assert.equal(c1.httpRes.payload.data.seat.state, "OCCUPIED");
  assert.ok(c1.httpRes.payload.data.seat.releaseConfirmUntil > rt.now());
  assert.equal(rt.store().recent.length, 1); // 仍只有 CLAIMED 一条

  const [confirmDesk] = rt.renderDesk(c1.events[0]);
  assert.equal(confirmDesk.retain, false);
  assert.equal(confirmDesk.payload.confirmRelease, true);
  assert.equal(confirmDesk.payload.line1, "TAP AGAIN");
  assert.match(confirmDesk.payload.line2, /^TO LEAVE 00:08$/);

  // 8 秒未再刷 → TICK 到期自动恢复蓝色在座
  rt.advanceMs(8500);
  const tickExpired = rt.apply({ type: "TICK" }, false);
  assert.equal(tickExpired.events.length, 1);
  assert.equal(tickExpired.events[0].payload.kind, "CONFIRM_EXPIRED");
  assert.equal(tickExpired.events[0].payload.seat.state, "OCCUPIED");
  assert.equal(tickExpired.events[0].payload.seat.releaseConfirmUntil, null);

  const [restoredDesk] = rt.renderDesk(tickExpired.events[0]);
  assert.equal(restoredDesk.retain, true);
  assert.equal(restoredDesk.payload.confirmRelease, false);
  assert.equal(restoredDesk.payload.color, "#3B82F6");

  // 再次第 1 刷开启确认窗
  rt.advanceMs(3000);
  const c2 = rt.httpPost("/sim/seats/A-01/tap", {
    params: { id: "A-01" },
    body: { cardUid: "04A1B2C3" }
  });
  assert.equal(c2.httpRes.payload.data.result, "CONFIRM_PENDING");

  // 0.3s 内太快（<800ms）防抖
  rt.advanceMs(300);
  const tooFast = rt.httpPost("/sim/seats/A-01/tap", {
    params: { id: "A-01" },
    body: { cardUid: "04A1B2C3" }
  });
  assert.equal(tooFast.httpRes.payload.data.result, "DEBOUNCED");

  // 1.0s 后第 2 刷 → 确认离座！
  rt.advanceMs(1000);
  const rel = rt.httpPost("/sim/seats/A-01/tap", {
    params: { id: "A-01" },
    body: { cardUid: "04A1B2C3" }
  });
  assert.equal(rel.httpRes.statusCode, 200);
  assert.equal(rel.httpRes.payload.data.result, "TAP_RELEASED");
  assert.equal(rel.httpRes.payload.data.seat.state, "AVAILABLE");
  assert.equal(rel.httpRes.payload.data.seat.owner, null);

  // recent 顶部应记录 TAP_RELEASED 且保留原座主名 Jinshan
  const latest = rt.store().recent[0];
  assert.equal(latest.reason, "TAP_RELEASED");
  assert.equal(latest.owner, "Jinshan");
  assert.equal(latest.id, 2);

  // WS 推送应包含 recentItem 与 counts
  const wsOut = rt.renderWs(rel.events[0]);
  assert.equal(wsOut.payload.type, "seat");
  assert.equal(wsOut.payload.recentItem.reason, "TAP_RELEASED");
  assert.equal(wsOut.payload.counts.free, 12);
});

test("6. 权限校验：无卡 401、他人 403，暂离范围 1–45 分钟", () => {
  const rt = createRuntime();
  rt.boot();
  rt.mqttEvent("seattap/desk/A-01/event", { type: "tap", uid: "04A1B2C3" });

  // 不带卡号设暂离 -> 401
  const noCard = rt.httpPost("/seats/A-01/away", { params: { id: "A-01" }, body: { minutes: 15 } });
  assert.equal(noCard.httpRes.statusCode, 401);
  assert.equal(noCard.httpRes.payload.error.code, "CARD_REQUIRED");

  // 他人卡号设暂离 -> 403
  const other = rt.httpPost("/seats/A-01/away", {
    params: { id: "A-01" },
    headers: { "x-card-uid": "04D4E5F6" },
    body: { minutes: 15 }
  });
  assert.equal(other.httpRes.statusCode, 403);
  assert.equal(other.httpRes.payload.error.code, "NOT_OWNER");

  // 超上限 46 分钟 -> 400
  const over = rt.httpPost("/seats/A-01/away", {
    params: { id: "A-01" },
    headers: { "x-card-uid": "04A1B2C3" },
    body: { minutes: 46 }
  });
  assert.equal(over.httpRes.statusCode, 400);

  // 合法暂离 30 分钟 + Lunch
  const ok = rt.httpPost("/seats/A-01/away", {
    params: { id: "A-01" },
    headers: { "x-card-uid": "04A1B2C3" },
    body: { minutes: 30, reason: "Lunch" }
  });
  assert.equal(ok.httpRes.statusCode, 200);
  assert.equal(ok.httpRes.payload.data.seat.state, "AWAY");
  assert.equal(ok.httpRes.payload.data.seat.awayReason, "Lunch");
});

test("7. 完整超时链路：AWAY 到期 → VERIFY (600s) → 到期自动释放 AVAILABLE，recent 保留原座主名", () => {
  const rt = createRuntime();
  rt.boot();
  rt.mqttEvent("seattap/desk/A-01/event", { type: "tap", uid: "04A1B2C3" });
  rt.httpPost("/seats/A-01/away", {
    params: { id: "A-01" },
    headers: { "x-card-uid": "04A1B2C3" },
    body: { minutes: 1, reason: "Break" }
  });

  // 推进 61 秒 → AWAY_TIMEOUT 转入 VERIFY
  rt.advanceMs(61 * 1000);
  const t1 = rt.apply({ type: "TICK" }, false);
  assert.equal(t1.events[0].payload.reason, "AWAY_TIMEOUT");
  assert.equal(t1.events[0].payload.seat.state, "VERIFY");
  assert.equal(t1.events[0].payload.seat.awayReason, null);

  // 推进 601 秒 → VERIFY_TIMEOUT 自动释放
  rt.advanceMs(601 * 1000);
  const t2 = rt.apply({ type: "TICK" }, false);
  assert.equal(t2.events[0].payload.reason, "VERIFY_TIMEOUT");
  assert.equal(t2.events[0].payload.seat.state, "AVAILABLE");
  assert.equal(rt.store().recent[0].reason, "VERIFY_TIMEOUT");
  assert.equal(rt.store().recent[0].owner, "Jinshan");
});

test("8. 他人发起核验 VERIFY → 本人刷卡保座 VERIFIED，且保留原 owner.since", () => {
  const rt = createRuntime();
  rt.boot();
  rt.mqttEvent("seattap/desk/A-01/event", { type: "tap", uid: "04A1B2C3" });
  const originalSince = rt.store().seats["A-01"].owner.since;

  rt.advanceMs(5000);
  const v = rt.httpPost("/seats/A-01/verify", {
    params: { id: "A-01" },
    headers: { "x-card-uid": "04D4E5F6" },
    body: {}
  });
  assert.equal(v.httpRes.statusCode, 200);
  assert.equal(v.httpRes.payload.data.seat.state, "VERIFY");

  rt.advanceMs(5000);
  const keep = rt.mqttEvent("seattap/desk/A-01/event", { type: "tap", uid: "04A1B2C3" });
  assert.equal(keep.events[0].payload.reason, "VERIFIED");
  assert.equal(keep.events[0].payload.seat.state, "OCCUPIED");
  assert.equal(keep.events[0].payload.seat.owner.since, originalSince);
});

test("9. 独立调试开关 SEATTAP_DEBUG=false 时关闭 /sim/* 路由", () => {
  const rt = createRuntime({ SEATTAP_DEBUG: "false" });
  rt.boot();
  const res = rt.httpPost("/sim/seats/A-01/tap", {
    params: { id: "A-01" },
    body: { cardUid: "04A1B2C3" }
  });
  assert.equal(res.httpRes.statusCode, 404);
  assert.equal(res.httpRes.payload.error.code, "DEBUG_DISABLED");
});

test("10. WebSocket 握手返回完整快照，访问日志脱敏 cardUid，字符屏正常渲染", () => {
  const rt = createRuntime();
  rt.boot();
  const snap = rt.wsIn('{"type":"hello"}');
  assert.equal(snap.payload.type, "snapshot");
  assert.equal(snap.payload.seats.length, 12);
  assert.ok(Array.isArray(snap.payload.recent));

  const pong = rt.wsIn('{"type":"ping"}');
  assert.equal(pong.payload.type, "pong");

  const logMsg = fnAccessLog(
    {
      req: { method: "POST", url: "/cards/bind", headers: {}, ip: "127.0.0.1" },
      payload: { cardUid: "04A1B2C3", name: "Jinshan" }
    },
    null,
    rt.envApi,
    rt.nodeApi,
    rt.FakeDate
  );
  assert.equal(logMsg.payload.includes("04A1B2C3"), false);
  assert.equal(logMsg.payload.includes("***B2C3"), true);

  const screenOut = fnScreen(
    {
      payload: {
        seatId: "A-01",
        color: "#F59E0B",
        line1: "TAP AGAIN",
        line2: "TO LEAVE 00:08",
        remainingSec: 8,
        version: 2,
        confirmRelease: true,
        flash: null
      }
    },
    null,
    rt.envApi,
    rt.nodeApi,
    rt.FakeDate
  );
  assert.ok(screenOut.payload.includes("CONFIRM"));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);

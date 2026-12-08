/**
 * SeatTap v2 服务端在线接口冒烟测试（需 Node-RED 已启动并导入 flows.json）
 * 用法：node tools/smoke-test.mjs [http://127.0.0.1:1880]
 */

import assert from "node:assert/strict";

const BASE = (process.argv[2] || "http://127.0.0.1:1880").replace(/\/$/, "");

async function req(method, path, { body, cardUid } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cardUid) headers["x-card-uid"] = cardUid;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function main() {
  console.log(`Testing live Node-RED server at ${BASE} ...`);

  const health = await req("GET", "/health");
  assert.equal(health.status, 200);
  assert.equal(health.json.data.seats, 12);
  console.log("  PASS GET /health (12 seats)");

  const reset = await req("POST", "/sim/reset", { body: {} });
  assert.equal(reset.status, 200);
  console.log("  PASS POST /sim/reset");

  const bind = await req("POST", "/cards/bind", { body: { cardUid: "04A1B2C3" } });
  assert.equal(bind.status, 200);
  assert.equal(bind.json.data.user.name, "Jinshan");
  console.log("  PASS POST /cards/bind (Jinshan)");

  const claim = await req("POST", "/sim/seats/A-01/tap", { body: { cardUid: "04A1B2C3" } });
  assert.equal(claim.status, 200);
  assert.equal(claim.json.data.result, "CLAIMED");
  console.log("  PASS POST /sim/seats/A-01/tap -> CLAIMED");

  const me = await req("GET", "/cards/me", { cardUid: "04A1B2C3" });
  assert.equal(me.status, 200);
  assert.equal(me.json.data.seat.seatId, "A-01");
  console.log("  PASS GET /cards/me -> A-01");

  const otherAway = await req("POST", "/seats/A-01/away", {
    cardUid: "04D4E5F6",
    body: { minutes: 15 }
  });
  assert.equal(otherAway.status, 403);
  assert.equal(otherAway.json.error.code, "NOT_OWNER");
  console.log("  PASS POST /seats/A-01/away by non-owner -> 403 NOT_OWNER");

  const away = await req("POST", "/seats/A-01/away", {
    cardUid: "04A1B2C3",
    body: { minutes: 30, reason: "Lunch" }
  });
  assert.equal(away.status, 200);
  assert.equal(away.json.data.seat.state, "AWAY");
  console.log("  PASS POST /seats/A-01/away -> AWAY (30m Lunch)");

  const ret = await req("POST", "/sim/seats/A-01/tap", { body: { cardUid: "04A1B2C3" } });
  assert.equal(ret.status, 200);
  assert.equal(ret.json.data.result, "RETURNED");
  console.log("  PASS POST /sim/seats/A-01/tap -> RETURNED");

  const verify = await req("POST", "/seats/A-01/verify", { body: {} });
  assert.equal(verify.status, 200);
  assert.equal(verify.json.data.seat.state, "VERIFY");
  console.log("  PASS POST /seats/A-01/verify -> VERIFY");

  const rel = await req("POST", "/seats/A-01/release", { cardUid: "04A1B2C3", body: {} });
  assert.equal(rel.status, 200);
  assert.equal(rel.json.data.seat.state, "AVAILABLE");
  console.log("  PASS POST /seats/A-01/release -> AVAILABLE");

  const seats = await req("GET", "/seats");
  assert.equal(seats.status, 200);
  assert.ok(seats.json.data.recent.length >= 4);
  console.log(`  PASS GET /seats (recent=${seats.json.data.recent.length})`);

  console.log("All smoke checks passed.");
}

main().catch((err) => {
  console.error("Smoke test failed:", err);
  process.exit(1);
});

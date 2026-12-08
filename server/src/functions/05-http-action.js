/**
 * 05-http-action：把手机发来的 POST 操作请求翻译成 01-apply 能看懂的指令
 *
 * 出口 1：校验通过 -> 送去 01-apply 执行
 * 出口 2：路径不对或座位不存在 -> 直接给手机报错，不打扰核心大脑
 */

const now = Date.now();
const path = msg.req.path || "";
const seatId = msg.req.params ? msg.req.params.id : null;

let body = {};
if (msg.payload && typeof msg.payload === "object" && !Array.isArray(msg.payload)) {
  body = msg.payload;
}

function failEarly(statusCode, code, message) {
  msg.statusCode = statusCode;
  msg.headers = { "content-type": "application/json; charset=utf-8" };
  msg.payload = { ok: false, data: null, error: { code, message }, ts: now };
  return [null, msg];
}

const store = global.get("seattap");
if (!store) {
  return failEarly(503, "NOT_READY", "服务尚未初始化");
}

function cleanCardUid(rawUid) {
  return String(rawUid || "").toUpperCase().replace(/[^0-9A-F]/g, "");
}

// ==================== 1. 检查调试开关并按网址分配动作 ====================

const isDebugRoute = path.startsWith("/sim/");
if (isDebugRoute && !store.config.debugEnabled) {
  return failEarly(404, "DEBUG_DISABLED", "调试接口已关闭");
}

let type = null;
if (path === "/cards/bind") {
  type = "CARD_BIND";
} else if (path === "/theme") {
  type = "SET_THEME";
} else if (path === "/sim/reset") {
  type = "RESET";
} else if (path.startsWith("/sim/seats/") && path.endsWith("/tap")) {
  type = "TAP";
} else if (path.endsWith("/away")) {
  type = "AWAY";
} else if (path.endsWith("/verify")) {
  type = "VERIFY";
} else if (path.endsWith("/release")) {
  type = "RELEASE";
}

if (!type) {
  return failEarly(404, "UNKNOWN_ENDPOINT", `未知接口：${path}`);
}

// ==================== 2. 提前检查座位号并提取卡号 ====================

if (type === "AWAY" || type === "VERIFY" || type === "RELEASE" || type === "TAP") {
  if (!seatId || !store.seats[seatId]) {
    return failEarly(404, "SEAT_NOT_FOUND", `工位不存在：${seatId}`);
  }
}

const headerUid = (msg.req.headers && msg.req.headers["x-card-uid"]) || "";
const rawUid = body.cardUid || headerUid || "";
const uid = cleanCardUid(rawUid);

msg.action = {
  type,
  seatId,
  minutes: body.minutes,
  reason: body.reason,
  name: body.name,
  theme: body.theme,
  uid
};

return [msg, null];

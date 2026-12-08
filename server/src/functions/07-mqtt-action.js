/**
 * 07-mqtt-action：把桌牌 ESP32 发来的 MQTT 消息翻译成 01-apply 能看懂的指令
 *
 * 只收 seattap/desk/<seatId>/event 这一种消息：
 * - tap       刷了一张校园卡
 * - heartbeat 每 30 秒报一次平安
 * - boot      刚开机或刚重连，请求立刻补发当前画面
 */

// ==================== 1. 检查主题格式并拆出座位号 ====================

const parts = String(msg.topic || "").split("/");
const isDeskEvent = parts.length === 4
  && parts[0] === "seattap"
  && parts[1] === "desk"
  && parts[2] !== ""
  && parts[3] === "event";

if (!isDeskEvent) return null;
const seatId = parts[2];

// ==================== 2. 解析内容并包装成标准动作 ====================

let payload = msg.payload;
if (typeof payload === "string") {
  try {
    payload = JSON.parse(payload);
  } catch {
    payload = { type: payload };
  }
}
if (!payload || typeof payload !== "object") return null;

const eventType = String(payload.type || "").toLowerCase();
let actionType = null;
let isBoot = false;
if (eventType === "tap") {
  actionType = "TAP";
} else if (eventType === "heartbeat") {
  actionType = "HEARTBEAT";
} else if (eventType === "boot") {
  actionType = "HEARTBEAT";
  isBoot = true;
}

if (!actionType) {
  node.warn(`未知的设备消息类型：${eventType} @ ${seatId}`);
  return null;
}

const uid = String(payload.uid || "").toUpperCase().replace(/[^0-9A-F]/g, "");

msg.action = {
  type: actionType,
  seatId,
  uid,
  boot: isBoot
};

return msg;

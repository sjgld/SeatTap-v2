/**
 * 11-sim-tap：Node-RED 第 4 页里的“假装刷卡”小按钮
 *
 * 点一下就能替 ESP32 发出一条刷卡 / 心跳 / 上电消息，方便没带硬件时做演示。
 */

const input = msg.payload || {};
const seatId = input.seatId || "A-01";

msg.topic = `seattap/desk/${seatId}/event`;

if (input.type === "heartbeat" || input.type === "boot") {
  msg.payload = { type: input.type };
} else {
  msg.payload = { type: "tap", uid: input.uid || "04A1B2C3" };
}

return msg;

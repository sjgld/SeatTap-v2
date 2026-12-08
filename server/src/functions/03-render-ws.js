/**
 * 03-render-ws：把座位变化转成发给手机 App 的 WebSocket 实时推送
 *
 * 只推真正需要手机立刻变画面的事件（正式换状态 + 8 秒离座确认开关），
 * 过滤掉纯给桌牌校时用的 DISPLAY 和拒刷闪红 REJECT。
 */

const event = msg.payload;
if (!event || !event.seat) return null;

if (event.kind !== "CHANGE" && event.kind !== "CONFIRM" && event.kind !== "CONFIRM_EXPIRED") {
  return null;
}

msg.payload = {
  type: "seat",
  seat: event.seat,
  counts: event.counts || null,
  recentItem: event.recentItem || null,
  from: event.from,
  to: event.to,
  reason: event.reason,
  serverTime: event.ts,
  ts: event.ts
};

return msg;

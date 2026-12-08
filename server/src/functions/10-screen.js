/**
 * 10-screen：Node-RED 第 4 页里的小字符画模拟器
 *
 * 没插真机桌牌时，在 Node-RED 调试栏里也能直观看到服务端给桌牌发了什么字和颜色。
 */

const data = msg.payload;
if (!data || !data.seatId) return null;

function formatMmss(sec) {
  const safeSec = Math.max(0, Math.floor(sec));
  const minutes = Math.floor(safeSec / 60);
  const seconds = safeSec % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function fitWidth(text, width) {
  return String(text).padEnd(width).slice(0, width);
}

const timer = data.remainingSec ? formatMmss(data.remainingSec) : "--:--";
let tag = "";
if (data.flash) tag = "  FLASH!";
else if (data.confirmRelease) tag = " CONFIRM";

msg.payload = [
  "┌──────────────────────────┐",
  `│ ${fitWidth(data.seatId, 8)} ${fitWidth(data.color, 9)} │`,
  "├──────────────────────────┤",
  `│ ${fitWidth(data.line1, 24)} │`,
  `│ ${fitWidth(data.line2, 24)} │`,
  "├──────────────────────────┤",
  `│ v${data.version}  ${timer}${fitWidth(tag, 10)} │`,
  "└──────────────────────────┘"
].join("\n");

return msg;

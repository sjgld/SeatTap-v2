/**
 * 02-render-desk：把状态变化翻译成发给桌牌和区域统计的 MQTT 消息
 *
 * 出口 1：发给单个桌牌屏幕（seattap/desk/<seatId>/state）
 * 出口 2：发给对应分区的空闲人数统计（seattap/zone/<zone>/summary）
 */

const event = msg.payload;
if (!event || !event.seat) return null;

const store = global.get("seattap");
if (!store) return null;

const seat = event.seat;
const now = Date.now();
const isReject = event.kind === "REJECT";
const isConfirmRelease = Boolean(
  seat.state === "OCCUPIED"
  && seat.releaseConfirmUntil
  && seat.releaseConfirmUntil > now
);

// ==================== 1. 时间格式化与文字拼装小工具 ====================

function formatMmss(totalSec) {
  const safeSec = Math.max(0, Math.floor(totalSec));
  const minutes = Math.floor(safeSec / 60);
  const seconds = safeSec % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function countZoneStates(zone) {
  const counts = { total: 0, free: 0, occupied: 0, away: 0, verify: 0 };
  for (const item of Object.values(store.seats)) {
    if (item.zone !== zone) continue;
    counts.total += 1;
    if (item.state === "AVAILABLE") counts.free += 1;
    else if (item.state === "OCCUPIED") counts.occupied += 1;
    else if (item.state === "AWAY") counts.away += 1;
    else if (item.state === "VERIFY") counts.verify += 1;
  }
  return counts;
}

function buildScreenText(seatData, remainingSec, confirmRelease) {
  if (confirmRelease) {
    return { line1: "TAP AGAIN", line2: `TO LEAVE ${formatMmss(remainingSec)}` };
  }
  if (seatData.state === "OCCUPIED") {
    return { line1: seatData.owner ? seatData.owner.name : "IN USE", line2: "IN USE" };
  }
  if (seatData.state === "AWAY") {
    return { line1: "AWAY", line2: formatMmss(remainingSec) };
  }
  if (seatData.state === "VERIFY") {
    return { line1: "VERIFY", line2: `TAP CARD ${formatMmss(remainingSec)}` };
  }
  return { line1: "FREE", line2: "TAP TO CLAIM" };
}

// ==================== 2. 算出倒计时、已坐时长和当前主题 ====================

let deadline = null;
let totalSec = 0;
if (isConfirmRelease) {
  deadline = seat.releaseConfirmUntil;
  totalSec = store.config.releaseConfirmSec || 8;
} else if (seat.state === "AWAY") {
  deadline = seat.awayDeadline;
  totalSec = seat.awayDeadline && seat.since
    ? Math.max(1, Math.round((seat.awayDeadline - seat.since) / 1000))
    : (store.config.awayDefaultMin || 15) * 60;
} else if (seat.state === "VERIFY") {
  deadline = seat.verifyDeadline;
  totalSec = seat.verifyDeadline && seat.since
    ? Math.max(1, Math.round((seat.verifyDeadline - seat.since) / 1000))
    : (store.config.verifyGraceSec || 600);
}

const remainingSec = deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
const elapsedSec = seat.owner && seat.owner.since
  ? Math.max(0, Math.floor((now - seat.owner.since) / 1000))
  : 0;
const color = isConfirmRelease
  ? (store.config.confirmColor || "#F59E0B")
  : store.config.stateColor[seat.state];
const text = buildScreenText(seat, remainingSec, isConfirmRelease);

// 空位固定 Warm Porcelain Light 亮色；有座主时自动跟座主绑定的个人深浅主题
const ownerCard = seat.owner && seat.owner.userId
  ? Object.values(store.cards || {}).find((c) => c.userId === seat.owner.userId)
  : null;
const deskTheme = ownerCard
  ? (ownerCard.theme === "light" ? "light" : "dark")
  : (store.config.defaultTheme || "light");

// ==================== 3. 打包发给桌牌和区域汇总 ====================

// 拒刷闪红和 8 秒确认提示不长期保留（retain=false），避免桌牌重启后看到过期弹窗
const shouldRetain = !isReject && !isConfirmRelease;

const deskMsg = {
  topic: `seattap/desk/${seat.seatId}/state`,
  retain: shouldRetain,
  payload: {
    seatId: seat.seatId,
    zone: seat.zone,
    state: seat.state,
    theme: deskTheme,
    color,
    line1: text.line1,
    line2: text.line2,
    owner: seat.owner ? seat.owner.name : null,
    awayReason: seat.awayReason || null,
    confirmRelease: isConfirmRelease,
    remainingSec,
    totalSec,
    elapsedSec,
    deadline,
    version: seat.version,
    ts: now,
    flash: isReject ? "#EF4444" : null
  }
};

if (isReject || isConfirmRelease || event.kind === "CONFIRM_EXPIRED") {
  return [deskMsg, null];
}

const summary = countZoneStates(seat.zone);
const zoneMsg = {
  topic: `seattap/zone/${seat.zone}/summary`,
  retain: true,
  payload: {
    zone: seat.zone,
    ts: now,
    total: summary.total,
    free: summary.free,
    occupied: summary.occupied,
    away: summary.away,
    verify: summary.verify
  }
};

return [deskMsg, zoneMsg];

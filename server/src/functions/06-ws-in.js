/**
 * 06-ws-in：处理手机通过 WebSocket 发来的打招呼（hello）和心跳（ping）
 *
 * 手机刚连上实时通道时会发一个 hello，这里立刻把全部 12 个座位的最新情况打包回给它。
 */

const store = global.get("seattap");
if (!store) return null;

const now = Date.now();

// ==================== 1. 解析消息与公开数据过滤 ====================

function parseMessage(raw) {
  let data = raw;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return {};
    }
  }
  return data && typeof data === "object" ? data : {};
}

function toPublicSeat(seat) {
  let publicOwner = null;
  if (seat.owner) {
    publicOwner = {
      userId: seat.owner.userId,
      name: seat.owner.name,
      since: seat.owner.since
    };
  }

  return {
    seatId: seat.seatId,
    zone: seat.zone,
    isLive: Boolean(seat.isLive),
    state: seat.state,
    owner: publicOwner,
    since: seat.since,
    updatedAt: seat.updatedAt,
    awayDeadline: seat.awayDeadline,
    awayReason: seat.awayReason || null,
    verifyDeadline: seat.verifyDeadline,
    releaseConfirmUntil: seat.releaseConfirmUntil || null,
    lastSeenAt: seat.lastSeenAt,
    version: seat.version
  };
}

function countStates(seatList) {
  const counts = { total: seatList.length, free: 0, occupied: 0, away: 0, verify: 0 };
  for (const seat of seatList) {
    if (seat.state === "AVAILABLE") counts.free += 1;
    else if (seat.state === "OCCUPIED") counts.occupied += 1;
    else if (seat.state === "AWAY") counts.away += 1;
    else if (seat.state === "VERIFY") counts.verify += 1;
  }
  return counts;
}

// ==================== 2. 回复 ping 或下发全量座位快照 ====================

const payload = parseMessage(msg.payload);
const type = payload.type || "hello";

if (type === "ping") {
  msg.payload = { type: "pong", serverTime: now, ts: now };
  return msg;
}

const sortedIds = Object.keys(store.seats).sort();
const seatList = sortedIds.map((id) => store.seats[id]);

msg.payload = {
  type: "snapshot",
  zones: store.zones,
  seats: seatList.map(toPublicSeat),
  counts: countStates(seatList),
  recent: store.recent || [],
  config: {
    awayDefaultMin: store.config.awayDefaultMin,
    awayMaxMin: store.config.awayMaxMin,
    verifyGraceSec: store.config.verifyGraceSec,
    releaseConfirmSec: store.config.releaseConfirmSec,
    debugEnabled: Boolean(store.config.debugEnabled)
  },
  serverTime: now,
  ts: now
};

return msg;

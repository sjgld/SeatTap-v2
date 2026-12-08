/**
 * 04-http-read：专门处理手机的“只查不改”GET 请求
 *
 * 支持 4 个查询地址：
 * - GET /health       查服务器活没活着
 * - GET /cards/me     查我这张校园卡的名字、主题偏好和当前占了哪个座
 * - GET /seats/:id    查某一个座位的实时状态
 * - GET /seats        查全部 12 个座位（也可以加 ?zone=A 只看 A 区）
 */

const now = Date.now();
const store = global.get("seattap");

// ==================== 1. 统一回包与数据过滤工具 ====================

function reply(statusCode, payload) {
  msg.statusCode = statusCode;
  msg.headers = { "content-type": "application/json; charset=utf-8" };
  msg.payload = payload;
  return msg;
}

if (!store) {
  return reply(503, {
    ok: false,
    data: null,
    error: { code: "NOT_READY", message: "服务尚未初始化" },
    ts: now
  });
}

function cleanCardUid(rawUid) {
  return String(rawUid || "").toUpperCase().replace(/[^0-9A-F]/g, "");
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

const seats = store.seats;

// ==================== 2. 路由 1：健康检查 GET /health ====================

if (msg.req.path === "/health") {
  return reply(200, {
    ok: true,
    data: {
      status: "up",
      uptimeSec: Math.round((now - store.stats.startedAt) / 1000),
      seats: Object.keys(seats).length,
      stats: store.stats,
      serverTime: now
    },
    error: null,
    ts: now
  });
}

// ==================== 3. 路由 2：查当前绑卡用户 GET /cards/me ====================

if (msg.req.path === "/cards/me") {
  const rawUid = (msg.req.headers && msg.req.headers["x-card-uid"]) || "";
  const uid = cleanCardUid(rawUid);
  if (!uid) {
    return reply(401, {
      ok: false,
      data: null,
      error: { code: "CARD_REQUIRED", message: "请先绑定校园卡（需提供 X-Card-UID）" },
      ts: now
    });
  }

  const cardUser = store.cards[uid];
  if (!cardUser) {
    return reply(401, {
      ok: false,
      data: null,
      error: { code: "UNKNOWN_CARD", message: "未绑定的校园卡，请先通过 /cards/bind 绑卡" },
      ts: now
    });
  }

  let ownedSeat = null;
  for (const s of Object.values(seats)) {
    if (s.owner && s.owner.uid === uid) {
      ownedSeat = toPublicSeat(s);
      break;
    }
  }

  return reply(200, {
    ok: true,
    data: {
      user: {
        userId: cardUser.userId,
        name: cardUser.name,
        cardLast4: uid.slice(-4),
        theme: cardUser.theme === "light" ? "light" : "dark"
      },
      seat: ownedSeat,
      serverTime: now
    },
    error: null,
    ts: now
  });
}

// ==================== 4. 路由 3：查单个座位 GET /seats/:id ====================

const seatId = msg.req.params && msg.req.params.id;
if (seatId) {
  const seat = seats[seatId];
  if (!seat) {
    return reply(404, {
      ok: false,
      data: null,
      error: { code: "SEAT_NOT_FOUND", message: `工位不存在：${seatId}` },
      ts: now
    });
  }

  return reply(200, {
    ok: true,
    data: { seat: toPublicSeat(seat), serverTime: now },
    error: null,
    ts: now
  });
}

// ==================== 5. 路由 4：查全部座位 GET /seats ====================

const zoneFilter = msg.req.query ? msg.req.query.zone : null;
const sortedIds = Object.keys(seats).sort();
let seatList = sortedIds.map((id) => seats[id]);

if (zoneFilter) {
  seatList = seatList.filter((seat) => seat.zone === zoneFilter);
}

return reply(200, {
  ok: true,
  data: {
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
    serverTime: now
  },
  error: null,
  ts: now
});

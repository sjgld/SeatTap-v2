/**
 * 00-boot：服务端开机初始化（Node-RED 启动或点击 Deploy 时自动跑一次）
 *
 * 这个文件干 3 件事：
 * 1. 定好所有全局规则（暂离最长多久、查岗宽限多久、防抖多久、空位默认亮色）
 * 2. 登记小组的校园卡名单，并生成 3 个区 × 4 个座 = 12 个空白座位
 * 3. 把全部数据存进 global.seattap，并给每个座位发一条开机初始画面消息
 */

// ==================== 1. 系统规则与固定参数 ====================

const CONFIG = {
  awayDefaultMin: Number(env.get("SEATTAP_AWAY_DEFAULT_MIN") || 15),
  awayMaxMin: Number(env.get("SEATTAP_AWAY_MAX_MIN") || 45),
  verifyGraceSec: Number(env.get("SEATTAP_VERIFY_GRACE_SEC") || 600),
  releaseConfirmSec: Number(env.get("SEATTAP_RELEASE_CONFIRM_SEC") || 8),
  tapDebounceMs: Number(env.get("SEATTAP_TAP_DEBOUNCE_MS") || 2500),
  releaseConfirmDebounceMs: Number(env.get("SEATTAP_CONFIRM_DEBOUNCE_MS") || 800),
  debugEnabled: String(env.get("SEATTAP_DEBUG") || "true").toLowerCase() !== "false",
  defaultTheme: String(env.get("SEATTAP_THEME") || "light").toLowerCase() === "dark" ? "dark" : "light",
  liveSeats: ["A-01"], // 只有 A-01 是真机桌牌，其余 11 个是虚拟座位
  stateColor: {
    AVAILABLE: "#22C55E",
    OCCUPIED: "#3B82F6",
    AWAY: "#F59E0B",
    VERIFY: "#EF4444"
  },
  confirmColor: "#F59E0B"
};

const ZONES = [
  { id: "A", name: "Level 3 · Quiet Zone" },
  { id: "B", name: "Level 3 · Group Zone" },
  { id: "C", name: "Level 4 · Window Zone" }
];
const SEATS_PER_ZONE = 4;

// 预置的校园卡白名单（包含演示卡和小组 6 张实体 NFC 卡）
const DEFAULT_CARDS = {
  "04A1B2C3": { userId: "u-04a1b2c3", name: "Jinshan" },
  "04D4E5F6": { userId: "u-04d4e5f6", name: "Haoyang" },
  "04A7B8C9": { userId: "u-04a7b8c9", name: "Xiaoxin" },
  "04DADBDC": { userId: "u-04dadbdc", name: "Leyan" },
  "04C1D2E3": { userId: "u-04c1d2e3", name: "Hanyu" },
  "79ECD1E6": { userId: "u-79ecd1e6", name: "Jason" },
  "F5DBD420": { userId: "u-f5dbd420", name: "Jason" },
  "898DFFE6": { userId: "u-898dffe6", name: "Cooper" },
  "FE2D739B": { userId: "u-fe2d739b", name: "Wu Hanyu" },
  "21AA3A31": { userId: "u-21aa3a31", name: "Zhou Leyan" },
  "21A9ED31": { userId: "u-21a9ed31", name: "Xu Haoyang" }
};

// ==================== 2. 造空座位与公开数据过滤 ====================

const now = Date.now();
const oldStore = global.get("seattap") || {};
const wantReset = Boolean(msg.payload && msg.payload.reset);
const keepOldData = Boolean(oldStore.seats) && !wantReset;

// 创建一个全新的空闲座位对象
function createBlankSeat(seatId, zone) {
  return {
    seatId,
    zone,
    isLive: CONFIG.liveSeats.includes(seatId),
    state: "AVAILABLE",
    owner: null,
    since: now,
    updatedAt: now,
    awayDeadline: null,
    awayReason: null,
    verifyDeadline: null,
    releaseConfirmUntil: null,
    lastTapAt: 0,
    lastTapUid: "",
    lastSeenAt: 0,
    version: 0,
    claimedCount: 0,
    releasedCount: 0
  };
}

// 过滤掉真实卡号 uid，只留可以公开给 App 和桌牌看的字段（保护隐私）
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

// ==================== 3. 写入全局仓库并推送初始状态 ====================

const seats = keepOldData ? oldStore.seats : {};
for (const zone of ZONES) {
  for (let i = 1; i <= SEATS_PER_ZONE; i++) {
    const num = String(i).padStart(2, "0");
    const seatId = `${zone.id}-${num}`;
    if (!seats[seatId]) {
      seats[seatId] = createBlankSeat(seatId, zone.id);
    } else {
      seats[seatId].isLive = CONFIG.liveSeats.includes(seatId);
    }
  }
}

const cards = keepOldData && oldStore.cards
  ? oldStore.cards
  : JSON.parse(JSON.stringify(DEFAULT_CARDS));

const store = {
  config: CONFIG,
  zones: ZONES,
  cards,
  seats,
  recent: keepOldData && Array.isArray(oldStore.recent) ? oldStore.recent : [],
  nextRecentId: keepOldData && Number.isFinite(oldStore.nextRecentId) ? oldStore.nextRecentId : 1,
  lastDisplayPushAt: keepOldData ? (oldStore.lastDisplayPushAt || 0) : 0,
  stats: keepOldData && oldStore.stats ? oldStore.stats : {
    startedAt: now,
    taps: 0,
    claims: 0,
    releases: 0,
    timeouts: 0
  }
};
global.set("seattap", store);

// 给 12 个座位各发一条初始显示事件，让桌牌开机立刻有画面
const events = [];
for (const seat of Object.values(seats)) {
  events.push({
    payload: {
      kind: "DISPLAY",
      seat: toPublicSeat(seat),
      ts: now
    }
  });
}

node.status({
  fill: "green",
  shape: "dot",
  text: `${Object.keys(seats).length} seats ready`
});

return [events];

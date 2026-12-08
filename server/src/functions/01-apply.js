/**
 * 01-apply：全系统唯一的状态大脑（只有这个文件能改座位和卡片数据）
 *
 * 所有动作都汇到这里统一处理：
 * - 硬件刷卡（TAP）、定时查超时（TICK）、设备心跳（HEARTBEAT）
 * - App 设暂离（AWAY）、发起查岗（VERIFY）、退座（RELEASE）、绑卡（CARD_BIND）、设个人主题（SET_THEME）、清场（RESET）
 *
 * 两个出口：
 * - 出口 1：如果是手机 HTTP 请求来的，回一个 JSON 结果
 * - 出口 2：把状态变化发给 02-render-desk（通知桌牌）和 03-render-ws（通知手机）
 */

const store = global.get("seattap");
if (!store) {
  node.error("global.seattap 不存在，请先点击 Deploy 让 fn-boot 完成初始化");
  return null;
}

const config = store.config;
const seats = store.seats;
const now = Date.now();
const action = msg.action || {};

let httpResponse = null;
const events = [];

// ==================== 1. 通用小工具（洗卡号 / 找人 / 回包 / 记日志） ====================

function cleanCardUid(rawUid) {
  return String(rawUid || "").toUpperCase().replace(/[^0-9A-F]/g, "");
}

function isValidCardUid(uid) {
  return /^(?:[0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/.test(uid);
}

// 统一校验“带了卡号且已登记”，省得暂离/退座/改主题三个地方重复写
function requireBoundCard(rawUid, missingMsg) {
  const uid = cleanCardUid(rawUid);
  if (!uid) {
    sendError(401, "CARD_REQUIRED", missingMsg || "请先绑定校园卡（需提供 X-Card-UID）");
    return null;
  }
  const user = store.cards[uid];
  if (!user) {
    sendError(401, "UNKNOWN_CARD", "未绑定的校园卡，请先在 App 绑定卡号");
    return null;
  }
  return { uid, user };
}

// 过滤掉真实卡号，只吐出能公开给 App / 桌牌看的座位信息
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

function countAllStates() {
  const counts = { total: 0, free: 0, occupied: 0, away: 0, verify: 0 };
  for (const s of Object.values(seats)) {
    counts.total += 1;
    if (s.state === "AVAILABLE") counts.free += 1;
    else if (s.state === "OCCUPIED") counts.occupied += 1;
    else if (s.state === "AWAY") counts.away += 1;
    else if (s.state === "VERIFY") counts.verify += 1;
  }
  return counts;
}

function findSeatByUid(uid) {
  for (const s of Object.values(seats)) {
    if (s.owner && s.owner.uid === uid) return s;
  }
  return null;
}

function isSeatOwner(seat, uid) {
  return Boolean(uid && seat.owner && seat.owner.uid === uid);
}

function sendOk(data, statusCode = 200) {
  if (!msg.res) return;
  msg.statusCode = statusCode;
  msg.headers = { "content-type": "application/json; charset=utf-8" };
  msg.payload = { ok: true, data, error: null, ts: now };
  httpResponse = msg;
}

function sendError(statusCode, code, message) {
  if (!msg.res) return;
  msg.statusCode = statusCode;
  msg.headers = { "content-type": "application/json; charset=utf-8" };
  msg.payload = { ok: false, data: null, error: { code, message }, ts: now };
  httpResponse = msg;
}

// 座位正式变状态时：版本号 +1，记进最近 20 条动态，并广播给桌牌和 App
function recordChange(seat, fromState, toState, reason, actorOwnerName) {
  seat.version += 1;
  seat.updatedAt = now;
  const snapshot = toPublicSeat(seat);
  let recentItem = null;

  if (reason !== "RESET") {
    if (!Array.isArray(store.recent)) store.recent = [];
    if (!Number.isFinite(store.nextRecentId)) store.nextRecentId = 1;
    const ownerName = actorOwnerName !== undefined
      ? actorOwnerName
      : (snapshot.owner ? snapshot.owner.name : null);

    recentItem = {
      id: store.nextRecentId++,
      seatId: snapshot.seatId,
      from: fromState,
      to: toState,
      reason,
      owner: ownerName,
      awayReason: snapshot.awayReason,
      ts: now
    };
    store.recent.unshift(recentItem);
    if (store.recent.length > 20) store.recent.length = 20;
  }

  events.push({
    payload: {
      kind: "CHANGE",
      seat: snapshot,
      counts: countAllStates(),
      recentItem,
      from: fromState,
      to: toState,
      reason,
      ts: now
    }
  });
}

// 8 秒“再刷一次离开”确认窗开启或超时结束时：推新画面但不记进历史记录
function emitConfirmState(seat, kind) {
  seat.version += 1;
  seat.updatedAt = now;
  events.push({
    payload: {
      kind,
      seat: toPublicSeat(seat),
      counts: countAllStates(),
      recentItem: null,
      from: "OCCUPIED",
      to: "OCCUPIED",
      reason: kind,
      ts: now
    }
  });
}

// 操作被拒（比如陌生卡、抢别人座位）：发一条闪红事件给桌牌，并回 HTTP 错误码
function rejectAction(seat, code, message) {
  if (seat) {
    events.push({
      payload: { kind: "REJECT", seat: toPublicSeat(seat), code, message, ts: now }
    });
  }

  let statusCode = 409;
  if (code === "SEAT_NOT_FOUND") statusCode = 404;
  else if (code === "NOT_OWNER") statusCode = 403;
  else if (code === "CARD_REQUIRED" || code === "UNKNOWN_CARD") statusCode = 401;
  else if (code === "INVALID_ARGUMENT" || code === "UNKNOWN_ACTION") statusCode = 400;
  sendError(statusCode, code, message);
}

// ==================== 2. 座位状态切换与超时自动结算 ====================

function resetToAvailable(seat) {
  seat.state = "AVAILABLE";
  seat.owner = null;
  seat.awayDeadline = null;
  seat.awayReason = null;
  seat.verifyDeadline = null;
  seat.releaseConfirmUntil = null;
  seat.since = now;
}

function startVerify(seat) {
  seat.state = "VERIFY";
  seat.awayDeadline = null;
  seat.awayReason = null;
  seat.releaseConfirmUntil = null;
  seat.verifyDeadline = now + config.verifyGraceSec * 1000;
  seat.since = now;
}

// 检查一个座位的三个倒计时有没有到期（8 秒确认到期 / 暂离到期转查岗 / 查岗到期自动腾座）
function settleSeatTimers(seat) {
  if (seat.state === "OCCUPIED" && seat.releaseConfirmUntil && now >= seat.releaseConfirmUntil) {
    seat.releaseConfirmUntil = null;
    emitConfirmState(seat, "CONFIRM_EXPIRED");
  }

  if (seat.state === "AWAY" && seat.awayDeadline && now >= seat.awayDeadline) {
    const ownerName = seat.owner ? seat.owner.name : null;
    startVerify(seat);
    store.stats.timeouts += 1;
    recordChange(seat, "AWAY", "VERIFY", "AWAY_TIMEOUT", ownerName);
  }

  if (seat.state === "VERIFY" && seat.verifyDeadline && now >= seat.verifyDeadline) {
    const ownerName = seat.owner ? seat.owner.name : null;
    resetToAvailable(seat);
    store.stats.releases += 1;
    recordChange(seat, "VERIFY", "AVAILABLE", "VERIFY_TIMEOUT", ownerName);
  }
}

// 每秒定时跑一次：检查 12 个座位是否超时，顺便每 10 秒给倒计时中的桌牌校一次时
function handleTick() {
  for (const seat of Object.values(seats)) {
    settleSeatTimers(seat);
  }

  if (now - (store.lastDisplayPushAt || 0) >= 10000) {
    store.lastDisplayPushAt = now;
    for (const seat of Object.values(seats)) {
      if (seat.state === "AWAY" || seat.state === "VERIFY") {
        events.push({ payload: { kind: "DISPLAY", seat: toPublicSeat(seat), ts: now } });
      }
    }
  }
}

// ==================== 3. 核心业务处理（刷卡 / 暂离 / 查岗 / 释放） ====================

function handleTap() {
  const seat = seats[action.seatId];
  if (!seat) {
    rejectAction(null, "SEAT_NOT_FOUND", `工位不存在：${action.seatId}`);
    return;
  }

  settleSeatTimers(seat);

  const uid = cleanCardUid(action.uid);
  if (!isValidCardUid(uid)) {
    rejectAction(seat, "INVALID_ARGUMENT", "卡号必须为 8/14/20 位十六进制字符");
    return;
  }

  const cardUser = store.cards[uid];
  if (!cardUser) {
    seat.lastSeenAt = now;
    rejectAction(seat, "UNKNOWN_CARD", "未绑定的校园卡，请先在 App 绑定卡号");
    return;
  }

  // 情况 A：空位刷卡 -> 检查一人只能占一座 -> 占座成功
  if (seat.state === "AVAILABLE") {
    if (seat.lastTapUid === uid && seat.lastTapAt && now - seat.lastTapAt < config.tapDebounceMs) {
      seat.lastSeenAt = now;
      sendOk({ seat: toPublicSeat(seat), result: "DEBOUNCED", serverTime: now });
      return;
    }

    const existingSeat = findSeatByUid(uid);
    if (existingSeat && existingSeat.seatId !== seat.seatId) {
      seat.lastSeenAt = now;
      rejectAction(
        seat,
        "USER_ALREADY_SEATED",
        `${cardUser.name} 已占用工位 ${existingSeat.seatId}，每人同时只能占 1 个座位`
      );
      return;
    }

    seat.lastTapAt = now;
    seat.lastTapUid = uid;
    seat.lastSeenAt = now;
    store.stats.taps += 1;

    seat.state = "OCCUPIED";
    seat.owner = { uid, userId: cardUser.userId, name: cardUser.name, since: now };
    seat.releaseConfirmUntil = null;
    seat.since = now;
    seat.claimedCount += 1;
    store.stats.claims += 1;
    recordChange(seat, "AVAILABLE", "OCCUPIED", "CLAIMED", cardUser.name);
    sendOk({ seat: toPublicSeat(seat), result: "CLAIMED", serverTime: now });
    return;
  }

  // 情况 B：在座刷卡 -> 别人刷直接拒；本人第 1 刷进 8 秒确认，第 2 刷正式离开
  if (seat.state === "OCCUPIED") {
    if (!isSeatOwner(seat, uid)) {
      seat.lastSeenAt = now;
      const ownerName = seat.owner ? seat.owner.name : "他人";
      rejectAction(seat, "SEAT_OCCUPIED", `该座位已被 ${ownerName} 占用`);
      return;
    }

    const inConfirmWindow = Boolean(seat.releaseConfirmUntil && now < seat.releaseConfirmUntil);
    if (inConfirmWindow) {
      if (seat.lastTapUid === uid && seat.lastTapAt && now - seat.lastTapAt < config.releaseConfirmDebounceMs) {
        seat.lastSeenAt = now;
        sendOk({ seat: toPublicSeat(seat), result: "DEBOUNCED", serverTime: now });
        return;
      }

      const prevOwnerName = seat.owner.name;
      seat.lastTapAt = now;
      seat.lastTapUid = uid;
      seat.lastSeenAt = now;
      store.stats.taps += 1;
      resetToAvailable(seat);
      seat.releasedCount += 1;
      store.stats.releases += 1;
      recordChange(seat, "OCCUPIED", "AVAILABLE", "TAP_RELEASED", prevOwnerName);
      sendOk({ seat: toPublicSeat(seat), result: "TAP_RELEASED", serverTime: now });
      return;
    }

    // 刚坐下 2.5 秒内防误触
    if (seat.lastTapUid === uid && seat.lastTapAt && now - seat.lastTapAt < config.tapDebounceMs) {
      seat.lastSeenAt = now;
      sendOk({ seat: toPublicSeat(seat), result: "DEBOUNCED", serverTime: now });
      return;
    }

    seat.lastTapAt = now;
    seat.lastTapUid = uid;
    seat.lastSeenAt = now;
    store.stats.taps += 1;
    seat.releaseConfirmUntil = now + config.releaseConfirmSec * 1000;
    emitConfirmState(seat, "CONFIRM");
    sendOk({ seat: toPublicSeat(seat), result: "CONFIRM_PENDING", serverTime: now });
    return;
  }

  // 情况 C：暂离中刷卡 -> 本人回来继续学习
  if (seat.state === "AWAY") {
    if (!isSeatOwner(seat, uid)) {
      seat.lastSeenAt = now;
      rejectAction(seat, "NOT_OWNER", "该座位处于暂离状态，只有本人刷卡才能返回");
      return;
    }

    seat.lastTapAt = now;
    seat.lastTapUid = uid;
    seat.lastSeenAt = now;
    store.stats.taps += 1;
    seat.state = "OCCUPIED";
    seat.awayDeadline = null;
    seat.awayReason = null;
    seat.releaseConfirmUntil = null;
    seat.since = now;
    recordChange(seat, "AWAY", "OCCUPIED", "RETURNED", seat.owner.name);
    sendOk({ seat: toPublicSeat(seat), result: "RETURNED", serverTime: now });
    return;
  }

  // 情况 D：被查岗时刷卡 -> 本人保住座位
  if (seat.state === "VERIFY") {
    if (!isSeatOwner(seat, uid)) {
      seat.lastSeenAt = now;
      rejectAction(seat, "NOT_OWNER", "该座位待核验中，只有本人刷卡才有效");
      return;
    }

    seat.lastTapAt = now;
    seat.lastTapUid = uid;
    seat.lastSeenAt = now;
    store.stats.taps += 1;
    seat.state = "OCCUPIED";
    seat.verifyDeadline = null;
    seat.releaseConfirmUntil = null;
    seat.since = now;
    recordChange(seat, "VERIFY", "OCCUPIED", "VERIFIED", seat.owner.name);
    sendOk({ seat: toPublicSeat(seat), result: "VERIFIED", serverTime: now });
  }
}

function handleAway() {
  const seat = seats[action.seatId];
  if (!seat) {
    sendError(404, "SEAT_NOT_FOUND", `工位不存在：${action.seatId}`);
    return;
  }

  settleSeatTimers(seat);

  const bound = requireBoundCard(action.uid);
  if (!bound) return;

  if (seat.state !== "OCCUPIED" && seat.state !== "AWAY") {
    rejectAction(seat, "INVALID_STATE", `当前状态 ${seat.state} 不能设置暂离`);
    return;
  }
  if (!isSeatOwner(seat, bound.uid)) {
    rejectAction(seat, "NOT_OWNER", "不是你的座位，无法设置暂离");
    return;
  }

  let minutes = config.awayDefaultMin;
  if (action.minutes !== undefined && action.minutes !== null && action.minutes !== "") {
    const parsed = Number(action.minutes);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > config.awayMaxMin) {
      sendError(400, "INVALID_ARGUMENT", `暂离分钟数必须为 1–${config.awayMaxMin} 的整数`);
      return;
    }
    minutes = parsed;
  }

  const prevState = seat.state;
  seat.state = "AWAY";
  seat.awayDeadline = now + minutes * 60 * 1000;
  seat.releaseConfirmUntil = null;
  seat.since = now;

  if (action.reason !== undefined) {
    const cleanReason = String(action.reason === null ? "" : action.reason).trim().slice(0, 24);
    seat.awayReason = cleanReason || null;
  }

  recordChange(seat, prevState, "AWAY", "AWAY_SET", seat.owner.name);
  sendOk({ seat: toPublicSeat(seat), deadline: seat.awayDeadline, minutes, serverTime: now });
}

function handleVerify() {
  const seat = seats[action.seatId];
  if (!seat) {
    sendError(404, "SEAT_NOT_FOUND", `工位不存在：${action.seatId}`);
    return;
  }

  settleSeatTimers(seat);

  if (seat.state !== "OCCUPIED") {
    rejectAction(seat, "INVALID_STATE", `当前状态 ${seat.state} 不能发起核验`);
    return;
  }

  const ownerName = seat.owner ? seat.owner.name : null;
  startVerify(seat);
  recordChange(seat, "OCCUPIED", "VERIFY", "CHECK_REQUESTED", ownerName);
  sendOk({ seat: toPublicSeat(seat), deadline: seat.verifyDeadline, serverTime: now });
}

function handleRelease() {
  const seat = seats[action.seatId];
  if (!seat) {
    sendError(404, "SEAT_NOT_FOUND", `工位不存在：${action.seatId}`);
    return;
  }

  settleSeatTimers(seat);

  if (seat.state === "AVAILABLE") {
    sendOk({ seat: toPublicSeat(seat), serverTime: now });
    return;
  }

  const bound = requireBoundCard(action.uid);
  if (!bound) return;

  if (!isSeatOwner(seat, bound.uid)) {
    rejectAction(seat, "NOT_OWNER", "不是你的座位，无法释放");
    return;
  }

  const prevState = seat.state;
  const prevOwnerName = seat.owner.name;
  resetToAvailable(seat);
  seat.releasedCount += 1;
  store.stats.releases += 1;
  recordChange(seat, prevState, "AVAILABLE", "RELEASED", prevOwnerName);
  sendOk({ seat: toPublicSeat(seat), serverTime: now });
}

// ==================== 4. 绑卡 / 个人主题 / 心跳 / 一键清场 ====================

function handleCardBind() {
  const uid = cleanCardUid(action.uid);
  if (!isValidCardUid(uid)) {
    sendError(400, "INVALID_ARGUMENT", "卡号必须为 8/14/20 位十六进制字符");
    return;
  }

  const rawName = action.name === undefined || action.name === null
    ? ""
    : String(action.name).trim().slice(0, 24);

  let cardUser = store.cards[uid];
  if (cardUser) {
    if (rawName) {
      cardUser.name = rawName;
      const owned = findSeatByUid(uid);
      if (owned && owned.owner) {
        owned.owner.name = rawName;
        owned.version += 1;
        owned.updatedAt = now;
        events.push({ payload: { kind: "DISPLAY", seat: toPublicSeat(owned), ts: now } });
      }
    }
  } else {
    if (!rawName) {
      sendError(400, "INVALID_ARGUMENT", "新校园卡首次绑定必须提供姓名");
      return;
    }
    cardUser = { userId: `u-${uid.toLowerCase()}`, name: rawName, theme: "dark" };
    store.cards[uid] = cardUser;
  }

  const ownedSeat = findSeatByUid(uid);
  if (ownedSeat) settleSeatTimers(ownedSeat);
  const currentSeat = findSeatByUid(uid);

  sendOk({
    user: {
      userId: cardUser.userId,
      name: cardUser.name,
      cardLast4: uid.slice(-4),
      theme: cardUser.theme === "light" ? "light" : "dark"
    },
    seat: currentSeat ? toPublicSeat(currentSeat) : null,
    serverTime: now
  });
}

// 记住当前用户的深浅皮肤偏好；如果本人正占着实体桌牌，顺便把那块桌牌一起变色
function handleSetTheme() {
  const next = String(action.theme || "").trim().toLowerCase();
  if (next !== "dark" && next !== "light") {
    sendError(400, "INVALID_ARGUMENT", "theme 必须为 dark 或 light");
    return;
  }

  const bound = requireBoundCard(action.uid, "请先绑定校园卡再设置个人主题");
  if (!bound) return;

  bound.user.theme = next;
  const ownedSeat = findSeatByUid(bound.uid);
  if (ownedSeat && ownedSeat.isLive) {
    settleSeatTimers(ownedSeat);
    events.push({ payload: { kind: "DISPLAY", seat: toPublicSeat(ownedSeat), ts: now } });
  }

  sendOk({
    userId: bound.user.userId,
    theme: bound.user.theme,
    seatId: ownedSeat ? ownedSeat.seatId : null,
    serverTime: now
  });
}

function handleHeartbeat() {
  const seat = seats[action.seatId];
  if (seat) {
    seat.lastSeenAt = now;
    if (action.boot) {
      settleSeatTimers(seat);
      events.push({ payload: { kind: "DISPLAY", seat: toPublicSeat(seat), ts: now } });
    }
  }
}

function handleReset() {
  store.recent = [];
  for (const seat of Object.values(seats)) {
    const prevState = seat.state;
    resetToAvailable(seat);
    seat.lastTapAt = 0;
    seat.lastTapUid = "";
    recordChange(seat, prevState, "AVAILABLE", "RESET", null);
  }
  sendOk({ reset: true, count: Object.keys(seats).length, serverTime: now });
}

// ==================== 5. 按动作类型分发执行 ====================

switch (action.type) {
  case "TICK":      handleTick(); break;
  case "TAP":       handleTap(); break;
  case "AWAY":      handleAway(); break;
  case "VERIFY":    handleVerify(); break;
  case "RELEASE":   handleRelease(); break;
  case "CARD_BIND": handleCardBind(); break;
  case "SET_THEME": handleSetTheme(); break;
  case "HEARTBEAT": handleHeartbeat(); break;
  case "RESET":     handleReset(); break;
  default:
    sendError(400, "UNKNOWN_ACTION", `不支持的动作：${String(action.type)}`);
}

if (events.length > 0) {
  node.status({ fill: "blue", shape: "dot", text: `${action.type} → ${events.length} event(s)` });
}

return [httpResponse, events];

/**
 * 固定名单 & 常用算时间/算数量的小工具
 *
 * 里面放了 3 样东西：
 * 1. 我们小组 5 个人的 6 张真实校园卡号（和服务器里存的一模一样）
 * 2. 3 个自习区域名称和默认超时时间
 * 3. 一堆常用的小计算函数（算倒计时、算坐了多久、算进度条长度、算早中晚问候等）
 */

// ==================== 1. 小组实卡名单与默认配置 ====================

// 小组实测过的 6 张真卡（点 Profile 里的 Switch 可以直接一键切换）
export const REAL_CARDS = [
  { cardUid: "79ECD1E6", userId: "u-79ecd1e6", name: "Jason" },
  { cardUid: "F5DBD420", userId: "u-f5dbd420", name: "Jason" },
  { cardUid: "898DFFE6", userId: "u-898dffe6", name: "Cooper" },
  { cardUid: "FE2D739B", userId: "u-fe2d739b", name: "Wu Hanyu" },
  { cardUid: "21AA3A31", userId: "u-21aa3a31", name: "Zhou Leyan" },
  { cardUid: "21A9ED31", userId: "u-21a9ed31", name: "Xu Haoyang" }
];

// 3 个自习区，每个区 4 个座位
export const ZONES = [
  { id: "A", name: "Quiet Zone" },
  { id: "B", name: "Group Zone" },
  { id: "C", name: "Window Zone" }
];

// 还没连上服务器时的默认倒计时规则（连上后以服务器为准）
export const DEFAULT_CONFIG = {
  awayDefaultMin: 15,   // 默认暂离 15 分钟
  awayMaxMin: 45,       // 最多暂离 45 分钟
  verifyGraceSec: 600,  // 查岗宽限 10 分钟（600 秒）
  releaseConfirmSec: 8  // 防误触：刷一次后 8 秒内再刷一次才离开
};

// ==================== 2. 查卡号 & 判断座位状态 ====================

// 把用户输入的卡号整理干净：全部变大写，去掉空格和乱七八糟的符号
export function cleanCardUid(rawUid) {
  return String(rawUid || "").toUpperCase().replace(/[^0-9A-F]/g, "");
}

// 检查卡号格式对不对：NFC 卡号只能是 8 位、14 位或 20 位的数字/A-F
export function isValidCardUid(uid) {
  return /^(?:[0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/.test(uid);
}

// 判断这个座位是不是“我”正在坐的
export function isMySeat(seat, boundCard) {
  return Boolean(seat && boundCard && seat.owner && seat.owner.userId === boundCard.userId);
}

// 判断这个座位是不是刚刷了第 1 次卡、正在等 8 秒内刷第 2 次确认离开
export function isConfirmActive(seat, nowMs) {
  return Boolean(
    seat && seat.state === "OCCUPIED" && seat.releaseConfirmUntil && seat.releaseConfirmUntil > nowMs
  );
}

// 数一下列表里总共有几个空位、几个有人、几个暂离、几个查岗
export function computeCounts(seatList) {
  const counts = { total: seatList.length, free: 0, occupied: 0, away: 0, verify: 0 };
  for (const s of seatList) {
    if (s.state === "AVAILABLE") counts.free += 1;
    else if (s.state === "OCCUPIED") counts.occupied += 1;
    else if (s.state === "AWAY") counts.away += 1;
    else if (s.state === "VERIFY") counts.verify += 1;
  }
  return counts;
}

// ==================== 3. 算时间 & 进度条 ====================

// 算还剩多少时间，变成 "14:22" 这种倒计时格式
export function formatCountdown(deadline, nowMs) {
  if (!deadline) return "00:00";
  const sec = Math.max(0, Math.ceil((deadline - nowMs) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

// 算已经坐了多久，拆成大字 "00:27" 和小字 "34"（秒），方便界面分大小显示
export function formatElapsedParts(sinceMs, nowMs) {
  const sec = sinceMs ? Math.max(0, Math.floor((nowMs - sinceMs) / 1000)) : 0;
  const hh = String(Math.floor(sec / 3600)).padStart(2, "0");
  const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
  const ss = String(sec % 60).padStart(2, "0");
  return { hhmm: `${hh}:${mm}`, ss };
}

// 算倒计时进度条还剩百分之多少（返回 0 到 1 之间的小数）
export function getTimerProgress(seat, nowMs, config) {
  if (!seat) return 0;
  const cfg = config || DEFAULT_CONFIG;

  if (isConfirmActive(seat, nowMs)) {
    const totalMs = (cfg.releaseConfirmSec || 8) * 1000;
    return Math.max(0, Math.min(1, (seat.releaseConfirmUntil - nowMs) / totalMs));
  }
  if (seat.state === "AWAY" && seat.awayDeadline) {
    const spanMs = seat.since && seat.awayDeadline > seat.since
      ? seat.awayDeadline - seat.since
      : (cfg.awayDefaultMin || 15) * 60 * 1000;
    return Math.max(0, Math.min(1, (seat.awayDeadline - nowMs) / Math.max(1000, spanMs)));
  }
  if (seat.state === "VERIFY" && seat.verifyDeadline) {
    const spanMs = seat.since && seat.verifyDeadline > seat.since
      ? seat.verifyDeadline - seat.since
      : (cfg.verifyGraceSec || 600) * 1000;
    return Math.max(0, Math.min(1, (seat.verifyDeadline - nowMs) / Math.max(1000, spanMs)));
  }
  return 0;
}

// 把电脑时间戳变成 "14:25" 这种几点几分
export function formatClockTime(ts) {
  if (!ts) return "--:--";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

// 看现在几点，决定说早上好、下午好还是晚上好
export function getGreetingByHour(nowMs) {
  const hour = new Date(nowMs || Date.now()).getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * 给 Node-RED 服务器发 HTTP 请求的文件（读数据、发指令都走这里）
 *
 * 很简单：下面先写了一个通用的 request() 发请求函数，
 * 然后把查座位、绑卡、设暂离、查岗、释放、模拟刷卡这 8 个动作各自包成一句话函数。
 */

// ==================== 1. 出错时给用户看的人话提示 ====================

const ERROR_TEXT = {
  CARD_REQUIRED: "Bind your campus card first.",
  UNKNOWN_CARD: "Unregistered card. Bind it in Profile.",
  NOT_OWNER: "Only the current seat holder can do this.",
  SEAT_NOT_FOUND: "Seat not found. Pull to refresh.",
  SEAT_OCCUPIED: "This seat is already occupied.",
  USER_ALREADY_SEATED: "You already hold another seat.",
  INVALID_STATE: "Action not allowed in the current state.",
  INVALID_ARGUMENT: "Invalid input. Check the value and try again.",
  DEBUG_DISABLED: "Debug endpoints are disabled on the server."
};

// ==================== 2. 统一的发请求函数 ====================

// 不管是 GET 查数据还是 POST 发指令，都走这一个函数，省得每个接口重复写 try/catch
async function request(baseUrl, method, path, body, cardUid) {
  const root = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!root) throw new Error("Configure Node-RED server URL in Debug Console.");

  // 组装请求头：发数据时告诉服务器是 JSON；有绑卡时顺便带上卡号证明“我是谁”
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cardUid) headers["X-Card-UID"] = String(cardUid).toUpperCase().replace(/[^0-9A-F]/g, "");

  // 真正往服务器发网络请求，连不上（比如没开 Node-RED 或没连同一个热点）就报错
  let res;
  try {
    res = await fetch(`${root}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error("Cannot reach Node-RED server. Check Wi-Fi and port 1880.");
  }

  // 把服务器回的内容解析成 JSON
  let json = null;
  try {
    json = await res.json();
  } catch {
    throw new Error(`Invalid server response (HTTP ${res.status}).`);
  }

  // 如果服务器说失败了（ok 为 false），就挑一句看得懂的错误提示抛出去
  if (!res.ok || !json || json.ok === false) {
    const code = json?.error?.code;
    const msg = ERROR_TEXT[code] || json?.error?.message || `Request failed (HTTP ${res.status}).`;
    throw new Error(msg);
  }

  // 成功的话，直接把真正有用的 data 部分交回去
  return json.data;
}

// ==================== 3. 正式业务用到的 6 个接口 ====================

// 测一下服务器活不活着
export function getHealth(baseUrl) {
  return request(baseUrl, "GET", "/health");
}

// 要一份全部 12 个座位的最新情况 + 最近 20 条动态
export function getSeats(baseUrl) {
  return request(baseUrl, "GET", "/seats");
}

// 把校园卡号和姓名绑定到服务器
export function bindCard(baseUrl, cardUid, name) {
  const body = { cardUid };
  if (name && name.trim()) body.name = name.trim();
  return request(baseUrl, "POST", "/cards/bind", body);
}

// 告诉服务器：我要暂离几分钟、去干嘛
export function setAway(baseUrl, seatId, minutes, reason, cardUid) {
  return request(baseUrl, "POST", `/seats/${encodeURIComponent(seatId)}/away`, { minutes, reason }, cardUid);
}

// 告诉服务器：这个座位好像没人，发起一次查岗核验
export function requestVerify(baseUrl, seatId, cardUid) {
  return request(baseUrl, "POST", `/seats/${encodeURIComponent(seatId)}/verify`, {}, cardUid);
}

// 告诉服务器：我不坐了，主动把座位腾出来
export function releaseSeat(baseUrl, seatId, cardUid) {
  return request(baseUrl, "POST", `/seats/${encodeURIComponent(seatId)}/release`, {}, cardUid);
}

// 把深色/亮色偏好绑定到当前校园卡用户（若本人正在占座，桌牌也会跟着变）
export function setTheme(baseUrl, theme, cardUid) {
  return request(baseUrl, "POST", "/theme", { theme }, cardUid);
}

// ==================== 4. Debug 页面专用的 2 个测试接口 ====================

// 假装在这个座位上刷了一下实体卡（没带硬件也能测试）
export function debugTap(baseUrl, seatId, cardUid) {
  return request(baseUrl, "POST", `/sim/seats/${encodeURIComponent(seatId)}/tap`, { cardUid });
}

// 一键把 12 个座位全部清空成空闲状态
export function debugReset(baseUrl) {
  return request(baseUrl, "POST", "/sim/reset", {});
}

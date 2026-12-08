/**
 * 实时消息通道（WebSocket）
 *
 * 为什么要有这个文件？
 * 普通 HTTP 只能“手机主动问、服务器才答”；
 * 有了这个通道后，只要有人在桌牌上刷卡，Node-RED 会第一时间主动推给手机，手机屏幕秒变。
 */

// ==================== 1. 建立实时连接 & 断了自动重连 ====================

export function connectSeatWs(baseUrl, onMessage, onStatus) {
  let socket = null;
  let closed = false;    // 标记是不是我们主动关掉的（主动关掉就别重连了）
  let retryTimer = null; // 3 秒重连的定时器

  // 把 http://192.168.x.x:1880 改成 ws://192.168.x.x:1880/ws/seats
  function toWsUrl(url) {
    const clean = String(url || "").trim().replace(/\/+$/, "");
    if (!clean) return "";
    if (clean.startsWith("https://")) return `wss://${clean.slice(8)}/ws/seats`;
    if (clean.startsWith("http://")) return `ws://${clean.slice(7)}/ws/seats`;
    return `ws://${clean}/ws/seats`;
  }

  // 真正去连服务器
  function open() {
    if (closed) return;
    const wsUrl = toWsUrl(baseUrl);
    if (!wsUrl) {
      onStatus("offline");
      return;
    }

    onStatus("connecting");
    try {
      socket = new WebSocket(wsUrl);
    } catch {
      scheduleRetry();
      return;
    }

    // 一连上，马上给服务器打声招呼（hello），让它发一份完整座位表过来
    socket.onopen = () => {
      onStatus("connected");
      try {
        socket.send(JSON.stringify({ type: "hello" }));
      } catch {}
    };

    // 只要服务器推来新消息，就转成 JSON 交给 App.js 去更新屏幕
    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg && typeof msg === "object") onMessage(msg);
      } catch {}
    };

    // 如果网断了或服务器重启了，3 秒后自动再连
    socket.onclose = () => {
      if (!closed) scheduleRetry();
    };
  }

  // 等 3 秒再试一次
  function scheduleRetry() {
    onStatus("reconnecting");
    retryTimer = setTimeout(open, 3000);
  }

  open();

  // ==================== 2. 关闭连接（换服务器地址或退出 App 时调用） ====================

  return function close() {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    if (socket) {
      try {
        socket.close();
      } catch {}
    }
  };
}

/**
 * 08-access-log：把每次手机 HTTP 访问记到日志文件里
 *
 * 为了保护隐私，如果请求里带了校园卡号 cardUid，只保留最后 4 位（前面用 *** 遮住）。
 */

const req = msg.req || {};

let safeBody = "";
if (msg.payload && typeof msg.payload === "object" && !Array.isArray(msg.payload)) {
  const copy = { ...msg.payload };
  if (copy.cardUid) {
    const cleaned = String(copy.cardUid).toUpperCase().replace(/[^0-9A-F]/g, "");
    copy.cardUid = cleaned ? `***${cleaned.slice(-4)}` : "***";
  }
  safeBody = JSON.stringify(copy);
} else if (msg.payload !== undefined && msg.payload !== "") {
  safeBody = String(msg.payload).slice(0, 120);
}

const ip = (req.headers && req.headers["x-forwarded-for"]) || req.ip || "-";
const fields = [
  new Date().toISOString(),
  req.method || "-",
  req.originalUrl || req.url || "-",
  `ip=${ip}`
];
if (safeBody) fields.push(`body=${safeBody}`);

msg.filename = env.get("SEATTAP_LOG") || "seattap-access.log";
msg.payload = fields.join(" | ");

return msg;

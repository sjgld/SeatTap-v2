/**
 * 09-error：服务端出错时的最后一道安全网
 *
 * 任何节点如果意外抛错，都在这里记一笔日志，并给手机返回一个规范的 500 JSON，防止请求一直卡住。
 */

const err = msg.error || {};
const message = err.message || String(err) || "未知错误";

node.error(`流程异常：${message}`, msg);

if (!msg.res || msg.res.headersSent) return null;

msg.statusCode = 500;
msg.headers = { "content-type": "application/json; charset=utf-8" };
msg.payload = {
  ok: false,
  data: null,
  error: { code: "INTERNAL_ERROR", message },
  ts: Date.now()
};

return msg;

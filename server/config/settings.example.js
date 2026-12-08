/**
 * Node-RED 4.1.15 settings.js 必需片段
 *
 * 请合并到 C:\Users\<你的用户名>\.node-red\settings.js 的 module.exports 中，
 * 然后重启 npx node-red@4.1.15。
 */
module.exports = {
  // 1. 允许局域网内的手机与 ESP32 访问 1880 端口
  uiHost: "0.0.0.0",

  // 2. 放开 HTTP CORS，允许 Expo Web (:8081) 与真机调试携带 X-Card-UID 请求头
  httpNodeCors: {
    origin: "*",
    methods: "GET,POST,OPTIONS",
    allowedHeaders: "Content-Type,X-Card-UID"
  }

  // 3. 可选：如果需要重启 Node-RED 后保留座位与绑卡状态，取消下面注释
  // contextStorage: {
  //   default: { module: "localfilesystem" }
  // }
};

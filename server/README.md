# SeatTap v2 服务端（标准 Node-RED 4.1.15 + Mosquitto）

严格遵循 [三端整体契约](../docs/contract.md) 与 CTCP / CPD 课程要求。

## 快速启动

1. 启动 Mosquitto（1883 端口）：
   ```powershell
   net start mosquitto
   ```
2. 合并 `config/settings.example.js` 中的 `uiHost: "0.0.0.0"` 与 `httpNodeCors` 到 `C:\Users\<你>\.node-red\settings.js`。
3. 按课程要求启动 Node-RED 4.1.15：
   ```powershell
   npx node-red@4.1.15
   ```
4. 浏览器打开 `http://localhost:1880` → 右上角 `☰` → **Import** → 选择本目录 `flows.json` → **Deploy**。

## 构建与验证

```powershell
npm run build   # 从 src/functions/*.js 重新生成 flows.json 并校验连线
npm test        # 纯逻辑单元测试（无需启动 Node-RED / Mosquitto）
npm run smoke   # 在线接口冒烟测试（需已启动并 Deploy flows.json）
```

## 常用环境变量（答辩速演）

- `SEATTAP_VERIFY_GRACE_SEC=15`：把默认 600 秒核验倒计时缩短到 15 秒
- `SEATTAP_RELEASE_CONFIRM_SEC=8`：调整二次刷卡确认离座窗口（默认 8 秒）
- `SEATTAP_DEBUG=false`：关闭 `/sim/*` 独立调试路由

# SeatTap v2 App (React Native / Expo SDK 57)

基于课程模板 `W4S2_cpd-starter`，零新增原生依赖，同一套代码支持 Android 课程 APK 和手机/电脑浏览器。

## 启动

```powershell
cd app
npm install
npx expo start                    # Android 课程 APK 扫码
npx expo start --web --port 8088  # 浏览器 / iPhone / 鸿蒙直接打开
```

## 说明

- 全部页面直连 Node-RED（HTTP `:1880` + WebSocket `/ws/seats`），断线时自动每 5 秒轮询兜底。
- 网页端默认请求当前主机 `:1880`；可在 `Profile -> Debug Console` 修改服务器地址、测试 `/health`、模拟刷卡或一键清场。
- 预置小组 6 张实体 NFC 卡（`Jason` ×2、`Cooper`、`Wu Hanyu`、`Zhou Leyan`、`Xu Haoyang`），也可以手动绑定新卡。

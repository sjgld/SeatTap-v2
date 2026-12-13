@echo off
chcp 65001 >nul
echo 正在关闭 SeatTap 的 3 个服务窗口（MQTT 桥接 / Node-RED :1880 / Expo :8088）...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'mosquitto-lan\.conf|SeatTap-v2\\server\\flows\.json|expo start --web --port 8088|SeatTap (MQTT Bridge|Node-RED|Expo Web)' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo 已全部关闭。
timeout /t 2 >nul

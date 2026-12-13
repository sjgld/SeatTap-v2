# SeatTap v2 一键启动脚本（自动识别当前局域网 IP + 打开 3 个独立服务窗口）

$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

# 1. 自动获取当前 Wi-Fi / 局域网 IPv4 地址（排除虚拟网卡和代理网卡）
$LanIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object {
    $_.InterfaceAlias -notmatch 'Loopback|vEthernet|Meta|WSL|Bluetooth' -and
    $_.IPAddress -notlike '169.254.*' -and
    $_.IPAddress -notlike '127.*'
  } |
  Sort-Object { if ($_.InterfaceAlias -match 'WLAN|Wi-Fi') { 0 } else { 1 } } |
  Select-Object -First 1 -ExpandProperty IPAddress)

if (-not $LanIp) { $LanIp = "192.168.228.18" }

Write-Host ""
Write-Host "================ SeatTap v2 一键启动 ================" -ForegroundColor Cyan
Write-Host "检测到本机局域网 IP : $LanIp" -ForegroundColor Green

# 2. 检查本机 127.0.0.1:1883 (Mosquitto 基础服务) 是否已开启
$LocalMqtt = netstat -ano | Select-String "127\.0\.0\.1:1883\s+.*LISTENING"
if (-not $LocalMqtt) {
  Write-Host "[提示] 本机 Mosquitto (127.0.0.1:1883) 未运行，尝试启动系统服务..." -ForegroundColor Yellow
  Start-Service mosquitto -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 1
}

# 3. 动态生成当前 IP 的 Mosquitto 局域网桥接配置（MQTTv5 单向零回环）
$BridgeDir = Join-Path $Root "server\.nodered"
New-Item -ItemType Directory -Force $BridgeDir | Out-Null
$BridgeConf = Join-Path $BridgeDir "mosquitto-lan.conf"
@"
listener 1883 $LanIp
allow_anonymous true
connection bridge-local
address 127.0.0.1:1883
bridge_protocol_version mqttv50
topic seattap/desk/+/event out 1
topic seattap/desk/+/state in 1
topic seattap/zone/+/summary in 1
try_private false
cleansession true
"@ | Set-Content -Path $BridgeConf -Encoding ASCII

# 4. 打开窗口 1：Mosquitto 局域网桥接（给 ESP32 连）
$MosqExe = "C:\Program Files\mosquitto\mosquitto.exe"
$Cmd1 = "`$Host.UI.RawUI.WindowTitle='[1/3] SeatTap MQTT Bridge ($LanIp`:1883)'; & '$MosqExe' -c '$BridgeConf' -v"
Start-Process powershell -ArgumentList @("-NoExit", "-Command", $Cmd1)
Write-Host "[1/3] 已启动 Mosquitto 局域网桥接 ($LanIp`:1883)" -ForegroundColor Green
Start-Sleep -Seconds 1

# 5. 打开窗口 2：Node-RED 服务端（1880 端口）
$FlowsPath = Join-Path $Root "server\flows.json"
$Cmd2 = "`$Host.UI.RawUI.WindowTitle='[2/3] SeatTap Node-RED (:1880)'; node-red --userDir '$BridgeDir' '$FlowsPath'"
Start-Process powershell -ArgumentList @("-NoExit", "-Command", $Cmd2)
Write-Host "[2/3] 已启动 Node-RED 服务端 (:1880)" -ForegroundColor Green
Start-Sleep -Seconds 2

# 6. 打开窗口 3：Expo Web 前端（8088 端口）
$AppDir = Join-Path $Root "app"
$Cmd3 = "`$Host.UI.RawUI.WindowTitle='[3/3] SeatTap Expo Web (:8088)'; Set-Location '$AppDir'; `$env:CI='0'; `$env:BROWSER='none'; npx expo start --web --port 8088"
Start-Process powershell -ArgumentList @("-NoExit", "-Command", $Cmd3)
Write-Host "[3/3] 已启动 Expo Web 前端 (:8088)" -ForegroundColor Green

Write-Host ""
Write-Host "----------------------------------------------------" -ForegroundColor DarkGray
Write-Host "手机浏览器访问 App  : http://$LanIp`:8088" -ForegroundColor Yellow
Write-Host "Node-RED 流程后台   : http://localhost:1880" -ForegroundColor Yellow
Write-Host "服务端健康检查      : http://localhost:1880/health" -ForegroundColor Yellow
Write-Host "ESP32 MQTT 目标地址 : mqtt://$LanIp`:1883" -ForegroundColor Yellow
Write-Host "----------------------------------------------------" -ForegroundColor DarkGray
Write-Host "提示：3 个服务窗口请保持打开；如需一键全部关闭，双击 stop-seattap.bat。"
Write-Host ""
pause

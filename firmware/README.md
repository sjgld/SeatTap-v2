# SeatTap v2 ESP32 桌牌固件

硬件配置：ESP32-WROOM-32 + 2.4" ILI9341V SPI 彩屏（VSPI）+ RC522 NFC 读卡器（HSPI）+ 21 颗 WS2812B 灯带（GPIO 26）。

## 编译与烧录

```powershell
cd firmware
Copy-Item include\secrets.example.h include\secrets.h
# 编辑 include\secrets.h，填入 2.4GHz Wi-Fi 名称、密码以及电脑局域网 MQTT 地址
pio run
pio run -t upload
```

## 主要逻辑

- `seattap/desk/<SEAT_ID>/event` 上报刷卡（`tap`）、上电（`boot`）和 30 秒心跳（`heartbeat`）。
- `seattap/desk/<SEAT_ID>/state` 接收状态、计时参数和深浅主题（空位固定暖瓷白，入座随当前座主绑定偏好切换）。
- 读卡采用 `WUPA -> ReadCardSerial -> HaltA` 闭环检测在场，移开 ≥ 600ms 且超过 1.2 秒冷却才会触发下一次刷卡，每 5 秒自检一次 RC522 天线状态。

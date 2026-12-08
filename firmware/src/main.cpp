/**
 * SeatTap v2 桌面硬件固件（ESP32 + 2.4" 彩屏 + RC522 刷卡 + 21 颗灯带）
 *
 * 与 App 端 1:1 统一的瑞士极简视觉 + 双主题实时联动：
 * - 默认 Swiss Dark 深色模式；手机端切换 Dark / Light 时，通过 Node-RED MQTT 实时同步桌牌深浅主题
 * - 极简放大排版：左侧 6px 状态竖条 + 88px/72px/68px 抗锯齿大字 + 6px 25 FPS 丝滑进度条
 * - 零闪烁体验：1.4ms 逐位数字局部刷新 + 1kHz Gamma 2.2 柔和背光自动调光 + 500ms 防连触刷卡
 *
 * 硬件接线（锁定不变）：
 * - 2.4" ILI9341V SPI 彩屏 (VSPI): SCK=18, MOSI=23, CS=5, DC=2, RST=4, BL=25(PWM), VCC=5V
 * - RC522 NFC 读卡器 (HSPI):       SCK=14, MOSI=13, MISO=12, SS=15, RST=27, VCC=3.3V(严禁5V)
 * - WS2812B 灯带:                  DIN=26, VCC=5V(VIN), GND共地
 */

#include <Arduino.h>
#include <SPI.h>
#include <WiFi.h>
#include <mqtt_client.h>
#include <ArduinoJson.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include <Adafruit_NeoPixel.h>
#include <MFRC522v2.h>
#include <MFRC522DriverSPI.h>
#include <MFRC522DriverPinSimple.h>

#include "fonts_aa.h"

#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.example.h"
#endif

// ==================== 1. 硬件参数与引脚定义 ====================

#ifndef SEATTAP_LED_COUNT
#define SEATTAP_LED_COUNT 21
#endif

#ifndef SEATTAP_LED_BRIGHTNESS
#define SEATTAP_LED_BRIGHTNESS 22
#endif

#ifndef SEATTAP_TFT_SPI_HZ
#define SEATTAP_TFT_SPI_HZ 12000000
#endif

#ifndef SEAT_ID
#define SEAT_ID "A-01"
#endif

static constexpr int PIN_TFT_SCK = 18;
static constexpr int PIN_TFT_MOSI = 23;
static constexpr int PIN_TFT_CS = 5;
static constexpr int PIN_TFT_DC = 2;
static constexpr int PIN_TFT_RST = 4;
static constexpr int PIN_TFT_BL = 25;

static constexpr int PIN_RFID_SCK = 14;
static constexpr int PIN_RFID_MOSI = 13;
static constexpr int PIN_RFID_MISO = 12;
static constexpr int PIN_RFID_SS = 15;
static constexpr int PIN_RFID_RST = 27;

static constexpr int PIN_LED_DIN = 26;

// 背光三档亮度（空位 30 秒自动变暗省电，有人或操作时高亮，查岗/拒刷时满亮）
static constexpr int BL_PWM_CHANNEL = 0;
static constexpr int BL_PWM_FREQ = 1000;
static constexpr int BL_PWM_RES = 8;
static constexpr uint8_t BL_LEVEL_IDLE = 34;
static constexpr uint8_t BL_LEVEL_ACTIVE = 88;
static constexpr uint8_t BL_LEVEL_ALERT = 100;

// 时间间隔设置
static constexpr uint32_t HEARTBEAT_INTERVAL_MS = 30000;
static constexpr uint32_t CARD_REMOVAL_MS = 600;   // 卡片必须真正移开 600ms 才允许下一次触发
static constexpr uint32_t TAP_COOLDOWN_MS = 1200;  // 硬件级最小刷卡冷却（1.2 秒内绝不重复发包）
static constexpr uint32_t FLASH_DURATION_MS = 1500;
static constexpr uint32_t IDLE_DIM_DELAY_MS = 30000;
static constexpr uint32_t BAR_FRAME_MS = 40; // 25 FPS 丝滑进度条

static String topicEvent = String("seattap/desk/") + SEAT_ID + "/event";
static String topicState = String("seattap/desk/") + SEAT_ID + "/state";

// 外设驱动对象
static SPIClass hspi(HSPI);
static MFRC522DriverPinSimple rfidSsPin(PIN_RFID_SS);
static MFRC522DriverSPI rfidDriver(rfidSsPin, hspi, SPISettings(1000000u, MSBFIRST, SPI_MODE0));
static MFRC522 rfid(rfidDriver);

static Adafruit_ILI9341 tft(PIN_TFT_CS, PIN_TFT_DC, PIN_TFT_RST);
static Adafruit_NeoPixel strip(SEATTAP_LED_COUNT, PIN_LED_DIN, NEO_GRB + NEO_KHZ800);
static esp_mqtt_client_handle_t mqttClient = nullptr;

// MQTT 回调（Core 0）与主循环（Core 1）之间零堆分配安全通信缓冲
static portMUX_TYPE stateMux = portMUX_INITIALIZER_UNLOCKED;
static volatile bool mqttConnected = false;
static volatile bool mqttConnectedEvent = false;
static volatile bool mqttDisconnectedEvent = false;
static volatile bool hasNewPayload = false;
static char incomingBuf[512];
static volatile size_t incomingLen = 0;
static String mqttClientId;

// ==================== 2. 当前屏幕要画的数据状态 ====================

struct DeskViewState {
  String state = "OFFLINE";
  String colorHex = "#64748B";
  String owner = "";
  String awayReason = "";
  bool isDark = false;         // 默认 Warm Porcelain Light（空位固定亮色；入座随用户偏好切换）
  bool confirmRelease = false; // true=正在 8 秒“再刷一次离开”确认中
  int32_t remainingSec = 0;
  int32_t totalSec = 0;
  int32_t elapsedSec = 0;
  int32_t version = -1;
  uint32_t lastTickMs = 0;
  bool fullDirty = true;  // 需要整屏重画
  bool timerDirty = false; // 只需要局部刷新变化的那几位数字
};

static DeskViewState view;
static uint32_t flashUntilMs = 0;
static bool wasFlashing = false;
static bool rejectOverlayDrawn = false;
static uint32_t lastHeartbeatMs = 0;
static uint32_t lastLedAnimMs = 0;
static uint32_t lastBacklightMs = 0;
static uint32_t lastBarFrameMs = 0;
static uint32_t lastActivityMs = 0;
static uint8_t currentBlLevel = 0;

// 离屏小画布（44 KB 静态内存，把一行抗锯齿文字在内存里拼好再一口气推给屏幕，完全不闪）
static constexpr size_t LINEBUF_PIXELS = 22000;
static uint16_t lineBuf[LINEBUF_PIXELS];

// 记住上次画的数字和进度条宽度，没变就不重画
static String lastTimerText = "";
static int16_t lastBarFillW = -1;

// 防连触：同一张卡贴在上面只算刷 1 次，拿开超过 600ms 且超过 1.2 秒冷却才算下一次
static bool cardLatched = false;
static uint32_t lastCardSeenMs = 0;
static uint32_t lastTapPublishMs = 0;
static uint32_t lastRfidPollMs = 0;
static uint32_t lastRfidCheckMs = 0;

// ==================== 3. 双主题配色表（与 App theme.js 1:1 同步） ====================

struct DeskPalette {
  uint16_t bg;
  uint16_t border;
  uint16_t text;
  uint16_t textSecondary;
  uint16_t textMuted;
  uint16_t available;
  uint16_t accent;
  uint16_t badgeBg;
};

static uint32_t parseHexRgb(const String &hex) {
  if (hex.length() != 7 || hex.charAt(0) != '#') return 0x64748B;
  return strtoul(hex.c_str() + 1, nullptr, 16);
}

static uint16_t rgb24To565(uint32_t rgb) {
  uint8_t r = (rgb >> 16) & 0xFF;
  uint8_t g = (rgb >> 8) & 0xFF;
  uint8_t b = rgb & 0xFF;
  return tft.color565(r, g, b);
}

// 根据当前深浅主题 + 座位状态，拿到一套完整颜色
static DeskPalette currentPalette() {
  DeskPalette p;
  if (view.isDark) {
    // Swiss Dark 深色主题
    p.bg = rgb24To565(0x0B0C0F);
    p.border = rgb24To565(0x222632);
    p.text = rgb24To565(0xF4F5F7);
    p.textSecondary = rgb24To565(0x959CA9);
    p.textMuted = rgb24To565(0x5E6574);
    p.available = rgb24To565(0x22C55E);

    if (view.confirmRelease || view.state == "AWAY") {
      p.accent = rgb24To565(0xF59E0B);
      p.badgeBg = rgb24To565(0x2A2010);
    } else if (view.state == "AVAILABLE" && mqttConnected) {
      p.accent = rgb24To565(0x22C55E);
      p.badgeBg = rgb24To565(0x0F2419);
    } else if (view.state == "OCCUPIED") {
      p.accent = rgb24To565(0x3B82F6);
      p.badgeBg = rgb24To565(0x121C2E);
    } else if (view.state == "VERIFY") {
      p.accent = rgb24To565(0xEF4444);
      p.badgeBg = rgb24To565(0x2B1417);
    } else {
      p.accent = rgb24To565(0x5E6574);
      p.badgeBg = rgb24To565(0x1A1E27);
    }
  } else {
    // Warm Porcelain Light 暖瓷白主题
    p.bg = rgb24To565(0xF4F2EC);
    p.border = rgb24To565(0xDFD9CC);
    p.text = rgb24To565(0x15171C);
    p.textSecondary = rgb24To565(0x5A606D);
    p.textMuted = rgb24To565(0x8B909B);
    p.available = rgb24To565(0x16A34A);

    if (view.confirmRelease || view.state == "AWAY") {
      p.accent = rgb24To565(0xD97706);
      p.badgeBg = rgb24To565(0xEFE2CE);
    } else if (view.state == "AVAILABLE" && mqttConnected) {
      p.accent = rgb24To565(0x16A34A);
      p.badgeBg = rgb24To565(0xDCEEE0);
    } else if (view.state == "OCCUPIED") {
      p.accent = rgb24To565(0x2563EB);
      p.badgeBg = rgb24To565(0xDEE6F6);
    } else if (view.state == "VERIFY") {
      p.accent = rgb24To565(0xDC2626);
      p.badgeBg = rgb24To565(0xF3DCDC);
    } else {
      p.accent = rgb24To565(0x8B909B);
      p.badgeBg = rgb24To565(0xE6E2D8);
    }
  }
  return p;
}

// ==================== 4. 抗锯齿文字与背光工具 ====================

// 把字体的 16 级边缘透明度混合到背景色上，让字边缘圆润没有锯齿
static inline uint16_t blend565(uint16_t fg, uint16_t bg, uint8_t alpha4) {
  if (alpha4 == 0) return bg;
  if (alpha4 >= 15) return fg;
  uint32_t fgR = (fg >> 11) & 0x1F;
  uint32_t fgG = (fg >> 5) & 0x3F;
  uint32_t fgB = fg & 0x1F;
  uint32_t bgR = (bg >> 11) & 0x1F;
  uint32_t bgG = (bg >> 5) & 0x3F;
  uint32_t bgB = bg & 0x1F;
  uint32_t inv = 15 - alpha4;
  uint32_t r = (fgR * alpha4 + bgR * inv + 7) / 15;
  uint32_t g = (fgG * alpha4 + bgG * inv + 7) / 15;
  uint32_t b = (fgB * alpha4 + bgB * inv + 7) / 15;
  return static_cast<uint16_t>((r << 11) | (g << 5) | b);
}

// 把 0~100 的视觉亮度转成背光 PWM 占空比（Gamma 2.2 曲线，渐变更自然）
static uint8_t perceptualToPwmDuty(uint8_t level0to100) {
  if (level0to100 == 0) return 0;
  if (level0to100 >= 100) return 255;
  float norm = level0to100 / 100.0f;
  float corrected = powf(norm, 2.2f);
  int duty = static_cast<int>(roundf(corrected * 255.0f));
  if (duty < 8) duty = 8;
  if (duty > 255) duty = 255;
  return static_cast<uint8_t>(duty);
}

static bool lookupGlyph(const AaFont &font, char c, AaGlyph &out) {
  uint8_t uc = static_cast<uint8_t>(c);
  if (uc < font.first || uc > font.last) return false;
  memcpy_P(&out, &font.glyphs[uc - font.first], sizeof(AaGlyph));
  return true;
}

static int16_t measureAaTextWidth(const String &text, const AaFont &font, int8_t tracking = 0) {
  int16_t w = 0;
  size_t drawn = 0;
  for (size_t i = 0; i < text.length(); i++) {
    AaGlyph g;
    if (lookupGlyph(font, text.charAt(i), g)) {
      if (drawn > 0) w += tracking;
      w += g.xAdvance;
      drawn++;
    }
  }
  return w;
}

static void blitGlyphToLineBuf(const AaFont &font, const AaGlyph &g,
                               int16_t dstX, int16_t dstY, int16_t bufW, int16_t bufH,
                               uint16_t fg, uint16_t bg) {
  if (g.width == 0 || g.height == 0) return;
  const uint8_t *src = font.bitmap + g.offset;
  int32_t pixelIdx = 0;
  for (uint8_t row = 0; row < g.height; row++) {
    int16_t py = dstY + g.yOffset + row;
    bool rowValid = (py >= 0 && py < bufH);
    for (uint8_t col = 0; col < g.width; col++) {
      uint8_t packed = pgm_read_byte(src + (pixelIdx >> 1));
      uint8_t alpha4 = (pixelIdx & 1) ? (packed & 0x0F) : ((packed >> 4) & 0x0F);
      pixelIdx++;
      if (rowValid && alpha4 > 0) {
        int16_t px = dstX + g.xOffset + col;
        if (px >= 0 && px < bufW) {
          lineBuf[py * bufW + px] = blend565(fg, bg, alpha4);
        }
      }
    }
  }
}

enum AaAlign { ALIGN_LEFT, ALIGN_RIGHT, ALIGN_CENTER };

// 统一的抗锯齿文字绘制引擎：在离屏小画布里拼完一行字再一口气推屏，彻底消除闪烁
static void drawAaText(const String &text, const AaFont &font, uint16_t fg, uint16_t bg,
                       int16_t rx, int16_t ry, int16_t boxW, int16_t rh,
                       AaAlign align, int8_t tracking = 0) {
  int16_t textW = measureAaTextWidth(text, font, tracking);
  int16_t bufW = (align == ALIGN_CENTER) ? boxW : ((textW + 2 > boxW) ? boxW : (textW + 2));
  int16_t bufH = rh;
  if (bufW <= 0 || bufH <= 0) return;
  if (static_cast<size_t>(bufW) * bufH > LINEBUF_PIXELS) {
    bufW = static_cast<int16_t>(LINEBUF_PIXELS / bufH);
  }

  uint32_t total = static_cast<uint32_t>(bufW) * bufH;
  for (uint32_t i = 0; i < total; i++) lineBuf[i] = bg;

  int16_t penX = 0;
  if (align == ALIGN_CENTER) {
    penX = (bufW - textW) / 2;
  } else if (align == ALIGN_RIGHT) {
    penX = bufW - (textW + 2);
    if (penX < 0) penX = 0;
  }

  int16_t penY = (bufH - font.capHeight) / 2 - font.capTop;
  for (size_t i = 0; i < text.length(); i++) {
    AaGlyph g;
    if (lookupGlyph(font, text.charAt(i), g)) {
      blitGlyphToLineBuf(font, g, penX, penY, bufW, bufH, fg, bg);
      penX += g.xAdvance + tracking;
    }
  }

  int16_t drawX = rx;
  if (align == ALIGN_CENTER) drawX = rx + (boxW - bufW) / 2;
  else if (align == ALIGN_RIGHT) drawX = rx - bufW;
  tft.drawRGBBitmap(drawX, ry, lineBuf, bufW, bufH);
}

static void drawAaLeft(const String &text, const AaFont &font, uint16_t fg, uint16_t bg,
                       int16_t rx, int16_t ry, int16_t maxW, int16_t rh, int8_t tracking = 0) {
  drawAaText(text, font, fg, bg, rx, ry, maxW, rh, ALIGN_LEFT, tracking);
}

static void drawAaRight(const String &text, const AaFont &font, uint16_t fg, uint16_t bg,
                        int16_t rightX, int16_t ry, int16_t maxW, int16_t rh, int8_t tracking = 0) {
  drawAaText(text, font, fg, bg, rightX, ry, maxW, rh, ALIGN_RIGHT, tracking);
}

static void drawAaCentered(const String &text, const AaFont &font, uint16_t fg, uint16_t bg,
                           int16_t rx, int16_t ry, int16_t rw, int16_t rh, int8_t tracking = 0) {
  drawAaText(text, font, fg, bg, rx, ry, rw, rh, ALIGN_CENTER, tracking);
}

// ==================== 5. 计时格式化、局部数字刷新与 25 FPS 进度条 ====================

static bool hasCountdownBar() {
  return view.confirmRelease || view.state == "AWAY" || view.state == "VERIFY";
}

static bool isNumericTimerState() {
  return view.confirmRelease || view.state == "OCCUPIED" ||
         view.state == "AWAY" || view.state == "VERIFY";
}

static String formatMmss(int32_t totalSec) {
  if (totalSec < 0) totalSec = 0;
  int32_t m = totalSec / 60;
  int32_t s = totalSec % 60;
  char buf[16];
  snprintf(buf, sizeof(buf), "%02ld:%02ld", static_cast<long>(m), static_cast<long>(s));
  return String(buf);
}

static String formatHhmmss(int32_t totalSec) {
  if (totalSec < 0) totalSec = 0;
  int32_t h = totalSec / 3600;
  int32_t m = (totalSec % 3600) / 60;
  int32_t s = totalSec % 60;
  char buf[16];
  snprintf(buf, sizeof(buf), "%02ld:%02ld:%02ld",
           static_cast<long>(h), static_cast<long>(m), static_cast<long>(s));
  return String(buf);
}

static String currentTimerDisplay() {
  if (view.confirmRelease || view.state == "AWAY" || view.state == "VERIFY") {
    return formatMmss(view.remainingSec);
  }
  if (view.state == "OCCUPIED") {
    return formatHhmmss(view.elapsedSec);
  }
  return "";
}

// 逐位局部刷新数字：哪一位秒数变了就只重画那一个数字，肉眼完全看不出闪烁
static void drawTimerDigitsDiff(const String &timerStr, const AaFont &font,
                                uint16_t fg, uint16_t bg,
                                int16_t boxY, int16_t boxH, bool forceAll) {
  const int8_t tracking = 2;
  const int16_t startX = 22;
  const int16_t penY = (boxH - font.capHeight) / 2 - font.capTop;

  bool lenChanged = (timerStr.length() != lastTimerText.length());
  if (forceAll || lenChanged) {
    if (lenChanged && !forceAll) {
      tft.fillRect(startX, boxY, 280, boxH, bg);
    }
    drawAaLeft(timerStr, font, fg, bg, startX, boxY, 280, boxH, tracking);
    lastTimerText = timerStr;
    return;
  }

  int16_t cursorX = startX;
  for (size_t i = 0; i < timerStr.length(); i++) {
    char ch = timerStr.charAt(i);
    AaGlyph g;
    if (!lookupGlyph(font, ch, g)) continue;
    int16_t slotW = g.xAdvance;
    if (ch != lastTimerText.charAt(i) && slotW > 0 &&
        static_cast<size_t>(slotW) * boxH <= LINEBUF_PIXELS) {
      uint32_t total = static_cast<uint32_t>(slotW) * boxH;
      for (uint32_t p = 0; p < total; p++) lineBuf[p] = bg;
      blitGlyphToLineBuf(font, g, 0, penY, slotW, boxH, fg, bg);
      tft.drawRGBBitmap(cursorX, boxY, lineBuf, slotW, boxH);
    }
    cursorX += slotW + tracking;
  }
  lastTimerText = timerStr;
}

static void drawTimerRegion(bool forceAll) {
  if (!isNumericTimerState()) return;
  const DeskPalette pal = currentPalette();
  const String timerStr = currentTimerDisplay();

  if (hasCountdownBar()) {
    // 暂离 / 8秒确认 / 查岗：用 88px 超大数字；暂离用主字色，确认与查岗用警示色
    uint16_t timerCol = (view.state == "AWAY" && !view.confirmRelease) ? pal.text : pal.accent;
    drawTimerDigitsDiff(timerStr, FontTimer88, timerCol, pal.bg, 108, 74, forceAll);
  } else {
    // 正常在座：用 72px 等大 HH:MM:SS
    drawTimerDigitsDiff(timerStr, FontTimer72, pal.text, pal.bg, 134, 64, forceAll);
  }
}

// 底部 6px 丝滑进度条（每 40ms 推进一小格，像手机屏幕一样顺滑）
static void drawProgressBarSmooth(uint32_t now, bool forceTrack) {
  if (!hasCountdownBar()) {
    lastBarFillW = -1;
    return;
  }

  const DeskPalette pal = currentPalette();
  const int16_t barX = 22;
  const int16_t barY = 202;
  const int16_t barW = 280;
  const int16_t barH = 6;

  int32_t denom = view.totalSec > 0 ? view.totalSec : (view.confirmRelease ? 8 : 1);
  uint32_t elapsedInSec = now - view.lastTickMs;
  if (elapsedInSec > 1000) elapsedInSec = 1000;
  int64_t remMs = static_cast<int64_t>(view.remainingSec) * 1000 - elapsedInSec;
  if (remMs < 0) remMs = 0;
  int64_t totalMs = static_cast<int64_t>(denom) * 1000;
  if (remMs > totalMs) remMs = totalMs;

  int16_t fillW = static_cast<int16_t>((static_cast<int64_t>(barW) * remMs) / totalMs);
  if (fillW < 0) fillW = 0;
  if (fillW > barW) fillW = barW;

  if (forceTrack || lastBarFillW < 0) {
    tft.fillRoundRect(barX, barY, barW, barH, 3, pal.border);
    if (fillW >= 6) {
      tft.fillRoundRect(barX, barY, fillW, barH, 3, pal.accent);
    } else if (fillW > 0) {
      tft.fillRect(barX, barY, fillW, barH, pal.accent);
    }
    lastBarFillW = fillW;
    return;
  }

  if (fillW == lastBarFillW) return;

  if (fillW < lastBarFillW) {
    int16_t eraseX = barX + fillW;
    int16_t eraseW = lastBarFillW - fillW;
    if (eraseX + eraseW > barX + barW) eraseW = barX + barW - eraseX;
    if (eraseW > 0) tft.fillRect(eraseX, barY, eraseW, barH, pal.border);
  } else {
    tft.fillRect(barX + lastBarFillW, barY, fillW - lastBarFillW, barH, pal.accent);
  }
  lastBarFillW = fillW;
}

// ==================== 6. 整屏瑞士风页面与拒刷红卡 ====================

// 陌生卡或抢座被拒时，弹出 1.5 秒高警觉居中红卡
static void renderRejectOverlay() {
  uint16_t colRed = rgb24To565(0xDC2626);
  uint16_t colWhite = rgb24To565(0xFFFFFF);
  uint16_t colBorder = rgb24To565(view.isDark ? 0xFCA5A5 : 0x991B1B);

  tft.fillRoundRect(22, 64, 280, 140, 14, colRed);
  tft.drawRoundRect(22, 64, 280, 140, 14, colBorder);

  drawAaCentered("CARD REJECTED", FontSub24, colWhite, colRed, 30, 92, 264, 34, 1);
  String sub = (view.state == "OCCUPIED" && view.owner.length() > 0)
                   ? ("IN USE BY " + view.owner)
                   : "ACCESS DENIED";
  sub.toUpperCase();
  if (sub.length() > 24) sub = "SEAT OCCUPIED";
  drawAaCentered(sub, FontBadge15, colWhite, colRed, 30, 142, 264, 26, 1);
  rejectOverlayDrawn = true;
}

// 按状态重画整张 320×240 瑞士风画面（零底栏小字、零多余副标题）
static void renderFullScreen() {
  const DeskPalette pal = currentPalette();

  // 1. 满屏底色 + 左侧 6px 满高状态竖条
  tft.fillScreen(pal.bg);
  tft.fillRect(0, 0, 6, 240, pal.accent);

  // 2. 顶部栏：左边联网小圆点 + 座位号 A-01，右边淡底状态徽章
  uint16_t dotCol = (mqttConnected && view.state != "OFFLINE") ? pal.available : pal.textMuted;
  tft.fillCircle(26, 30, 3, dotCol);
  drawAaLeft(String(SEAT_ID), FontHeader20, pal.textSecondary, pal.bg, 38, 16, 120, 28, 1);

  String badge = "OFFLINE";
  if (!mqttConnected || view.state == "OFFLINE") badge = "OFFLINE";
  else if (view.confirmRelease) badge = "CONFIRM";
  else if (view.state == "AVAILABLE") badge = "OPEN";
  else if (view.state == "OCCUPIED") badge = "IN USE";
  else if (view.state == "AWAY") badge = "AWAY";
  else if (view.state == "VERIFY") badge = "VERIFY";

  int16_t tw = measureAaTextWidth(badge, FontBadge15, 1);
  int16_t pillW = tw + 22;
  if (pillW < 66) pillW = 66;
  if (pillW > 108) pillW = 108;
  int16_t pillH = 26;
  int16_t pillX = 302 - pillW;
  int16_t pillY = 17;
  tft.fillRoundRect(pillX, pillY, pillW, pillH, 6, pal.badgeBg);
  drawAaCentered(badge, FontBadge15, pal.accent, pal.badgeBg, pillX, pillY, pillW, pillH, 1);

  // 3. 中央核心内容区
  lastTimerText = "";
  lastBarFillW = -1;

  if (!mqttConnected || view.state == "OFFLINE") {
    const AaFont &offFont = (measureAaTextWidth("OFFLINE", FontDisplay68, 1) > 280) ? FontHero40 : FontDisplay68;
    drawAaLeft("OFFLINE", offFont, pal.textSecondary, pal.bg, 22, 96, 280, 72, 1);
  } else if (view.state == "AVAILABLE") {
    // 空位：超大绿色 OPEN，远距离一眼看清
    drawAaLeft("OPEN", FontDisplay68, pal.accent, pal.bg, 22, 92, 280, 76, 2);
  } else if (view.confirmRelease) {
    // 首次刷卡 8 秒离座确认
    drawAaLeft("Tap again", FontSub24, pal.accent, pal.bg, 22, 62, 170, 30, 0);
    if (view.owner.length() > 0) {
      drawAaRight(view.owner, FontBadge15, pal.textMuted, pal.bg, 302, 66, 110, 22, 0);
    }
    drawTimerRegion(true);
    drawProgressBarSmooth(millis(), true);
  } else if (view.state == "OCCUPIED") {
    // 正常在座：40px 姓名 + 72px 正计时
    String hero = view.owner.length() > 0 ? view.owner : "In Use";
    const AaFont &heroFont = (measureAaTextWidth(hero, FontHero40, 0) > 280) ? FontSub24 : FontHero40;
    drawAaLeft(hero, heroFont, pal.text, pal.bg, 22, 68, 280, 46, 0);
    drawTimerRegion(true);
  } else if (view.state == "AWAY") {
    // 暂离中：原因 + 右侧姓名 + 88px 倒计时 + 6px 进度条
    String reason = view.awayReason.length() > 0 ? view.awayReason : "Away";
    drawAaLeft(reason, FontSub24, pal.accent, pal.bg, 22, 62, 175, 30, 0);
    if (view.owner.length() > 0) {
      drawAaRight(view.owner, FontBadge15, pal.textMuted, pal.bg, 302, 66, 105, 22, 0);
    }
    drawTimerRegion(true);
    drawProgressBarSmooth(millis(), true);
  } else if (view.state == "VERIFY") {
    // 查岗核验：红色 Tap card + 右侧姓名 + 88px 红倒计时 + 6px 红进度条
    drawAaLeft("Tap card", FontSub24, pal.accent, pal.bg, 22, 62, 175, 30, 0);
    if (view.owner.length() > 0) {
      drawAaRight(view.owner, FontBadge15, pal.textSecondary, pal.bg, 302, 66, 105, 22, 0);
    }
    drawTimerRegion(true);
    drawProgressBarSmooth(millis(), true);
  }

  view.fullDirty = false;
  view.timerDirty = false;
  rejectOverlayDrawn = false;
}

// ==================== 7. MQTT 收发与刷卡逻辑 ====================

static void publishEvent(const char *type, const String &uid = "") {
  if (!mqttConnected || mqttClient == nullptr) return;
  JsonDocument doc;
  doc["type"] = type;
  if (uid.length() > 0) doc["uid"] = uid;
  String out;
  serializeJson(doc, out);
  esp_mqtt_client_publish(mqttClient, topicEvent.c_str(), out.c_str(), out.length(), 1, 0);
}

// 收到 Node-RED 下发的最新状态（含 theme 深浅主题）后更新画面
static void handleStateMessage(const char *raw) {
  JsonDocument doc;
  if (deserializeJson(doc, raw)) return;

  // 拒刷闪红消息：弹 1.5 秒红卡并全灯带变红，不改原有状态
  const char *flashHex = doc["flash"].is<const char *>() ? doc["flash"].as<const char *>() : nullptr;
  if (flashHex != nullptr && strlen(flashHex) > 0) {
    flashUntilMs = millis() + FLASH_DURATION_MS;
    wasFlashing = true;
    rejectOverlayDrawn = false;
    lastActivityMs = millis();
    return;
  }

  // 丢弃比当前版本号更旧的乱序消息（但离线恢复期间无条件接收，绝不卡死 OFFLINE）
  int32_t incomingVer = doc["version"] | 0;
  if (view.state != "OFFLINE" && incomingVer > 0 && view.version > 0 && incomingVer < view.version) {
    return;
  }

  String newState = String(doc["state"] | "AVAILABLE");
  String newColor = String(doc["color"] | "#22C55E");
  String newOwner = doc["owner"].is<const char *>() ? String(doc["owner"].as<const char *>()) : "";
  String newAwayReason = doc["awayReason"].is<const char *>() ? String(doc["awayReason"].as<const char *>()) : "";
  bool newConfirm = doc["confirmRelease"] | false;
  int32_t newRemaining = doc["remainingSec"] | 0;
  int32_t newTotal = doc["totalSec"] | 0;
  int32_t newElapsed = doc["elapsedSec"] | 0;

  bool newIsDark = view.isDark;
  if (doc["theme"].is<const char *>()) {
    String themeStr = String(doc["theme"].as<const char *>());
    themeStr.toLowerCase();
    newIsDark = (themeStr != "light");
  }

  if (newTotal <= 0 && newRemaining > 0) {
    newTotal = newConfirm ? 8 : newRemaining;
  }

  bool layoutChanged = (newState != view.state) ||
                       (newColor != view.colorHex) ||
                       (newOwner != view.owner) ||
                       (newAwayReason != view.awayReason) ||
                       (newConfirm != view.confirmRelease) ||
                       (newIsDark != view.isDark) ||
                       (newState == "OFFLINE");

  if (layoutChanged || incomingVer != view.version) {
    lastActivityMs = millis();
  }

  view.version = incomingVer;
  view.state = newState;
  view.colorHex = newColor;
  view.owner = newOwner;
  view.awayReason = newAwayReason;
  view.isDark = newIsDark;
  view.confirmRelease = newConfirm;
  view.remainingSec = newRemaining;
  if (layoutChanged || newTotal != view.totalSec) {
    view.totalSec = newTotal;
  }
  view.elapsedSec = newElapsed;
  view.lastTickMs = millis();

  if (layoutChanged) {
    view.fullDirty = true;
  } else {
    view.timerDirty = true;
  }
}

static void mqttEventHandler(void *, esp_event_base_t, int32_t eventId, void *eventData) {
  auto *event = static_cast<esp_mqtt_event_handle_t>(eventData);
  switch (eventId) {
    case MQTT_EVENT_CONNECTED:
      mqttConnected = true;
      mqttConnectedEvent = true;
      esp_mqtt_client_subscribe(mqttClient, topicState.c_str(), 1);
      publishEvent("boot");
      break;
    case MQTT_EVENT_DISCONNECTED:
      // 不在 Core 0 直接改 view，交由 Core 1 主循环安全切换 OFFLINE，彻底避免双核竞争
      mqttConnected = false;
      mqttDisconnectedEvent = true;
      break;
    case MQTT_EVENT_DATA:
      if (event->topic_len > 0 && event->data_len > 0 &&
          event->topic_len == static_cast<int>(topicState.length()) &&
          memcmp(event->topic, topicState.c_str(), event->topic_len) == 0) {
        size_t copyLen = static_cast<size_t>(event->data_len);
        if (copyLen >= sizeof(incomingBuf)) copyLen = sizeof(incomingBuf) - 1;
        portENTER_CRITICAL(&stateMux);
        memcpy(incomingBuf, event->data, copyLen);
        incomingBuf[copyLen] = '\0';
        incomingLen = copyLen;
        hasNewPayload = true;
        portEXIT_CRITICAL(&stateMux);
      }
      break;
    default:
      break;
  }
}

static void startMqtt() {
  esp_mqtt_client_config_t cfg = {};
  cfg.uri = MQTT_URI;
  mqttClientId = String("seattap-desk-") + SEAT_ID;
  cfg.client_id = mqttClientId.c_str();
  if (strlen(MQTT_USERNAME) > 0) {
    cfg.username = MQTT_USERNAME;
    cfg.password = MQTT_PASSWORD;
  }
  mqttClient = esp_mqtt_client_init(&cfg);
  esp_mqtt_client_register_event(mqttClient, MQTT_EVENT_ANY, mqttEventHandler, nullptr);
  esp_mqtt_client_start(mqttClient);
}

// 用 WUPA(0x52) 唤醒并检测场上是否有卡（含已经 HaltA 休眠的卡，彻底修复按住卡假移卡连刷）
static bool isAnyCardPresent() {
  byte atqa[2];
  byte atqaSize = sizeof(atqa);
  MFRC522::StatusCode status = rfid.PICC_WakeupA(atqa, &atqaSize);
  return (status == MFRC522::StatusCode::STATUS_OK ||
          status == MFRC522::StatusCode::STATUS_COLLISION);
}

// 扫描 RC522 刷卡：标准 WUPA→Select→Halt 周期检在场 + 600ms 真移卡解锁 + 1.2 秒硬件冷却 + 5 秒天线自愈
static void pollRfid() {
  uint32_t now = millis();
  if (now - lastRfidPollMs < 50) return; // 20Hz 轮询，手感瞬时响应且不占满总线
  lastRfidPollMs = now;

  // 每 5 秒检查一次 RC522 天线是否还开着，防止供电波动导致读卡器悄悄休眠
  if (!cardLatched && (now - lastRfidCheckMs >= 5000)) {
    lastRfidCheckMs = now;
    uint8_t txCtrl = rfidDriver.PCD_ReadRegister(MFRC522::PCD_Register::TxControlReg);
    if ((txCtrl & 0x03) != 0x03) {
      Serial.printf("[RFID] TxControlReg=0x%02X abnormal, re-initializing RC522\n", txCtrl);
      rfid.PCD_Init();
      rfid.PCD_SetAntennaGain(0x70);
    }
  }

  if (!mqttConnected) return;

  // 严格走 ISO-14443A 状态闭环：WUPA(唤醒) -> ReadCardSerial(选中) -> HaltA(休眠)，按住卡不松手也绝不会误判移卡
  bool cardPresent = isAnyCardPresent() && rfid.PICC_ReadCardSerial();

  if (cardPresent) {
    lastCardSeenMs = now;
    lastActivityMs = now;

    if (!cardLatched && (now - lastTapPublishMs >= TAP_COOLDOWN_MS)) {
      String uid;
      uid.reserve(rfid.uid.size * 2);
      for (byte i = 0; i < rfid.uid.size; i++) {
        char buf[3];
        snprintf(buf, sizeof(buf), "%02X", rfid.uid.uidByte[i]);
        uid += buf;
      }
      cardLatched = true;
      lastTapPublishMs = now;
      Serial.printf("[RFID] Tap UID=%s\n", uid.c_str());
      publishEvent("tap", uid);
    }
    rfid.PICC_HaltA();
    rfid.PCD_StopCrypto1();
  } else if (cardLatched && (now - lastCardSeenMs >= CARD_REMOVAL_MS)) {
    cardLatched = false;
  }
}

// ==================== 8. 灯带与背光自动控制 ====================

static void setStripSolid(uint32_t rgb, uint8_t scale = 255) {
  uint8_t r = ((rgb >> 16) & 0xFF) * scale / 255;
  uint8_t g = ((rgb >> 8) & 0xFF) * scale / 255;
  uint8_t b = (rgb & 0xFF) * scale / 255;
  uint32_t c = strip.Color(r, g, b);
  for (int i = 0; i < SEATTAP_LED_COUNT; i++) {
    strip.setPixelColor(i, c);
  }
  strip.show();
}

static bool isIdleDimmed(uint32_t now) {
  return mqttConnected &&
         view.state == "AVAILABLE" &&
         !view.confirmRelease &&
         now >= flashUntilMs &&
         (now - lastActivityMs >= IDLE_DIM_DELAY_MS);
}

static void updateBacklight() {
  uint32_t now = millis();
  if (now - lastBacklightMs < 25) return;
  lastBacklightMs = now;

  uint8_t target = BL_LEVEL_ACTIVE;
  if (now < flashUntilMs || view.state == "VERIFY") {
    target = BL_LEVEL_ALERT;
  } else if (isIdleDimmed(now)) {
    target = BL_LEVEL_IDLE;
  }

  if (currentBlLevel < target) {
    uint8_t step = (target - currentBlLevel > 5) ? 5 : (target - currentBlLevel);
    currentBlLevel += step;
    ledcWrite(BL_PWM_CHANNEL, perceptualToPwmDuty(currentBlLevel));
  } else if (currentBlLevel > target) {
    uint8_t step = (currentBlLevel - target > 2) ? 2 : (currentBlLevel - target);
    currentBlLevel -= step;
    ledcWrite(BL_PWM_CHANNEL, perceptualToPwmDuty(currentBlLevel));
  }
}

static void updateLeds() {
  uint32_t now = millis();
  if (now < flashUntilMs) {
    setStripSolid(0xEF4444, 255);
    return;
  }
  if (wasFlashing) {
    wasFlashing = false;
    view.fullDirty = true;
  }

  // 8 秒二次刷卡确认期间：琥珀呼吸灯
  if (view.confirmRelease) {
    if (now - lastLedAnimMs >= 35) {
      lastLedAnimMs = now;
      float phase = (now % 900) / 900.0f * 6.28318f;
      uint8_t scale = static_cast<uint8_t>(75 + 180 * (0.5f + 0.5f * sinf(phase)));
      setStripSolid(0xF59E0B, scale);
    }
    return;
  }

  // 查岗期间：红色慢呼吸警示
  if (view.state == "VERIFY") {
    if (now - lastLedAnimMs >= 35) {
      lastLedAnimMs = now;
      float phase = (now % 1400) / 1400.0f * 6.28318f;
      uint8_t scale = static_cast<uint8_t>(60 + 195 * (0.5f + 0.5f * sinf(phase)));
      setStripSolid(0xEF4444, scale);
    }
    return;
  }

  if (now - lastLedAnimMs >= 250) {
    lastLedAnimMs = now;
    uint8_t scale = isIdleDimmed(now) ? 80 : 255;
    setStripSolid(parseHexRgb(view.colorHex), scale);
  }
}

// ==================== 9. 屏幕原厂初始化与主循环 ====================

static void sendRawCmd(uint8_t cmd, const uint8_t *data = nullptr, size_t len = 0) {
  SPI.beginTransaction(SPISettings(SEATTAP_TFT_SPI_HZ, MSBFIRST, SPI_MODE0));
  digitalWrite(PIN_TFT_CS, LOW);
  digitalWrite(PIN_TFT_DC, LOW);
  SPI.transfer(cmd);
  if (data && len > 0) {
    digitalWrite(PIN_TFT_DC, HIGH);
    for (size_t i = 0; i < len; i++) SPI.transfer(data[i]);
  }
  digitalWrite(PIN_TFT_CS, HIGH);
  SPI.endTransaction();
}

static void initVendorIli9341v() {
  pinMode(PIN_TFT_RST, OUTPUT);
  digitalWrite(PIN_TFT_RST, LOW);
  delay(50);
  digitalWrite(PIN_TFT_RST, HIGH);
  delay(150);

  const uint8_t dCF[] = {0x00, 0xC1, 0x30};
  const uint8_t dED[] = {0x64, 0x03, 0x12, 0x81};
  const uint8_t dE8[] = {0x85, 0x11, 0x78};
  const uint8_t dCB[] = {0x39, 0x2C, 0x00, 0x34, 0x05};
  const uint8_t dF7[] = {0x20};
  const uint8_t dEA[] = {0x00, 0x00};
  const uint8_t dC0[] = {0x20};
  const uint8_t dC1[] = {0x11};
  const uint8_t dC5[] = {0x31, 0x3C};
  const uint8_t dC7[] = {0xC0};
  const uint8_t d3A[] = {0x55};
  const uint8_t d36[] = {0xE8};
  const uint8_t dB1[] = {0x00, 0x18};
  const uint8_t dB4[] = {0x00, 0x00};
  const uint8_t dF2[] = {0x00};
  const uint8_t d26[] = {0x01};
  const uint8_t dE0[] = {0x0F, 0x17, 0x14, 0x09, 0x0C, 0x06, 0x43, 0x75, 0x36, 0x08, 0x13, 0x05, 0x10, 0x0B, 0x08};
  const uint8_t dE1[] = {0x00, 0x1F, 0x23, 0x03, 0x0E, 0x04, 0x39, 0x25, 0x4D, 0x06, 0x0D, 0x0B, 0x33, 0x37, 0x0F};

  sendRawCmd(0x01);
  delay(120);
  sendRawCmd(0xCF, dCF, sizeof(dCF));
  sendRawCmd(0xED, dED, sizeof(dED));
  sendRawCmd(0xE8, dE8, sizeof(dE8));
  sendRawCmd(0xCB, dCB, sizeof(dCB));
  sendRawCmd(0xF7, dF7, sizeof(dF7));
  sendRawCmd(0xEA, dEA, sizeof(dEA));
  sendRawCmd(0xC0, dC0, sizeof(dC0));
  sendRawCmd(0xC1, dC1, sizeof(dC1));
  sendRawCmd(0xC5, dC5, sizeof(dC5));
  sendRawCmd(0xC7, dC7, sizeof(dC7));
  sendRawCmd(0x3A, d3A, sizeof(d3A));
  sendRawCmd(0x36, d36, sizeof(d36));
  sendRawCmd(0xB1, dB1, sizeof(dB1));
  sendRawCmd(0xB4, dB4, sizeof(dB4));
  sendRawCmd(0xF2, dF2, sizeof(dF2));
  sendRawCmd(0x26, d26, sizeof(d26));
  sendRawCmd(0xE0, dE0, sizeof(dE0));
  sendRawCmd(0xE1, dE1, sizeof(dE1));
  sendRawCmd(0x13);
  sendRawCmd(0x11);
  delay(120);
  sendRawCmd(0x29);
  delay(20);
}

void setup() {
  Serial.begin(115200);
  lastActivityMs = millis();

  // 初始化背光（画完第一帧前先关灯，防止上电花屏）
  ledcSetup(BL_PWM_CHANNEL, BL_PWM_FREQ, BL_PWM_RES);
  ledcAttachPin(PIN_TFT_BL, BL_PWM_CHANNEL);
  currentBlLevel = 0;
  ledcWrite(BL_PWM_CHANNEL, 0);

  // 初始化 21 颗灯带
  strip.begin();
  strip.setBrightness(SEATTAP_LED_BRIGHTNESS);
  setStripSolid(0x64748B);

  // 连 Wi-Fi 之前先初始化 RC522 读卡器
  pinMode(PIN_RFID_RST, OUTPUT);
  digitalWrite(PIN_RFID_RST, HIGH);
  delay(20);
  hspi.begin(PIN_RFID_SCK, PIN_RFID_MISO, PIN_RFID_MOSI, PIN_RFID_SS);
  rfid.PCD_Init();
  rfid.PCD_SetAntennaGain(0x70);

  // 连接 2.4GHz Wi-Fi（开启断线自动重连）
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.setTxPower(WIFI_POWER_11dBm);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("[WiFi] Connecting to %s", WIFI_SSID);
  while (WiFi.status() != WL_CONNECTED) {
    delay(300);
    Serial.print(".");
  }
  Serial.printf("\n[WiFi] Connected, IP=%s\n", WiFi.localIP().toString().c_str());

  // 初始化 2.4 寸彩屏并画第一帧
  SPI.begin(PIN_TFT_SCK, -1, PIN_TFT_MOSI, PIN_TFT_CS);
  tft.begin(SEATTAP_TFT_SPI_HZ);
  initVendorIli9341v();
  tft.setRotation(3);
  renderFullScreen();

  lastActivityMs = millis();
  startMqtt();
}

void loop() {
  // 0. 统一在 Core 1 主循环处理 MQTT 断线与重连标志，彻底杜绝双核竞争与版本锁死
  if (mqttDisconnectedEvent) {
    mqttDisconnectedEvent = false;
    view.state = "OFFLINE";
    view.colorHex = "#64748B";
    view.owner = "";
    view.awayReason = "";
    view.confirmRelease = false;
    view.remainingSec = 0;
    view.totalSec = 0;
    view.elapsedSec = 0;
    view.version = -1; // 清空版本号，保证重连后立刻接受最新状态，绝不卡死 OFFLINE
    view.fullDirty = true;
  }
  if (mqttConnectedEvent) {
    mqttConnectedEvent = false;
    view.version = -1;
    lastHeartbeatMs = millis();
  }

  // 1. 处理刚收到的 MQTT 状态（静态缓冲零堆分配拷贝）
  if (hasNewPayload) {
    char localBuf[512];
    portENTER_CRITICAL(&stateMux);
    size_t len = incomingLen;
    if (len >= sizeof(localBuf)) len = sizeof(localBuf) - 1;
    memcpy(localBuf, incomingBuf, len);
    localBuf[len] = '\0';
    hasNewPayload = false;
    portEXIT_CRITICAL(&stateMux);
    handleStateMessage(localBuf);
  }

  // 2. 本地每秒自动跳一次正计时 / 倒计时
  uint32_t now = millis();
  if (now - view.lastTickMs >= 1000) {
    if (view.confirmRelease || view.state == "AWAY" || view.state == "VERIFY") {
      view.lastTickMs += 1000;
      if (view.remainingSec > 0) {
        view.remainingSec -= 1;
        view.timerDirty = true;
      }
    } else if (view.state == "OCCUPIED") {
      view.lastTickMs += 1000;
      view.elapsedSec += 1;
      view.timerDirty = true;
    } else {
      view.lastTickMs = now;
    }
  }

  // 3. 每 30 秒发一次心跳告诉服务端我还在线
  if (mqttConnected && now - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatMs = now;
    publishEvent("heartbeat");
  }

  // 4. 扫描刷卡
  pollRfid();

  // 5. 更新灯带与背光
  updateLeds();
  updateBacklight();

  // 6. 刷新屏幕（拒刷红卡 > 全屏切换 > 逐位局部刷新数字 + 25 FPS 进度条）
  if (now < flashUntilMs) {
    if (!rejectOverlayDrawn) {
      renderRejectOverlay();
    }
  } else {
    if (view.fullDirty) {
      renderFullScreen();
    } else {
      if (view.timerDirty) {
        drawTimerRegion(false);
        view.timerDirty = false;
      }
      if (hasCountdownBar() && now - lastBarFrameMs >= BAR_FRAME_MS) {
        lastBarFrameMs = now;
        drawProgressBarSmooth(now, false);
      }
    }
  }

  delay(10);
}

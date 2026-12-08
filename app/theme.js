/**
 * 配色表文件（全 App 的颜色都在这里统一管，想改色只改这一个文件）
 *
 * 里面放了 3 样东西：
 * 1. 深色模式的配色（默认）
 * 2. 亮色模式的配色（暖瓷白，跟桌牌屏幕颜色差不多）
 * 3. 两个小工具：根据座位状态找对应颜色、根据联网状态找对应颜色
 */

// ==================== 1. 深色模式的颜色 ====================

const darkPalette = {
  isDark: true,
  webBackdrop: "#050608",   // 电脑浏览器打开时，手机框外面的背景色
  webShellBorder: "#181B23", // 电脑浏览器手机框的细边

  // 背景、卡片、输入框、边框的颜色
  background: "#0B0C0F",
  surface: "#13151B",
  surfaceElevated: "#1A1E27",
  surfaceInset: "#0E1015",
  surfaceMine: "#151923",
  border: "#222632",
  borderStrong: "#313747",

  // 字体的深浅（主标题最亮、说明字次之、时间等小字最淡）
  text: "#F4F5F7",
  textSecondary: "#959CA9",
  textMuted: "#5E6574",

  // 按钮主色 + 4 种座位状态色（绿=空位，蓝=有人，黄=暂离，红=查岗）
  primary: "#F59E0B",
  primaryText: "#0B0C0F",
  available: "#22C55E",
  occupied: "#3B82F6",
  away: "#F59E0B",
  verify: "#EF4444",

  // 提示条和选中按钮用的淡透明底色
  availableBg: "rgba(34, 197, 94, 0.12)",
  occupiedBg: "rgba(59, 130, 246, 0.12)",
  awayBg: "rgba(245, 158, 11, 0.14)",
  verifyBg: "rgba(239, 68, 68, 0.14)",
  verifyTextSoft: "#FCA5A5"
};

// ==================== 2. 亮色模式的颜色（暖瓷白） ====================

const lightPalette = {
  isDark: false,
  webBackdrop: "#E6E3DC",
  webShellBorder: "#D8D4CA",

  // 浅米白背景 + 纯白卡片
  background: "#F4F2EC",
  surface: "#FCFBF8",
  surfaceElevated: "#EFECE4",
  surfaceInset: "#ECE9E0",
  surfaceMine: "#F8F6F0",
  border: "#E2DDD2",
  borderStrong: "#CBC4B6",

  // 亮底配深黑/灰字体，保证看得清
  text: "#15171C",
  textSecondary: "#5A606D",
  textMuted: "#8B909B",

  // 亮底下的 4 种状态色（调深了一点，不然在白底上太刺眼）
  primary: "#D97706",
  primaryText: "#FFFFFF",
  available: "#16A34A",
  occupied: "#2563EB",
  away: "#D97706",
  verify: "#DC2626",

  availableBg: "rgba(22, 163, 74, 0.10)",
  occupiedBg: "rgba(37, 99, 235, 0.10)",
  awayBg: "rgba(217, 119, 6, 0.11)",
  verifyBg: "rgba(220, 38, 38, 0.10)",
  verifyTextSoft: "#B91C1C"
};

// ==================== 3. 取色小工具 ====================

// 传入 "light" 就给亮色表，否则给深色表
export function getTheme(colorScheme) {
  return colorScheme === "light" ? lightPalette : darkPalette;
}

// 根据座位现在的状态，返回屏幕要显示的英文词和颜色
export function getStateVisual(state, confirmRelease, palette) {
  // 如果本人刚刷了一次卡、正处于 8 秒“再刷一次离开”的确认期，先显示黄色 CONFIRM
  if (confirmRelease && state === "OCCUPIED") {
    return { label: "CONFIRM", color: palette.away, bg: palette.awayBg };
  }
  if (state === "AVAILABLE") return { label: "OPEN", color: palette.available, bg: palette.availableBg };
  if (state === "OCCUPIED") return { label: "IN USE", color: palette.occupied, bg: palette.occupiedBg };
  if (state === "AWAY") return { label: "AWAY", color: palette.away, bg: palette.awayBg };
  if (state === "VERIFY") return { label: "VERIFY", color: palette.verify, bg: palette.verifyBg };
  return { label: String(state || "UNKNOWN"), color: palette.textSecondary, bg: palette.surfaceElevated };
}

// 根据连网情况，返回绿色 Live / 黄色 Syncing / 红色 Offline
export function getWsVisual(wsStatus, palette) {
  if (wsStatus === "connected") return { color: palette.available, label: "Live" };
  if (wsStatus === "connecting" || wsStatus === "reconnecting") {
    return { color: palette.away, label: "Syncing" };
  }
  return { color: palette.verify, label: "Offline" };
}

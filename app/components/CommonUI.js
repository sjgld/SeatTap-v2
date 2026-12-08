/**
 * 常用小零件合集（多个页面都会用到的小组件全放这里，省得重复写）
 *
 * 一共 7 个小零件：
 * 1. ScreenHeader      - 每个大页面顶部的大标题（保证 3 个页面标题位置一模一样）
 * 2. ThemeToggleButton - 右上角点一下切换深色/亮色的小圆按钮
 * 3. StatusBadge       - “小圆点 + 状态词”小标签（比如 蓝点 IN USE）
 * 4. ProgressBar       - 倒计时下面慢慢变短的进度条
 * 5. FeedbackBanner    - 操作成功（绿条）或失败（红条）的提示横幅
 * 6. ConfirmActionRow  - 防手滑两步确认按钮（点一下变成红色“确认”+“取消”）
 * 7. TabIcon           - 底部 3 个导航图标（用方框和圆圈拼的，不用装额外图标库）
 */

import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getStateVisual } from "../theme";

// ==================== 1. 顶部大标题 & 右上角明暗按钮 ====================

// 3 个主页面顶部共用这一个标题栏，切换页面时标题不会上下乱跳
export function ScreenHeader({ title, palette, right = null }) {
  return (
    <View style={styles.headerRow}>
      <Text style={[styles.headerTitle, { color: palette.text }]}>{title}</Text>
      {right ? <View>{right}</View> : null}
    </View>
  );
}

// 右上角切深色/亮色的小按钮（深色时画空心圆，亮色时画实心圆）
export function ThemeToggleButton({ colorScheme, palette, onToggle }) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={`Switch to ${colorScheme === "dark" ? "light" : "dark"} mode`}
      style={({ pressed }) => [
        styles.themeBtn,
        { backgroundColor: palette.surface, borderColor: palette.border },
        pressed && styles.pressed
      ]}
    >
      <View
        style={[
          styles.modeCircle,
          colorScheme === "dark"
            ? { borderColor: palette.textSecondary, backgroundColor: "transparent" }
            : { borderColor: palette.text, backgroundColor: palette.text }
        ]}
      />
    </Pressable>
  );
}

// ==================== 2. 状态标签、进度条、提示横幅 ====================

// 显示一个小圆点 + 状态英文词（OPEN / IN USE / AWAY / VERIFY）
export function StatusBadge({ state, confirmRelease = false, palette }) {
  const visual = getStateVisual(state, confirmRelease, palette);
  return (
    <View style={styles.badge}>
      <View style={[styles.dot, { backgroundColor: visual.color }]} />
      <Text style={[styles.badgeText, { color: visual.color }]}>{visual.label}</Text>
    </View>
  );
}

// 横向进度条：传进来的 progress 是 0 到 1 的小数，比如 0.5 就画一半长
export function ProgressBar({ progress, color, palette, height = 4 }) {
  const pct = `${Math.round(Math.max(0, Math.min(1, progress || 0)) * 100)}%`;
  return (
    <View style={[styles.barTrack, { height, backgroundColor: palette.surfaceElevated }]}>
      <View style={[styles.barFill, { width: pct, backgroundColor: color }]} />
    </View>
  );
}

// 顶部操作结果提示条：成功显示绿底，失败显示红底；没消息就不画
export function FeedbackBanner({ feedback, palette }) {
  if (!feedback || !feedback.text) return null;
  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: feedback.ok ? palette.availableBg : palette.verifyBg,
          borderColor: feedback.ok ? palette.available : palette.verify
        }
      ]}
    >
      <Text style={[styles.bannerText, { color: palette.text }]}>{feedback.text}</Text>
    </View>
  );
}

// ==================== 3. 防手滑两步确认按钮 ====================

// 用于“释放座位 / 发起查岗 / 清空 12 座”这些重要按钮：先点一次展开确认和取消，防止误碰
export function ConfirmActionRow({
  confirming,
  busy = false,
  triggerLabel,
  confirmLabel,
  busyLabel = "Working...",
  variant = "secondary",
  palette,
  onArm,
  onConfirm,
  onCancel
}) {
  // 已经点过第一下：显示红色“确认”按钮 + 旁边“取消”按钮
  if (confirming) {
    return (
      <View style={styles.confirmRow}>
        <Pressable
          disabled={busy}
          onPress={onConfirm}
          accessibilityRole="button"
          accessibilityLabel={confirmLabel}
          style={({ pressed }) => [
            styles.btn,
            styles.flex1,
            { backgroundColor: palette.verify },
            pressed && styles.pressed
          ]}
        >
          <Text style={styles.dangerText}>{busy ? busyLabel : confirmLabel}</Text>
        </Pressable>
        <Pressable
          disabled={busy}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          style={({ pressed }) => [
            styles.btn,
            styles.outlineBtn,
            { backgroundColor: palette.surface, borderColor: palette.borderStrong },
            pressed && styles.pressed
          ]}
        >
          <Text style={[styles.btnText, { color: palette.text }]}>Cancel</Text>
        </Pressable>
      </View>
    );
  }

  // 还没点第一下：按样式类型画普通按钮
  let bg = palette.surface;
  let border = palette.borderStrong;
  let textColor = palette.textSecondary;
  let hasBorder = true;

  if (variant === "primary") {
    bg = palette.text;
    textColor = palette.background;
    hasBorder = false;
  } else if (variant === "dangerOutline") {
    bg = palette.verifyBg;
    border = palette.verify;
    textColor = palette.verifyTextSoft;
  }

  return (
    <Pressable
      disabled={busy}
      onPress={onArm}
      accessibilityRole="button"
      accessibilityLabel={triggerLabel}
      style={({ pressed }) => [
        styles.btn,
        hasBorder && styles.outlineBtn,
        { backgroundColor: bg, borderColor: border },
        pressed && styles.pressed
      ]}
    >
      <Text style={[styles.btnText, { color: textColor }]}>{triggerLabel}</Text>
    </Pressable>
  );
}

// ==================== 4. 底部 3 个导航小图标 ====================

// 用纯 React Native 的小方块/圆圈画出来的图标，这样不需要装第三方图标包，课程 APK 直接能跑
export function TabIcon({ name, focused, palette }) {
  const color = focused ? palette.text : palette.textMuted;

  // Library 图标：4 个小方格
  if (name === "Library") {
    const fill = focused ? palette.text : "transparent";
    return (
      <View style={styles.gridBox}>
        <View style={styles.gridRow}>
          <View style={[styles.cell, { borderColor: color, backgroundColor: fill }]} />
          <View style={[styles.cell, { borderColor: color }]} />
        </View>
        <View style={styles.gridRow}>
          <View style={[styles.cell, { borderColor: color }]} />
          <View style={[styles.cell, { borderColor: color, backgroundColor: fill }]} />
        </View>
      </View>
    );
  }

  // My Seat 图标：同心圆（选中时中心变橙色）
  if (name === "My Seat") {
    return (
      <View style={[styles.ringOuter, { borderColor: color }]}>
        <View style={[styles.ringInner, { backgroundColor: focused ? palette.primary : color }]} />
      </View>
    );
  }

  // Profile 图标：一个小人头 + 肩膀弧线
  return (
    <View style={styles.profileBox}>
      <View
        style={[
          styles.head,
          { borderColor: color, backgroundColor: focused ? palette.primary : "transparent" }
        ]}
      />
      <View style={[styles.shoulders, { borderColor: color }]} />
    </View>
  );
}

// ==================== 5. 样式 ====================

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 36,
    marginBottom: 20
  },
  headerTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    letterSpacing: -0.6
  },
  themeBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  modeCircle: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 1.6
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1
  },
  barTrack: {
    width: "100%",
    borderRadius: 2,
    overflow: "hidden"
  },
  barFill: {
    height: "100%",
    borderRadius: 2
  },
  banner: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1
  },
  bannerText: {
    fontSize: 13,
    textAlign: "center"
  },
  confirmRow: {
    flexDirection: "row",
    gap: 10
  },
  flex1: {
    flex: 1
  },
  btn: {
    borderRadius: 8,
    minHeight: 46,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center"
  },
  outlineBtn: {
    borderWidth: 1
  },
  btnText: {
    fontSize: 13.5,
    fontWeight: "700"
  },
  dangerText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "800"
  },
  pressed: {
    opacity: 0.78
  },
  gridBox: {
    width: 18,
    height: 18,
    justifyContent: "space-between"
  },
  gridRow: {
    flexDirection: "row",
    justifyContent: "space-between"
  },
  cell: {
    width: 7.5,
    height: 7.5,
    borderRadius: 2,
    borderWidth: 1.5
  },
  ringOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.7,
    alignItems: "center",
    justifyContent: "center"
  },
  ringInner: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  profileBox: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    gap: 2
  },
  head: {
    width: 7.5,
    height: 7.5,
    borderRadius: 4,
    borderWidth: 1.6
  },
  shoulders: {
    width: 14.5,
    height: 6.5,
    borderWidth: 1.6,
    borderBottomWidth: 0,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7
  }
});

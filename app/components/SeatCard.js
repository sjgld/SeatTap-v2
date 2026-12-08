/**
 * 首页 2×2 网格里的单个座位方块
 *
 * 长什么样：
 * - 最左边一条彩色竖线，一眼看出是空位(绿) / 有人(蓝) / 暂离(黄) / 查岗(红)
 * - 右上角：如果是你自己的座位显示 YOU；如果是真机硬件 A-01 显示一个小绿点
 * - 中间显示大字：人名、Open、或者倒计时；下面显示坐了多久或暂离原因
 */

import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getStateVisual } from "../theme";
import {
  formatCountdown,
  formatElapsedParts,
  getTimerProgress,
  isConfirmActive
} from "../data/mock";
import { ProgressBar } from "./CommonUI";

// ==================== 1. 卡片主体 ====================

export function SeatCard({ seat, nowMs, config, palette, isMine, onPress }) {
  // 先判断这个座位是不是正在 8 秒确认离座、该用什么颜色、需不需要画进度条
  const confirmActive = isConfirmActive(seat, nowMs);
  const visual = getStateVisual(seat.state, confirmActive, palette);
  const hasCountdown = confirmActive || seat.state === "AWAY" || seat.state === "VERIFY";
  const progress = hasCountdown ? getTimerProgress(seat, nowMs, config) : 0;

  // 根据不同状态，决定卡片中间的大字和底部的小字写什么
  let primaryLine = "Open";
  let primaryColor = palette.available;
  let subLeft = "Tap card";
  let subRight = "";

  if (confirmActive) {
    // 刚刷过一次卡，正在等 8 秒内刷第二次确认离开
    primaryLine = formatCountdown(seat.releaseConfirmUntil, nowMs);
    primaryColor = visual.color;
    subLeft = "Tap again";
    subRight = seat.owner?.name || "";
  } else if (seat.state === "OCCUPIED") {
    // 有人正在学习：中间显示姓名，下面显示已经坐了多久
    const elapsed = formatElapsedParts(seat.owner?.since || seat.since, nowMs);
    primaryLine = seat.owner?.name || "In Use";
    primaryColor = palette.text;
    subLeft = elapsed.hhmm;
    subRight = `:${elapsed.ss}`;
  } else if (seat.state === "AWAY") {
    // 暂时离开：中间显示倒计时，下面显示原因和姓名
    primaryLine = formatCountdown(seat.awayDeadline, nowMs);
    primaryColor = visual.color;
    subLeft = seat.awayReason || "Away";
    subRight = seat.owner?.name || "";
  } else if (seat.state === "VERIFY") {
    // 正在查岗：中间显示红色倒计时
    primaryLine = formatCountdown(seat.verifyDeadline, nowMs);
    primaryColor = visual.color;
    subLeft = "Verify";
    subRight = seat.owner?.name || "";
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Seat ${seat.seatId}, ${visual.label}`}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: isMine ? palette.surfaceMine : palette.surface,
          borderColor:
            seat.state === "VERIFY"
              ? palette.verify
              : isMine
                ? palette.borderStrong
                : palette.border
        },
        pressed && { opacity: 0.82, backgroundColor: palette.surfaceElevated }
      ]}
    >
      {/* 卡片最左边的状态竖条 */}
      <View style={[styles.spine, { backgroundColor: visual.color }]} />

      <View style={styles.body}>
        {/* 第一行：座位号 + YOU 或实机小绿点 */}
        <View style={styles.topRow}>
          <Text style={[styles.seatId, { color: palette.text }]}>{seat.seatId}</Text>
          {isMine ? (
            <Text style={[styles.mineTag, { color: visual.color }]}>YOU</Text>
          ) : seat.isLive ? (
            <View style={[styles.liveDot, { backgroundColor: palette.available }]} />
          ) : null}
        </View>

        {/* 第二行：最醒目的名字或倒计时 */}
        <Text
          style={[
            styles.primaryText,
            { color: primaryColor },
            hasCountdown && styles.timerText
          ]}
          numberOfLines={1}
        >
          {primaryLine}
        </Text>

        {/* 第三行：底部小字说明（在座时显示正计时，其他状态显示原因/提示） */}
        <View style={styles.bottomRow}>
          {seat.state === "OCCUPIED" && !confirmActive ? (
            <View style={styles.elapsedRow}>
              <Text style={[styles.elapsedMain, { color: palette.textSecondary }]}>{subLeft}</Text>
              <Text style={[styles.elapsedSec, { color: palette.textMuted }]}>{subRight}</Text>
            </View>
          ) : (
            <>
              <Text style={[styles.subText, { color: palette.textMuted }]} numberOfLines={1}>
                {subLeft}
              </Text>
              {subRight ? (
                <Text style={[styles.subRight, { color: palette.textMuted }]} numberOfLines={1}>
                  {subRight}
                </Text>
              ) : null}
            </>
          )}
        </View>

        {/* 有倒计时的时候，最底下画一条细进度条 */}
        {hasCountdown ? (
          <View style={styles.barWrap}>
            <ProgressBar progress={progress} color={visual.color} palette={palette} height={2} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

// ==================== 2. 样式 ====================

const styles = StyleSheet.create({
  card: {
    flex: 1,
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
    minHeight: 120
  },
  spine: {
    width: 4
  },
  body: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: "space-between"
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  seatId: {
    fontSize: 15,
    fontWeight: "800"
  },
  mineTag: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  primaryText: {
    fontSize: 20,
    fontWeight: "700",
    marginTop: 12
  },
  timerText: {
    fontSize: 24,
    fontWeight: "800",
    fontVariant: ["tabular-nums"]
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginTop: 6,
    gap: 6
  },
  elapsedRow: {
    flexDirection: "row",
    alignItems: "baseline"
  },
  elapsedMain: {
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  },
  elapsedSec: {
    fontSize: 11,
    fontWeight: "600",
    fontVariant: ["tabular-nums"]
  },
  subText: {
    fontSize: 11.5,
    fontWeight: "600",
    flexShrink: 1
  },
  subRight: {
    fontSize: 11,
    flexShrink: 1
  },
  barWrap: {
    marginTop: 8
  }
});

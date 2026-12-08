/**
 * 座位大卡片（My Seat 和 座位详情页 都用这同一个大卡片）
 *
 * 按座位的 5 种情况自动切换画面：
 * - 空闲：显示 Open
 * - 正在坐：显示大号“已坐多久”正计时（小时:分钟大字，秒数小字）
 * - 8秒离座确认：显示黄色倒计时 + 进度条
 * - 暂离中：显示原因 + 倒计时 + 进度条
 * - 被查岗：显示红色倒计时 + 进度条 + 提醒赶紧回去刷卡
 */

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { getStateVisual } from "../theme";
import {
  formatClockTime,
  formatCountdown,
  formatElapsedParts,
  getTimerProgress,
  isConfirmActive
} from "../data/mock";
import { ProgressBar, StatusBadge } from "./CommonUI";

// ==================== 1. 大卡片主体 ====================

export function SeatHeroCard({
  seat,
  nowMs,
  config,
  palette,
  showLiveTag = false,
  showOwnerName = false
}) {
  // 算一下当前该用什么颜色、进度条剩多少、以及已经坐了多久
  const confirmActive = isConfirmActive(seat, nowMs);
  const visual = getStateVisual(seat.state, confirmActive, palette);
  const hasCountdown = confirmActive || seat.state === "AWAY" || seat.state === "VERIFY";
  const progress = hasCountdown ? getTimerProgress(seat, nowMs, config) : 0;
  const elapsed = seat.owner ? formatElapsedParts(seat.owner.since || seat.since, nowMs) : null;

  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      {/* 最左边状态色竖条 */}
      <View style={[styles.spine, { backgroundColor: visual.color }]} />

      <View style={styles.body}>
        {/* 卡片顶行：左边座位号(+实机 LIVE 标)，右边状态徽章 */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={[styles.seatCode, { color: palette.textSecondary }]}>{seat.seatId}</Text>
            {showLiveTag && seat.isLive ? (
              <View style={styles.liveTag}>
                <View style={[styles.liveDot, { backgroundColor: palette.available }]} />
                <Text style={[styles.liveText, { color: palette.textSecondary }]}>LIVE</Text>
              </View>
            ) : null}
          </View>
          <StatusBadge state={seat.state} confirmRelease={confirmActive} palette={palette} />
        </View>

        {/* 卡片中间内容：5 种情况分别画不同的界面 */}
        {seat.state === "AVAILABLE" ? (
          // 情况 1：空位
          <View style={styles.block}>
            <Text style={[styles.openText, { color: palette.text }]}>Open</Text>
            <Text style={[styles.caption, { color: palette.textMuted }]}>
              Tap your campus card on the desk to claim
            </Text>
          </View>
        ) : confirmActive ? (
          // 情况 2：刚刷第 1 次卡，等 8 秒内再刷确认离开
          <View style={styles.block}>
            <Text style={[styles.bigTimer, { color: visual.color }]}>
              {formatCountdown(seat.releaseConfirmUntil, nowMs)}
            </Text>
            <ProgressBar progress={progress} color={visual.color} palette={palette} />
            <Text style={[styles.caption, { color: palette.textMuted }]}>
              Tap card again at desk to confirm leave
            </Text>
          </View>
        ) : seat.state === "AWAY" ? (
          // 情况 3：暂离倒计时
          <View style={styles.block}>
            <View style={styles.awayTop}>
              <Text style={[styles.awayReason, { color: visual.color }]}>
                {seat.awayReason || "Temporary Away"}
              </Text>
              <Text style={[styles.metaText, { color: palette.textMuted }]}>
                {showOwnerName ? seat.owner?.name || "" : `Until ${formatClockTime(seat.awayDeadline)}`}
              </Text>
            </View>
            <Text style={[styles.bigTimer, { color: palette.text }]}>
              {formatCountdown(seat.awayDeadline, nowMs)}
            </Text>
            <ProgressBar progress={progress} color={visual.color} palette={palette} />
            <Text style={[styles.caption, { color: palette.textMuted }]}>
              Shown live on desk {seat.seatId}
            </Text>
          </View>
        ) : seat.state === "VERIFY" ? (
          // 情况 4：正在查岗核验
          <View style={styles.block}>
            {showOwnerName && seat.owner?.name ? (
              <Text style={[styles.metaText, { color: palette.textSecondary }]}>{seat.owner.name}</Text>
            ) : null}
            <Text style={[styles.bigTimer, { color: visual.color }]}>
              {formatCountdown(seat.verifyDeadline, nowMs)}
            </Text>
            <ProgressBar progress={progress} color={visual.color} palette={palette} />
            <Text style={[styles.caption, { color: palette.verifyTextSoft }]}>
              Presence check active. Tap card at desk to keep seat.
            </Text>
          </View>
        ) : (
          // 情况 5：正常在座，显示大号正计时
          <View style={styles.block}>
            {showOwnerName && seat.owner?.name ? (
              <Text style={[styles.holderName, { color: palette.textSecondary }]}>{seat.owner.name}</Text>
            ) : null}
            <View style={styles.elapsedRow}>
              <Text style={[styles.elapsedBig, { color: palette.text }]}>
                {elapsed ? elapsed.hhmm : "00:00"}
              </Text>
              <Text style={[styles.elapsedSmall, { color: palette.textMuted }]}>
                :{elapsed ? elapsed.ss : "00"}
              </Text>
            </View>
            <Text style={[styles.caption, { color: palette.textMuted }]}>
              Checked in at {formatClockTime(seat.owner?.since || seat.since)}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

// ==================== 2. 样式 ====================

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden"
  },
  spine: {
    width: 4
  },
  body: {
    flex: 1,
    padding: 20,
    gap: 18
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  seatCode: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.8
  },
  liveTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  liveDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5
  },
  liveText: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.9
  },
  block: {
    gap: 12
  },
  openText: {
    fontSize: 36,
    fontWeight: "800"
  },
  holderName: {
    fontSize: 17,
    fontWeight: "700"
  },
  awayTop: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between"
  },
  awayReason: {
    fontSize: 15,
    fontWeight: "700"
  },
  metaText: {
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"]
  },
  elapsedRow: {
    flexDirection: "row",
    alignItems: "baseline"
  },
  elapsedBig: {
    fontSize: 50,
    fontWeight: "800",
    letterSpacing: -1,
    fontVariant: ["tabular-nums"]
  },
  elapsedSmall: {
    fontSize: 26,
    fontWeight: "600",
    marginLeft: 2,
    fontVariant: ["tabular-nums"]
  },
  bigTimer: {
    fontSize: 50,
    fontWeight: "800",
    letterSpacing: -1,
    fontVariant: ["tabular-nums"]
  },
  caption: {
    fontSize: 12,
    fontWeight: "500"
  }
});

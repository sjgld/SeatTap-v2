/**
 * 单条动态记录（每一行长这样：小彩点 + 座位号 + 干了什么 + 几点几分）
 *
 * 在 Profile 里只看自己的记录（hideOwner=true 不重复写自己名字），
 * 在 Debug 的全局日志里会连是谁操作的也一起显示。
 */

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { getStateVisual } from "../theme";
import { formatClockTime } from "../data/mock";

// ==================== 1. 把服务器发来的英文代号翻译成好懂的话 ====================

const EVENT_LABELS = {
  CLAIMED: "Checked in",          // 刷卡入座
  TAP_RELEASED: "Left desk",      // 刷卡离开
  RETURNED: "Returned",           // 暂离回来
  CHECK_REQUESTED: "Check requested", // 被发起查岗
  VERIFIED: "Verified",           // 查岗刷卡保住了座位
  AWAY_TIMEOUT: "Away expired",   // 暂离超时自动转查岗
  VERIFY_TIMEOUT: "Auto released",// 查岗超时自动清空
  RELEASED: "Released"            // 在 App 里主动释放
};

function getActionLabel(item) {
  if (item.reason === "AWAY_SET") {
    return item.awayReason ? `Away (${item.awayReason})` : "Away set";
  }
  return EVENT_LABELS[item.reason] || String(item.reason || "Updated");
}

// ==================== 2. 单行展示 ====================

export function RecentRow({ item, palette, hideOwner = false }) {
  const visual = getStateVisual(item.to, false, palette);

  return (
    <View style={[styles.row, { borderBottomColor: palette.border }]}>
      {/* 左边：状态小圆点 + 座位号 */}
      <View style={styles.seatCol}>
        <View style={[styles.dot, { backgroundColor: visual.color }]} />
        <Text style={[styles.seat, { color: palette.text }]}>{item.seatId}</Text>
      </View>

      {/* 中间：发生了什么事 + 人名（个人页隐藏） */}
      <View style={styles.midCol}>
        <Text style={[styles.action, { color: palette.textSecondary }]} numberOfLines={1}>
          {getActionLabel(item)}
        </Text>
        {!hideOwner && item.owner ? (
          <Text style={[styles.owner, { color: palette.textMuted }]} numberOfLines={1}>
            {item.owner}
          </Text>
        ) : null}
      </View>

      {/* 右边：发生时间（比如 14:25） */}
      <Text style={[styles.time, { color: palette.textMuted }]}>{formatClockTime(item.ts)}</Text>
    </View>
  );
}

// ==================== 3. 样式 ====================

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    gap: 12
  },
  seatCol: {
    flexDirection: "row",
    alignItems: "center",
    width: 56,
    gap: 7
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5
  },
  seat: {
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"]
  },
  midCol: {
    flex: 1,
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8
  },
  action: {
    fontSize: 13,
    fontWeight: "600"
  },
  owner: {
    fontSize: 12,
    flexShrink: 1
  },
  time: {
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"]
  }
});

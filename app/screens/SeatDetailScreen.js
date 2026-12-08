/**
 * 座位详情页（在首页点任意一张座位卡后打开的页面）
 *
 * 这个页面能干嘛：
 * 1. 只接收首页传过来的座位号（比如 A-01），然后从最新的座位总表里把它的实时数据找出来
 * 2. 展示这个座位的状态大卡片 + 基本信息（哪个区、是不是实体硬件、谁在坐、几点坐下的）
 * 3. 如果是自己的座位：可以跳去 My Seat 管理，或者点两下确认释放座位
 * 4. 如果是别人占着的座位（OCCUPIED）：可以点两下确认，发起“查岗”让桌牌红灯闪烁
 */

import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { formatClockTime, isMySeat } from "../data/mock";
import { EmptyView } from "../components/StateView";
import { SeatHeroCard } from "../components/SeatHeroCard";
import { ConfirmActionRow, FeedbackBanner } from "../components/CommonUI";

// ==================== 1. 页面主体 ====================

export function SeatDetailScreen({
  route,
  navigation,
  seats,
  config,
  boundCard,
  nowMs,
  palette,
  onRequestVerify,
  onReleaseSeat
}) {
  // 拿到首页传过来的座位号
  const seatId = route.params?.seatId;
  // busy=按钮正在请求服务器；confirmAction=当前是不是正在等用户二次确认；feedback=成功或失败提示条
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // "release" | "verify" | null
  const [feedback, setFeedback] = useState(null);

  // 去总座位表里找出这个座位的最新状态（这样 WebSocket 一推新消息，这里也会立刻跟着变）
  const seat = seats.find((s) => s.seatId === seatId);
  if (!seat) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: palette.background }]}>
        <EmptyView
          title="Seat not found"
          subtitle={`Could not locate seat ${String(seatId || "")}`}
          actionLabel="Go Back"
          onAction={() => navigation.goBack()}
          palette={palette}
        />
      </View>
    );
  }

  // 判断这个座位是不是当前绑卡人自己的
  const mine = isMySeat(seat, boundCard);

  // ==================== 2. 点击按钮后干什么（查岗 / 释放） ====================

  // 给别人占着的座位发起“在座核验（查岗）”
  async function handleVerify() {
    setBusy(true);
    setConfirmAction(null);
    setFeedback(null);
    try {
      await onRequestVerify(seat.seatId);
      setFeedback({ ok: true, text: `Presence check sent to ${seat.seatId}.` });
    } catch (err) {
      setFeedback({ ok: false, text: err.message || "Failed to request check." });
    } finally {
      setBusy(false);
    }
  }

  // 主动把自己的座位退掉
  async function handleRelease() {
    setBusy(true);
    setConfirmAction(null);
    setFeedback(null);
    try {
      await onReleaseSeat(seat.seatId);
      setFeedback({ ok: true, text: `Seat ${seat.seatId} released.` });
    } catch (err) {
      setFeedback({ ok: false, text: err.message || "Failed to release seat." });
    } finally {
      setBusy(false);
    }
  }

  // ==================== 3. 页面长什么样 ====================

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.container}
    >
      {/* 最上面的状态大卡片 */}
      <SeatHeroCard
        seat={seat}
        nowMs={nowMs}
        config={config}
        palette={palette}
        showLiveTag
        showOwnerName
      />

      {/* 中间的座位基本信息表 */}
      <View style={[styles.infoCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <InfoRow label="Zone" value={`Zone ${seat.zone}`} palette={palette} />
        <InfoRow label="Unit" value={seat.isLive ? "Physical ESP32" : "Virtual Desk"} palette={palette} />
        <InfoRow label="Holder" value={seat.owner ? seat.owner.name : "None"} palette={palette} />
        <InfoRow
          label={seat.owner ? "Check-in" : "Status"}
          value={seat.owner ? formatClockTime(seat.owner.since || seat.since) : "Available"}
          palette={palette}
          last
        />
      </View>

      {/* 操作成功或失败后的提示横幅 */}
      <FeedbackBanner feedback={feedback} palette={palette} />

      {/* 下面的操作按钮：自己的座位显示“去 My Seat 管理 + 释放”；别人占着的座位显示“发起查岗” */}
      {mine ? (
        <View style={styles.actions}>
          <Pressable
            onPress={() => navigation.getParent()?.navigate("My Seat")}
            accessibilityRole="button"
            accessibilityLabel="Manage seat in My Seat"
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: palette.text },
              pressed && styles.pressed
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.background }]}>
              Manage in My Seat
            </Text>
          </Pressable>

          <ConfirmActionRow
            confirming={confirmAction === "release"}
            busy={busy}
            triggerLabel="Release Seat"
            confirmLabel="Confirm Release"
            busyLabel="Releasing..."
            variant="secondary"
            palette={palette}
            onArm={() => setConfirmAction("release")}
            onConfirm={handleRelease}
            onCancel={() => setConfirmAction(null)}
          />
        </View>
      ) : seat.state === "OCCUPIED" ? (
        <View style={styles.actions}>
          <ConfirmActionRow
            confirming={confirmAction === "verify"}
            busy={busy}
            triggerLabel="Request Presence Check"
            confirmLabel="Confirm Presence Check"
            busyLabel="Sending..."
            variant="primary"
            palette={palette}
            onArm={() => setConfirmAction("verify")}
            onConfirm={handleVerify}
            onCancel={() => setConfirmAction(null)}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

// 信息表里的每一行：左边写项目名，右边写内容
function InfoRow({ label, value, palette, last = false }) {
  return (
    <View style={[styles.infoRow, { borderBottomColor: palette.border }, last && styles.infoRowLast]}>
      <Text style={[styles.infoLabel, { color: palette.textMuted }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: palette.text }]}>{value}</Text>
    </View>
  );
}

// ==================== 4. 样式 ====================

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  emptyWrap: { flex: 1, padding: 16 },
  container: { padding: 16, gap: 14, paddingBottom: 32 },
  infoCard: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 16 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 13, borderBottomWidth: 1 },
  infoRowLast: { borderBottomWidth: 0 },
  infoLabel: { fontSize: 13, fontWeight: "600" },
  infoValue: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  actions: { gap: 10 },
  primaryBtn: { borderRadius: 8, minHeight: 48, alignItems: "center", justifyContent: "center" },
  primaryBtnText: { fontSize: 14, fontWeight: "800" },
  pressed: { opacity: 0.78 }
});

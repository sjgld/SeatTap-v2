/**
 * My Seat 我的座位页（底部第 2 个标签页）
 *
 * 这个页面能干嘛：
 * 1. 如果你还没绑卡，或者还没刷卡坐下，就友好提示你去 Profile 绑卡或去 Library 找座
 * 2. 如果你已经占了座位，就显示一张大卡片（看已经坐了多久 / 暂离倒计时 / 查岗倒计时）
 * 3. 只有正在学习（OCCUPIED）时，才能选 15/30/45 分钟 + 原因发起“暂离”；
 *    一旦进入暂离（AWAY），就不能在手机上重新续时间（防止恶意一直占座），必须回桌刷卡
 * 4. 最底下有一个“两步确认释放座位”的按钮，防手滑
 */

import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { isConfirmActive } from "../data/mock";
import { EmptyView } from "../components/StateView";
import { SeatHeroCard } from "../components/SeatHeroCard";
import {
  ConfirmActionRow,
  FeedbackBanner,
  ScreenHeader,
  ThemeToggleButton
} from "../components/CommonUI";

// ==================== 1. 暂离快捷选项 ====================

// 暂离可选的分钟数和常见原因
const DURATIONS = [15, 30, 45];
const REASONS = ["Lunch", "Break", "Print"];

// ==================== 2. 页面主体 ====================

export function MySeatScreen({
  navigation,
  boundCard,
  mySeat,
  config,
  nowMs,
  colorScheme,
  palette,
  onToggleTheme,
  onStartAway,
  onReleaseSeat
}) {
  // 这个页面自己记的几个表单值：选了多少分钟、选了什么原因、自定义原因、是否在提交、是否点了一次释放
  const [selectedMin, setSelectedMin] = useState(30);
  const [selectedReason, setSelectedReason] = useState("Lunch");
  const [customReason, setCustomReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // 如果座位变了或者状态变了，自动把“二次确认释放”关掉，免得误点
  useEffect(() => {
    setConfirmRelease(false);
  }, [mySeat?.seatId, mySeat?.state]);

  // ==================== 3. 点击按钮后干什么（发起暂离 / 释放座位） ====================

  // 点“Start Away Timer”按钮：把选好的时间和原因发给服务器
  async function handleStartAway() {
    if (!mySeat || mySeat.state !== "OCCUPIED") return;
    setBusy(true);
    setFeedback(null);
    try {
      const reasonValue = selectedReason === "Custom" ? customReason.trim() : selectedReason;
      await onStartAway(mySeat.seatId, selectedMin, reasonValue);
      setFeedback({ ok: true, text: `Away timer started for ${selectedMin}m.` });
    } catch (err) {
      setFeedback({ ok: false, text: err.message || "Failed to start away timer." });
    } finally {
      setBusy(false);
    }
  }

  // 点确认释放后：告诉服务器我不要这个座位了
  async function handleRelease() {
    if (!mySeat) return;
    setBusy(true);
    setConfirmRelease(false);
    setFeedback(null);
    try {
      await onReleaseSeat(mySeat.seatId);
      setFeedback({ ok: true, text: `Seat ${mySeat.seatId} released.` });
    } catch (err) {
      setFeedback({ ok: false, text: err.message || "Failed to release seat." });
    } finally {
      setBusy(false);
    }
  }

  // 看看是不是刚在桌牌上刷过一次卡、正在 8 秒确认离座中
  const confirmActive = isConfirmActive(mySeat, nowMs);

  // ==================== 4. 页面长什么样 ====================

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* 顶部标题 My Seat + 右边切换黑白主题的按钮 */}
        <ScreenHeader
          title="My Seat"
          palette={palette}
          right={
            <ThemeToggleButton
              colorScheme={colorScheme}
              palette={palette}
              onToggle={onToggleTheme}
            />
          }
        />

        <View style={styles.body}>
          {/* 成功或失败的小横幅 */}
          <FeedbackBanner feedback={feedback} palette={palette} />

          {/* 没绑卡 -> 引导去 Profile；没占座 -> 引导去 Library；有座位 -> 显示卡片和操作 */}
          {!boundCard ? (
            <EmptyView
              title="No card bound"
              subtitle="Bind your physical campus card in Profile to manage your desk."
              actionLabel="Open Profile"
              onAction={() => navigation.navigate("Profile")}
              palette={palette}
            />
          ) : !mySeat ? (
            <EmptyView
              title="No active seat"
              subtitle="Tap your campus card on any open desk to check in."
              actionLabel="Browse Library"
              onAction={() => navigation.navigate("Library")}
              palette={palette}
            />
          ) : (
            <>
              {/* 自己的座位状态大卡片 */}
              <SeatHeroCard seat={mySeat} nowMs={nowMs} config={config} palette={palette} />

              {/* 暂离选择面板：只在正常坐着学习、且没在 8 秒离座确认时显示 */}
              {mySeat.state === "OCCUPIED" && !confirmActive ? (
                <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  {/* 第一排：选暂离多久（15m / 30m / 45m） */}
                  <View style={styles.pillRow}>
                    {DURATIONS.map((m) => {
                      const active = selectedMin === m;
                      return (
                        <Pressable
                          key={m}
                          onPress={() => setSelectedMin(m)}
                          accessibilityRole="button"
                          accessibilityLabel={`Select ${m} minutes`}
                          style={[
                            styles.choicePill,
                            {
                              backgroundColor: active ? palette.awayBg : palette.surfaceInset,
                              borderColor: active ? palette.primary : palette.border
                            }
                          ]}
                        >
                          <Text style={[styles.choiceText, { color: active ? palette.primary : palette.textSecondary }]}>
                            {m}m
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* 第二排：选暂离原因，或者选 Custom 自己打字 */}
                  <View style={styles.pillRow}>
                    {[...REASONS, "Custom"].map((r) => {
                      const active = selectedReason === r;
                      return (
                        <Pressable
                          key={r}
                          onPress={() => setSelectedReason(r)}
                          accessibilityRole="button"
                          accessibilityLabel={`Reason ${r}`}
                          style={[
                            styles.choicePill,
                            {
                              backgroundColor: active ? palette.awayBg : palette.surfaceInset,
                              borderColor: active ? palette.primary : palette.border
                            }
                          ]}
                        >
                          <Text style={[styles.choiceText, { color: active ? palette.primary : palette.textSecondary }]}>
                            {r}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* 如果选了 Custom，展开一行输入框 */}
                  {selectedReason === "Custom" ? (
                    <TextInput
                      placeholder="Reason (max 24 chars)"
                      placeholderTextColor={palette.textMuted}
                      maxLength={24}
                      value={customReason}
                      onChangeText={setCustomReason}
                      style={[
                        styles.input,
                        { backgroundColor: palette.surfaceInset, borderColor: palette.border, color: palette.text }
                      ]}
                    />
                  ) : null}

                  {/* 琥珀色大按钮：开始暂离倒计时 */}
                  <Pressable
                    disabled={busy}
                    onPress={handleStartAway}
                    accessibilityRole="button"
                    accessibilityLabel="Start away timer"
                    style={({ pressed }) => [
                      styles.amberBtn,
                      { backgroundColor: palette.primary },
                      pressed && styles.pressed
                    ]}
                  >
                    <Text style={[styles.amberBtnText, { color: palette.primaryText }]}>
                      {busy ? "Starting..." : "Start Away Timer"}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {/* 如果已经在暂离中，只提醒用户回桌子刷卡恢复学习（不给改时间） */}
              {mySeat.state === "AWAY" ? (
                <View style={[styles.returnNote, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <Text style={[styles.returnText, { color: palette.textSecondary }]}>
                    Return to desk {mySeat.seatId} and tap your campus card to resume studying.
                  </Text>
                </View>
              ) : null}

              {/* 最下面：两步确认释放座位 */}
              <ConfirmActionRow
                confirming={confirmRelease}
                busy={busy}
                triggerLabel="Release Seat"
                confirmLabel={`Confirm Release ${mySeat.seatId}`}
                busyLabel="Releasing..."
                variant="secondary"
                palette={palette}
                onArm={() => setConfirmRelease(true)}
                onConfirm={handleRelease}
                onCancel={() => setConfirmRelease(false)}
              />
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ==================== 5. 样式 ====================

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 32 },
  body: { gap: 14 },
  panel: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 10 },
  pillRow: { flexDirection: "row", gap: 8 },
  choicePill: {
    flex: 1,
    minHeight: 42,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  choiceText: { fontSize: 13, fontWeight: "700" },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, fontSize: 13 },
  amberBtn: { borderRadius: 8, minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 4 },
  amberBtnText: { fontSize: 14, fontWeight: "800" },
  returnNote: { borderWidth: 1, borderRadius: 12, padding: 15 },
  returnText: { fontSize: 12.5, lineHeight: 19 },
  pressed: { opacity: 0.78 }
});

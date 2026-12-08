/**
 * Debug Console 调试控制台（从 Profile -> Debug Console 点进来）
 *
 * 这个页面能干嘛：
 * 把所有开发和现场演示时才用得到的功能，全都关在这一个页面里，不污染正常用户界面：
 * 1. 修改 Node-RED 服务器网址，测试能不能连上（/health）
 * 2. 假装在任意一个座位上刷卡（可以刷自己的卡，也可以刷假卡 DEADBEEF 测试拒绝效果）
 * 3. 看刚刚操作的返回结果，还能两步确认一键清空全部 12 个座位
 * 4. 看整个图书馆所有人的完整动态记录（Global Activity Log）
 */

import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { REAL_CARDS } from "../data/mock";
import { getWsVisual } from "../theme";
import { RecentRow } from "../components/RecentRow";
import { ConfirmActionRow } from "../components/CommonUI";

// ==================== 1. 页面主体 ====================

export function DebugScreen({
  seats,
  recent,
  boundCard,
  serverUrl,
  defaultServerUrl,
  wsStatus,
  palette,
  onSaveServerUrl,
  onTestHealth,
  onRefresh,
  onSimTap,
  onResetAll
}) {
  // 调试页自己用的几个输入框和开关状态
  const [urlInput, setUrlInput] = useState(serverUrl);
  const [simSeatId, setSimSeatId] = useState("A-01");
  const [customTapUid, setCustomTapUid] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [log, setLog] = useState("Ready.");
  const [busy, setBusy] = useState(false);

  // ==================== 2. 点击按钮后干什么 ====================

  // 保存输入框里的服务器网址，并测一下 /health 通不通
  async function handleTestHealth() {
    setBusy(true);
    try {
      const cleaned = urlInput.trim().replace(/\/+$/, "");
      onSaveServerUrl(cleaned);
      const res = await onTestHealth(cleaned);
      setLog(`OK /health  seats=${res.seats}  uptime=${res.uptimeSec}s`);
    } catch (err) {
      setLog(`ERR /health  ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  // 一键恢复成自动猜出来的默认电脑局域网地址
  function handleAutoUrl() {
    setUrlInput(defaultServerUrl);
    onSaveServerUrl(defaultServerUrl);
    setLog(`Server set to ${defaultServerUrl}`);
  }

  // 发一条模拟刷卡请求给服务器（效果跟真的去桌牌上刷 NFC 卡一模一样）
  async function handleSimTap(uidToUse) {
    setBusy(true);
    try {
      const res = await onSimTap(simSeatId, uidToUse);
      setLog(`TAP ${simSeatId} -> ${res.result} (${res.seat?.state})`);
    } catch (err) {
      setLog(`TAP ${simSeatId} REJECTED: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  // 一键把全部 12 个座位清空成空位（演示前清场很好用）
  async function handleResetAll() {
    setBusy(true);
    setConfirmReset(false);
    try {
      const res = await onResetAll();
      setLog(`Reset OK  ${res.count} seats cleared.`);
    } catch (err) {
      setLog(`Reset ERR  ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  const wsVisual = getWsVisual(wsStatus, palette);

  // ==================== 3. 页面长什么样 ====================

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.container}
    >
      {/* 1. Node-RED 服务器地址设置和测试区 */}
      <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.panelHeader}>
          <Text style={[styles.label, { color: palette.textMuted }]}>NODE-RED SERVER</Text>
          <View style={styles.wsBadge}>
            <View style={[styles.wsDot, { backgroundColor: wsVisual.color }]} />
            <Text style={[styles.wsText, { color: palette.textSecondary }]}>
              {wsStatus.toUpperCase()}
            </Text>
          </View>
        </View>

        <TextInput
          value={urlInput}
          onChangeText={setUrlInput}
          placeholder="http://192.168.228.18:1880"
          placeholderTextColor={palette.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, { backgroundColor: palette.surfaceInset, borderColor: palette.border, color: palette.text }]}
        />

        <View style={styles.row}>
          <Pressable
            disabled={busy}
            onPress={handleTestHealth}
            style={({ pressed }) => [styles.primaryBtn, { backgroundColor: palette.text }, pressed && styles.pressed]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.background }]}>Save &amp; Test</Text>
          </Pressable>
          <Pressable
            disabled={busy}
            onPress={onRefresh}
            style={({ pressed }) => [
              styles.secondaryBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              pressed && styles.pressed
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: palette.text }]}>Sync</Text>
          </Pressable>
          <Pressable
            disabled={busy}
            onPress={handleAutoUrl}
            style={({ pressed }) => [
              styles.secondaryBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              pressed && styles.pressed
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: palette.text }]}>Auto</Text>
          </Pressable>
        </View>
        <Text style={[styles.hint, { color: palette.textMuted }]}>Live seats synced: {seats.length}</Text>
      </View>

      {/* 2. 模拟在任意桌牌上刷 NFC 卡 */}
      <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.label, { color: palette.textMuted }]}>SIMULATE DESK TAP</Text>
        <View style={styles.wrapRow}>
          {seats.map((s) => {
            const active = simSeatId === s.seatId;
            return (
              <Pressable
                key={s.seatId}
                onPress={() => setSimSeatId(s.seatId)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.awayBg : palette.surfaceInset,
                    borderColor: active ? palette.primary : palette.border
                  }
                ]}
              >
                <Text style={[styles.chipText, { color: active ? palette.primary : palette.textSecondary }]}>
                  {s.seatId}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <TextInput
          value={customTapUid}
          onChangeText={setCustomTapUid}
          placeholder={`Optional UID override (default: ${boundCard?.name || "Jason"} ${boundCard?.cardLast4 || "D1E6"})`}
          placeholderTextColor={palette.textMuted}
          autoCapitalize="characters"
          style={[styles.input, { backgroundColor: palette.surfaceInset, borderColor: palette.border, color: palette.text }]}
        />

        <View style={styles.row}>
          <Pressable
            disabled={busy}
            onPress={() => handleSimTap(customTapUid || boundCard?.cardUid || REAL_CARDS[0].cardUid)}
            style={({ pressed }) => [styles.amberBtn, { backgroundColor: palette.primary }, pressed && styles.pressed]}
          >
            <Text style={[styles.amberBtnText, { color: palette.primaryText }]}>Tap {simSeatId}</Text>
          </Pressable>
          <Pressable
            disabled={busy}
            onPress={() => handleSimTap("DEADBEEF")}
            style={({ pressed }) => [
              styles.secondaryBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              pressed && styles.pressed
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: palette.text }]}>Unknown Card</Text>
          </Pressable>
        </View>
      </View>

      {/* 3. 操作结果打印框 + 两步确认一键清空全部 12 座 */}
      <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.label, { color: palette.textMuted }]}>CONSOLE</Text>
        <Text
          style={[
            styles.logBox,
            { backgroundColor: palette.surfaceInset, borderColor: palette.border, color: palette.available }
          ]}
        >
          {log}
        </Text>
        <ConfirmActionRow
          confirming={confirmReset}
          busy={busy}
          triggerLabel="Reset All 12 Seats"
          confirmLabel="Confirm Reset All 12"
          busyLabel="Resetting..."
          variant="dangerOutline"
          palette={palette}
          onArm={() => setConfirmReset(true)}
          onConfirm={handleResetAll}
          onCancel={() => setConfirmReset(false)}
        />
      </View>

      {/* 4. 全馆所有人的动态记录（最多显示最近 10 条） */}
      <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.label, { color: palette.textMuted }]}>
          GLOBAL ACTIVITY LOG ({recent.length})
        </Text>
        {recent.length === 0 ? (
          <Text style={[styles.hint, { color: palette.textMuted }]}>No global events recorded yet.</Text>
        ) : (
          recent.slice(0, 10).map((item) => (
            <RecentRow key={String(item.id)} item={item} palette={palette} />
          ))
        )}
      </View>
    </ScrollView>
  );
}

// ==================== 4. 样式 ====================

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  container: { padding: 16, gap: 14, paddingBottom: 36 },
  panel: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 10 },
  panelHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  wsBadge: { flexDirection: "row", alignItems: "center", gap: 6 },
  wsDot: { width: 6, height: 6, borderRadius: 3 },
  wsText: { fontSize: 10, fontWeight: "700", letterSpacing: 0.8 },
  hint: { fontSize: 12 },
  row: { flexDirection: "row", gap: 8 },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  chipText: { fontSize: 12, fontWeight: "700" },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  primaryBtn: { flex: 1, borderRadius: 8, minHeight: 42, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  primaryBtnText: { fontSize: 13, fontWeight: "800" },
  amberBtn: { flex: 1, borderRadius: 8, minHeight: 42, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  amberBtnText: { fontSize: 13, fontWeight: "800" },
  secondaryBtn: { borderWidth: 1, borderRadius: 8, minHeight: 42, paddingHorizontal: 13, alignItems: "center", justifyContent: "center" },
  secondaryBtnText: { fontSize: 12, fontWeight: "700" },
  logBox: { borderWidth: 1, borderRadius: 8, padding: 11, fontSize: 12, fontVariant: ["tabular-nums"] },
  pressed: { opacity: 0.78 }
});

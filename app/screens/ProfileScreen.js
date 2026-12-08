/**
 * Profile 个人页（底部第 3 个标签页）
 *
 * 这个页面能干嘛：
 * 1. 显示当前绑了谁的校园卡（卡号只露最后 4 位保护隐私），点 Switch 可以一键换小组的 6 张实卡，或者手动输入新卡号
 * 2. 切换 Dark（深色） / Light（浅色）两套界面皮肤
 * 3. 提供全 App 唯一的 Debug Console 入口（右边顺便亮个小圆点看服务器连上了没有）
 * 4. 最下面只显示“当前绑卡人自己”的刷卡和离座历史，不混入别人的记录
 */

import React, { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { REAL_CARDS } from "../data/mock";
import { getStateVisual, getWsVisual } from "../theme";
import { RecentRow } from "../components/RecentRow";
import { EmptyView } from "../components/StateView";
import { FeedbackBanner, ScreenHeader } from "../components/CommonUI";

// ==================== 1. 页面主体 ====================

export function ProfileScreen({
  navigation,
  recent,
  boundCard,
  mySeat,
  wsStatus,
  loading,
  colorScheme,
  palette,
  onSetTheme,
  onRefresh,
  onBindCard,
  onUnbindCard
}) {
  // 换卡面板有没有展开、手动输入的卡号和名字、正在提交中、结果提示条
  const [editingCard, setEditingCard] = useState(false);
  const [cardUidInput, setCardUidInput] = useState("");
  const [cardNameInput, setCardNameInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // 只把“名字跟当前绑卡人一样”的记录留下来，不看别人的记录
  const myRecent = boundCard?.name
    ? recent.filter(
        (item) =>
          item.owner
          && String(item.owner).trim().toLowerCase() === boundCard.name.trim().toLowerCase()
      )
    : [];

  // ==================== 2. 点击按钮后干什么 ====================

  // 跳去全 App 唯一的调试控制台
  function openDebug() {
    const root = navigation.getParent();
    if (root) root.navigate("Debug");
    else navigation.navigate("Debug");
  }

  // 点了 6 张预设实卡里的某一张：直接切过去绑定
  async function handleSelectCard(card) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await onBindCard(card.cardUid, card.name);
      setEditingCard(false);
      setFeedback({ ok: true, text: `Active card switched to ${res.user.name} (${res.user.cardLast4}).` });
    } catch (err) {
      setFeedback({ ok: false, text: err.message || "Failed to bind card." });
    } finally {
      setBusy(false);
    }
  }

  // 手动填了卡号和名字后点 Bind Card 提交
  async function handleBindSubmit() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await onBindCard(cardUidInput, cardNameInput);
      setEditingCard(false);
      setCardUidInput("");
      setCardNameInput("");
      setFeedback({ ok: true, text: `Bound card ${res.user.name} (${res.user.cardLast4}).` });
    } catch (err) {
      setFeedback({ ok: false, text: err.message || "Bind failed." });
    } finally {
      setBusy(false);
    }
  }

  // 算出头像首字母、当前座位颜色、和 WebSocket 连线小圆点颜色
  const seatVisual = mySeat ? getStateVisual(mySeat.state, false, palette) : null;
  const wsVisual = getWsVisual(wsStatus, palette);
  const monogram = boundCard?.name ? boundCard.name.trim().charAt(0).toUpperCase() : "?";

  // ==================== 3. 列表上面的卡片区域 ====================

  function renderHeader() {
    return (
      <View>
        {/* 顶部标题 Profile */}
        <ScreenHeader title="Profile" palette={palette} />

        <View style={styles.headerBody}>
          {/* 1. 个人名片卡片：头像首字母 + 姓名 + 卡号后4位 + Switch 切换按钮 */}
          <View style={[styles.readerCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={styles.readerLeft}>
              <View style={[styles.monogram, { backgroundColor: palette.surfaceElevated, borderColor: palette.borderStrong }]}>
                <Text style={[styles.monogramText, { color: palette.text }]}>{monogram}</Text>
              </View>
              <View style={styles.readerInfo}>
                <Text style={[styles.readerName, { color: palette.text }]}>
                  {boundCard ? boundCard.name : "Unbound Reader"}
                </Text>
                <View style={styles.readerMetaRow}>
                  <Text style={[styles.readerMeta, { color: palette.textMuted }]}>
                    {boundCard ? `Card ${boundCard.cardLast4}` : "No card linked"}
                  </Text>
                  {mySeat && seatVisual ? (
                    <Text style={[styles.readerSeatTag, { color: seatVisual.color }]}>
                      {mySeat.seatId} {seatVisual.label}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>

            <Pressable
              onPress={() => {
                setEditingCard(!editingCard);
                if (boundCard) {
                  setCardUidInput(boundCard.cardUid);
                  setCardNameInput(boundCard.name);
                }
              }}
              accessibilityRole="button"
              accessibilityLabel="Switch bound campus card"
              style={({ pressed }) => [
                styles.switchBtn,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                pressed && styles.pressed
              ]}
            >
              <Text style={[styles.switchBtnText, { color: palette.primary }]}>
                {editingCard ? "Close" : "Switch"}
              </Text>
            </Pressable>
          </View>

          {/* 2. 点 Switch 后展开（或还没绑卡时自动展开）：6 张小组实卡快捷按钮 + 手动绑卡输入框 */}
          {editingCard || !boundCard ? (
            <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <View style={styles.chipGrid}>
                {REAL_CARDS.map((card) => {
                  const active = boundCard && boundCard.cardUid === card.cardUid;
                  return (
                    <Pressable
                      key={card.cardUid}
                      disabled={busy}
                      onPress={() => handleSelectCard(card)}
                      style={[
                        styles.cardChip,
                        {
                          backgroundColor: active ? palette.awayBg : palette.surfaceInset,
                          borderColor: active ? palette.primary : palette.border
                        }
                      ]}
                    >
                      <Text style={[styles.cardChipName, { color: active ? palette.primary : palette.text }]}>
                        {card.name}
                      </Text>
                      <Text style={[styles.cardChipUid, { color: palette.textMuted }]}>
                        {card.cardUid.slice(-4)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                placeholder="Card UID (8 / 14 / 20 hex)"
                placeholderTextColor={palette.textMuted}
                autoCapitalize="characters"
                value={cardUidInput}
                onChangeText={setCardUidInput}
                style={[styles.input, { backgroundColor: palette.surfaceInset, borderColor: palette.border, color: palette.text }]}
              />
              <TextInput
                placeholder="Display Name"
                placeholderTextColor={palette.textMuted}
                value={cardNameInput}
                onChangeText={setCardNameInput}
                style={[styles.input, { backgroundColor: palette.surfaceInset, borderColor: palette.border, color: palette.text }]}
              />

              <View style={styles.bindRow}>
                <Pressable
                  disabled={busy}
                  onPress={handleBindSubmit}
                  style={({ pressed }) => [styles.primaryBtn, { backgroundColor: palette.text }, pressed && styles.pressed]}
                >
                  <Text style={[styles.primaryBtnText, { color: palette.background }]}>
                    {busy ? "Binding..." : "Bind Card"}
                  </Text>
                </Pressable>
                {boundCard ? (
                  <Pressable
                    onPress={() => {
                      onUnbindCard();
                      setEditingCard(false);
                    }}
                    style={({ pressed }) => [
                      styles.unbindBtn,
                      { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                      pressed && styles.pressed
                    ]}
                  >
                    <Text style={[styles.unbindBtnText, { color: palette.textSecondary }]}>Unbind</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}

          <FeedbackBanner feedback={feedback} palette={palette} />

          {/* 3. 深色 / 浅色外观切换 */}
          <View style={[styles.settingRow, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.settingTitle, { color: palette.text }]}>Appearance</Text>
            <View style={[styles.themeRail, { backgroundColor: palette.surfaceInset, borderColor: palette.border }]}>
              <Pressable
                onPress={() => onSetTheme("dark")}
                accessibilityRole="button"
                accessibilityLabel="Switch to dark theme"
                style={[styles.themeOpt, colorScheme === "dark" && { backgroundColor: palette.surfaceElevated }]}
              >
                <Text style={[styles.themeOptText, { color: colorScheme === "dark" ? palette.text : palette.textMuted }]}>
                  Dark
                </Text>
              </Pressable>
              <Pressable
                onPress={() => onSetTheme("light")}
                accessibilityRole="button"
                accessibilityLabel="Switch to light theme"
                style={[styles.themeOpt, colorScheme === "light" && { backgroundColor: palette.surface }]}
              >
                <Text style={[styles.themeOptText, { color: colorScheme === "light" ? palette.text : palette.textMuted }]}>
                  Light
                </Text>
              </Pressable>
            </View>
          </View>

          {/* 4. 调试控制台唯一入口（右侧顺带看实时连接状态 Live / Syncing / Offline） */}
          <Pressable
            onPress={openDebug}
            accessibilityRole="button"
            accessibilityLabel="Open Debug Console"
            style={({ pressed }) => [
              styles.settingRow,
              { backgroundColor: palette.surface, borderColor: palette.border },
              pressed && styles.pressed
            ]}
          >
            <Text style={[styles.settingTitle, { color: palette.text }]}>Debug Console</Text>
            <View style={styles.debugRight}>
              <View style={[styles.wsDot, { backgroundColor: wsVisual.color }]} />
              <Text style={[styles.wsLabel, { color: palette.textSecondary }]}>{wsVisual.label}</Text>
              <Text style={[styles.chevron, { color: palette.textMuted }]}>&gt;</Text>
            </View>
          </Pressable>

          {/* 有个人记录时，显示 Activity 小标题 */}
          {myRecent.length > 0 ? (
            <Text style={[styles.activityTitle, { color: palette.textSecondary }]}>Activity</Text>
          ) : null}
        </View>
      </View>
    );
  }

  // ==================== 4. 个人历史记录列表 ====================

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={["top"]}>
      <FlatList
        data={myRecent}
        keyExtractor={(item) => String(item.id)}
        refreshing={loading}
        onRefresh={onRefresh}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={
          <EmptyView
            title={boundCard ? `No activity for ${boundCard.name}` : "No card linked"}
            subtitle={
              boundCard
                ? "Your check-ins, away timers, and releases will appear here."
                : "Bind your campus card above to view your personal history."
            }
            palette={palette}
          />
        }
        renderItem={({ item }) => <RecentRow item={item} palette={palette} hideOwner />}
        contentContainerStyle={styles.listContainer}
      />
    </SafeAreaView>
  );
}

// ==================== 5. 样式 ====================

const styles = StyleSheet.create({
  safe: { flex: 1 },
  listContainer: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 24 },
  headerBody: { gap: 14, marginBottom: 14 },
  readerCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  readerLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  monogram: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  monogramText: { fontSize: 17, fontWeight: "800" },
  readerInfo: { flex: 1, gap: 3 },
  readerName: { fontSize: 16, fontWeight: "800" },
  readerMetaRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  readerMeta: { fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  readerSeatTag: { fontSize: 11, fontWeight: "700" },
  switchBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  switchBtnText: { fontSize: 12, fontWeight: "700" },
  panel: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 10 },
  chipGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cardChip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8 },
  cardChipName: { fontSize: 12, fontWeight: "700" },
  cardChipUid: { fontSize: 11, fontWeight: "600", fontVariant: ["tabular-nums"] },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  bindRow: { flexDirection: "row", gap: 8 },
  primaryBtn: { flex: 1, borderRadius: 8, minHeight: 44, alignItems: "center", justifyContent: "center" },
  primaryBtnText: { fontSize: 13, fontWeight: "800" },
  unbindBtn: { borderWidth: 1, borderRadius: 8, minHeight: 44, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  unbindBtnText: { fontSize: 12, fontWeight: "700" },
  settingRow: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 15,
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  settingTitle: { fontSize: 14, fontWeight: "700" },
  themeRail: { flexDirection: "row", borderWidth: 1, borderRadius: 8, padding: 3, gap: 3 },
  themeOpt: { paddingHorizontal: 13, paddingVertical: 6, borderRadius: 6 },
  themeOptText: { fontSize: 12, fontWeight: "700" },
  debugRight: { flexDirection: "row", alignItems: "center", gap: 7 },
  wsDot: { width: 6, height: 6, borderRadius: 3 },
  wsLabel: { fontSize: 11, fontWeight: "700" },
  chevron: { fontSize: 14, fontWeight: "700", marginLeft: 2 },
  activityTitle: { fontSize: 13, fontWeight: "700", marginTop: 6 },
  pressed: { opacity: 0.78 }
});

/**
 * Library 首页（找座位的主界面，底部第 1 个标签页）
 *
 * 这个页面能干嘛：
 * 1. 最上面是 Library 大标题、切换黑白皮肤的按钮，和两行问候语（比如 Good morning, Cooper）
 * 2. 如果图书馆里有人正在被“查岗”，顶部会自动弹一条红色提示，点它就能直接跳过去看
 * 3. 中间可以切换 A / B / C 三个区，还能按 全部 / 空位 / 暂离 / 查岗 筛选
 * 4. 下面用 2 列网格画出所有座位，点任意座位卡只传一个座位号 { seatId } 进详情页
 */

import React, { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { computeCounts, formatCountdown, getGreetingByHour, isMySeat } from "../data/mock";
import { SeatCard } from "../components/SeatCard";
import { EmptyView, ErrorView, LoadingView } from "../components/StateView";
import { ScreenHeader, ThemeToggleButton } from "../components/CommonUI";

// ==================== 1. 页面主体 ====================

export function ZoneScreen({
  navigation,
  seats,
  zones,
  config,
  boundCard,
  loading,
  error,
  nowMs,
  colorScheme,
  palette,
  onRefresh,
  onToggleTheme
}) {
  // 只管这个页面自己用的两个选项：当前在看哪个区（默认 A 区）、按哪种状态筛选（默认全部）
  const [selectedZone, setSelectedZone] = useState("A");
  const [stateFilter, setStateFilter] = useState("ALL");

  // 四个筛选按钮的配置（显示名字和选中后的数字颜色）
  const filters = [
    { key: "ALL", label: "All", color: palette.text },
    { key: "AVAILABLE", label: "Open", color: palette.available },
    { key: "AWAY", label: "Away", color: palette.away },
    { key: "VERIFY", label: "Verify", color: palette.verify }
  ];

  // 从全部 12 个座位里，筛出当前区的座位、全馆正在查岗的座位、以及当前筛选结果
  const zoneSeats = seats.filter((s) => s.zone === selectedZone);
  const verifyingGlobal = seats.filter((s) => s.state === "VERIFY");
  const zoneCounts = computeCounts(zoneSeats);
  const filteredSeats = stateFilter === "ALL"
    ? zoneSeats
    : zoneSeats.filter((s) => s.state === stateFilter);

  // 根据按钮类型，拿到对应的座位数量
  function getFilterCount(key) {
    if (key === "ALL") return zoneCounts.total;
    if (key === "AVAILABLE") return zoneCounts.free;
    if (key === "AWAY") return zoneCounts.away;
    if (key === "VERIFY") return zoneCounts.verify;
    return 0;
  }

  // 连不上服务器时，点按钮直接跳去调试页改服务器 IP
  function openServerSettings() {
    const root = navigation.getParent()?.getParent();
    if (root) root.navigate("Debug");
    else navigation.navigate("Debug");
  }

  // 按当前几点钟拿到早上好 / 下午好 / 晚上好
  const greeting = getGreetingByHour(nowMs);

  // ==================== 2. 列表最上面的头部区域 ====================

  function renderHeader() {
    return (
      <View style={styles.headerContent}>
        {/* 顶部标题 Library + 右边切换黑白主题的按钮 */}
        <ScreenHeader
          title="Library"
          palette={palette}
          right={
            <ThemeToggleButton
              colorScheme={colorScheme}
              palette={palette}
              onToggle={onToggleTheme}
            />
          }
        />

        {/* 两行问候语：第一行小字问好，第二行大字显示绑卡人的名字 */}
        <View style={styles.greetingBlock}>
          <Text style={[styles.greetingLine1, { color: palette.textMuted }]}>
            {boundCard ? `${greeting},` : greeting}
          </Text>
          <Text style={[styles.greetingLine2, { color: palette.text }]}>
            {boundCard ? boundCard.name : "Welcome back"}
          </Text>
        </View>

        {/* 全馆查岗提醒条：只要馆里有任何一个座位正在查岗，就在这里露头，点一下直达详情页 */}
        {verifyingGlobal.length > 0 ? (
          <Pressable
            onPress={() => navigation.navigate("SeatDetail", { seatId: verifyingGlobal[0].seatId })}
            accessibilityRole="button"
            accessibilityLabel={`Open verifying seat ${verifyingGlobal[0].seatId}`}
            style={[
              styles.verifyStrip,
              { backgroundColor: palette.verifyBg, borderColor: palette.verify }
            ]}
          >
            <View style={styles.verifyLeft}>
              <View style={[styles.verifyDot, { backgroundColor: palette.verify }]} />
              <Text style={[styles.verifyTitle, { color: palette.text }]}>
                Verify {verifyingGlobal[0].seatId}
              </Text>
              <Text style={[styles.verifySub, { color: palette.textSecondary }]}>
                {verifyingGlobal[0].owner?.name || ""}
              </Text>
            </View>
            <Text style={[styles.verifyTimer, { color: palette.verify }]}>
              {formatCountdown(verifyingGlobal[0].verifyDeadline, nowMs)}
            </Text>
          </Pressable>
        ) : null}

        {/* A / B / C 三个区的切换栏 */}
        <View style={[styles.zoneRail, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          {zones.map((z) => {
            const active = z.id === selectedZone;
            return (
              <Pressable
                key={z.id}
                onPress={() => {
                  // 换区时顺便把状态筛选重置回“全部”，免得新区域什么都不显示
                  setSelectedZone(z.id);
                  setStateFilter("ALL");
                }}
                accessibilityRole="button"
                accessibilityLabel={`Switch to Zone ${z.id}`}
                style={[styles.zoneTab, active && { backgroundColor: palette.surfaceElevated }]}
              >
                <Text style={[styles.zoneTabText, { color: active ? palette.text : palette.textMuted }]}>
                  Zone {z.id}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 四个数字小方块：既看数量，又能当筛选按钮点 */}
        <View style={styles.filterRow}>
          {filters.map((f) => {
            const active = stateFilter === f.key;
            const count = getFilterCount(f.key);
            return (
              <Pressable
                key={f.key}
                onPress={() => setStateFilter(f.key)}
                accessibilityRole="button"
                accessibilityLabel={`Filter by ${f.label}`}
                style={[
                  styles.filterItem,
                  {
                    backgroundColor: active ? palette.surfaceElevated : palette.surface,
                    borderColor: active ? palette.borderStrong : palette.border
                  }
                ]}
              >
                <Text
                  style={[
                    styles.filterCount,
                    { color: active ? f.color : count > 0 ? palette.text : palette.textMuted }
                  ]}
                >
                  {count}
                </Text>
                <Text
                  style={[
                    styles.filterLabel,
                    { color: active ? palette.textSecondary : palette.textMuted }
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 如果以前已经拿到过座位，但刚刚手动刷新失败，就在这里贴个小红条让用户点重试 */}
        {error && zoneSeats.length > 0 ? (
          <View style={[styles.inlineWarn, { backgroundColor: palette.verifyBg, borderColor: palette.verify }]}>
            <Text style={[styles.inlineWarnText, { color: palette.verifyTextSoft }]} numberOfLines={2}>
              {error}
            </Text>
            <Pressable onPress={onRefresh} accessibilityLabel="Retry sync">
              <Text style={[styles.inlineRetry, { color: palette.text }]}>Retry</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  }

  // ==================== 3. 页面三种状态与 2×2 座位网格 ====================

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={["top"]}>
      {/* 情况 1：刚进 App 还在连服务器，一个座位都没拿到 -> 显示转圈加载 */}
      {loading && seats.length === 0 ? (
        <View style={styles.container}>
          {renderHeader()}
          <LoadingView message="Connecting to SeatTap server..." palette={palette} />
        </View>
      ) : /* 情况 2：连服务器失败且手头没数据 -> 显示报错卡片和“去改服务器地址”按钮 */
      error && seats.length === 0 ? (
        <View style={styles.container}>
          {renderHeader()}
          <ErrorView
            message={error}
            onRetry={onRefresh}
            secondaryLabel="Server Settings"
            onSecondary={openServerSettings}
            palette={palette}
          />
        </View>
      ) : (
        /* 情况 3：正常显示 2 列座位格子，支持下拉刷新 */
        <FlatList
          data={filteredSeats}
          numColumns={2}
          keyExtractor={(item) => item.seatId}
          ListHeaderComponent={renderHeader}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.gridContent}
          refreshing={loading}
          onRefresh={onRefresh}
          ListEmptyComponent={
            <EmptyView
              title={stateFilter === "ALL" ? "No seats found" : `No ${stateFilter.toLowerCase()} seats`}
              subtitle={
                stateFilter === "ALL"
                  ? "Pull down to sync with Node-RED."
                  : "Switch filter to view all desks in this zone."
              }
              actionLabel={stateFilter === "ALL" ? "Refresh" : "Show All"}
              onAction={stateFilter === "ALL" ? onRefresh : () => setStateFilter("ALL")}
              palette={palette}
            />
          }
          renderItem={({ item }) => (
            <SeatCard
              seat={item}
              nowMs={nowMs}
              config={config}
              palette={palette}
              isMine={isMySeat(item, boundCard)}
              onPress={() => navigation.navigate("SeatDetail", { seatId: item.seatId })}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

// ==================== 4. 样式 ====================

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 16, paddingTop: 20 },
  headerContent: { marginBottom: 4 },
  greetingBlock: { gap: 3, marginBottom: 16 },
  greetingLine1: { fontSize: 13, lineHeight: 16, fontWeight: "500" },
  greetingLine2: { fontSize: 21, lineHeight: 26, fontWeight: "700", letterSpacing: -0.3 },
  verifyStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14
  },
  verifyLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  verifyDot: { width: 6, height: 6, borderRadius: 3 },
  verifyTitle: { fontSize: 12, fontWeight: "800" },
  verifySub: { fontSize: 12, fontWeight: "500" },
  verifyTimer: { fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] },
  zoneRail: {
    flexDirection: "row",
    borderRadius: 8,
    borderWidth: 1,
    padding: 3,
    gap: 3,
    marginBottom: 12
  },
  zoneTab: {
    flex: 1,
    minHeight: 36,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center"
  },
  zoneTabText: { fontSize: 12, fontWeight: "700" },
  filterRow: { flexDirection: "row", gap: 8 },
  filterItem: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "flex-start",
    gap: 2
  },
  filterCount: { fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
  filterLabel: { fontSize: 9.5, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase" },
  gridContent: { paddingHorizontal: 16, paddingTop: 20, gap: 10, paddingBottom: 24 },
  gridRow: { gap: 10 },
  inlineWarn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 12,
    gap: 8
  },
  inlineWarnText: { fontSize: 12, flex: 1 },
  inlineRetry: { fontSize: 12, fontWeight: "700" }
});

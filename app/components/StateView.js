/**
 * 3 种提示卡片（老师要求必做：加载中、报错重试、没数据时的友好提示）
 *
 * 1. LoadingView - 刚连服务器转圈圈时显示
 * 2. ErrorView   - 服务器没开或连不上时显示，带“重试”和“去改地址”按钮
 * 3. EmptyView   - 没出错，只是刚好没数据（比如你还没占座）时显示
 */

import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

// ==================== 1. 转圈加载中 ====================

export function LoadingView({ message = "Connecting...", palette }) {
  return (
    <View style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <ActivityIndicator size="small" color={palette.textSecondary} />
      <Text style={[styles.title, { color: palette.text }]}>{message}</Text>
    </View>
  );
}

// ==================== 2. 连不上服务器（带重试按钮） ====================

export function ErrorView({ message, onRetry, secondaryLabel, onSecondary, palette }) {
  return (
    <View style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <View style={[styles.errorDot, { backgroundColor: palette.verify }]} />
      <Text style={[styles.title, { color: palette.text }]}>Server Unreachable</Text>
      <Text style={[styles.desc, { color: palette.textSecondary }]}>
        {message || "Unable to connect to Node-RED."}
      </Text>
      <View style={styles.btnRow}>
        {onRetry ? (
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="Retry connection"
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: palette.text },
              pressed && styles.pressed
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.background }]}>Retry</Text>
          </Pressable>
        ) : null}
        {onSecondary ? (
          <Pressable
            onPress={onSecondary}
            accessibilityRole="button"
            accessibilityLabel={secondaryLabel || "Server Settings"}
            style={({ pressed }) => [
              styles.secondaryBtn,
              { borderColor: palette.borderStrong, backgroundColor: palette.surfaceElevated },
              pressed && styles.pressed
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: palette.text }]}>
              {secondaryLabel || "Server Settings"}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// ==================== 3. 暂时没数据（正常情况，不是报错） ====================

export function EmptyView({ title = "Nothing here", subtitle, actionLabel, onAction, palette }) {
  return (
    <View style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
      {subtitle ? <Text style={[styles.desc, { color: palette.textSecondary }]}>{subtitle}</Text> : null}
      {onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel || "Continue"}
          style={({ pressed }) => [
            styles.secondaryBtn,
            { borderColor: palette.borderStrong, backgroundColor: palette.surfaceElevated },
            pressed && styles.pressed
          ]}
        >
          <Text style={[styles.secondaryBtnText, { color: palette.text }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ==================== 4. 样式 ====================

const styles = StyleSheet.create({
  box: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 24,
    paddingVertical: 26,
    gap: 10
  },
  errorDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center"
  },
  desc: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
    maxWidth: 280
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6
  },
  primaryBtn: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 8,
    minHeight: 40,
    justifyContent: "center"
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: "700"
  },
  secondaryBtn: {
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
    minHeight: 40,
    justifyContent: "center"
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: "600"
  },
  pressed: {
    opacity: 0.78
  }
});

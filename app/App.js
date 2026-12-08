/**
 * App 总入口（整个软件的“大脑”和导航地图）
 *
 * 看懂这个文件就看懂了 80% 的 App：
 * 1. 所有页面共用的数据（12 个座位、最近记录、当前绑的卡、深浅色主题）全放在这里统一管。
 * 2. 下面 5 个 useEffect 负责自动干活：读本地记录、存本地记录、每秒跳钟、连服务器、断线自动兜底刷新。
 * 3. 把数据和按钮回调传给 3 个底部 Tab（Library / My Seat / Profile）以及详情页、Debug 页。
 */

import React, { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { getTheme } from "./theme";
import { DEFAULT_CONFIG, REAL_CARDS, ZONES, cleanCardUid, isValidCardUid } from "./data/mock";
import * as api from "./services/api";
import { connectSeatWs } from "./services/ws";
import { TabIcon } from "./components/CommonUI";
import { ZoneScreen } from "./screens/ZoneScreen";
import { SeatDetailScreen } from "./screens/SeatDetailScreen";
import { MySeatScreen } from "./screens/MySeatScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { DebugScreen } from "./screens/DebugScreen";

// ==================== 1. 常量与导航骨架 ====================

const STORAGE_KEY = "seattap_v2_live_prefs";       // 存手机本地缓存用的名字
const FALLBACK_LAN_URL = "http://192.168.228.18:1880"; // 手机端默认连的电脑地址

const RootStack = createNativeStackNavigator();    // 最外层：主页面 <-> Debug 调试页
const LibraryStackNav = createNativeStackNavigator(); // Library 里面：座位网格 -> 座位详情页
const Tab = createBottomTabNavigator();            // 底部 3 个 Tab

// 如果是在浏览器里打开的，直接用浏览器网址里的电脑 IP + 1880，省得每次手填 IP
function detectDefaultServerUrl() {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.hostname) {
    const host = window.location.hostname;
    if (host && host !== "0.0.0.0") return `http://${host}:1880`;
  }
  return FALLBACK_LAN_URL;
}

// ==================== 2. 自己画的底部导航栏 ====================

// 系统自带底栏在电脑浏览器里容易把下面几个字截掉一半，所以自己用 Flex 居中画了一条，手机电脑都整齐
function CustomTabBar({ state, navigation, palette }) {
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === "web" ? 10 : Math.max(10, insets.bottom);

  return (
    <View
      style={[
        styles.tabBar,
        { backgroundColor: palette.surface, borderTopColor: palette.border, paddingBottom: bottomPad }
      ]}
    >
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        return (
          <Pressable
            key={route.key}
            onPress={() => {
              if (!focused) navigation.navigate(route.name);
            }}
            accessibilityRole="tab"
            accessibilityState={focused ? { selected: true } : {}}
            accessibilityLabel={route.name}
            style={({ pressed }) => [styles.tabItem, pressed && styles.tabPressed]}
          >
            <TabIcon name={route.name} focused={focused} palette={palette} />
            <Text style={[styles.tabLabel, { color: focused ? palette.text : palette.textMuted }]}>
              {route.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ==================== 3. 主体逻辑（所有数据和自动任务都在这里） ====================

function AppContent() {
  const defaultServerUrl = detectDefaultServerUrl();
  const { width, height } = useWindowDimensions();

  // ---- 3.1 整个 App 共用的数据 ----
  const [hydrated, setHydrated] = useState(false);      // 本地缓存读完了没有
  const [colorScheme, setColorScheme] = useState("dark"); // 当前是深色还是亮色
  const [serverUrl, setServerUrl] = useState(defaultServerUrl); // Node-RED 地址
  const [boundCard, setBoundCard] = useState({          // 当前登录/绑定的校园卡
    cardUid: REAL_CARDS[0].cardUid,
    userId: REAL_CARDS[0].userId,
    name: REAL_CARDS[0].name,
    cardLast4: REAL_CARDS[0].cardUid.slice(-4)
  });

  const [zones, setZones] = useState(ZONES);            // A/B/C 三个区
  const [seats, setSeats] = useState([]);               // 12 个座位的实时列表
  const [recent, setRecent] = useState([]);             // 最近 20 条刷卡/暂离记录
  const [config, setConfig] = useState(DEFAULT_CONFIG); // 服务器下发的倒计时规则
  const [clockOffset, setClockOffset] = useState(0);    // 手机和电脑的时间差（用来对齐倒计时）
  const [loading, setLoading] = useState(true);         // 正在加载中
  const [error, setError] = useState(null);             // 报错文字（没报错就是 null）
  const [wsStatus, setWsStatus] = useState("connecting"); // 实时通道连接状态
  const [nowTick, setNowTick] = useState(() => Date.now()); // 每秒跳一次的当前时间

  const palette = getTheme(colorScheme);
  const nowMs = nowTick + clockOffset;

  // 从 12 个座位里找找看：我现在有没有正在坐哪个座位
  const mySeat = boundCard?.userId
    ? seats.find((s) => s.owner && s.owner.userId === boundCard.userId) || null
    : null;

  // ---- 3.2 收到服务器数据后，怎么更新页面 ----

  // 收到“全部 12 个座位”的完整数据时，整批替换掉页面数据
  function applySnapshot(data) {
    if (!data || !Array.isArray(data.seats)) return;
    if (typeof data.serverTime === "number") setClockOffset(data.serverTime - Date.now());
    if (Array.isArray(data.zones) && data.zones.length > 0) setZones(data.zones);
    setSeats(data.seats);
    setRecent(Array.isArray(data.recent) ? data.recent : []);
    if (data.config) setConfig(data.config);
  }

  // 收到“某 1 个座位变了”的推送时，只替换那 1 个座位（而且只认版本号更新的消息，防止旧消息把新的盖掉）
  function mergeSeat(incomingSeat, recentItem, reason, serverTime) {
    if (!incomingSeat) return;
    if (typeof serverTime === "number") setClockOffset(serverTime - Date.now());
    setSeats((prev) =>
      prev.map((s) =>
        s.seatId === incomingSeat.seatId && incomingSeat.version >= s.version ? incomingSeat : s
      )
    );
    if (reason === "RESET") {
      setRecent([]);
    } else if (recentItem && recentItem.id !== undefined) {
      // 把新发生的动态插到列表最上面，最多留 20 条
      setRecent((prev) =>
        prev.some((r) => r.id === recentItem.id) ? prev : [recentItem, ...prev].slice(0, 20)
      );
    }
  }

  // 手动下拉刷新，或者刚打开 App 时，向服务器要一遍全部座位
  async function refreshSeats() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getSeats(serverUrl);
      applySnapshot(data);
    } catch (err) {
      setError(err.message || "Unable to reach SeatTap server.");
    } finally {
      setLoading(false);
    }
  }

  // ---- 3.3 5 个自动运行的后台任务（useEffect） ----

  // 任务 1：刚打开 App 时，把上次选的主题、服务器地址、绑过的卡从手机里读出来
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw || !active) return;
        const saved = JSON.parse(raw);
        if (saved.colorScheme === "dark" || saved.colorScheme === "light") setColorScheme(saved.colorScheme);
        if (typeof saved.serverUrl === "string" && saved.serverUrl.trim()) setServerUrl(saved.serverUrl.trim());
        if (saved.boundCard === null || saved.boundCard?.cardUid) setBoundCard(saved.boundCard);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => { active = false; };
  }, []);

  // 任务 2：只要改了主题、服务器地址或换了卡，就自动存进手机，下次打开不会丢
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ colorScheme, serverUrl, boundCard })).catch(() => {});
  }, [hydrated, colorScheme, serverUrl, boundCard]);

  // 任务 3：每隔 1 秒滴答一下，这样页面上的正计时和倒计时就会每秒自己跳动
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // 任务 4：启动好或改了服务器地址后，立刻拉一次数据并连上实时推送（WebSocket）
  useEffect(() => {
    if (!hydrated) return;
    refreshSeats();
    const closeWs = connectSeatWs(
      serverUrl,
      (msg) => {
        if (msg.type === "snapshot") {
          setError(null);
          setLoading(false);
          applySnapshot(msg);
        } else if (msg.type === "seat" && msg.seat) {
          mergeSeat(msg.seat, msg.recentItem, msg.reason, msg.serverTime);
        }
      },
      (status) => setWsStatus(status)
    );
    return () => closeWs();
  }, [hydrated, serverUrl]);

  // 任务 5：保险机制——如果实时通道断了，就每 5 秒自动问一次服务器，连上后自动停掉
  useEffect(() => {
    if (!hydrated || wsStatus === "connected") return;
    const id = setInterval(() => {
      api.getSeats(serverUrl).then(applySnapshot).catch(() => {});
    }, 5000);
    return () => clearInterval(id);
  }, [hydrated, serverUrl, wsStatus]);

  // ---- 3.4 交给各个页面去点的按钮动作 ----

  // 绑卡 / 换卡（切换账号后自动同步该用户保存的深浅主题）
  async function handleBindCard(rawUid, rawName) {
    const uid = cleanCardUid(rawUid);
    if (!isValidCardUid(uid)) throw new Error("Card UID must be 8, 14, or 20 hex characters.");
    const res = await api.bindCard(serverUrl, uid, rawName);
    setBoundCard({
      cardUid: uid,
      userId: res.user.userId,
      name: res.user.name,
      cardLast4: res.user.cardLast4
    });
    if (res.user?.theme === "dark" || res.user?.theme === "light") {
      setColorScheme(res.user.theme);
    }
    if (res.seat) mergeSeat(res.seat, null, null, res.serverTime);
    return res;
  }

  // 开始暂离倒计时
  async function handleStartAway(seatId, minutes, reason) {
    if (!boundCard?.cardUid) throw new Error("Bind your campus card first.");
    const res = await api.setAway(serverUrl, seatId, minutes, reason, boundCard.cardUid);
    mergeSeat(res.seat, null, null, res.serverTime);
    return res;
  }

  // 对他人座位发起查岗
  async function handleRequestVerify(seatId) {
    const res = await api.requestVerify(serverUrl, seatId, boundCard?.cardUid);
    mergeSeat(res.seat, null, null, res.serverTime);
    return res;
  }

  // 主动释放自己的座位
  async function handleReleaseSeat(seatId) {
    const res = await api.releaseSeat(serverUrl, seatId, boundCard?.cardUid);
    mergeSeat(res.seat, null, null, res.serverTime);
    return res;
  }

  // Debug 页模拟刷卡
  async function handleSimTap(seatId, rawUid) {
    const res = await api.debugTap(serverUrl, seatId, cleanCardUid(rawUid));
    if (res.seat) mergeSeat(res.seat, null, null, res.serverTime);
    return res;
  }

  // Debug 页一键清空全部 12 座
  async function handleResetAll() {
    const res = await api.debugReset(serverUrl);
    await refreshSeats();
    return res;
  }

  // 切换深色 / 亮色：把偏好绑定到当前绑卡用户，只同步刷新自己正在坐的桌牌
  function handleSetTheme(nextTheme) {
    const clean = nextTheme === "light" ? "light" : "dark";
    setColorScheme(clean);
    if (boundCard?.cardUid) {
      api.setTheme(serverUrl, clean, boundCard.cardUid).catch(() => {});
    }
  }

  function handleToggleTheme() {
    handleSetTheme(colorScheme === "dark" ? "light" : "dark");
  }

  // ==================== 4. 把 5 个页面装进导航里 ====================

  const baseNav = palette.isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...baseNav,
    colors: {
      ...baseNav.colors,
      primary: palette.text,
      background: palette.background,
      card: palette.surface,
      text: palette.text,
      border: palette.border
    }
  };

  const stackOptions = {
    headerStyle: { backgroundColor: palette.background },
    headerTintColor: palette.text,
    headerShadowVisible: false,
    headerTitleStyle: { fontSize: 15, fontWeight: "700" },
    contentStyle: { backgroundColor: palette.background }
  };

  const navTree = (
    <>
      <StatusBar style={palette.isDark ? "light" : "dark"} />
      <NavigationContainer theme={navTheme}>
        <RootStack.Navigator screenOptions={stackOptions}>
          <RootStack.Screen name="MainTabs" options={{ headerShown: false }}>
            {() => (
              <Tab.Navigator
                screenOptions={{ headerShown: false }}
                tabBar={(tabProps) => <CustomTabBar {...tabProps} palette={palette} />}
              >
                {/* 第 1 个 Tab：Library（里面套了一层详情页跳转） */}
                <Tab.Screen name="Library">
                  {() => (
                    <LibraryStackNav.Navigator screenOptions={stackOptions}>
                      <LibraryStackNav.Screen name="ZoneList" options={{ headerShown: false }}>
                        {(props) => (
                          <ZoneScreen
                            {...props}
                            seats={seats}
                            zones={zones}
                            config={config}
                            boundCard={boundCard}
                            loading={loading}
                            error={error}
                            nowMs={nowMs}
                            colorScheme={colorScheme}
                            palette={palette}
                            onRefresh={refreshSeats}
                            onToggleTheme={handleToggleTheme}
                          />
                        )}
                      </LibraryStackNav.Screen>
                      <LibraryStackNav.Screen
                        name="SeatDetail"
                        options={({ route }) => ({ title: `Seat ${route.params?.seatId || ""}` })}
                      >
                        {(props) => (
                          <SeatDetailScreen
                            {...props}
                            seats={seats}
                            config={config}
                            boundCard={boundCard}
                            nowMs={nowMs}
                            palette={palette}
                            onRequestVerify={handleRequestVerify}
                            onReleaseSeat={handleReleaseSeat}
                          />
                        )}
                      </LibraryStackNav.Screen>
                    </LibraryStackNav.Navigator>
                  )}
                </Tab.Screen>

                {/* 第 2 个 Tab：My Seat（管我自己的座位） */}
                <Tab.Screen name="My Seat">
                  {(props) => (
                    <MySeatScreen
                      {...props}
                      boundCard={boundCard}
                      mySeat={mySeat}
                      config={config}
                      nowMs={nowMs}
                      colorScheme={colorScheme}
                      palette={palette}
                      onToggleTheme={handleToggleTheme}
                      onStartAway={handleStartAway}
                      onReleaseSeat={handleReleaseSeat}
                    />
                  )}
                </Tab.Screen>

                {/* 第 3 个 Tab：Profile（换卡、切亮暗色、个人记录、进调试页） */}
                <Tab.Screen name="Profile">
                  {(props) => (
                    <ProfileScreen
                      {...props}
                      recent={recent}
                      boundCard={boundCard}
                      mySeat={mySeat}
                      wsStatus={wsStatus}
                      loading={loading}
                      colorScheme={colorScheme}
                      palette={palette}
                      onSetTheme={handleSetTheme}
                      onRefresh={refreshSeats}
                      onBindCard={handleBindCard}
                      onUnbindCard={() => setBoundCard(null)}
                    />
                  )}
                </Tab.Screen>
              </Tab.Navigator>
            )}
          </RootStack.Screen>

          {/* 独立调试页（只在 Profile 里有一个入口能进来） */}
          <RootStack.Screen name="Debug" options={{ title: "Debug Console" }}>
            {(props) => (
              <DebugScreen
                {...props}
                seats={seats}
                recent={recent}
                boundCard={boundCard}
                serverUrl={serverUrl}
                defaultServerUrl={defaultServerUrl}
                wsStatus={wsStatus}
                palette={palette}
                onSaveServerUrl={setServerUrl}
                onTestHealth={(url) => api.getHealth(url)}
                onRefresh={refreshSeats}
                onSimTap={handleSimTap}
                onResetAll={handleResetAll}
              />
            )}
          </RootStack.Screen>
        </RootStack.Navigator>
      </NavigationContainer>
    </>
  );

  // ==================== 5. 电脑浏览器显示成手机比例，手机直接全屏 ====================

  if (Platform.OS === "web") {
    if (width < 520) {
      return (
        <View style={{ width: "100%", height: height || "100vh", backgroundColor: palette.background, overflow: "hidden" }}>
          {navTree}
        </View>
      );
    }
    const shellHeight = Math.min(Math.max(580, height - 32), 800);
    return (
      <View style={[styles.webBackdrop, { height: height || "100vh", backgroundColor: palette.webBackdrop }]}>
        <View
          style={[
            styles.webPhoneShell,
            { height: shellHeight, backgroundColor: palette.background, borderColor: palette.webShellBorder }
          ]}
        >
          {navTree}
        </View>
      </View>
    );
  }

  return navTree;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

// ==================== 6. 样式 ====================

const styles = StyleSheet.create({
  webBackdrop: { width: "100%", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  webPhoneShell: { width: 396, borderRadius: 24, borderWidth: 1, overflow: "hidden" },
  tabBar: { flexDirection: "row", borderTopWidth: 1, paddingTop: 10, paddingHorizontal: 8 },
  tabItem: { flex: 1, alignItems: "center", justifyContent: "center", gap: 5, minHeight: 44 },
  tabPressed: { opacity: 0.7 },
  tabLabel: { fontSize: 11, lineHeight: 14, fontWeight: "700", letterSpacing: 0.3, includeFontPadding: false }
});

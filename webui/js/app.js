/* =============================================================
 * IIoT 中控框架 — 前端主程序 v2.1
 * -------------------------------------------------------------
 * 核心能力：
 *  1. 设备注册表驱动：数据设备 / 控制设备 / 边缘节点，统一增删改查
 *  2. 多协议接入：本地模拟(Sim) / MQTT over WebSocket / Modbus 网关(预留)
 *  3. 智能分页：设备多了自动/经 AI 创建「数据采集」「控制台」页面，
 *     设备少时保持单屏总览（demo-real DataV 观感）
 *  4. hash 路由多页面 + 吸顶导航栏 + 悬浮导航坞
 *  5. 联动规则引擎（IF 数据阈值 THEN 执行器，可自动执行）
 *  6. AI 界面重构（本地排版引擎模拟云端大模型：页面规划 + 提示词）
 * ============================================================= */
"use strict";

/* ================= 0. 常量与配置 ================= */
const REFRESH_INTERVAL_MS = 1000;       // 模拟数据刷新周期
const TREND_MAX = 64;                    // 趋势图最大点数
const OVERVIEW_MAX_EXTRA_SENSORS = 4;    // 单屏总览最多附加的数据设备数
const OVERVIEW_MAX_EXTRA_ACTUATORS = 2;  // 单屏总览最多附加的执行器数
// 总览能舒适容纳「1 台内置 + 上述附加数」；超过就自动创建 数据采集/控制台 页
const PAGE_THRESHOLDS = {
  data: OVERVIEW_MAX_EXTRA_SENSORS + 1,  // 5：超过 5 台数据设备 → 数据采集页
  ctrl: OVERVIEW_MAX_EXTRA_ACTUATORS + 1, // 3：超过 3 台控制设备 → 控制台页
};
const PAGE_RENDER_CHUNK = 40;            // 分页页面每批渲染数量
const STORAGE_KEYS = {
  registry: "iiot.registry.v2",
  rules: "iiot.rules.v2",
  dynPages: "iiot.dynPages.v1",
  ovOverride: "iiot.aiOverview.v1",
};
const DASHBOARD_VERSION = "v2.1.0-fw";
const FEATURED_SENSOR_ID = "sensor_10in1";
const FEATURED_ACTUATOR_ID = "actuator_aimo";
const COIL_ORDER = ["buzzer", "green", "yellow", "red"];
const PAGE_NAMES = { overview: "总览", data: "数据采集", console: "控制台", devices: "设备管理", rules: "联动规则" };
const AI_STYLES = [
  { id: "grid",  label: "卡片网格", icon: "▦", desc: "测点/输出一张张小卡，自适应网格" },
  { id: "split", label: "大屏分区", icon: "◧", desc: "左摘要 / 中主 / 右控制三列" },
  { id: "list",  label: "紧凑列表", icon: "≡", desc: "一行一个属性，设备多不拥挤" },
  { id: "gauge", label: "焦点仪表盘", icon: "◔", desc: "主指标大数字居中，其余环绕" },
  { id: "ring",  label: "环形进度", icon: "◉", desc: "数字+彩色环，进度一目了然" },
];

/* ================= 1. DOM ================= */
const $ = (id) => document.getElementById(id);

const sensorGrid = $("sensorGrid");
const extraSensorStrip = $("extraSensorStrip");
const extraActuatorStrip = $("extraActuatorStrip");
const overviewExtraActHint = $("overviewExtraActHint");
const coilWrap = $("coilWrap");
const onlineBadge = $("onlineBadge");
const updatedAtEl = $("updatedAt");
const wallClockEl = $("wallClock");
const versionTagEl = $("versionTag");
const logList = $("logList");
const alertList = $("alertList");
const ruleList = $("ruleList");

const brightnessRange = $("brightnessRange");
const fanRange = $("fanRange");
const brightnessValue = $("brightnessValue");
const fanValue = $("fanValue");

const qualityAnomalyCount = $("qualityAnomalyCount");
const qualityCompleteness = $("qualityCompleteness");
const qualityCompletenessSub = $("qualityCompletenessSub");
const qualityMeterFill = $("qualityMeterFill");

const gaugeChartEl = $("gaugeChart");
const actuatorChartEl = $("actuatorChart");
const trendChartEl = $("trendChart");

const gaugeSideCO2 = $("gaugeSideCO2");
const gaugeSideTemp = $("gaugeSideTemp");
const gaugeSideHum = $("gaugeSideHum");
const gaugeSideNoise = $("gaugeSideNoise");

const sideBrightness = $("sideBrightness");
const sideFan = $("sideFan");
const sideActiveCount = $("sideActiveCount");
const sideActivePercent = $("sideActivePercent");

const dataGrid = $("dataGrid");
const consoleGrid = $("consoleGrid");
const deviceGrid = $("deviceGrid");
const dataPageCount = $("dataPageCount");
const consolePageCount = $("consolePageCount");
const rulePageCount = $("rulePageCount");
const protoFilter = $("protoFilter");

const deviceModal = $("deviceModal");
const aiModal = $("aiModal");
const batchModal = $("batchModal");
const aiPromptText = $("aiPrompt");
const aiDevicePick = $("aiDevicePick");
const aiChanges = $("aiChanges");
const aiPromptOut = $("aiPromptOut");
const aiResult = $("aiResult");
const aiResultEmpty = $("aiResultEmpty");
const aiPlan = $("aiPlan");
const toastEl = $("toast");
const aiStylePick = $("aiStylePick");
const aiNewPageName = $("aiNewPageName");
const aiNewPageRow = $("aiNewPageRow");
const aiPageManage = $("aiPageManage");
const dvMain = $("dvMain");
const ovOverrideStage = $("ovOverrideStage");

const modalForm = {
  fName: $("fName"),
  fType: $("fType"),
  fTemplate: $("fTemplate"),
  fLocation: $("fLocation"),
  fProtocol: $("fProtocol"),
  fDesc: $("fDesc"),
  fBroker: $("fBroker"),
  fClientId: $("fClientId"),
  fUser: $("fUser"),
  fPass: $("fPass"),
  fTopic: $("fTopic"),
  fCtrlTopic: $("fCtrlTopic"),
  fField: $("fField"),
  fQos: $("fQos"),
};

/* ================= 2. 设备模板 ================= */
const TPL_TEN_IN_ONE = [
  { tag: "二氧化碳", unit: "ppm", range: [450, 2000], warn: 1000, err: 1500, base: 880, drift: 16, dec: 0 },
  { tag: "TVOC总挥发物", unit: "mg/m³", range: [0, 2.0], warn: 0.8, err: 1.2, base: 0.42, drift: 0.05, dec: 2 },
  { tag: "甲醛", unit: "mg/m³", range: [0, 0.2], warn: 0.08, err: 0.15, base: 0.05, drift: 0.008, dec: 3 },
  { tag: "PM2.5", unit: "μg/m³", range: [0, 200], warn: 75, err: 115, base: 42, drift: 4, dec: 0 },
  { tag: "湿度", unit: "%RH", range: [20, 90], warnLow: 30, warnHigh: 75, errLow: 25, errHigh: 85, base: 52, drift: 1.4, dec: 1 },
  { tag: "温度", unit: "℃", range: [10, 40], warnLow: 18, warnHigh: 30, errLow: 15, errHigh: 35, base: 24.5, drift: 0.5, dec: 1 },
  { tag: "PM10", unit: "μg/m³", range: [0, 300], warn: 150, err: 250, base: 78, drift: 7, dec: 0 },
  { tag: "PM1.0", unit: "μg/m³", range: [0, 150], warn: 80, err: 120, base: 48, drift: 5, dec: 0 },
  { tag: "光照度", unit: "Lux", range: [0, 2000], warn: 1500, err: 1800, base: 620, drift: 40, dec: 0 },
  { tag: "噪声", unit: "dB", range: [30, 100], warn: 70, err: 85, base: 46, drift: 2, dec: 1 },
];

const DEVICE_TEMPLATES = {
  /* ---- 数据设备 ---- */
  th_sensor: {
    type: "sensor", name: "温湿度变送器", icon: "🌡️", desc: "壁挂式温湿度采集节点",
    params: [
      { tag: "温度·A", unit: "℃", range: [-10, 60], warnLow: 0, warnHigh: 40, base: 24, drift: 0.5, dec: 1 },
      { tag: "湿度·A", unit: "%RH", range: [0, 100], warnLow: 20, warnHigh: 80, base: 50, drift: 1.5, dec: 1 },
    ],
  },
  pm_sensor: {
    type: "sensor", name: "粉尘传感器", icon: "🟢", desc: "激光散射 PM2.5/PM10 检测",
    params: [
      { tag: "PM2.5·B", unit: "μg/m³", range: [0, 500], warn: 150, err: 250, base: 55, drift: 6, dec: 0 },
      { tag: "PM10·B", unit: "μg/m³", range: [0, 600], warn: 250, err: 350, base: 90, drift: 9, dec: 0 },
    ],
  },
  meter_3p: {
    type: "sensor", name: "三相智能电表", icon: "⚡", desc: "电能计量与功率因数",
    params: [
      { tag: "三相电压", unit: "V", range: [0, 450], base: 380, drift: 3, dec: 0 },
      { tag: "三相电流", unit: "A", range: [0, 100], base: 22, drift: 2, dec: 1 },
      { tag: "有功功率", unit: "kW", range: [0, 60], base: 12.5, drift: 1.2, dec: 1 },
      { tag: "功率因数", unit: "", range: [0, 1], base: 0.92, drift: 0.01, dec: 2 },
    ],
  },
  smoke: {
    type: "sensor", name: "烟感探测器", icon: "💨", desc: "光电式烟雾浓度",
    params: [{ tag: "烟雾浓度", unit: "%/obs", range: [0, 100], warn: 60, err: 80, base: 8, drift: 2, dec: 1 }],
  },
  ph_meter: {
    type: "sensor", name: "水质在线监测仪", icon: "💧", desc: "pH 与电导率",
    params: [
      { tag: "pH值", unit: "", range: [0, 14], warnLow: 6, warnHigh: 9, base: 7.2, drift: 0.12, dec: 2 },
      { tag: "电导率", unit: "μS/cm", range: [0, 1500], base: 480, drift: 12, dec: 0 },
    ],
  },
  vib_sensor: {
    type: "sensor", name: "工业振动传感器", icon: "📈", desc: "三轴振动烈度",
    params: [
      { tag: "振动烈度", unit: "mm/s", range: [0, 50], warn: 7.1, err: 11, base: 2.4, drift: 0.4, dec: 2 },
      { tag: "机壳温度", unit: "℃", range: [0, 120], warn: 70, err: 90, base: 46, drift: 1, dec: 1 },
    ],
  },
  /* ---- 控制设备 ---- */
  pump: {
    type: "actuator", name: "水泵", icon: "🚰", desc: "启停控制",
    outputs: [{ key: "run", label: "启停", type: "coil", value: false }],
  },
  valve: {
    type: "actuator", name: "电磁阀", icon: "🚦", desc: "管道开关",
    outputs: [{ key: "open", label: "开/关", type: "coil", value: false }],
  },
  heater: {
    type: "actuator", name: "加热器", icon: "🔥", desc: "加热 + 功率",
    outputs: [
      { key: "heat", label: "加热", type: "coil", value: false },
      { key: "power", label: "功率", type: "pct", min: 0, max: 100, value: 30 },
    ],
  },
  agv: {
    type: "actuator", name: "AGV 小车", icon: "🤖", desc: "启动 / 急停",
    outputs: [
      { key: "start", label: "启动", type: "coil", value: false },
      { key: "estop", label: "急停", type: "coil", value: false },
    ],
  },
  fan_extra: {
    type: "actuator", name: "排风扇", icon: "🌀", desc: "转速调节",
    outputs: [{ key: "speed", label: "转速", type: "pct", min: 0, max: 100, value: 20 }],
  },
};

/* ================= 3. 注册表 ================= */
function seedRegistry() {
  return {
    sensors: [
      {
        id: FEATURED_SENSOR_ID, name: "十合一环境传感器", type: "sensor", removable: false,
        protocol: "sim", conn: {}, location: "1号车间 · 中控室", desc: "CO2/TVOC/甲醛/PM2.5/温湿度/PM10/PM1.0/光照/噪声",
        params: TPL_TEN_IN_ONE.map((p) => ({ ...p, value: p.base })),
      },
    ],
    actuators: [
      {
        id: FEATURED_ACTUATOR_ID, name: "四路继电器执行器", type: "actuator", removable: false,
        protocol: "sim", conn: {}, location: "1号车间 · 动力柜", desc: "蜂鸣器/红黄绿指示灯 + 风扇/亮度",
        outputs: [
          { key: "buzzer", label: "蜂鸣器", type: "coil", value: false },
          { key: "green", label: "绿灯", type: "coil", value: false },
          { key: "yellow", label: "黄灯", type: "coil", value: false },
          { key: "red", label: "红灯", type: "coil", value: false },
          { key: "fan", label: "风扇转速", type: "pct", min: 0, max: 100, value: 36 },
          { key: "bright", label: "小灯亮度", type: "pct", min: 0, max: 100, value: 62 },
        ],
      },
    ],
    nodes: [
      { id: "k1_edge_node", name: "K1 边缘计算节点 (SpacemiT)", type: "node", protocol: "modbus", location: "现场网关柜", io: "红/绿 LED (GPIO) · PWM 风扇调速", desc: "边缘计算网关" },
      { id: "gateway_xiaozhi", name: "小智语音网关", type: "node", protocol: "mqtt", location: "现场网关柜", io: "语音唤醒 / 交互 / 下发指令", desc: "语音控制入口" },
    ],
  };
}

function sanitizeDevice(d) {
  if (!d || typeof d !== "object") return null;
  d.id = d.id || "dev_" + Math.random().toString(36).slice(2, 8);
  d.type = d.type === "actuator" ? "actuator" : "sensor";
  d.protocol = ["sim", "mqtt", "modbus"].includes(d.protocol) ? d.protocol : "sim";
  d.removable = d.removable !== false;
  d.online = d.online === true;
  d.conn = Object.assign({ broker: "", user: "", pass: "", clientId: "", topic: "", ctrlTopic: "", field: "", qos: 0 }, d.conn || {});
  if (d.type === "sensor") {
    d.params = (d.params || []).map((p) => {
      p.range = p.range || [0, 100];
      if (!Number.isFinite(Number(p.value))) p.value = p.base !== undefined ? p.base : 0;
      if (p.dec === undefined) p.dec = Math.abs(p.base) >= 100 ? 0 : Math.abs(p.base) >= 10 ? 1 : 2;
      return p;
    });
  } else {
    d.outputs = (d.outputs || []).map((o) => {
      if (o.type === "pct") {
        o.min = o.min === undefined ? 0 : o.min;
        o.max = o.max === undefined ? 100 : o.max;
        if (!Number.isFinite(Number(o.value))) o.value = 0;
      } else {
        o.type = "coil";
        o.value = !!o.value;
      }
      return o;
    });
  }
  return d;
}

function loadRegistry() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.registry) || "null"); } catch (e) { saved = null; }
  if (!saved || !Array.isArray(saved.sensors)) return seedRegistry();
  const base = seedRegistry();
  const baseSensorIds = base.sensors.map((d) => d.id);
  const baseActIds = base.actuators.map((d) => d.id);
  const sensors = base.sensors.concat((saved.sensors || [])
    .filter((d) => d && d.id && !baseSensorIds.includes(d.id))
    .map(sanitizeDevice).filter(Boolean));
  const actuators = base.actuators.concat((saved.actuators || [])
    .filter((d) => d && d.id && !baseActIds.includes(d.id))
    .map(sanitizeDevice).filter(Boolean));
  const baseNodeIds = base.nodes.map((d) => d.id);
  const nodes = base.nodes.concat((saved.nodes || [])
    .filter((d) => d && d.id && !baseNodeIds.includes(d.id)));
  return { sensors, actuators, nodes };
}

function saveRegistry() {
  try { localStorage.setItem(STORAGE_KEYS.registry, JSON.stringify(registry)); } catch (e) { /* ignore */ }
}

let registry = loadRegistry();
let rules = loadRules();
let ruleStatus = {};
let pageMeta = { data: null, console: null };
let currentPage = "overview";
let pageState = { dataChunk: PAGE_RENDER_CHUNK, consoleChunk: PAGE_RENDER_CHUNK };
let editDeviceId = null;
let dynamicPages = loadDynamicPages();
let aiOverviewOverride = loadAiOverviewOverride();
const aiState = { style: "grid", target: "overview", newName: "" };
let brightnessSyncHoldUntil = 0;
let fanSyncHoldUntil = 0;
let chartsInited = false;
let trendHistory = { t: [], co2: [], temp: [], hum: [], noise: [] };
let gaugeChart = null, actuatorChart = null, trendChart = null;

/* ================= 4. 规则引擎 ================= */
function seedRules() {
  return [
    { id: "r_co2_fan", name: "CO₂过高 → 风扇提速", enable: true, auto: true, trig: { deviceId: FEATURED_SENSOR_ID, param: "二氧化碳", op: ">", value: 900 }, act: { deviceId: FEATURED_ACTUATOR_ID, out: "fan", value: 70 } },
    { id: "r_pm_red", name: "PM2.5偏高 → 红灯告警", enable: true, auto: false, trig: { deviceId: FEATURED_SENSOR_ID, param: "PM2.5", op: ">", value: 100 }, act: { deviceId: FEATURED_ACTUATOR_ID, out: "red", value: 1 } },
    { id: "r_noise_buzz", name: "噪声超标 → 蜂鸣器提醒", enable: true, auto: false, trig: { deviceId: FEATURED_SENSOR_ID, param: "噪声", op: ">", value: 75 }, act: { deviceId: FEATURED_ACTUATOR_ID, out: "buzzer", value: 1 } },
    { id: "r_temp_fan", name: "高温 → 风扇散热", enable: true, auto: true, trig: { deviceId: FEATURED_SENSOR_ID, param: "温度", op: ">", value: 30 }, act: { deviceId: FEATURED_ACTUATOR_ID, out: "fan", value: 85 } },
    { id: "r_light_green", name: "光照不足 → 绿灯补光", enable: true, auto: false, trig: { deviceId: FEATURED_SENSOR_ID, param: "光照度", op: "<", value: 200 }, act: { deviceId: FEATURED_ACTUATOR_ID, out: "green", value: 1 } },
  ];
}

function loadRules() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.rules) || "null"); } catch (e) { saved = null; }
  return Array.isArray(saved) && saved.length ? saved : seedRules();
}

function saveRules() {
  try { localStorage.setItem(STORAGE_KEYS.rules, JSON.stringify(rules)); } catch (e) { /* ignore */ }
}

/* ================= 5. 工具函数 ================= */
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const setText = (node, text) => { if (node) node.textContent = text; };

function fmtVal(v) {
  v = Number(v || 0);
  if (Math.abs(v) >= 100) return v.toFixed(0);
  if (Math.abs(v) >= 10) return v.toFixed(1);
  return v.toFixed(2);
}

function cssEsc(s) {
  return String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function toast(msg, ms = 2400) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { toastEl.hidden = true; }, ms);
}

function logEvent(text, type = "ok") {
  if (!logList) return;
  const li = document.createElement("li");
  li.className = `log-item ${type}`;
  li.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
  logList.prepend(li);
  while (logList.children.length > 3) logList.removeChild(logList.lastChild);
}

function findDevice(id) {
  if (!id) return null;
  return registry.sensors.find((d) => d.id === id)
    || registry.actuators.find((d) => d.id === id)
    || registry.nodes.find((d) => d.id === id) || null;
}

function featuredSensor() { return registry.sensors.find((d) => d.id === FEATURED_SENSOR_ID) || registry.sensors[0]; }
function featuredActuator() { return registry.actuators.find((d) => d.id === FEATURED_ACTUATOR_ID) || registry.actuators[0]; }

function featOut(key) {
  const a = featuredActuator();
  return a ? a.outputs.find((o) => o.key === key) : null;
}

function featCoil(key) { const o = featOut(key); return o ? !!o.value : false; }
function featPct(key) { const o = featOut(key); return o ? Number(o.value) : 0; }
function setFeatPct(key, v) {
  const o = featOut(key);
  if (o) o.value = clamp(Number(v), o.min || 0, o.max || 100);
}
function setFeatCoil(key, on) {
  const o = featOut(key);
  if (o) o.value = !!on;
}

/* ---------- 告警评估 ---------- */
function evaluateAlarm(p) {
  const v = Number(p.value || 0);
  if (typeof p.err === "number" && v >= p.err) return { level: "err", message: `${p.tag} 过高 ${fmtVal(v)} ${p.unit || ""}` };
  if (typeof p.warn === "number" && v >= p.warn) return { level: "warn", message: `${p.tag} 偏高 ${fmtVal(v)} ${p.unit || ""}` };
  if (p.errLow !== undefined && (v <= p.errLow || v >= p.errHigh)) return { level: "err", message: `${p.tag} 越界 ${fmtVal(v)} ${p.unit || ""}` };
  if (p.warnLow !== undefined && (v <= p.warnLow || v >= p.warnHigh)) return { level: "warn", message: `${p.tag} 偏离 ${fmtVal(v)} ${p.unit || ""}` };
  return { level: "ok", message: `${p.tag} 正常` };
}

function devLevel(dev) {
  if (!dev || dev.type !== "sensor") return "ok";
  let lv = "ok";
  dev.params.forEach((p) => {
    const l = evaluateAlarm(p).level;
    if (l === "err") lv = "err";
    else if (l === "warn" && lv !== "err") lv = "warn";
  });
  return lv;
}

function levelRank(dev) {
  const l = devLevel(dev);
  if (l === "err") return 0;
  if (l === "warn") return 1;
  return 2;
}

function computeComfortScore() {
  const f = featuredSensor();
  const g = (tag) => { const p = f.params.find((x) => x.tag === tag); return p ? Number(p.value || 0) : 0; };
  const co2 = g("二氧化碳"), temp = g("温度"), hum = g("湿度"), noise = g("噪声");
  const co2Score = clamp(100 - (co2 - 450) / 8.5, 0, 100);
  const tempScore = clamp(100 - Math.abs(temp - 24) * 7.5, 0, 100);
  const humScore = clamp(100 - Math.abs(hum - 50) * 2.4, 0, 100);
  const noiseScore = clamp(100 - (noise - 35) * 2.2, 0, 100);
  return Math.round(co2Score * 0.42 + tempScore * 0.22 + humScore * 0.2 + noiseScore * 0.16);
}

/* ================= 6. MQTT 管理器 ================= */
const mqttManager = {
  clients: {},
  keyOf(dev) { return [dev.conn.broker, dev.conn.user || "", dev.conn.clientId || ("iiot-" + dev.id)].join("|"); },
  mqttDevices() { return registry.sensors.concat(registry.actuators).filter((d) => d.protocol === "mqtt"); },
  clientFor(dev) { return this.clients[this.keyOf(dev)] || null; },

  connectAll() {
    const seen = {};
    this.mqttDevices().forEach((dev) => {
      const key = this.keyOf(dev);
      if (!seen[key]) { seen[key] = true; this.ensure(dev); }
    });
    this.prune();
  },

  ensure(dev) {
    if (!window.MqttLib) { toast("MQTT 库未加载"); return null; }
    const key = this.keyOf(dev);
    let c = this.clients[key];
    if (!c) {
      c = { key, devs: new Map(), conn: null, topicMap: new Map(), status: "new", notified: false };
      const self = this;
      c.conn = new window.MqttLib.MqttClient({
        broker: dev.conn.broker,
        clientId: dev.conn.clientId || ("iiot-" + dev.id),
        username: dev.conn.user,
        password: dev.conn.pass,
        qos: Number(dev.conn.qos) || 0,
        onStatus: (st, msg) => self.onClientStatus(c, st, msg),
        onMessage: (topic, bytes) => self.routeMessage(c, topic, bytes),
      });
      this.clients[key] = c;
    }
    c.devs.set(dev.id, dev);
    this._syncSubs(c);
    if (c.conn && !c.conn.connected && !c.conn.ws) c.conn.connect();
    return c;
  },

  _syncSubs(c) {
    c.devs.forEach((dev) => {
      const t = dev.conn.topic;
      if (!t) return;
      let s = c.topicMap.get(t);
      if (!s) {
        s = new Set();
        c.topicMap.set(t, s);
        if (c.conn && c.conn.connected) c.conn.subscribe(t, Number(dev.conn.qos) || 0);
      }
      s.add(dev.id);
    });
  },

  routeMessage(c, topic, bytes) {
    c.topicMap.forEach((devIds, pat) => {
      if (window.MqttLib.matchTopic(pat, topic)) {
        devIds.forEach((id) => {
          const dev = c.devs.get(id);
          if (dev) applyMqttIncoming(dev, topic, bytes);
        });
      }
    });
  },

  onClientStatus(c, st, msg) {
    const n = c.devs.size;
    c.devs.forEach((dev) => { dev.online = st === "connected"; });
    if (st === "connected") {
      if (!c.notified) {
        c.notified = true;
        toast(`🔌 MQTT 已连接（${n} 台设备共用 ${c.conn.broker}）`);
      }
      if (n && c.conn.connected) {
        c.topicMap.forEach((_s, t) => c.conn.subscribe(t, 0));
      }
      logEvent(`MQTT 已连接：${c.conn.broker}（${n} 台设备）`);
    } else if (st === "error") {
      logEvent(`MQTT 错误：${msg}`, "err");
    } else if (st === "reconnecting") {
      logEvent(`MQTT 重连中：${msg}`, "warn");
    }
    patchAllOnline();
    renderPanelTexts();
  },

  prune() {
    const alive = new Set(this.mqttDevices().map((d) => d.id));
    Object.keys(this.clients).forEach((key) => {
      const c = this.clients[key];
      c.devs.forEach((_d, id) => { if (!alive.has(id)) c.devs.delete(id); });
      if (c.devs.size === 0) {
        if (c.conn) { try { c.conn.close(); } catch (e) { /* ignore */ } }
        delete this.clients[key];
      }
    });
  },

  closeAll() {
    Object.keys(this.clients).forEach((key) => {
      try { this.clients[key].conn && this.clients[key].conn.close(); } catch (e) { /* ignore */ }
    });
    this.clients = {};
  },
};

function patchAllOnline() {
  document.querySelectorAll("[data-oid]").forEach((el) => {
    const dev = findDevice(el.dataset.oid);
    if (!dev) return;
    el.classList.toggle("on", !!dev.online);
  });
}

function setDeviceParamValue(dev, keyOrTag, v) {
  if (v === undefined || v === null || isNaN(Number(v))) return;
  const p = dev.params.find((x) => x.tag === keyOrTag || x.key === keyOrTag) || dev.params[0];
  if (!p) return;
  p.value = clamp(Number(v), p.range ? p.range[0] : -Infinity, p.range ? p.range[1] : Infinity);
}

function applyMqttIncoming(dev, topic, bytes) {
  let text;
  try { text = new TextDecoder().decode(bytes); } catch (e) { return; }
  text = (text || "").trim();
  if (!text) return;
  dev.online = true;
  dev.lastMsgAt = Date.now();
  const field = dev.conn.field || "";
  if (dev.type === "sensor") {
    let obj = null;
    try { obj = JSON.parse(text); } catch (e) { obj = null; }
    if (field) {
      let v = obj ? obj[field] : undefined;
      if (v === undefined && obj && obj.data) v = obj.data[field];
      if (v === undefined && obj && obj.metric) v = obj.metric[field];
      if (v === undefined) v = Number(text);
      setDeviceParamValue(dev, field, v);
    } else if (obj && typeof obj === "object") {
      // JSON 多字段：按对象键顺序映射到设备参数
      dev.params.forEach((p, i) => {
        const k = Object.keys(obj)[i];
        if (k !== undefined && typeof obj[k] === "number") {
          p.value = clamp(Number(obj[k]), p.range ? p.range[0] : -Infinity, p.range ? p.range[1] : Infinity);
        }
      });
    } else {
      setDeviceParamValue(dev, dev.params[0] ? dev.params[0].tag : "", Number(text));
    }
  } else if (dev.type === "actuator") {
    // 执行器回执：{out: '...', value: 0|1} 或 {key: '...', value: ...}
    try {
      const obj = JSON.parse(text);
      if (obj && (obj.out || obj.key) && obj.value !== undefined) {
        const o = dev.outputs.find((x) => x.key === (obj.out || obj.key));
        if (o) {
          if (o.type === "coil") o.value = !!(Number(obj.value) || obj.value === true || String(obj.value).toLowerCase() === "on");
          else o.value = clamp(Number(obj.value), o.min || 0, o.max || 100);
        }
      }
    } catch (e) { /* ignore */ }
  }
  renderPanelTexts();
}

function publishActuator(dev, out) {
  if (dev.protocol !== "mqtt") return;
  const c = mqttManager.clientFor(dev);
  if (!c || !c.conn || !c.conn.connected) {
    logEvent(`MQTT 未连接，指令待发：${dev.name} · ${out.label}`, "warn");
    return;
  }
  const topic = dev.conn.ctrlTopic || dev.conn.topic;
  if (!topic) return;
  const payload = JSON.stringify({ device: dev.id, output: out.key, label: out.label, value: out.value, type: out.type, ts: Date.now() });
  c.conn.publish(topic, payload, { qos: Number(dev.conn.qos) || 0 });
  logEvent(`MQTT 下发 → ${topic}：${payload}`);
}

/* ================= 7. 执行器控制 ================= */
function setActuatorOutput(dev, out, value, source) {
  if (!dev || !out) return;
  if (out.type === "coil") out.value = !!value;
  else out.value = clamp(Number(value), out.min || 0, out.max || 100);
  publishActuator(dev, out);
  const v = out.type === "coil" ? (out.value ? "ON" : "OFF") : Math.round(out.value) + "%";
  logEvent(`${dev.name} · ${out.label} = ${v}${source ? "（" + source + "）" : ""}`);
  if (dev.id === FEATURED_ACTUATOR_ID) {
    renderCoils();
    renderRanges();
    renderAlerts();
    updateCharts();
  }
  renderPanelTexts();
}

function applyScene(sceneName) {
  if (sceneName === "presentation") {
    setFeatCoil("buzzer", false); setFeatCoil("green", true); setFeatCoil("yellow", false); setFeatCoil("red", false);
    setFeatPct("bright", 62); setFeatPct("fan", 36);
    logEvent("展示模式已应用");
  } else if (sceneName === "alert") {
    setFeatCoil("buzzer", true); setFeatCoil("green", false); setFeatCoil("yellow", false); setFeatCoil("red", true);
    setFeatPct("bright", 88); setFeatPct("fan", 72);
    logEvent("告警模式已应用", "err");
  } else if (sceneName === "quiet") {
    setFeatCoil("buzzer", false); setFeatCoil("green", false); setFeatCoil("yellow", false); setFeatCoil("red", false);
    setFeatPct("bright", 20); setFeatPct("fan", 18);
    logEvent("静音模式已应用");
  }
  renderCoils();
  renderRanges();
  renderAlerts();
  updateCharts();
  renderPanelTexts();
}

/* ================= 8. 规则评估 ================= */
function applyRuleOp(cur, op, th) {
  switch (op) {
    case ">": return cur > th;
    case "<": return cur < th;
    case ">=": return cur >= th;
    case "<=": return cur <= th;
    case "==": return Math.abs(cur - th) < 0.001;
    default: return cur > th;
  }
}

function outLabel(act) {
  const dev = findDevice(act.deviceId);
  if (!dev || dev.type !== "actuator") return act.out;
  const o = dev.outputs.find((x) => x.key === act.out);
  return o ? o.label : act.out;
}

function ruleExpr(r) {
  const d = findDevice(r.trig.deviceId);
  const a = findDevice(r.act.deviceId);
  return `${d ? d.name : r.trig.deviceId}·${r.trig.param} ${r.trig.op} ${r.trig.value} → ${a ? a.name : r.act.deviceId}·${outLabel(r.act)}${r.act.value !== undefined ? " = " + r.act.value : ""}`;
}

function applyRuleAction(r) {
  const dev = findDevice(r.act.deviceId);
  if (!dev || dev.type !== "actuator") return;
  const out = dev.outputs.find((o) => o.key === r.act.out);
  if (!out) return;
  const val = Number(r.act.value);
  if (dev.id === FEATURED_ACTUATOR_ID) {
    if (out.type === "pct" && (out.key === "fan" || out.key === "bright")) {
      if (Date.now() >= fanSyncHoldUntil) {
        setFeatPct(out.key, Math.max(featPct(out.key), val));
        renderRanges();
      }
    } else {
      setFeatCoil(out.key, !!val);
      renderCoils();
    }
  } else {
    setActuatorOutput(dev, out, out.type === "coil" ? (!!val) : val, "规则");
  }
  renderPanelTexts();
  renderRules();
}

function evaluateRules() {
  rules.forEach((r) => {
    if (!r.enable) {
      if (ruleStatus[r.id]) { ruleStatus[r.id] = false; renderRules(); }
      return;
    }
    const dev = findDevice(r.trig.deviceId);
    if (!dev || dev.type !== "sensor") return;
    const p = dev.params.find((x) => x.tag === r.trig.param || x.key === r.trig.param);
    if (!p) return;
    const cur = Number(p.value || 0);
    const trig = applyRuleOp(cur, r.trig.op, r.trig.value);
    const prev = ruleStatus[r.id];
    if (prev !== undefined && prev !== trig) {
      if (trig) {
        logEvent(`联动「${r.name}」触发：${dev.name}·${p.tag} ${r.trig.op} ${r.trig.value}（当前 ${fmtVal(cur)}${p.unit || ""}）`);
        if (r.auto) applyRuleAction(r);
      } else {
        logEvent(`联动「${r.name}」恢复`);
      }
      renderRules();
    }
    ruleStatus[r.id] = trig;
  });
}

/* ================= 9. 仿真引擎 ================= */
function stepSim() {
  registry.sensors.forEach((dev) => {
    if (dev.protocol !== "sim") return;
    dev.params.forEach((p) => {
      if (p.base === undefined) return;
      const cur = Number(p.value !== undefined ? p.value : p.base);
      const base = p.base;
      const drift = p.drift !== undefined ? p.drift : 2;
      let v = cur + (Math.random() - 0.5) * 2 * drift + (base - cur) * 0.03;
      const lo = p.range ? p.range[0] : -Infinity;
      const hi = p.range ? p.range[1] : Infinity;
      p.value = clamp(v, lo, hi);
    });
  });
}

/* ================= 10. 智能分页（页面结构计算） ================= */
function organize() {
  const sensors = registry.sensors;
  const actuators = registry.actuators;
  pageMeta.data = sensors.length > PAGE_THRESHOLDS.data ? { devices: sensors.map((d) => d.id) } : null;
  pageMeta.console = actuators.length > PAGE_THRESHOLDS.ctrl ? { devices: actuators.map((d) => d.id) } : null;
  syncNav();
  if (currentPage === "data" && !pageMeta.data) goto("overview");
  if (currentPage === "console" && !pageMeta.console) goto("overview");
}

function overviewExtras() {
  return {
    sensors: pageMeta.data
      ? []
      : registry.sensors.filter((d) => d.id !== FEATURED_SENSOR_ID).slice(0, OVERVIEW_MAX_EXTRA_SENSORS),
    actuators: pageMeta.console
      ? []
      : registry.actuators.filter((d) => d.id !== FEATURED_ACTUATOR_ID).slice(0, OVERVIEW_MAX_EXTRA_ACTUATORS),
    sensorHint: pageMeta.data
      ? `${registry.sensors.length} 台数据设备已转至「数据采集」页`
      : (registry.sensors.length > OVERVIEW_MAX_EXTRA_SENSORS + 1 ? `还有 ${registry.sensors.length - 1 - OVERVIEW_MAX_EXTRA_SENSORS} 台在「数据采集」页` : ""),
    ctrlHint: pageMeta.console
      ? `${registry.actuators.length} 台控制设备已转至「控制台」页`
      : (registry.actuators.length > OVERVIEW_MAX_EXTRA_ACTUATORS + 1 ? `还有 ${registry.actuators.length - 1 - OVERVIEW_MAX_EXTRA_ACTUATORS} 台在「控制台」页` : ""),
  };
}

function syncNav() {
  ["data", "console"].forEach((p) => {
    const tab = document.querySelector(`.nav-tab[data-page="${p}"]`);
    const fb = document.querySelector(`.float-btn[data-page="${p}"]`);
    if (tab) tab.hidden = !pageMeta[p];
    if (fb) fb.hidden = !pageMeta[p];
  });
  const db = document.querySelector('[data-badge="data"]');
  if (db) { db.textContent = pageMeta.data ? registry.sensors.length : 0; db.classList.toggle("hot", !!pageMeta.data); }
  const cb = document.querySelector('[data-badge="console"]');
  if (cb) { cb.textContent = pageMeta.console ? registry.actuators.length : 0; cb.classList.toggle("hot", !!pageMeta.console); }
}

/* ================= 11. 路由 ================= */
function currentRoute() {
  const h = location.hash || "#/overview";
  let name = h.replace(/^#\/?/, "").split("?")[0];
  if (!PAGE_NAMES[name] && !isDynamicPage(name)) name = "overview";
  return name;
}

function goto(page) {
  location.hash = "#/" + page;
  route();
}

function route() {
  const name = currentRoute();
  currentPage = name;
  Object.keys(PAGE_NAMES).forEach((p) => {
    const sec = $("page-" + p);
    if (sec) sec.hidden = p !== name;
  });
  dynamicPages.forEach((pg) => {
    const sec = $("page-" + pg.id);
    if (sec) sec.hidden = pg.id !== name;
  });
  document.querySelectorAll(".nav-tab, .float-btn[data-page]").forEach((el) => {
    el.classList.toggle("active", el.dataset.page === name);
  });
  if (name === "overview") {
    ensureCharts();
    if (chartsInited) {
      requestAnimationFrame(() => {
        [gaugeChart, actuatorChart, trendChart].forEach((c) => c && c.resize());
      });
    }
    renderOverview();
  } else if (name === "data") renderDataPage();
  else if (name === "console") renderConsolePage();
  else if (name === "devices") renderDevicesPage();
  else if (name === "rules") renderRulesPage();
  else if (isDynamicPage(name)) renderDynamicPage(name);
}

/* ================= 12. 渲染：总览 ================= */
function renderSensorCards() {
  if (!sensorGrid) return;
  const f = featuredSensor();
  if (!f) return;
  // 只建一次卡片骨架，之后就地更新，避免每秒整块重建导致的滚动回弹/闪烁
  if (sensorGrid.children.length !== f.params.length) {
    sensorGrid.innerHTML = "";
    f.params.forEach((p) => {
      const card = document.createElement("article");
      card.className = "sensor-card";
      card.innerHTML = `
        <p class="sensor-tag">${p.tag}</p>
        <p class="sensor-val"><span data-pk="${cssEsc(p.tag)}">--</span> <span style="font-size:0.55em;color:#7eb2c9;">${p.unit || ""}</span></p>
        <div class="sensor-meter"><span class="sensor-meter-fill" data-bar="${cssEsc(p.tag)}"></span></div>
      `;
      sensorGrid.appendChild(card);
    });
  }
  f.params.forEach((p) => {
    const v = Number(p.value || 0);
    const [min, max] = p.range || [0, 100];
    const meter = clamp(((v - min) / (max - min)) * 100, 0, 100);
    const num = sensorGrid.querySelector(`[data-pk="${cssEsc(p.tag)}"]`);
    if (num) num.textContent = fmtVal(v);
    const bar = sensorGrid.querySelector(`[data-bar="${cssEsc(p.tag)}"]`);
    if (bar) bar.style.width = meter.toFixed(1) + "%";
  });
}

function renderExtraStrips() {
  const ext = overviewExtras();
  if (extraSensorStrip) {
    extraSensorStrip.hidden = ext.sensors.length === 0;
    extraSensorStrip.innerHTML = "";
    ext.sensors.forEach((dev) => {
      const main = dev.params[0];
      const card = document.createElement("div");
      card.className = "extra-card";
      card.innerHTML = `
        <div class="ec-head">
          <b>${dev.name}</b>
          <span class="pill ${dev.protocol}">${protoName(dev.protocol)}</span>
        </div>
        ${main ? `<div class="ec-val">${fmtVal(main.value)}<small>${main.unit || ""}</small></div>` : ""}
      `;
      card.addEventListener("click", () => goto("devices"));
      extraSensorStrip.appendChild(card);
    });
    if (ext.sensorHint) {
      const hint = document.createElement("p");
      hint.className = "ec-hint";
      hint.style.cssText = "font-size:11px;color:var(--text-2);margin:6px 0 0;grid-column:1/-1;";
      hint.textContent = ext.sensorHint;
      extraSensorStrip.appendChild(hint);
    }
  }
  if (extraActuatorStrip) {
    extraActuatorStrip.hidden = ext.actuators.length === 0;
    extraActuatorStrip.innerHTML = "";
    ext.actuators.forEach((dev) => {
      const card = document.createElement("div");
      card.className = "extra-card extra-act";
      card.dataset.did = dev.id;
      const rows = dev.outputs.map((o) => {
        if (o.type === "coil") {
          return `<div class="ec-row"><span class="ec-btn ${o.value ? "on" : ""}" data-ecoil="${cssEsc(o.key)}">${o.label}</span></div>`;
        }
        return `<div class="ec-row"><span class="ec-label">${o.label}</span><input type="range" min="${o.min}" max="${o.max}" value="${Number(o.value) || 0}" data-ect="${cssEsc(o.key)}" /><span class="ec-val" data-ecv="${cssEsc(o.key)}">${Math.round(Number(o.value) || 0)}%</span></div>`;
      }).join("");
      card.innerHTML = `
        <div class="ec-head">
          <b>${dev.name}</b>
          <span class="pill ${dev.protocol}">${protoName(dev.protocol)}</span>
        </div>
        <div class="ec-rows">${rows}</div>
      `;
      extraActuatorStrip.appendChild(card);
    });
    extraActuatorStrip.querySelectorAll("[data-ecoil]").forEach((el) => {
      el.addEventListener("click", () => {
        const card = el.closest(".extra-act");
        const dev = findDevice(card ? card.dataset.did : "");
        const out = dev ? dev.outputs.find((o) => o.key === el.dataset.ecoil) : null;
        if (dev && out) setActuatorOutput(dev, out, !out.value, "总览");
      });
    });
    extraActuatorStrip.querySelectorAll("[data-ect]").forEach((el) => {
      el.addEventListener("input", () => {
        const card = el.closest(".extra-act");
        const dev = findDevice(card ? card.dataset.did : "");
        const out = dev ? dev.outputs.find((o) => o.key === el.dataset.ect) : null;
        if (dev && out) setActuatorOutput(dev, out, Number(el.value), "总览");
      });
    });
  }
  if (overviewExtraActHint) {
    overviewExtraActHint.hidden = !ext.ctrlHint;
    overviewExtraActHint.textContent = ext.ctrlHint;
  }
}

function protoName(proto) {
  return { sim: "模拟", mqtt: "MQTT", modbus: "Modbus" }[proto] || proto;
}

function renderQuality() {
  const params = Array.prototype.concat.apply([], registry.sensors.map((d) => d.params));
  const total = params.length;
  const anomaly = params.map((p) => evaluateAlarm(p)).filter((a) => a.level === "warn" || a.level === "err").length;
  const completeness = 100;
  if (qualityAnomalyCount) qualityAnomalyCount.textContent = String(anomaly);
  if (qualityCompleteness) qualityCompleteness.textContent = `${completeness}%`;
  if (qualityCompletenessSub) qualityCompletenessSub.textContent = `${total}/${total}`;
  if (qualityMeterFill) {
    qualityMeterFill.style.width = `${completeness}%`;
    qualityMeterFill.style.background = anomaly > 0
      ? "linear-gradient(90deg, #ffd166, #ff5b6e)"
      : "linear-gradient(90deg, #00e5ff, #19f5c1)";
  }
}

function renderAlerts() {
  if (!alertList) return;
  const items = Array.prototype.concat.apply([], registry.sensors.map((d) => d.params.map((p) => evaluateAlarm(p)))).filter((a) => a.level !== "ok");
  if (featCoil("red")) items.push({ level: "warn", message: "红灯当前处于激活状态" });
  const rank = { err: 2, warn: 1, ok: 0 };
  items.sort((a, b) => rank[b.level] - rank[a.level]);
  const final = items.slice(0, 3);
  if (final.length === 0) final.push({ level: "ok", message: "当前无阈值告警" });
  alertList.innerHTML = "";
  final.forEach((a) => {
    const li = document.createElement("li");
    li.className = `alert-item ${a.level}`;
    li.textContent = a.message;
    alertList.appendChild(li);
  });
}

function renderCoils() {
  if (!coilWrap) return;
  const f = featuredActuator();
  if (!f) return;
  if (coilWrap.children.length === 0) {
    f.outputs.filter((o) => o.type === "coil").forEach((o) => {
      const btn = document.createElement("button");
      btn.className = "coil-btn";
      btn.dataset.key = o.key;
      btn.textContent = o.label;
      btn.addEventListener("click", () => {
        setActuatorOutput(f, o, !o.value, "总览");
        btn.classList.toggle("active", !!o.value);
        renderAlerts();
        updateCharts();
      });
      btn.classList.toggle("active", !!o.value);
      coilWrap.appendChild(btn);
    });
  } else {
    Array.from(coilWrap.children).forEach((btn) => {
      btn.classList.toggle("active", Boolean(featCoil(btn.dataset.key)));
    });
  }
}

function renderRanges() {
  const nowTs = Date.now();
  if (brightnessRange && nowTs >= brightnessSyncHoldUntil) brightnessRange.value = String(Math.round(featPct("bright")));
  if (fanRange && nowTs >= fanSyncHoldUntil) fanRange.value = String(Math.round(featPct("fan")));
  if (brightnessValue && nowTs >= brightnessSyncHoldUntil) brightnessValue.textContent = `${Math.round(featPct("bright"))}%`;
  if (fanValue && nowTs >= fanSyncHoldUntil) fanValue.textContent = `${Math.round(featPct("fan"))}%`;
  setText(sideBrightness, `${Math.round(featPct("bright"))}%`);
  setText(sideFan, `${Math.round(featPct("fan"))}%`);
}

function renderMeta() {
  if (onlineBadge) {
    onlineBadge.textContent = "在线";
    onlineBadge.classList.add("online");
  }
  if (updatedAtEl) updatedAtEl.textContent = `更新时间: ${new Date().toLocaleTimeString()}`;
}

function renderRules() {
  if (!ruleList) return;
  ruleList.innerHTML = "";
  rules.forEach((r) => {
    const trig = Boolean(ruleStatus[r.id]);
    const li = document.createElement("li");
    li.className = "rule-item";
    li.innerHTML = `
      <span class="cond">${ruleExpr(r)}</span>
      <span class="arrow">→</span>
      <span class="act">${trig ? "已触发" : "监测中"}${r.auto ? " · 自动" : ""}</span>
      <span class="st ${trig ? "tripped" : ""}">${trig ? "已触发" : "监测中"}</span>
    `;
    ruleList.appendChild(li);
  });
}

function updateWallClock() {
  const now = new Date();
  const p = (n) => String(n).padStart(2, "0");
  if (wallClockEl) {
    wallClockEl.textContent =
      `${now.getFullYear()}年${p(now.getMonth() + 1)}月${p(now.getDate())}日 ${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
  }
}

/* ================= 13. 图表（demo-real 原版配置） ================= */
function ensureCharts() {
  if (chartsInited) return true;
  if (!window.echarts || !gaugeChartEl || !actuatorChartEl || !trendChartEl) {
    logEvent("ECharts 未加载", "err");
    return false;
  }
  gaugeChart = window.echarts.init(gaugeChartEl);
  actuatorChart = window.echarts.init(actuatorChartEl);
  trendChart = window.echarts.init(trendChartEl);
  window.addEventListener("resize", () => {
    if (currentPage === "overview") {
      gaugeChart && gaugeChart.resize();
      actuatorChart && actuatorChart.resize();
      trendChart && trendChart.resize();
    }
  });

  gaugeChart.setOption({
    backgroundColor: "transparent",
    series: [{
      type: "gauge", min: 0, max: 100, startAngle: 210, endAngle: -30, splitNumber: 10,
      radius: "92%",
      progress: { show: true, width: 22, itemStyle: { color: new window.echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: "#00e5ff" }, { offset: 1, color: "#19f5c1" }]) } },
      axisLine: { lineStyle: { width: 22, color: [[1, "rgba(92, 197, 255, 0.22)"]] } },
      axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false },
      pointer: { show: true, length: "70%", width: 5, itemStyle: { color: "#dcf8ff" } },
      anchor: { show: true, size: 12, itemStyle: { color: "#0a1f35", borderColor: "#00e5ff", borderWidth: 2 } },
      title: { offsetCenter: [0, "70%"], color: "#89bdd4", fontSize: 14 },
      detail: { valueAnimation: true, offsetCenter: [0, "14%"], color: "#e5fbff", fontSize: 48, formatter: "{value}" },
      data: [{ value: 0, name: "舒适指数" }],
    }],
  });

  actuatorChart.setOption({
    backgroundColor: "transparent",
    tooltip: { trigger: "item" },
    legend: { left: "center", bottom: 0, itemGap: 12, textStyle: { color: "#9fcbde", fontSize: 12 } },
    series: [{
      name: "执行器占用", type: "pie", radius: ["44%", "68%"], center: ["50%", "34%"],
      avoidLabelOverlap: false, label: { show: false }, labelLine: { show: false },
      itemStyle: { borderColor: "#0a2038", borderWidth: 3 },
      data: [
        { value: 0, name: "已激活", itemStyle: { color: "#00e5ff" } },
        { value: 100, name: "未激活", itemStyle: { color: "rgba(90, 170, 210, 0.35)" } },
      ],
    }],
  });

  trendChart.setOption({
    backgroundColor: "transparent",
    tooltip: { trigger: "axis", backgroundColor: "rgba(8, 24, 44, 0.9)", borderColor: "rgba(124,215,255,0.4)", textStyle: { color: "#d8f4ff", fontSize: 13 } },
    legend: { top: 4, textStyle: { color: "#9fcbde", fontSize: 13 } },
    grid: { left: 54, right: 34, top: 40, bottom: 30 },
    xAxis: { type: "category", boundaryGap: false, axisLine: { lineStyle: { color: "rgba(130, 205, 245, 0.4)" } }, axisLabel: { color: "#89b4cc", fontSize: 12, hideOverlap: true }, splitLine: { show: false }, data: [] },
    yAxis: [
      { type: "value", name: "CO2", position: "left", nameTextStyle: { color: "#72dfff", fontSize: 12 }, axisLabel: { color: "#92bed3", fontSize: 12 }, splitLine: { lineStyle: { color: "rgba(114, 176, 210, 0.12)" } }, axisLine: { show: true, lineStyle: { color: "#3b92bb" } } },
      { type: "value", name: "环境", position: "right", nameTextStyle: { color: "#ffd166", fontSize: 12 }, axisLabel: { color: "#d7b57a", fontSize: 12 }, splitLine: { show: false }, axisLine: { show: true, lineStyle: { color: "#a8823a" } } },
    ],
    series: [
      { name: "CO2", type: "line", smooth: true, showSymbol: false, yAxisIndex: 0, lineStyle: { width: 2, color: "#00e5ff" }, areaStyle: { color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(0, 229, 255, 0.35)" }, { offset: 1, color: "rgba(0, 229, 255, 0.02)" }]) }, data: [] },
      { name: "温度", type: "line", smooth: true, showSymbol: false, yAxisIndex: 1, lineStyle: { width: 2, color: "#ffd166" }, data: [] },
      { name: "湿度", type: "line", smooth: true, showSymbol: false, yAxisIndex: 1, lineStyle: { width: 2, color: "#19f5c1" }, data: [] },
      { name: "噪声", type: "line", smooth: true, showSymbol: false, yAxisIndex: 1, lineStyle: { width: 2, color: "#ff5b6e" }, data: [] },
    ],
  });
  chartsInited = true;
  return true;
}

function updateCharts() {
  if (!chartsInited || currentPage !== "overview") return;
  const f = featuredSensor();
  if (!f) return;
  const g = (tag) => { const p = f.params.find((x) => x.tag === tag); return p ? Number(p.value || 0) : 0; };
  const co2 = g("二氧化碳"), temp = g("温度"), hum = g("湿度"), noise = g("噪声");
  const score = computeComfortScore();

  setText(gaugeSideCO2, `${co2.toFixed(0)}`);
  setText(gaugeSideTemp, `${temp.toFixed(1)}`);
  setText(gaugeSideHum, `${hum.toFixed(1)}`);
  setText(gaugeSideNoise, `${noise.toFixed(1)}`);

  const now = new Date();
  const label = `${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
  trendHistory.t.push(label);
  trendHistory.co2.push(Number(co2.toFixed(1)));
  trendHistory.temp.push(Number(temp.toFixed(1)));
  trendHistory.hum.push(Number(hum.toFixed(1)));
  trendHistory.noise.push(Number(noise.toFixed(1)));
  if (trendHistory.t.length > TREND_MAX) {
    ["t", "co2", "temp", "hum", "noise"].forEach((k) => trendHistory[k].shift());
  }

  const fA = featuredActuator();
  const coilOutputs = (fA ? fA.outputs : []).filter((o) => o.type === "coil");
  const activeCount = coilOutputs.filter((o) => o.value).length;
  const totalCoils = coilOutputs.length || 1;
  const activePercent = Math.round((activeCount / totalCoils) * 100);
  setText(sideActiveCount, `${activeCount}/${coilOutputs.length}`);
  setText(sideActivePercent, `${activePercent}%`);

  gaugeChart.setOption({ series: [{ data: [{ value: score, name: "舒适指数" }] }] });
  actuatorChart.setOption({
    series: [{ data: [
      { value: activePercent, name: "已激活", itemStyle: { color: "#00e5ff" } },
      { value: 100 - activePercent, name: "未激活", itemStyle: { color: "rgba(90, 170, 210, 0.35)" } },
    ] }],
  });
  trendChart.setOption({
    xAxis: { data: trendHistory.t },
    series: [{ data: trendHistory.co2 }, { data: trendHistory.temp }, { data: trendHistory.hum }, { data: trendHistory.noise }],
  });
}

function renderOverview() {
  if (aiOverviewOverride) { renderOverviewOverride(); return; }
  renderSensorCards();
  renderExtraStrips();
  renderQuality();
  renderAlerts();
  renderCoils();
  renderRanges();
  renderRules();
  renderMeta();
  updateCharts();
}

/* ================= 14. 渲染：数据采集页 ================= */
function sortDevices(devs) {
  return devs.slice().sort((a, b) => {
    if (a.id === FEATURED_SENSOR_ID) return -1;
    if (b.id === FEATURED_SENSOR_ID) return 1;
    const r = levelRank(a) - levelRank(b);
    return r !== 0 ? r : a.name.localeCompare(b.name, "zh");
  });
}

function protoPill(dev) {
  const cls = dev.protocol === "mqtt" ? "mqtt" : dev.protocol === "modbus" ? "modbus" : "sim";
  return `<span class="pill ${cls}">${protoName(dev.protocol)}</span>`;
}

function onlinePill(dev) {
  const on = dev.protocol === "sim" ? true : !!dev.online;
  return `<span class="pill"><span class="dot ${on ? "on" : ""}" data-oid="${dev.id}"></span>${on ? "在线" : "离线"}</span>`;
}

function pandrow(p) {
  const v = Number(p.value || 0);
  const [min, max] = p.range || [0, 100];
  const meter = clamp(((v - min) / (max - min)) * 100, 0, 100);
  const al = evaluateAlarm(p);
  const barCls = al.level === "err" ? "bar-fill err" : al.level === "warn" ? "bar-fill warn" : "bar-fill";
  return `
    <div class="p-param ${al.level === "err" ? "v-err" : al.level === "warn" ? "v-warn" : ""}">
      <span class="pk">${p.tag}</span>
      <span class="pv" data-pk="${cssEsc(p.tag)}">${fmtVal(v)}</span>
      <span class="pu">${p.unit || ""}</span>
    </div>
    <div class="bar-row"><span class="${barCls}" data-bar="${cssEsc(p.tag)}" style="width:${meter.toFixed(1)}%"></span></div>
  `;
}

function renderDataPage() {
  if (!dataGrid) return;
  const devs = pageMeta.data ? sortDevices(registry.sensors) : [];
  if (dataPageCount) dataPageCount.textContent = `${devs.length} 台设备`;
  dataGrid.innerHTML = "";
  if (!devs.length) {
    dataGrid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1;">
        <div class="big">▦</div>
        <p>数据设备数量未超过分页阈值（${PAGE_THRESHOLDS.data} 台），全部集中在总览主屏。</p>
        <p>可到「设备」页批量注册更多数据设备，本页将自动启用。</p>
      </div>`;
    return;
  }
  const chunk = devs.slice(0, pageState.dataChunk);
  chunk.forEach((dev) => {
    const panel = document.createElement("div");
    panel.className = "dev-panel live";
    panel.dataset.pid = dev.id;
    const lv = devLevel(dev);
    if (lv === "err") panel.classList.add("v-err");
    else if (lv === "warn") panel.classList.add("v-warn");
    panel.innerHTML = `
      <div class="dev-head">
        <div>
          <h3>${dev.name}</h3>
          <div class="dev-loc">${dev.location || "未指定位置"}</div>
        </div>
        <div class="dev-tags">${protoPill(dev)}${onlinePill(dev)}</div>
      </div>
      <div class="p-params">${dev.params.map((p) => pandrow(p)).join("")}</div>
      <div class="card-actions">
        <button data-edit="${dev.id}">编辑</button>
        ${dev.removable ? `<button class="danger" data-del="${dev.id}">删除</button>` : ""}
      </div>
    `;
    dataGrid.appendChild(panel);
  });
  const more = $("dataLoadMore");
  if (more) more.hidden = devs.length <= pageState.dataChunk;
}

/* ================= 15. 渲染：控制台页 ================= */
function renderConsolePage() {
  if (!consoleGrid) return;
  const devs = pageMeta.console ? registry.actuators.slice().sort((a, b) => a.id === FEATURED_ACTUATOR_ID ? -1 : b.id === FEATURED_ACTUATOR_ID ? 1 : a.name.localeCompare(b.name, "zh")) : [];
  if (consolePageCount) consolePageCount.textContent = `${devs.length} 台设备`;
  consoleGrid.innerHTML = "";
  if (!devs.length) {
    consoleGrid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1;">
        <div class="big">⌨</div>
        <p>控制设备数量未超过分页阈值（${PAGE_THRESHOLDS.ctrl} 台），全部集中在总览主屏的控制台。</p>
        <p>可到「设备」页批量注册更多执行器，本页将自动启用。</p>
      </div>`;
    return;
  }
  const chunk = devs.slice(0, pageState.consoleChunk);
  chunk.forEach((dev) => {
    const panel = document.createElement("div");
    panel.className = "dev-panel live";
    panel.dataset.pid = dev.id;
    panel.innerHTML = `
      <div class="dev-head">
        <div>
          <h3>${dev.name}</h3>
          <div class="dev-loc">${dev.location || "未指定位置"}</div>
        </div>
        <div class="dev-tags">${protoPill(dev)}${onlinePill(dev)}</div>
      </div>
      <div class="p-params">${dev.outputs.map((o) => outrow(dev, o)).join("")}</div>
      ${dev.removable ? `
      <div class="card-actions">
        <button data-edit="${dev.id}">编辑</button>
        <button class="danger" data-del="${dev.id}">删除</button>
      </div>` : ""}
    `;
    consoleGrid.appendChild(panel);
  });
  consoleGrid.querySelectorAll("[data-coil]").forEach((el) => {
    el.addEventListener("click", () => {
      const pid = el.closest(".dev-panel").dataset.pid;
      const dev = findDevice(pid);
      const out = dev.outputs.find((o) => o.key === el.dataset.coil);
      setActuatorOutput(dev, out, !out.value, "控制台");
    });
  });
  consoleGrid.querySelectorAll("[data-pct]").forEach((el) => {
    el.addEventListener("input", () => {
      const pid = el.closest(".dev-panel").dataset.pid;
      const dev = findDevice(pid);
      const out = dev.outputs.find((o) => o.key === el.dataset.pct);
      setActuatorOutput(dev, out, Number(el.value), "控制台");
    });
  });
  ensureMoreBtn("console");
}

function outrow(dev, o) {
  if (o.type === "coil") {
    const cls = ["heat", "estop"].includes(o.key) ? "sw heat" : "sw";
    return `
      <div class="out-row">
        <span class="out-label">${o.label}</span>
        <span class="${cls} ${o.value ? "on" : ""}" data-coil="${cssEsc(o.key)}" title="点击切换"></span>
        <span class="out-val" data-ok="${cssEsc(o.key)}">${o.value ? "ON" : "OFF"}</span>
      </div>`;
  }
  return `
    <div class="out-row">
      <span class="out-label">${o.label}</span>
      <input type="range" min="${o.min}" max="${o.max}" value="${Number(o.value) || 0}" data-pct="${cssEsc(o.key)}" />
      <span class="out-val" data-ok="${cssEsc(o.key)}">${Math.round(Number(o.value) || 0)}%</span>
    </div>`;
}

function ensureMoreBtn(kind) {
  if (kind !== "console") return; // data 页加载按钮已内置于 HTML
  const total = pageMeta.console ? registry.actuators.length : 0;
  const wrap = $("consoleLoadMore");
  if (total > pageState.consoleChunk) {
    if (!wrap) {
      const w = document.createElement("div");
      w.className = "load-more";
      w.id = "consoleLoadMore";
      const btn = document.createElement("button");
      btn.className = "act-btn";
      btn.textContent = "加载更多设备";
      btn.addEventListener("click", () => {
        pageState.consoleChunk += PAGE_RENDER_CHUNK;
        renderConsolePage();
      });
      w.appendChild(btn);
      $("page-console").appendChild(w);
    }
  } else if (wrap) {
    wrap.remove();
  }
}

/* ---------- 面板文本增量更新（每秒 + MQTT 消息触发） ---------- */
function renderPanelTexts() {
  document.querySelectorAll(".dev-panel.live[data-pid]").forEach((panel) => {
    const dev = findDevice(panel.dataset.pid);
    if (!dev) return;
    if (dev.type === "sensor") {
      const lv = devLevel(dev);
      panel.classList.toggle("v-err", lv === "err");
      panel.classList.toggle("v-warn", lv === "warn");
      dev.params.forEach((p) => {
        const n = panel.querySelector(`[data-pk="${cssEsc(p.tag)}"]`);
        if (n) n.textContent = fmtVal(p.value);
        const bar = panel.querySelector(`[data-bar="${cssEsc(p.tag)}"]`);
        if (bar) {
          const [min, max] = p.range || [0, 100];
          const meter = clamp(((Number(p.value || 0) - min) / (max - min)) * 100, 0, 100);
          bar.style.width = meter.toFixed(1) + "%";
        }
        const ring = panel.querySelector(`[data-ring="${cssEsc(p.tag)}"]`);
        if (ring) {
          const r = Number(ring.dataset.ringR) || 52;
          const [min, max] = p.range || [0, 100];
          const meter = clamp(((Number(p.value || 0) - min) / (max - min)) * 100, 0, 100);
          ring.setAttribute("stroke-dashoffset", (2 * Math.PI * r * (1 - meter / 100)).toFixed(2));
        }
      });
    } else if (dev.type === "actuator") {
      dev.outputs.forEach((o) => {
        const n = panel.querySelector(`[data-ok="${cssEsc(o.key)}"]`);
        if (!n) return;
        if (o.type === "coil") {
          n.textContent = o.value ? "ON" : "OFF";
          const sw = panel.querySelector(`[data-coil="${cssEsc(o.key)}"]`);
          if (sw) sw.classList.toggle("on", !!o.value);
        } else {
          n.textContent = Math.round(Number(o.value) || 0) + "%";
          const r = panel.querySelector(`[data-pct="${cssEsc(o.key)}"]`);
          if (r && Number(r.value) !== Number(o.value)) r.value = String(Math.round(Number(o.value) || 0));
        }
      });
    }
  });
  // 总览附加执行器卡（内嵌开关/滑杆）实时刷新
  if (extraActuatorStrip && !extraActuatorStrip.hidden) {
    extraActuatorStrip.querySelectorAll("[data-did]").forEach((card) => {
      const dev = findDevice(card.dataset.did);
      if (!dev || dev.type !== "actuator") return;
      dev.outputs.forEach((o) => {
        const btn = card.querySelector(`[data-ecoil="${cssEsc(o.key)}"]`);
        if (btn) btn.classList.toggle("on", !!o.value);
        const v = card.querySelector(`[data-ecv="${cssEsc(o.key)}"]`);
        const r = card.querySelector(`[data-ect="${cssEsc(o.key)}"]`);
        if (v) v.textContent = Math.round(Number(o.value) || 0) + "%";
        if (r && Number(r.value) !== Number(o.value)) r.value = String(Math.round(Number(o.value) || 0));
      });
    });
  }
}

/* ================= 16. 渲染：设备注册表页 ================= */
function renderDevicesPage() {
  if (!deviceGrid) return;
  const filter = protoFilter ? protoFilter.value : "all";
  const all = registry.sensors.concat(registry.actuators).concat(registry.nodes);
  const devs = all.filter((d) => filter === "all" || d.protocol === filter);
  deviceGrid.innerHTML = "";
  if (!devs.length) {
    deviceGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><div class="big">⚙</div><p>没有符合筛选条件的设备</p></div>`;
    return;
  }
  devs.forEach((dev) => {
    const card = document.createElement("div");
    card.className = "dev-panel";
    const isNode = dev.type === "node";
    const preview = isNode
      ? dev.io
      : dev.type === "sensor"
        ? dev.params.slice(0, 3).map((p) => `${p.tag} ${fmtVal(p.value)}${p.unit || ""}`).join(" · ")
        : dev.outputs.map((o) => o.label + (o.type === "pct" ? "(%)" : "")).join(" · ");
    const typePill = isNode
      ? `<span class="pill node">节点</span>`
      : `<span class="pill ${dev.type === "actuator" ? "node" : "sim"}">${dev.type === "actuator" ? "控制" : "数据"}</span>`;
    const connInfo = dev.protocol === "mqtt" && dev.conn
      ? `Broker ${dev.conn.broker || "-"} · 主题 ${dev.conn.topic || "-"}`
      : (dev.desc || "");
    card.innerHTML = `
      <div class="dev-head">
        <div>
          <h3>${dev.name}</h3>
          <div class="dev-loc">${dev.location || "未指定位置"}</div>
        </div>
        <div class="dev-tags">${typePill}${protoPill(dev)}${onlinePill(dev)}</div>
      </div>
      <div class="dev-row" style="font-size:12px;color:var(--text-2);">${preview}</div>
      <div class="dev-row" style="font-size:11px;color:var(--text-2);margin-top:4px;">${connInfo}</div>
      ${isNode ? "" : `
      <div class="card-actions">
        <button data-edit="${dev.id}">编辑</button>
        ${dev.removable ? `<button class="danger" data-del="${dev.id}">删除</button>` : ""}
      </div>`}
    `;
    deviceGrid.appendChild(card);
  });
}

function openModal(m, on) { if (m) m.hidden = !on; }

/* ================= 17. 设备添加/编辑弹窗 ================= */
function templateOptions(type) {
  return Object.keys(DEVICE_TEMPLATES)
    .filter((k) => DEVICE_TEMPLATES[k].type === type && !["ten_in_one", "actuator_aimo"].includes(k))
    .map((k) => `<option value="${k}">${DEVICE_TEMPLATES[k].icon} ${DEVICE_TEMPLATES[k].name}</option>`)
    .join("");
}

function syncProtocolFields() {
  const proto = modalForm.fProtocol ? modalForm.fProtocol.value : "sim";
  const mq = $("mqttFields");
  const mb = $("modbusFields");
  if (mq) mq.hidden = proto !== "mqtt";
  if (mb) mb.hidden = proto !== "modbus";
  const ctrlWrap = $("fCtrlTopicWrap");
  if (ctrlWrap && modalForm.fType) {
    ctrlWrap.style.opacity = modalForm.fType.value === "actuator" ? "1" : "0.45";
  }
}

function openDeviceModal(dev) {
  editDeviceId = dev ? dev.id : null;
  if ($("deviceModalTitle")) $("deviceModalTitle").textContent = dev ? "编辑设备" : "添加设备";
  const type = dev ? dev.type : (deviceModal.dataset.presetType || "sensor");
  modalForm.fName.value = dev ? dev.name : "";
  modalForm.fType.value = type;
  modalForm.fTemplate.innerHTML = templateOptions(type);
  const keys = Object.keys(DEVICE_TEMPLATES).filter((k) => DEVICE_TEMPLATES[k].type === type && !["ten_in_one", "actuator_aimo"].includes(k));
  const curTpl = dev ? (dev.tplKey || "") : "";
  if (keys.length) modalForm.fTemplate.value = (curTpl && keys.includes(curTpl)) ? curTpl : keys[0];
  modalForm.fLocation.value = dev ? (dev.location || "") : "";
  modalForm.fProtocol.value = dev ? dev.protocol : "sim";
  modalForm.fDesc.value = dev ? (dev.desc || "") : "";
  if (dev && dev.protocol === "mqtt") {
    modalForm.fBroker.value = dev.conn.broker || "";
    modalForm.fClientId.value = dev.conn.clientId || "";
    modalForm.fUser.value = dev.conn.user || "";
    modalForm.fPass.value = dev.conn.pass || "";
    modalForm.fTopic.value = dev.conn.topic || "";
    modalForm.fCtrlTopic.value = dev.conn.ctrlTopic || "";
    modalForm.fField.value = dev.conn.field || "";
    modalForm.fQos.value = String(dev.conn.qos || 0);
  } else {
    ["fBroker", "fClientId", "fUser", "fPass", "fTopic", "fCtrlTopic", "fField"].forEach((k) => { modalForm[k].value = ""; });
    modalForm.fQos.value = "0";
  }
  syncProtocolFields();
  openModal(deviceModal, true);
}

function collectFormDevice() {
  const name = modalForm.fName.value.trim();
  if (!name) { toast("请填写设备名称"); return null; }
  const type = modalForm.fType.value;
  const protocol = modalForm.fProtocol.value;
  const tplKey = modalForm.fTemplate.value;
  const tpl = DEVICE_TEMPLATES[tplKey];
  if (!tpl) { toast("请选择设备模板"); return null; }
  const device = {
    id: editDeviceId || ("dev_" + Date.now().toString(36)),
    name, type, removable: true, protocol,
    location: modalForm.fLocation.value.trim(),
    desc: modalForm.fDesc.value.trim(),
    tplKey,
    online: false,
  };
  if (type === "sensor") {
    device.params = tpl.params.map((p) => ({ ...p, value: p.base }));
  } else {
    device.outputs = tpl.outputs.map((o) => ({ ...o }));
  }
  if (protocol === "mqtt") {
    device.conn = {
      broker: modalForm.fBroker.value.trim(),
      clientId: modalForm.fClientId.value.trim(),
      user: modalForm.fUser.value.trim(),
      pass: modalForm.fPass.value,
      topic: modalForm.fTopic.value.trim(),
      ctrlTopic: modalForm.fCtrlTopic.value.trim(),
      field: modalForm.fField.value.trim(),
      qos: Number(modalForm.fQos.value) || 0,
    };
  } else {
    device.conn = {};
  }
  return device;
}

function saveDevice() {
  const dev = collectFormDevice();
  if (!dev) return;
  const existing = editDeviceId ? findDevice(editDeviceId) : null;
  if (existing) {
    if (existing.type === "sensor" && dev.params && existing.params && dev.params.length === existing.params.length) {
      dev.params.forEach((np, i) => {
        if (existing.params[i] && existing.params[i].tag === np.tag) np.value = existing.params[i].value;
      });
    }
    const arr = existing.type === "sensor" ? registry.sensors : registry.actuators;
    arr[arr.indexOf(existing)] = dev;
    logEvent(`设备更新: ${dev.name}`);
    toast(`已更新「${dev.name}」`);
  } else {
    const dup = registry.sensors.concat(registry.actuators).some((d) => d.name === dev.name);
    if (dup) { toast("已存在同名设备"); return; }
    if (dev.type === "sensor") registry.sensors.push(dev);
    else registry.actuators.push(dev);
    logEvent(`设备注册: ${dev.name}（${protoName(dev.protocol)}）`);
    toast(`✅ 已注册「${dev.name}」`);
  }
  saveRegistry();
  openModal(deviceModal, false);
  mqttManager.connectAll();
  organize();
  renderPage(currentPage);
}

function removeDevice(id) {
  const dev = findDevice(id);
  if (!dev) return;
  if (!dev.removable) { toast("内置设备不可删除"); return; }
  if (dev.type === "sensor") registry.sensors = registry.sensors.filter((d) => d.id !== id);
  else if (dev.type === "actuator") registry.actuators = registry.actuators.filter((d) => d.id !== id);
  rules = rules.filter((r) => r.trig.deviceId !== id && r.act.deviceId !== id);
  saveRules();
  saveRegistry();
  mqttManager.connectAll(); // 顺带 prune 空客户端
  organize();
  renderPage(currentPage);
  toast(`已删除「${dev.name}」`);
  logEvent(`设备删除: ${dev.name}`);
}

/* ================= 18. 批量注册 ================= */
function batchTplOptions() {
  return Object.keys(DEVICE_TEMPLATES)
    .filter((k) => !["ten_in_one", "actuator_aimo"].includes(k))
    .map((k) => `<option value="${k}">${DEVICE_TEMPLATES[k].icon} ${DEVICE_TEMPLATES[k].name}</option>`)
    .join("");
}

function openBatchModal() {
  const tpl = $("fBatchTpl");
  if (tpl) tpl.innerHTML = batchTplOptions();
  const mq = $("fBatchProto") ? $("fBatchProto").value === "mqtt" : false;
  if ($("fBatchBrokerWrap")) $("fBatchBrokerWrap").hidden = !mq;
  if ($("fBatchTopicWrap")) $("fBatchTopicWrap").hidden = !mq;
  openModal(batchModal, true);
}

function doBatch() {
  const tplKey = $("fBatchTpl").value;
  const n = clamp(parseInt(($("fBatchCount") ? $("fBatchCount").value : "12"), 10) || 0, 1, 300);
  const prefix = ($("fBatchPrefix") ? $("fBatchPrefix").value.trim() : "") || "新设备";
  const proto = $("fBatchProto") ? $("fBatchProto").value : "sim";
  const tpl = DEVICE_TEMPLATES[tplKey];
  if (!tpl) return;
  let added = 0;
  for (let i = 1; i <= n; i++) {
    const id = "batch_" + Date.now().toString(36) + "_" + i;
    const dev = {
      id, name: prefix + String(i).padStart(2, "0"),
      type: tpl.type, removable: true, protocol: proto,
      location: "批量注册", desc: tpl.desc, tplKey, online: false,
    };
    if (tpl.type === "sensor") dev.params = tpl.params.map((p) => ({ ...p, value: p.base }));
    else dev.outputs = tpl.outputs.map((o) => ({ ...o }));
    if (proto === "mqtt") {
      const base = ($("fBatchTopicBase") ? $("fBatchTopicBase").value.trim() : "") || "iiot/batch";
      dev.conn = {
        broker: ($("fBatchBroker") ? $("fBatchBroker").value.trim() : "") || "wss://broker.emqx.io:8084/mqtt",
        clientId: "iiot_batch", user: "", pass: "",
        topic: `${base}/${i}/data`, ctrlTopic: `${base}/${i}/cmd`, field: tpl.type === "sensor" ? (tpl.params[0] ? tpl.params[0].tag : "") : "",
        qos: 0,
      };
    } else {
      dev.conn = {};
    }
    if (tpl.type === "sensor") registry.sensors.push(dev);
    else registry.actuators.push(dev);
    added++;
  }
  saveRegistry();
  openModal(batchModal, false);
  mqttManager.connectAll();
  organize();
  const msg = [`✅ 批量注册 ${added} 台「${tpl.name}」`];
  if (pageMeta.data) msg.push("已自动创建「数据采集」页");
  if (pageMeta.console) msg.push("已自动创建「控制台」页");
  toast(msg.join("，"));
  logEvent(`批量注册 ${added} 台 ${tpl.name}（${protoName(proto)}）`);
  renderPage(currentPage);
}

/* ================= 19. 渲染：规则页 ================= */
function fillRuleSelects() {
  const rd = $("ruleDevice"), rp = $("ruleParam"), ra = $("ruleAct"), ro = $("ruleOut");
  if (!rd || !ra) return;
  const prevD = rd.value, prevA = ra.value;
  rd.innerHTML = "";
  registry.sensors.forEach((d) => {
    const o = document.createElement("option");
    o.value = d.id; o.textContent = d.name;
    rd.appendChild(o);
  });
  ra.innerHTML = "";
  registry.actuators.forEach((d) => {
    const o = document.createElement("option");
    o.value = d.id; o.textContent = d.name;
    ra.appendChild(o);
  });
  if (prevD && registry.sensors.some((d) => d.id === prevD)) rd.value = prevD;
  if (prevA && registry.actuators.some((d) => d.id === prevA)) ra.value = prevA;
  fillRuleParam();
  fillRuleOut();
}

function fillRuleParam() {
  const rd = $("ruleDevice"), rp = $("ruleParam");
  if (!rd || !rp) return;
  const dev = findDevice(rd.value);
  rp.innerHTML = "";
  if (!dev) return;
  dev.params.forEach((p) => {
    const o = document.createElement("option");
    o.value = p.tag; o.textContent = p.tag;
    rp.appendChild(o);
  });
}

function fillRuleOut() {
  const ra = $("ruleAct"), ro = $("ruleOut");
  if (!ra || !ro) return;
  const dev = findDevice(ra.value);
  ro.innerHTML = "";
  if (!dev) return;
  dev.outputs.forEach((o) => {
    const opt = document.createElement("option");
    opt.value = o.key;
    opt.textContent = o.label + (o.type === "pct" ? "（%）" : "（开关）");
    ro.appendChild(opt);
  });
}

function renderRulesPage() {
  if ($("ruleTable")) {
    const t = $("ruleTable");
    if (rulePageCount) rulePageCount.textContent = `${rules.length} 条规则`;
    t.innerHTML = "";
    rules.forEach((r) => {
      const trig = Boolean(ruleStatus[r.id]);
      const row = document.createElement("div");
      row.className = "rule-row";
      const isSeed = seedRules().some((s) => s.id === r.id);
      row.innerHTML = `
        <span class="r-name">${r.name}</span>
        <span class="r-expr">${ruleExpr(r)}</span>
        <span class="st ${r.auto ? "auto" : ""}">${r.auto ? "自动执行" : "仅提示"}</span>
        <span class="st ${trig ? "tripped" : ""}">${trig ? "已触发" : "监测中"}</span>
        <label class="form-item chk" style="padding-top:0;">启用<input type="checkbox" data-enable="${r.id}" ${r.enable ? "checked" : ""}></label>
        ${isSeed ? "" : `<div class="card-actions"><button class="danger" data-delrule="${r.id}">删除</button></div>`}
      `;
      t.appendChild(row);
    });
    t.querySelectorAll("[data-enable]").forEach((cb) => cb.addEventListener("change", () => {
      const r = rules.find((x) => x.id === cb.dataset.enable);
      if (r) {
        r.enable = cb.checked;
        if (!r.enable) ruleStatus[r.id] = false;
        saveRules(); renderRulesPage(); renderRules();
      }
    }));
    t.querySelectorAll("[data-delrule]").forEach((b) => b.addEventListener("click", () => {
      rules = rules.filter((x) => x.id !== b.dataset.delrule);
      delete ruleStatus[b.dataset.delrule];
      saveRules(); renderRulesPage(); renderRules();
      toast("规则已删除");
    }));
  }
  fillRuleSelects();
}

function addRule() {
  const rd = $("ruleDevice"), rp = $("ruleParam"), ro = $("ruleOp"), rv = $("ruleValue");
  const ra = $("ruleAct"), rout = $("ruleOut"), rval = $("ruleActVal"), rauto = $("ruleAuto");
  if (!rd || !ra || !rp || !rout) return;
  const dev = findDevice(rd.value), act = findDevice(ra.value);
  if (!dev || !act) return;
  const param = rp.value;
  const op = ro.value;
  const th = Number(rv.value) || 0;
  const outKey = rout.value;
  const outVal = (rval.value === "" || rval.value === undefined) ? 1 : Number(rval.value);
  const auto = !!rauto.checked;
  const id = "r_" + Date.now().toString(36);
  const outLabelTxt = (act.outputs.find((o) => o.key === outKey) || {}).label || outKey;
  rules.push({
    id,
    name: `${dev.name}·${param} ${op} ${th} → ${act.name}·${outLabelTxt}`,
    enable: true, auto,
    trig: { deviceId: dev.id, param, op, value: th },
    act: { deviceId: act.id, out: outKey, value: outVal },
  });
  ruleStatus[id] = false;
  saveRules();
  renderRulesPage();
  renderRules();
  toast("规则已添加");
  logEvent(`新增规则: ${rules[rules.length - 1].name}`);
}

/* ================= 20. AI 界面重构 ================= */
function renderAiPick() {
  if (!aiDevicePick) return;
  aiDevicePick.innerHTML = "";
  const devs = registry.sensors.concat(registry.actuators);
  if (!devs.length) {
    aiDevicePick.innerHTML = `<p class="muted" style="font-size:12px;">暂无设备</p>`;
    return;
  }
  devs.forEach((d) => {
    const grp = document.createElement("div");
    grp.className = "ai-dev";
    const items = d.type === "sensor" ? d.params : d.outputs;
    const attrLabels = items.map((it) => {
      const key = d.type === "sensor" ? it.tag : it.key;
      const txt = d.type === "sensor" ? it.tag : it.label;
      return `<label class="pick small on"><input type="checkbox" class="ai-attr-cb" data-dev="${d.id}" value="${key}" checked> ${txt}</label>`;
    }).join("");
    grp.innerHTML = `
      <label class="pick on"><input type="checkbox" class="ai-dev-cb" value="${d.id}" checked> ${d.name} <span class="ai-dev-meta">${d.type === "sensor" ? "数据" : "控制"} · ${protoName(d.protocol)}</span></label>
      <div class="ai-attr">${attrLabels}</div>`;
    aiDevicePick.appendChild(grp);
  });
}

function syncAiPickState() {
  if (!aiDevicePick) return;
  aiDevicePick.querySelectorAll(".ai-dev").forEach((grp) => {
    const devCb = grp.querySelector(".ai-dev-cb");
    const attrs = Array.from(grp.querySelectorAll(".ai-attr-cb"));
    const allOn = attrs.length > 0 && attrs.every((a) => a.checked);
    if (devCb) devCb.checked = allOn;
    if (devCb && devCb.closest("label")) devCb.closest("label").classList.toggle("on", allOn);
    attrs.forEach((a) => a.closest("label").classList.toggle("on", a.checked));
  });
}

function aiSelection() {
  const items = [];
  aiDevicePick.querySelectorAll(".ai-dev").forEach((grp) => {
    const devId = grp.querySelector(".ai-dev-cb").value;
    const attrs = Array.from(grp.querySelectorAll(".ai-attr-cb:checked")).map((a) => a.value);
    if (devId && attrs.length) items.push({ deviceId: devId, attrs });
  });
  return items;
}

function renderAiStyles() {
  if (!aiStylePick) return;
  aiStylePick.innerHTML = "";
  AI_STYLES.forEach((s) => {
    const l = document.createElement("label");
    l.className = "ai-style" + (s.id === aiState.style ? " on" : "");
    l.innerHTML = `<span class="ai-style-icon">${s.icon}</span><span class="ai-style-txt"><b>${s.label}</b><small>${s.desc}</small></span>`;
    l.addEventListener("click", () => { aiState.style = s.id; renderAiStyles(); invalidateAiPlan(); });
    aiStylePick.appendChild(l);
  });
}

function renderAiManage() {
  if (!aiPageManage) return;
  aiPageManage.innerHTML = "";
  if (!dynamicPages.length && !aiOverviewOverride) return;
  const head = document.createElement("div");
  head.className = "ai-sec-title";
  head.textContent = "已生成的自定义页面";
  aiPageManage.appendChild(head);
  const list = document.createElement("div");
  list.className = "ai-manage-list";
  if (aiOverviewOverride) {
    const r = document.createElement("div");
    r.className = "ai-manage-item";
    r.innerHTML = `<span>总览（${styleLabel(aiOverviewOverride.style)} · 覆盖中）</span>
      <button class="modal-btn mini" data-ai-open="overview">打开</button>
      <button class="modal-btn mini danger" data-ai-ov-reset="1">还原</button>`;
    list.appendChild(r);
  }
  dynamicPages.forEach((pg) => {
    const r = document.createElement("div");
    r.className = "ai-manage-item";
    r.innerHTML = `<span title="${pg.title}">${pg.title}（${styleLabel(pg.style)}）</span>
      <button class="modal-btn mini" data-ai-open="${pg.id}">打开</button>
      <button class="modal-btn mini danger" data-ai-del="${pg.id}">删除</button>`;
    list.appendChild(r);
  });
  aiPageManage.appendChild(list);
}

function styleLabel(id) {
  const s = AI_STYLES.find((x) => x.id === id);
  return s ? s.label : id;
}

function isTitleTaken(title) {
  const t = (title || "").trim();
  if (!t) return false;
  const reserved = Object.keys(PAGE_NAMES).concat(Object.values(PAGE_NAMES));
  if (reserved.includes(t)) return true;
  return dynamicPages.some((p) => p.title === t);
}

function uniquePageTitle(raw) {
  let t = (raw || "").trim();
  if (!t) t = "自定义页面";
  if (t.length > 14) t = t.slice(0, 14);
  let out = t;
  let n = 2;
  while (isTitleTaken(out)) out = `${t}${n++}`;
  return out;
}

function invalidateAiPlan() {
  window._aiPlan = null;
  if (aiResult) aiResult.hidden = true;
  if (aiResultEmpty) aiResultEmpty.hidden = false;
}

function buildPrompt(req, spec) {
  const devLines = spec.devices.map(({ deviceId, attrs }) => {
    const d = findDevice(deviceId);
    if (!d) return "";
    const desc = d.type === "sensor"
      ? attrs.join(" / ")
      : attrs.map((k) => { const o = d.outputs.find((x) => x.key === k); return o ? o.label : k; }).join(" / ");
    return `- ${d.name}（${d.type === "sensor" ? "数据" : "控制"} · ${protoName(d.protocol)}）→ 属性：${desc}`;
  }).filter(Boolean);
  const target = spec.target === "overview" ? "重构「总览」页面内容区" : `新建导航页「${spec.title}」`;
  return [
    "【角色】你是工业互联网监测系统界面重构 AI，负责按用户需求在给定风格框架上重排或生成页面。",
    "【系统现状】深色 DataV 工业中控 + hash 路由多页面，吸顶导航栏 + 悬浮导航坞；支持在导航栏新建可命名页面。",
    "【视觉约束】保持深色工业风（主色 #00e5ff、强调 #19f5c1）；严禁生成账号/登录/注册等无关 UI。",
    `【风格框架】${styleLabel(spec.style)}（${spec.style}）`,
    `【重构目标】${target}`,
    "【参与设备与属性】",
    devLines.join("\n") || "（未选择）",
    "【本次需求】" + (req || "无额外说明，按所选风格自动排版。"),
    "【输出要求】请输出可直接执行的 JSON：{title, style, devices:[{deviceId,attrs:[...]}]}，并附 50 字以内排版说明。",
  ].join("\n");
}

function generateAiPlan() {
  const req = aiPromptText.value.trim();
  const devices = aiSelection();
  if (!devices.length) { toast("请至少勾选一个设备属性"); return null; }
  const target = aiState.target;
  let title = "总览";
  if (target === "new") {
    const raw = aiNewPageName ? aiNewPageName.value.trim() : "";
    if (!raw) { toast("请先给新页面命名"); if (aiNewPageName && aiNewPageName.focus) aiNewPageName.focus(); return null; }
    if (isTitleTaken(raw)) { toast(`名称「${raw}」已存在或被系统占用，请换一个`); if (aiNewPageName && aiNewPageName.focus) aiNewPageName.focus(); return null; }
    title = raw;
  }
  const spec = { style: aiState.style, target, title, devices };

  let sensorCnt = 0, actCnt = 0, attrCnt = 0;
  devices.forEach(({ deviceId, attrs }) => {
    const d = findDevice(deviceId);
    if (!d) return;
    if (d.type === "sensor") sensorCnt += 1; else actCnt += 1;
    attrCnt += attrs.length;
  });

  const changes = [];
  if (target === "overview") {
    changes.push(`重构「总览」内容区：采用「${styleLabel(spec.style)}」风格，展示 ${sensorCnt} 台数据设备 / ${actCnt} 台控制设备，共 ${attrCnt} 项属性`);
  } else {
    changes.push(`新建导航页「${spec.title}」：采用「${styleLabel(spec.style)}」风格，展示 ${sensorCnt} 台数据设备 / ${actCnt} 台控制设备，共 ${attrCnt} 项属性`);
  }
  if (req) changes.push(`需求说明已写入方案与提示词：${req}`);
  changes.push("保持数据采集 / 控制台 / 设备 / 规则等既有页面不变");
  changes.push("保持 DataV 深色工业风（#00e5ff / #19f5c1），不得改变整体配色基调");
  changes.push("约束：严禁生成账号/登录/注册等无关 UI");

  const prompt = buildPrompt(req, spec);
  const pages = [{
    name: target === "new" ? `dyn:${spec.title}` : "overview",
    title: target === "new" ? spec.title : "总览",
    state: target === "new" ? "new" : "keep",
    style: spec.style,
    devices: devices.map((x) => x.deviceId),
    note: `${styleLabel(spec.style)}风格 · ${attrCnt} 项属性`,
  }];
  const plan = { pages, changes, prompt, spec };
  window._aiPlan = plan;
  return plan;
}

function renderAiPlan(plan) {
  if (!aiPlan) return;
  aiPlan.innerHTML = "";
  plan.pages.forEach((pg) => {
    const card = document.createElement("div");
    card.className = `plan-card ${pg.state === "new" ? "new" : ""}`;
    const chips = pg.devices.map((id) => {
      const d = findDevice(id);
      return `<span class="chip">${d ? d.name : id}</span>`;
    }).join("");
    card.innerHTML = `
      <h4>${pg.state === "new" ? "🆕 新建" : "🔄 重构"} · ${pg.title} <small>${styleLabel(pg.style)}</small></h4>
      <p class="plan-note">${pg.note}</p>
      <div class="plan-chips">${chips || "（未选设备）"}</div>
    `;
    aiPlan.appendChild(card);
  });
}

function generateAiLayout() {
  const plan = generateAiPlan();
  if (!plan) return;
  aiChanges.innerHTML = "";
  plan.changes.forEach((c) => {
    const li = document.createElement("li");
    li.textContent = c;
    aiChanges.appendChild(li);
  });
  aiPromptOut.textContent = plan.prompt;
  renderAiPlan(plan);
  aiResultEmpty.hidden = true;
  aiResult.hidden = false;
}

function applyAiLayout() {
  const plan = window._aiPlan;
  if (!plan) { toast("请先生成重构方案"); return; }
  const spec = plan.spec;
  if (spec.target === "overview") {
    aiOverviewOverride = { style: spec.style, devices: spec.devices };
    saveAiOverviewOverride();
    openModal(aiModal, false);
    if (currentPage !== "overview") goto("overview");
    else renderPage("overview");
    toast(`✨ 总览内容区已按「${styleLabel(spec.style)}」风格重构`);
  } else {
    const pg = createDynamicPage(spec.title, spec.style, spec.devices);
    openModal(aiModal, false);
    if (pg) goto(pg.id);
    toast(`✨ 已新建导航页「${spec.title}」`);
  }
  logEvent(`AI 界面重构已应用（${styleLabel(spec.style)}）`);
}

function copyPrompt() {
  const text = aiPromptOut.textContent;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toast("提示词已复制"));
  } else {
    toast("未复制：请手动选中文本 Ctrl+C");
  }
}

function resetAi() {
  aiPromptText.value = "";
  aiState.style = "grid";
  aiState.target = "overview";
  if (aiNewPageName) aiNewPageName.value = "";
  if (aiNewPageRow) aiNewPageRow.hidden = true;
  const ovRadio = document.querySelector('input[name="aiTarget"][value="overview"]');
  if (ovRadio) ovRadio.checked = true;
  aiResult.hidden = true;
  aiResultEmpty.hidden = false;
  aiPlan.innerHTML = "";
  window._aiPlan = null;
  renderAiPick();
  renderAiStyles();
  renderAiManage();
  toast("已恢复初始状态");
}

function openAiModal() {
  renderAiPick();
  renderAiStyles();
  renderAiManage();
  if (aiNewPageRow) aiNewPageRow.hidden = aiState.target !== "new";
  aiResult.hidden = true;
  aiResultEmpty.hidden = false;
  window._aiPlan = null;
  openModal(aiModal, true);
}

/* ================= 20b. AI 动态页面与风格渲染 ================= */
function dynId() {
  return "dyn_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function loadDynamicPages() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.dynPages);
    return raw ? (JSON.parse(raw) || []) : [];
  } catch (e) { return []; }
}
function saveDynamicPages() {
  try { localStorage.setItem(STORAGE_KEYS.dynPages, JSON.stringify(dynamicPages)); } catch (e) { /* ignore */ }
}
function loadAiOverviewOverride() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ovOverride);
    return raw ? (JSON.parse(raw) || null) : null;
  } catch (e) { return null; }
}
function saveAiOverviewOverride() {
  try {
    if (aiOverviewOverride) localStorage.setItem(STORAGE_KEYS.ovOverride, JSON.stringify(aiOverviewOverride));
    else localStorage.removeItem(STORAGE_KEYS.ovOverride);
  } catch (e) { /* ignore */ }
}

function getDynamicPage(id) { return dynamicPages.find((p) => p.id === id); }
function isDynamicPage(name) { return getDynamicPage(name) != null; }

function createDynamicPage(title, style, devices) {
  const pg = { id: dynId(), title: uniquePageTitle(title), style, devices };
  dynamicPages.push(pg);
  saveDynamicPages();
  ensureDynamicPageDom(pg);
  return pg;
}

function removeDynamicPage(id) {
  const idx = dynamicPages.findIndex((p) => p.id === id);
  if (idx < 0) return;
  dynamicPages.splice(idx, 1);
  saveDynamicPages();
  const sec = $("page-" + id);
  if (sec) sec.remove();
  const tab = document.querySelector(`.nav-tab[data-page="${id}"]`);
  if (tab) tab.remove();
  if (currentPage === id) goto("overview");
  renderAiManage();
  toast("已删除自定义页面");
}

function ensureDynamicPageDom(pg) {
  const appMain = document.getElementById("appMain");
  if (appMain && !$("page-" + pg.id)) {
    const sec = document.createElement("section");
    sec.className = "page dyn-page";
    sec.id = "page-" + pg.id;
    sec.hidden = true;
    sec.innerHTML = `
      <header class="page-head dv-panel">
        <div><h2>${pg.title}</h2><p>${styleLabel(pg.style)} 风格 · 由 AI 界面重构生成</p></div>
        <div class="page-head-tools">
          <span class="status-pill">${styleLabel(pg.style)}</span>
          <button class="act-btn danger" data-dyn-del="${pg.id}">✕ 删除此页</button>
        </div>
      </header>
      <div class="dyn-stage" id="dynStage-${pg.id}"></div>`;
    appMain.appendChild(sec);
  }
  const topNav = document.getElementById("topNav");
  if (topNav && !document.querySelector(`.nav-tab[data-page="${pg.id}"]`)) {
    const a = document.createElement("a");
    a.className = "nav-tab";
    a.dataset.page = pg.id;
    a.textContent = pg.title;
    topNav.appendChild(a);
  }
  }

function bootstrapDynamicPages() {
  dynamicPages.forEach((pg) => ensureDynamicPageDom(pg));
}

/* ---------- 总览覆盖视图 ---------- */
function renderOverviewOverride() {
  if (!dvMain || !ovOverrideStage) return;
  dvMain.classList.add("ov-override");
  ovOverrideStage.innerHTML = "";
  renderMeta();
  const head = document.createElement("div");
  head.className = "ov-override-head dv-panel";
  head.innerHTML = `
    <div class="ov-titles">
      <span class="ov-tag">✦ AI 重构视图</span>
      <span class="ov-sub">${styleLabel(aiOverviewOverride.style)} 风格 · 由本地排版引擎生成</span>
    </div>
    <button class="act-btn" id="btnOvRestore">还原默认总览</button>`;
  ovOverrideStage.appendChild(head);
  const body = document.createElement("div");
  body.className = "ov-override-body";
  renderStyleInto(body, aiOverviewOverride);
  wireDynControls(body);
  ovOverrideStage.appendChild(body);
  const rb = $("btnOvRestore");
  if (rb) rb.addEventListener("click", restoreDefaultOverview);
}

function restoreDefaultOverview() {
  aiOverviewOverride = null;
  saveAiOverviewOverride();
  if (dvMain) dvMain.classList.remove("ov-override");
  if (ovOverrideStage) ovOverrideStage.innerHTML = "";
  ensureCharts();
  if (chartsInited) requestAnimationFrame(() => { [gaugeChart, actuatorChart, trendChart].forEach((c) => c && c.resize()); });
  renderPage("overview");
  renderAiManage();
  toast("已还原默认总览");
}

/* ---------- 风格渲染 ---------- */
function renderDynamicPage(name) {
  const pg = getDynamicPage(name);
  if (!pg) return;
  const stage = $("dynStage-" + pg.id);
  if (!stage) return;
  stage.innerHTML = "";
  renderStyleInto(stage, { style: pg.style, devices: pg.devices });
  wireDynControls(stage);
}

function resolveAiGroups(devices) {
  const sensors = [], actuators = [];
  (devices || []).forEach(({ deviceId, attrs }) => {
    const d = findDevice(deviceId);
    if (!d) return;
    if (d.type === "sensor") {
      const params = d.params.filter((p) => attrs.includes(p.tag));
      if (params.length) sensors.push({ dev: d, params });
    } else {
      const outs = d.outputs.filter((o) => attrs.includes(o.key));
      if (outs.length) actuators.push({ dev: d, outs });
    }
  });
  return { sensors, actuators };
}

function dynSensor(p) {
  const v = Number(p.value || 0);
  const [min, max] = p.range || [0, 100];
  const meter = clamp(((v - min) / (max - min)) * 100, 0, 100);
  const al = evaluateAlarm(p);
  const cls = al.level === "err" ? "v-err" : al.level === "warn" ? "v-warn" : "";
  return { cls, meter, val: fmtVal(v), tag: p.tag, unit: p.unit || "", pk: cssEsc(p.tag) };
}

function sensorPanel(dev, params) {
  const inner = params.map((p) => {
    const x = dynSensor(p);
    return `<div class="dyn-row ${x.cls}"><span class="dyn-tag">${x.tag}</span><span class="dyn-val" data-pk="${x.pk}">${x.val}</span><span class="dyn-unit">${x.unit}</span><div class="sensor-meter dyn-m"><span class="sensor-meter-fill" data-bar="${x.pk}" style="width:${x.meter}%"></span></div></div>`;
  }).join("");
  return `<div class="dev-panel live" data-pid="${dev.id}">
    <div class="dev-head"><div><h3>${dev.name}</h3><div class="dev-loc">${dev.location || ""}</div></div><div class="dev-tags">${protoPill(dev)}</div></div>${inner}</div>`;
}

function sensorHeroPanel(dev, params) {
  const first = params[0];
  const x = dynSensor(first);
  const rest = params.slice(1).map((p) => {
    const y = dynSensor(p);
    return `<div class="dyn-row ${y.cls}"><span class="dyn-tag">${y.tag}</span><span class="dyn-val" data-pk="${y.pk}">${y.val}</span><span class="dyn-unit">${y.unit}</span></div>`;
  }).join("");
  return `<div class="dev-panel live dyn-hero" data-pid="${dev.id}">
    <div class="dev-head"><div><h3>${dev.name}</h3><div class="dev-loc">${dev.location || ""}</div></div><div class="dev-tags">${protoPill(dev)}</div></div>
    <div class="dyn-attrcard hero ${x.cls}"><p class="dyn-tag">${x.tag}</p><p class="dyn-val big"><span data-pk="${x.pk}">${x.val}</span><span class="dyn-unit">${x.unit}</span></p><div class="sensor-meter"><span class="sensor-meter-fill" data-bar="${x.pk}" style="width:${x.meter}%"></span></div></div>
    ${rest}</div>`;
}

function actPanel(dev, outs) {
  return `<div class="dev-panel live" data-pid="${dev.id}">
    <div class="dev-head"><div><h3>${dev.name}</h3><div class="dev-loc">${dev.location || ""}</div></div><div class="dev-tags">${protoPill(dev)}</div></div>
    <div class="out-list">${outs.map((o) => outrow(dev, o)).join("")}</div></div>`;
}

function renderStyleInto(container, spec) {
  const groups = resolveAiGroups(spec.devices);
  container.innerHTML = "";
  if (!groups.sensors.length && !groups.actuators.length) {
    container.innerHTML = `<div class="empty-state"><div class="big">✦</div><p>所选设备的属性已不存在（可能已删除），请重新生成。</p></div>`;
    return;
  }
  const style = spec.style || "grid";
  if (style === "split") renderStyleSplit(container, groups);
  else if (style === "list") renderStyleList(container, groups);
  else if (style === "gauge") renderStyleGauge(container, groups);
  else if (style === "ring") renderStyleRing(container, groups);
  else renderStyleGrid(container, groups);
}

function renderStyleGrid(container, g) {
  const cards = [];
  g.sensors.forEach(({ dev, params }) => {
    const attrs = params.map((p) => {
      const x = dynSensor(p);
      return `<div class="dyn-attr ${x.cls}"><p class="dyn-tag">${x.tag}</p><p class="dyn-val"><span data-pk="${x.pk}">${x.val}</span><span class="dyn-unit">${x.unit}</span></p><div class="sensor-meter"><span class="sensor-meter-fill" data-bar="${x.pk}" style="width:${x.meter}%"></span></div></div>`;
    }).join("");
    cards.push(`<div class="dev-panel live" data-pid="${dev.id}"><div class="dev-head"><div><h3>${dev.name}</h3><div class="dev-loc">${dev.location || ""}</div></div><div class="dev-tags">${protoPill(dev)}</div></div><div class="dyn-attrs">${attrs}</div></div>`);
  });
  g.actuators.forEach(({ dev, outs }) => cards.push(actPanel(dev, outs)));
  container.innerHTML = `<div class="dyn-wrap dyn-grid">${cards.join("")}</div>`;
}

function renderStyleList(container, g) {
  const rows = [];
  g.sensors.forEach(({ dev, params }) => rows.push(`<div class="dev-panel live dyn-list-panel" data-pid="${dev.id}"><div class="dyn-list-head"><h3>${dev.name}</h3>${protoPill(dev)}</div>${sensorPanelInner(dev, params)}</div>`));
  g.actuators.forEach(({ dev, outs }) => rows.push(`<div class="dev-panel live dyn-list-panel" data-pid="${dev.id}"><div class="dyn-list-head"><h3>${dev.name}</h3>${protoPill(dev)}</div><div class="out-list">${outs.map((o) => outrow(dev, o)).join("")}</div></div>`));
  container.innerHTML = `<div class="dyn-wrap dyn-list">${rows.join("")}</div>`;
}

function sensorPanelInner(dev, params) {
  return params.map((p) => {
    const x = dynSensor(p);
    return `<div class="dyn-row ${x.cls}"><span class="dyn-tag">${x.tag}</span><span class="dyn-val" data-pk="${x.pk}">${x.val}</span><span class="dyn-unit">${x.unit}</span><div class="sensor-meter dyn-m"><span class="sensor-meter-fill" data-bar="${x.pk}" style="width:${x.meter}%"></span></div></div>`;
  }).join("");
}

function renderStyleSplit(container, g) {
  const left = g.sensors.slice(1).map(({ dev, params }) => sensorPanel(dev, params)).join("");
  const center = g.sensors.length ? sensorHeroPanel(g.sensors[0].dev, g.sensors[0].params) : `<div class="empty-state"><div class="big">◧</div><p>无数据设备</p></div>`;
  const right = g.actuators.map(({ dev, outs }) => actPanel(dev, outs)).join("");
  container.innerHTML = `<div class="dyn-wrap dyn-split">
    <div class="dyn-col">${left || '<div class="dyn-none">无更多数据设备</div>'}</div>
    <div class="dyn-col">${center}</div>
    <div class="dyn-col">${right || '<div class="dyn-none">无控制设备</div>'}</div>
  </div>`;
}

function renderStyleGauge(container, g) {
  let hero = null, restSensors = g.sensors, restActs = g.actuators;
  if (g.sensors.length) { hero = g.sensors[0]; restSensors = g.sensors.slice(1); }
  else if (g.actuators.length) { hero = g.actuators[0]; restActs = g.actuators.slice(1); }
  const heroHtml = hero ? (hero.params ? sensorHeroPanel(hero.dev, hero.params) : actPanel(hero.dev, hero.outs)) : "";
  const rest = restSensors.map(({ dev, params }) => sensorPanel(dev, params)).concat(restActs.map(({ dev, outs }) => actPanel(dev, outs)));
  container.innerHTML = `<div class="dyn-wrap dyn-gauge"><div class="dyn-gauge-hero">${heroHtml}</div><div class="dyn-gauge-grid">${rest.join("")}</div></div>`;
}

function ringTile(p) {
  const x = dynSensor(p);
  const r = 52, C = 2 * Math.PI * r;
  const off = C * (1 - x.meter / 100);
  return `<div class="dyn-ring ${x.cls}">
    <div class="ring-box">
      <svg viewBox="0 0 120 120" class="ring-svg">
        <circle class="ring-track" cx="60" cy="60" r="${r}"></circle>
        <circle class="ring-fill" cx="60" cy="60" r="${r}" data-ring="${x.pk}" data-ring-r="${r}"
          stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"></circle>
      </svg>
      <div class="ring-center"><span class="ring-num" data-pk="${x.pk}">${x.val}</span><span class="ring-unit">${x.unit}</span></div>
    </div>
    <p class="dyn-tag">${x.tag}</p>
  </div>`;
}

function renderStyleRing(container, g) {
  const tiles = [];
  g.sensors.forEach(({ dev, params }) => params.forEach((p) => tiles.push(ringTile(p))));
  const acts = g.actuators.map(({ dev, outs }) => actPanel(dev, outs)).join("");
  container.innerHTML = `<div class="dyn-wrap dyn-ringwrap"><div class="dyn-ringgrid">${tiles.join("")}</div>${acts}</div>`;
}

function wireDynControls(root) {
  root.querySelectorAll("[data-coil]").forEach((el) => {
    el.addEventListener("click", () => {
      const host = el.closest("[data-pid]");
      if (!host) return;
      const dev = findDevice(host.dataset.pid);
      if (!dev || dev.type !== "actuator") return;
      const out = dev.outputs.find((o) => o.key === el.dataset.coil);
      if (out) setActuatorOutput(dev, out, !out.value, "AI页");
    });
  });
  root.querySelectorAll("[data-pct]").forEach((el) => {
    el.addEventListener("input", () => {
      const host = el.closest("[data-pid]");
      if (!host) return;
      const dev = findDevice(host.dataset.pid);
      if (!dev || dev.type !== "actuator") return;
      const out = dev.outputs.find((o) => o.key === el.dataset.pct);
      if (out) setActuatorOutput(dev, out, Number(el.value), "AI页");
    });
  });
}

/* ================= 21. MQTT 连接测试 ================= */
let _testClient = null;
let _testOk = false;

function testMqttConn() {
  const broker = modalForm.fBroker.value.trim();
  if (!broker) { setTestResult("请先填写 Broker 地址", false); return; }
  if (!window.MqttLib) { setTestResult("MQTT 库未加载", false); return; }
  setTestResult("连接中…", null);
  _testOk = false;
  try {
    if (_testClient) { try { _testClient.close(); } catch (e) { /* ignore */ } }
    _testClient = new window.MqttLib.MqttClient({
      broker,
      clientId: modalForm.fClientId.value.trim() || ("test_" + Math.random().toString(16).slice(2, 8)),
      username: modalForm.fUser.value.trim() || undefined,
      password: modalForm.fPass.value || undefined,
      keepalive: 15,
      autoReconnect: false,
      onStatus: (st, msg) => {
        if (st === "connected") {
          _testOk = true;
          setTestResult("✅ 连接成功，Broker 响应正常", true);
        } else if (st === "error") {
          if (!_testOk) setTestResult("❌ 连接失败/被拒绝（检查地址与凭证）", false);
        } else if (st === "reconnecting") {
          setTestResult("连接中断，重试中…", null);
        }
      },
    });
    _testClient.connect();
    setTimeout(() => {
      try { if (_testClient) { _testClient.close(); _testClient = null; } } catch (e) { /* ignore */ }
    }, 6000);
  } catch (e) {
    setTestResult("❌ 无法创建连接：" + (e && e.message ? e.message : e), false);
  }
}

function setTestResult(txt, ok) {
  const el = $("mqttTestResult");
  if (!el) return;
  el.textContent = txt;
  el.className = "mqtt-test-result" + (ok === true ? " ok" : ok === false ? " bad" : "");
}

/* ================= 22. 主循环与启动 ================= */
function renderPage(name) {
  if (name === "overview") renderOverview();
  else if (name === "data") renderDataPage();
  else if (name === "console") renderConsolePage();
  else if (name === "devices") renderDevicesPage();
  else if (name === "rules") renderRulesPage();
  else if (isDynamicPage(name)) renderDynamicPage(name);
}

function tick() {
  stepSim();
  evaluateRules();
  updateWallClock();
  if (currentPage === "overview") {
    if (aiOverviewOverride) renderPanelTexts();
    else renderOverview();
  } else if (currentPage === "data" || currentPage === "console" || isDynamicPage(currentPage)) {
    renderPanelTexts();
  }
}

function bindEvents() {
  const navGo = (e) => {
    const t = e.target && e.target.closest ? e.target.closest("[data-page]") : null;
    if (t) goto(t.dataset.page);
  };
  if ($("topNav")) $("topNav").addEventListener("click", navGo);
  if ($("floatNav")) $("floatNav").addEventListener("click", navGo);
  if ($("topNav")) $("topNav").addEventListener("wheel", (e) => {
    const nav = $("topNav");
    if (nav.scrollWidth <= nav.clientWidth + 1) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      nav.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });
  window.addEventListener("hashchange", route);

  const ft = $("floatToggle");
  if (ft) ft.addEventListener("click", () => {
    const nav = $("floatNav");
    nav.classList.toggle("collapsed");
    ft.textContent = nav.classList.contains("collapsed") ? "«" : "»";
  });

  document.querySelectorAll(".scene-btn").forEach((btn) => btn.addEventListener("click", () => applyScene(btn.dataset.scene)));

  if (brightnessRange) {
    brightnessRange.addEventListener("input", () => {
      const val = clamp(Number(brightnessRange.value) || 0, 0, 100);
      setFeatPct("bright", val);
      brightnessSyncHoldUntil = Date.now() + 1500;
      if (brightnessValue) brightnessValue.textContent = `${Math.round(val)}%`;
      setText(sideBrightness, `${Math.round(val)}%`);
      const f = featuredActuator(), o = featOut("bright");
      if (f && o) publishActuator(f, o);
    });
  }
  if (fanRange) {
    fanRange.addEventListener("input", () => {
      const val = clamp(Number(fanRange.value) || 0, 0, 100);
      setFeatPct("fan", val);
      fanSyncHoldUntil = Date.now() + 1500;
      if (fanValue) fanValue.textContent = `${Math.round(val)}%`;
      setText(sideFan, `${Math.round(val)}%`);
      const f = featuredActuator(), o = featOut("fan");
      if (f && o) publishActuator(f, o);
    });
  }

  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => openModal($(b.dataset.close), false)));
  document.querySelectorAll(".modal-mask").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m) openModal(m, false); }));

  if (modalForm.fType) {
    modalForm.fType.addEventListener("change", () => {
      modalForm.fTemplate.innerHTML = templateOptions(modalForm.fType.value);
      syncProtocolFields();
    });
  }
  if (modalForm.fProtocol) modalForm.fProtocol.addEventListener("change", syncProtocolFields);

  const fBatchProto = $("fBatchProto");
  if (fBatchProto) {
    fBatchProto.addEventListener("change", () => {
      const mq = fBatchProto.value === "mqtt";
      if ($("fBatchBrokerWrap")) $("fBatchBrokerWrap").hidden = !mq;
      if ($("fBatchTopicWrap")) $("fBatchTopicWrap").hidden = !mq;
    });
  }

  if ($("btnSaveDevice")) $("btnSaveDevice").addEventListener("click", saveDevice);
  if ($("btnTestConn")) $("btnTestConn").addEventListener("click", testMqttConn);
  if ($("btnBatchGo")) $("btnBatchGo").addEventListener("click", doBatch);

  if ($("btnAddDevice")) $("btnAddDevice").addEventListener("click", () => { deviceModal.dataset.presetType = "sensor"; openDeviceModal(null); });
  if ($("btnAddSensor")) $("btnAddSensor").addEventListener("click", () => { deviceModal.dataset.presetType = "sensor"; openDeviceModal(null); });
  if ($("btnAddActuator")) $("btnAddActuator").addEventListener("click", () => { deviceModal.dataset.presetType = "actuator"; openDeviceModal(null); });
  if ($("btnBatch")) $("btnBatch").addEventListener("click", openBatchModal);
  if ($("btnBatchFromData")) $("btnBatchFromData").addEventListener("click", openBatchModal);
  if ($("btnResetAll")) $("btnResetAll").addEventListener("click", () => { if (window.confirm("确认重置全部演示数据？")) resetAll(); });
  if ($("btnDataMore")) $("btnDataMore").addEventListener("click", () => { pageState.dataChunk += PAGE_RENDER_CHUNK; renderDataPage(); });

  if ($("btnDevices")) $("btnDevices").addEventListener("click", () => goto("devices"));
  if ($("btnAi")) $("btnAi").addEventListener("click", openAiModal);
  if ($("btnAiOv")) $("btnAiOv").addEventListener("click", openAiModal);
  if ($("btnAi2")) $("btnAi2").addEventListener("click", openAiModal);

  if ($("btnGenerate")) $("btnGenerate").addEventListener("click", generateAiLayout);
  if ($("btnApplyLayout")) $("btnApplyLayout").addEventListener("click", applyAiLayout);
  if ($("btnCopyPrompt")) $("btnCopyPrompt").addEventListener("click", copyPrompt);
  if ($("btnResetAi")) $("btnResetAi").addEventListener("click", resetAi);

  // AI 弹窗：设备+属性树
  if (aiDevicePick) aiDevicePick.addEventListener("change", (e) => {
    if (e.target && e.target.classList && e.target.classList.contains("ai-dev-cb")) {
      const grp = e.target.closest(".ai-dev");
      if (grp) grp.querySelectorAll(".ai-attr-cb").forEach((a) => { a.checked = e.target.checked; });
    }
    syncAiPickState();
    invalidateAiPlan();
  });
  // AI 弹窗：重构目标切换
  document.querySelectorAll('input[name="aiTarget"]').forEach((r) => r.addEventListener("change", () => {
    aiState.target = r.value;
    if (aiNewPageRow) aiNewPageRow.hidden = r.value !== "new";
    invalidateAiPlan();
  }));
  if (aiNewPageName) aiNewPageName.addEventListener("input", invalidateAiPlan);
  // AI 弹窗：已生成页面管理（打开/删除/还原总览）
  if (aiPageManage) aiPageManage.addEventListener("click", (e) => {
    const t = e.target && e.target.closest ? e.target.closest("[data-ai-open],[data-ai-del],[data-ai-ov-reset]") : null;
    if (!t) return;
    if (t.dataset.aiOpen) { openModal(aiModal, false); goto(t.dataset.aiOpen === "overview" ? "overview" : t.dataset.aiOpen); }
    else if (t.dataset.aiDel) removeDynamicPage(t.dataset.aiDel);
    else if (t.dataset.aiOvReset) restoreDefaultOverview();
  });
  // 动态页删除按钮（事件委托）
  const am = $("appMain");
  if (am) am.addEventListener("click", (e) => {
    const t = e.target && e.target.closest ? e.target.closest("[data-dyn-del]") : null;
    if (t) removeDynamicPage(t.dataset.dynDel);
  });

  if ($("ruleDevice")) $("ruleDevice").addEventListener("change", fillRuleParam);
  if ($("ruleAct")) $("ruleAct").addEventListener("change", fillRuleOut);
  if ($("btnAddRule")) $("btnAddRule").addEventListener("click", addRule);
  if (protoFilter) protoFilter.addEventListener("change", renderDevicesPage);

  bindGridActions();
}

// 事件委托：设备网格的 编辑/删除 统一在容器上绑定，网格重渲染后依然生效
function bindGridActions() {
  [dataGrid, consoleGrid, deviceGrid].forEach((grid) => {
    if (!grid) return;
    grid.addEventListener("click", (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      const editBtn = t.closest("[data-edit]");
      if (editBtn) { openDeviceModal(findDevice(editBtn.dataset.edit)); return; }
      const delBtn = t.closest("[data-del]");
      if (delBtn) removeDevice(delBtn.dataset.del);
    });
  });
}

function resetAll() {
  try {
    localStorage.removeItem(STORAGE_KEYS.registry);
    localStorage.removeItem(STORAGE_KEYS.rules);
  } catch (e) { /* ignore */ }
  mqttManager.closeAll();
  registry = seedRegistry();
  rules = seedRules();
  ruleStatus = {};
  rules.forEach((r) => { ruleStatus[r.id] = false; });
  organize();
  goto("overview");
  toast("已恢复初始演示数据");
  logEvent("演示数据已重置");
}

function sanitizeRules(rs) {
  return rs.filter((r) => r && r.trig && r.act && r.trig.deviceId && r.act.deviceId).map((r) => {
    r.enable = r.enable !== false;
    r.auto = !!r.auto;
    r.trig.op = r.trig.op || ">";
    r.trig.value = Number(r.trig.value) || 0;
    if (r.act.value === undefined || r.act.value === null) r.act.value = 1;
    if (!ruleStatus[r.id]) ruleStatus[r.id] = false;
    return r;
  });
}

function bootstrap() {
  rules = sanitizeRules(rules);
  rules.forEach((r) => { ruleStatus[r.id] = false; });
  bindEvents();
  updateWallClock();
  setInterval(updateWallClock, 1000);
  if (versionTagEl) versionTagEl.textContent = DASHBOARD_VERSION;
  bootstrapDynamicPages();
  organize();
  route();
  renderCoils();
  mqttManager.connectAll();
  tick();
  setInterval(tick, REFRESH_INTERVAL_MS);
  logEvent(`框架已启动 ${DASHBOARD_VERSION} · 多协议接入 / 智能分页 / AI 重构`);
}

bootstrap();
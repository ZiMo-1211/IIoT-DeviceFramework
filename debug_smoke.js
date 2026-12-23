/* ============================================================================
 * debug_smoke.js — DOM 桩冒烟测试（v2.1 多页面框架）
 * 通过 vm 加载 webui/js/lib/mqtt.js + webui/js/app.js，断言：
 *   注册表/规则种子、智能分页（数据/控制台页自动创建）、hash 路由、
 *   AI 页面规划（生成/应用）、批量注册、规则增删触发、MQTT 客户端管理。
 * 用法：node debug_smoke.js   （退出码 0=通过）
 * ========================================================================== */
"use strict";
const vm = require("vm");
const fs = require("fs");
const path = require("path");

const BASE = __dirname;
const MQTT_JS = path.join(BASE, "webui", "js", "lib", "mqtt.js");
const APP_JS = path.join(BASE, "webui", "js", "app.js");

/* ---------- DOM 桩 ---------- */
function makeEl(tag) {
  const el = {
    tagName: String(tag || "div").toUpperCase(),
    children: [],
    parentNode: null,
    dataset: {},
    style: {},
    hidden: false,
    value: "",
    checked: false,
    min: 0,
    max: 100,
    _text: "",
    _html: "",
    classList: {
      _s: new Set(),
      add(...c) { c.forEach((x) => this._s.add(x)); },
      remove(...c) { c.forEach((x) => this._s.delete(x)); },
      toggle(c, f) {
        if (f === undefined) {
          if (this._s.has(c)) { this._s.delete(c); return false; }
          this._s.add(c); return true;
        }
        if (f) this._s.add(c); else this._s.delete(c);
        return !!f;
      },
      contains(c) { return this._s.has(c); },
    },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    prepend(c) { this.children.unshift(c); c.parentNode = this; return c; },
    removeChild(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) this.children.splice(i, 1);
      return c;
    },
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
    closest() { return this; },
    addEventListener() {},
    querySelector() { return makeEl("div"); },
    querySelectorAll() { return []; },
    setAttribute() {},
    getAttribute() { return null; },
  };
  Object.defineProperty(el, "innerHTML", {
    get() { return this._html; },
    set(v) { this._html = String(v); this.children = []; },
  });
  Object.defineProperty(el, "textContent", {
    get() { return this._text; },
    set(v) { this._text = String(v); },
  });
  Object.defineProperty(el, "lastChild", {
    get() { return this.children.length ? this.children[this.children.length - 1] : null; },
  });
  return el;
}

function makeDoc() {
  const els = {};
  const get = (id) => {
    if (!els[id]) els[id] = makeEl("div");
    return els[id];
  };
  // 预置批量注册表单值（模拟用户输入）
  get("fBatchTpl").value = "th_sensor";
  get("fBatchCount").value = "12";
  get("fBatchPrefix").value = "批量";
  get("fBatchProto").value = "sim";
  return {
    getElementById: get,
    querySelector: () => makeEl("div"),
    querySelectorAll: () => [],
    createElement: (t) => makeEl(t),
    addEventListener: () => {},
  };
}

function makeStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => { m.clear(); },
  };
}

/* ---------- 沙箱 ---------- */
const sandbox = {};
sandbox.window = sandbox;
sandbox.document = makeDoc();
sandbox.location = {
  _hash: "#/overview",
  get hash() { return this._hash; },
  set hash(v) { this._hash = String(v); },
};
sandbox.localStorage = makeStore();
sandbox.setTimeout = setTimeout;
sandbox.clearTimeout = clearTimeout;
sandbox.setInterval = () => ({});
sandbox.clearInterval = () => {};
sandbox.requestAnimationFrame = (fn) => fn();
sandbox.addEventListener = () => {};
sandbox.TextDecoder = TextDecoder;
sandbox.TextEncoder = TextEncoder;
sandbox.URL = URL;
sandbox.console = console;
vm.createContext(sandbox);

/* ---------- 加载 ---------- */
let appErr = null;
try {
  process.stderr.write("[1] loading mqtt.js\n");
  vm.runInContext(fs.readFileSync(MQTT_JS, "utf8"), sandbox, { filename: "mqtt.js" });
  process.stderr.write("[2] loading app.js\n");
  vm.runInContext(fs.readFileSync(APP_JS, "utf8"), sandbox, { filename: "app.js" });
  process.stderr.write("[3] app loaded\n");
} catch (e) {
  appErr = e;
}

/* ---------- 断言（同一 vm 上下文） ---------- */
const assertSrc = `
(function () {
  var results = [];
  var ok = true;
  function A(cond, name) { results.push({ name: name, ok: !!cond }); if (!cond) ok = false; }
  function CH(tag) { console.error("[CH] " + tag); }

  CH("mqtt lib");
  A(typeof window.MqttLib === "object", "mqtt lib loaded");
  A(window.MqttLib.matchTopic("iiot/+/data", "iiot/dev1/data") === true, "matchTopic +");
  A(window.MqttLib.matchTopic("iiot/+/data", "iiot/dev1/data/x") === false, "matchTopic + exact-level");
  A(window.MqttLib.matchTopic("iiot/#", "iiot/a/b/c") === true, "matchTopic #");
  A(window.MqttLib.normalizeBroker("broker.emqx.io:8084/mqtt").indexOf("ws://") === 0, "normalizeBroker");

  CH("seeds");
  A(registry.sensors.length === 1 && registry.actuators.length === 1 && registry.nodes.length === 2, "seed registry");
  A(rules.length === 5, "seed 5 rules");
  A(pageMeta.data === null && pageMeta.console === null, "no dedicated pages at small scale");

  // 分页边界：总览容纳 内置1 + 附加4数据 / 内置1 + 附加2控制，超出即建页
  CH("boundary data");
  for (var i = 0; i < 4; i++) {
    registry.sensors.push({ id: "bs" + i, name: "BS" + i, type: "sensor", removable: true, protocol: "sim", conn: {},
      params: [{ tag: "温度·B", unit: "℃", range: [0, 60], base: 24, drift: 0.5, value: 24 }] });
  }
  organize();
  A(pageMeta.data === null, "5 sensors (4 extra) stays single screen");
  registry.sensors.push({ id: "bs4", name: "BS4", type: "sensor", removable: true, protocol: "sim", conn: {},
    params: [{ tag: "温度·B", unit: "℃", range: [0, 60], base: 24, drift: 0.5, value: 24 }] });
  organize();
  A(pageMeta.data !== null, "6 sensors triggers data page");
  registry.sensors = registry.sensors.filter(function (d) { return d.id.indexOf("bs") !== 0; });
  organize();
  A(pageMeta.data === null, "data page closes back under threshold");

  CH("boundary ctrl");
  for (var i = 0; i < 2; i++) {
    registry.actuators.push({ id: "ba" + i, name: "BA" + i, type: "actuator", removable: true, protocol: "sim", conn: {},
      outputs: [{ key: "run", label: "启停", type: "coil", value: false }] });
  }
  organize();
  A(pageMeta.console === null, "3 actuators (2 extra) stays single screen");
  registry.actuators.push({ id: "ba2", name: "BA2", type: "actuator", removable: true, protocol: "sim", conn: {},
    outputs: [{ key: "run", label: "启停", type: "coil", value: false }] });
  organize();
  A(pageMeta.console !== null, "4 actuators (3 extra) triggers console page");
  registry.actuators = registry.actuators.filter(function (d) { return d.id.indexOf("ba") !== 0; });
  organize();
  A(pageMeta.console === null, "console page closes back under threshold");

  // 造 10 台数据设备 + 5 台执行器 → 应自动创建 数据采集/控制台 页
  CH("push + organize");
  for (var i = 0; i < 10; i++) {
    registry.sensors.push({ id: "t" + i, name: "T" + i, type: "sensor", removable: true, protocol: "sim", conn: {},
      params: [{ tag: "温度·B", unit: "℃", range: [0, 60], base: 24, drift: 0.5, value: 24 }] });
  }
  for (var i = 0; i < 5; i++) {
    registry.actuators.push({ id: "p" + i, name: "P" + i, type: "actuator", removable: true, protocol: "sim", conn: {},
      outputs: [{ key: "run", label: "启停", type: "coil", value: false }] });
  }
  organize();
  A(pageMeta.data !== null, "data page auto-created (11 > 5)");
  A(pageMeta.console !== null, "console page auto-created (6 > 3)");

  goto("console");
  A(currentPage === "console", "route to console page");
  renderConsolePage();
  A(consoleGrid.children.length > 0, "console page grid populated");

  CH("goto data");
  goto("data");
  A(currentPage === "data", "route to data page");
  renderDataPage();
  A(dataGrid.children.length > 0, "data page grid populated");
  A(pageMeta.data.devices.length === 11, "data page holds 11 devices");

  // AI 界面重构：设备+属性树 / 风格框架 / 风格渲染 / 动态页 / 总览覆盖
  CH("ai plan");
  openAiModal();
  A(aiDevicePick.children.length >= 1, "ai device tree rendered");
  A(aiStylePick.children.length === AI_STYLES.length, "ai style picker frames = styles");
  A(Array.isArray(aiSelection()), "ai selection returns array");

  renderStyleInto(dataGrid, { style: "grid", devices: [
    { deviceId: "sensor_10in1", attrs: ["二氧化碳", "温度"] },
    { deviceId: "actuator_aimo", attrs: ["buzzer", "bright"] }
  ]});
  A(dataGrid.innerHTML.indexOf("dyn-grid") >= 0, "grid style rendered");
  A(dataGrid.innerHTML.indexOf("data-pk") >= 0, "live hook data-pk present");

  renderStyleInto(dataGrid, { style: "gauge", devices: [{ deviceId: "sensor_10in1", attrs: ["二氧化碳"] }] });
  A(dataGrid.innerHTML.indexOf("dyn-gauge") >= 0, "gauge style rendered");

  renderStyleInto(dataGrid, { style: "ring", devices: [{ deviceId: "sensor_10in1", attrs: ["二氧化碳", "温度"] }] });
  A(dataGrid.innerHTML.indexOf("dyn-ring") >= 0 && dataGrid.innerHTML.indexOf("ring-svg") >= 0, "ring style rendered");

  var beforeDyn = dynamicPages.length;
  createDynamicPage("机加车间", "list", [{ deviceId: "sensor_10in1", attrs: ["二氧化碳"] }]);
  A(dynamicPages.length === beforeDyn + 1, "dynamic page created");
  var dp = dynamicPages[dynamicPages.length - 1];
  A(isDynamicPage(dp.id) === true, "dynamic page recognized by id");
  removeDynamicPage(dp.id);
  A(dynamicPages.length === beforeDyn, "dynamic page removed");

  createDynamicPage("自定义页面", "grid", [{ deviceId: "sensor_10in1", attrs: ["二氧化碳"] }]);
  A(isTitleTaken("自定义页面") === true, "existing dynamic title taken");
  A(isTitleTaken("总览") === true, "reserved title 总览 blocked");
  A(isTitleTaken("全新测试页") === false, "fresh title available");
  createDynamicPage("自定义页面", "grid", [{ deviceId: "sensor_10in1", attrs: ["二氧化碳"] }]);
  A(dynamicPages[dynamicPages.length - 2].title !== dynamicPages[dynamicPages.length - 1].title, "duplicate title blocked (fallback suffix)");
  removeDynamicPage(dynamicPages[dynamicPages.length - 1].id);
  removeDynamicPage(dynamicPages[dynamicPages.length - 1].id);

  aiOverviewOverride = { style: "gauge", devices: [{ deviceId: "sensor_10in1", attrs: ["二氧化碳"] }] };
  renderOverview();
  A(dvMain.classList.contains("ov-override") === true, "overview override applied");
  A(ovOverrideStage.children.length >= 2, "override stage has head + body");
  A(String(ovOverrideStage.children[0].className).indexOf("ov-override-head") >= 0, "override head rendered");
  restoreDefaultOverview();
  A(aiOverviewOverride === null, "overview override restored");
  A(dvMain.classList.contains("ov-override") === false, "override class removed");

  var spec = { style: "grid", target: "new", title: "车间看板", devices: [{ deviceId: "sensor_10in1", attrs: ["二氧化碳"] }] };
  var p = buildPrompt("突出CO2", spec);
  A(p.indexOf("车间看板") >= 0, "prompt mentions new page title");
  A(p.indexOf("登录") >= 0, "prompt keeps no-login constraint");
  A(p.indexOf("卡片网格") >= 0, "prompt mentions style frame");

  // 规则页
  CH("rules page");
  goto("rules");
  renderRulesPage();
  A($("ruleTable").children.length === 5, "rules table shows 5 rows");
  var rid = "r_" + Date.now();
  rules.push({ id: rid, name: "自定义测试规则", enable: true, auto: false,
    trig: { deviceId: "t0", param: "温度·B", op: ">", value: 30 },
    act: { deviceId: "p0", out: "run", value: 1 } });
  ruleStatus[rid] = false;
  renderRulesPage();
  A($("ruleTable").children.length === 6, "custom rule row added");
  registry.sensors.find(function (d) { return d.id === "t0"; }).params[0].value = 99;
  evaluateRules();
  A(ruleStatus[rid] === true, "custom rule tripped on value");

  // 删除设备 → 规则清理
  CH("remove device");
  removeDevice("t0");
  A(!rules.some(function (r) { return r.trig.deviceId === "t0" || r.act.deviceId === "t0"; }), "rules cleaned after device delete");

  // MQTT 设备（空 broker，不触发 WebSocket）
  CH("mqtt client");
  registry.sensors.push({ id: "mq1", name: "MQTT1", type: "sensor", removable: true, protocol: "mqtt",
    conn: { broker: "", user: "", pass: "", clientId: "", topic: "iiot/mq1/data", ctrlTopic: "", field: "", qos: 0 },
    params: [{ tag: "温度·C", unit: "℃", range: [0, 60], base: 20, drift: 0.5, value: 20 }] });
  mqttManager.connectAll();
  A(Object.keys(mqttManager.clients).length === 1, "mqtt client created");
  removeDevice("mq1");
  A(Object.keys(mqttManager.clients).length === 0, "mqtt client pruned after removal");

  // 批量注册（表单桩预置 12 台温湿度）
  CH("batch");
  var before = registry.sensors.length;
  doBatch();
  A(registry.sensors.length === before + 12, "batch registered 12 devices");
  A(pageMeta.data !== null, "batch keeps data page active");

  // 回归：网关节点（K1/小智）不应随「保存→重载」重复
  saveRegistry();
  var reloaded = loadRegistry();
  A(reloaded.nodes.filter(function (n) { return n.id === "k1_edge_node"; }).length === 1, "k1 node not duplicated on reload");
  A(reloaded.nodes.filter(function (n) { return n.id === "gateway_xiaozhi"; }).length === 1, "xiaozhi node not duplicated on reload");
  A(reloaded.nodes.length === 2, "nodes total stays 2 after save+reload");

  // 总览恢复渲染
  CH("overview");
  goto("overview");
  renderOverview();
  A(document.getElementById("onlineBadge").textContent === "在线", "overview meta online");

  // 编辑设备流程（打开弹窗 → 改名 → 保存 → 更新注册表）
  CH("edit device");
  openDeviceModal(findDevice("p1"));
  A(editDeviceId === "p1" && deviceModal.hidden === false, "edit modal opens for device");
  $("fName").value = "P1改装版";
  saveDevice();
  A(registry.actuators.some(function (d) { return d.id === "p1" && d.name === "P1改装版"; }), "edit save updates device");
  A(deviceModal.hidden === true, "modal closes after save");

  // 重置演示数据
  CH("reset");
  resetAll();
  A(registry.sensors.length === 1 && registry.actuators.length === 1, "reset restores seed registry");

  CH("done");
  return JSON.stringify({ ok: ok, results: results });
})();
`;

let parsed = null;
let assertErr = null;
if (!appErr) {
  process.stderr.write("[4] asserting…\n");
  try {
    const json = vm.runInContext(assertSrc, sandbox, { filename: "assert.js" });
    process.stderr.write("[5] assert done\n");
    parsed = JSON.parse(json);
  } catch (e) {
    assertErr = e;
  }
}

/* ---------- 输出 ---------- */
if (appErr) {
  console.log("FAIL：加载阶段异常");
  console.log(appErr && appErr.stack ? appErr.stack : appErr);
  process.exit(1);
}
if (assertErr) {
  console.log("FAIL：断言阶段异常");
  console.log(assertErr && assertErr.stack ? assertErr.stack : assertErr);
  process.exit(1);
}
// 静态回归：填充条必须是块级元素，否则内联 width 会被浏览器忽略（条恒为 0）
const cssSrc = fs.readFileSync(path.join(BASE, "webui", "styles.css"), "utf8");
const cssMatch = cssSrc.match(/\.sensor-meter-fill\s*\{([^}]*)\}/);
parsed.results.push({ name: "meter fill display:block (CSS)", ok: !!cssMatch && /display\s*:\s*block/.test(cssMatch[1]) });

const shellMatch = cssSrc.match(/\.chart-shell\s*\{([^}]*)\}/);
const shellBody = shellMatch ? shellMatch[1] : "";
parsed.results.push({ name: "chart-shell columns use fr (CSS)", ok: /grid-template-columns\s*:[^;]*fr/.test(shellBody) && !/%/.test(shellBody) });

const failed = parsed.results.filter((r) => !r.ok);
parsed.results.forEach((r) => {
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}`);
});
if (failed.length) {
  console.log(`\n共 ${parsed.results.length} 项断言，失败 ${failed.length} 项`);
  process.exit(1);
}
console.log(`\nPASS：全部 ${parsed.results.length} 项断言通过，无运行时异常`);
process.exit(0);
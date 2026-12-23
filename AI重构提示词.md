# IIoT 工业互联网设备监测框架 - AI界面重构提示词

## 概述

本框架支持通过云端AI进行界面重构，自动适应新增硬件设备的排版布局。以下是用于触发AI重构的提示词模板。

---

## 一、系统提示词模板

### 1.1 基础重构提示词

```
你是一个工业互联网界面设计专家。当前系统已部署以下设备：

[设备列表]
- 十合一环境传感器 (10.60.0.222)
  参数: 二氧化碳, TVOC, 甲醛, PM2.5, 湿度, 温度, PM10, PM1.0, 光照度, 噪声
  
- 执行器控制面板 (10.60.0.223)
  输出: 蜂鸣器, 绿灯, 黄灯, 红灯, 小灯亮度, 风扇转速

- 小智语音网关 (10.60.0.224)
  功能: 语音识别, 语音合成, 语义理解

请根据新增设备特性，重新设计界面布局：
1. 分析设备数据特点
2. 确定最优展示区域
3. 生成响应式布局方案
4. 输出HTML/CSS代码
```

### 1.2 新增设备重构提示词

```
系统新增以下设备，请重新布局：

[新增设备配置]
{
  "id": "new_device_id",
  "name": "设备名称",
  "type": "设备类型",
  "category": "环境|控制|安防|能源",
  "parameters": [
    {"id": "param1", "name": "参数名", "unit": "单位", "range": [最小值, 最大值]},
    ...
  ],
  "dashboard": {
    "display": "grid|chart|gauge|list",
    "chart_type": "line|bar|pie|gauge",
    "show_trend": true/false
  }
}

要求：
1. 保持现有系统风格（深色工业风）
2. 新增设备应优先显示在传感器区域
3. 如果参数超过5个，自动切换为多列网格
4. 为告警参数添加颜色编码
5. 输出完整的index.html和styles.css代码
```

### 1.3 布局优化提示词

```
当前界面布局分析：
- 左列：传感器数据 (10个参数)
- 中列：综合指数仪表 + 趋势图
- 右列：执行器控制 + 场景切换
- 底部：告警队列 + 事件日志

用户需求：
{用户输入的需求描述}

请优化布局并输出：
1. 布局调整方案（ASCII示意图）
2. 修改后的HTML结构
3. 需要调整的CSS样式
4. JavaScript适配建议
```

---

## 二、设备配置扩展模板

### 2.1 新增温湿度传感器

```json
{
  "id": "temp_humidity_01",
  "name": "A区温湿度传感器",
  "type": "modbus_sensor",
  "category": "environment",
  "enabled": true,
  "protocol": {
    "type": "modbus_tcp",
    "host": "10.60.0.225",
    "port": 502,
    "slave_id": 2
  },
  "parameters": [
    {"id": "temp_a", "name": "A区温度", "unit": "℃", "register": 0, "scale": 0.1, "range": [-20, 60], "color": "#ffd166"},
    {"id": "hum_a", "name": "A区湿度", "unit": "%RH", "register": 1, "scale": 0.1, "range": [0, 100], "color": "#00e5ff"}
  ],
  "alarm_rules": {
    "temp_a": {"warn_low": 15, "warn_high": 35, "critical_low": 10, "critical_high": 40},
    "hum_a": {"warn_low": 30, "warn_high": 80}
  },
  "dashboard": {
    "display": "grid",
    "chart_type": "line",
    "show_trend": true,
    "show_gauge": false
  }
}
```

### 2.2 新增门禁控制器

```json
{
  "id": "access_control_01",
  "name": "主门禁控制器",
  "type": "modbus_actuator",
  "category": "security",
  "enabled": true,
  "protocol": {
    "type": "modbus_tcp",
    "host": "10.60.0.226",
    "port": 502,
    "slave_id": 1
  },
  "outputs": {
    "coils": [
      {"id": "door_lock", "name": "门锁", "register": 0, "color": "#ff5b6e"},
      {"id": "door_open", "name": "开门指示", "register": 1, "color": "#19f5c1"},
      {"id": "alarm_siren", "name": "告警喇叭", "register": 2, "color": "#ffd166"}
    ]
  },
  "dashboard": {
    "display": "control",
    "show_sliders": false,
    "show_status": true
  }
}
```

### 2.3 新增能源电表

```json
{
  "id": "energy_meter_01",
  "name": "总电表",
  "type": "modbus_sensor",
  "category": "energy",
  "enabled": true,
  "protocol": {
    "type": "modbus_tcp",
    "host": "10.60.0.227",
    "port": 502,
    "slave_id": 1
  },
  "parameters": [
    {"id": "voltage", "name": "电压", "unit": "V", "register": 0, "scale": 0.1, "range": [180, 260], "color": "#ffd166"},
    {"id": "current", "name": "电流", "unit": "A", "register": 2, "scale": 0.01, "range": [0, 100], "color": "#00e5ff"},
    {"id": "power", "name": "功率", "unit": "kW", "register": 4, "scale": 0.001, "range": [0, 50], "color": "#19f5c1"},
    {"id": "energy", "name": "累计电量", "unit": "kWh", "register": 6, "scale": 0.1, "range": [0, 9999], "color": "#ff5b6e"}
  ],
  "dashboard": {
    "display": "chart",
    "chart_type": "line",
    "show_trend": true,
    "show_gauge": true
  }
}
```

---

## 三、AI重构API接口

### 3.1 触发重构请求

```
POST /api/ai/reconstruct
Content-Type: application/json

{
  "prompt": "添加一个温湿度传感器到左列",
  "style": "dark|light|industrial",
  "responsive": true,
  "current_devices": ["sensor_10in1", "actuator_aimo", "gateway_xiaozhi"],
  "new_device_config": { /* 新设备配置 */ }
}
```

### 3.2 重构响应格式

```json
{
  "success": true,
  "html": "<!doctype html>...新界面HTML代码...",
  "css": "/* ...新样式代码... */",
  "js": "// ...新JavaScript代码...",
  "changes": [
    { "type": "layout", "description": "左列增加2列传感器" },
    { "type": "component", "description": "新增温湿度传感器卡片" }
  ],
  "preview_url": "/api/ai/preview/{session_id}"
}
```

---

## 四、使用示例

### 4.1 通过命令行调用AI

```bash
# 使用本地Ollama
curl -X POST http://localhost:8090/api/ai/reconstruct \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "系统新增PM2.5传感器，请重新布局",
    "new_device": {
      "id": "pm25_sensor",
      "name": "PM2.5传感器",
      "parameters": [{"id": "pm25", "name": "PM2.5", "unit": "μg/m³"}]
    }
  }'
```

### 4.2 通过界面触发重构

1. 点击右下角AI重构按钮
2. 输入需求描述，例如："添加烟雾传感器和门磁开关"
3. 选择主题风格
4. 点击"生成界面"
5. 预览后确认应用

---

## 五、最佳实践

### 5.1 设备命名规范
- 使用snake_case：`temp_sensor_01`
- 包含区域信息：`a-zone_temp_humi`
- 包含设备类型：`modbus_sensor_01`

### 5.2 参数配置规范
- 所有参数必须包含range（量程）
- 告警阈值应覆盖warn和critical两级
- 颜色编码：温度用琥珀色，湿度用青色，告警用红色

### 5.3 布局建议
- 传感器数据：左列，最多12个参数
- 趋势图表：中列，保留2-3个关键指标
- 控制操作：右列，按功能分组
- 告警信息：底部，滚动显示

---

## 六、扩展说明

### 6.1 支持的设备类型

| 类型 | 说明 | 协议 |
|------|------|------|
| modbus_sensor | Modbus传感器 | TCP/RTU |
| modbus_actuator | Modbus执行器 | TCP/RTU |
| xiaozhi_gateway | 小智语音网关 | WebSocket |
| mqtt_device | MQTT设备 | MQTT 3.1.1/5.0 |
| rest_device | REST API设备 | HTTP/HTTPS |
| sim_device | 模拟设备（测试用） | 本地模拟 |

### 6.2 支持的布局模式

1. **默认布局** - 三列经典布局
2. **扩展布局** - 四列，适合更多传感器
3. **聚焦布局** - 单列，突出关键指标
4. **自定义布局** - AI生成

---

## 七、后续开发计划

1. 对接本地LLM（Ollama + Qwen2.5）
2. 支持界面版本管理
3. 添加设备拓扑图
4. 实现拖拽式布局编辑器
5. 支持多语言切换

---

*文档版本: 1.0.0*
*最后更新: 2026-08-18*

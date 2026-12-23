# IIoT 工业互联网设备监测与联动控制系统

## 项目简介

这是一个支持动态设备管理和AI界面重构的工业互联网框架。基于现有的demo-real项目，扩展了设备注册管理、动态界面生成和AI辅助布局能力。

## 目录结构

```
IIoT-DeviceFramework/
├── device_config.json      # 设备配置文件
├── device_registry.py      # 设备注册管理模块
├── iiot_server.py          # Web API服务器
├── requirements.txt        # Python依赖
├── AI重构提示词.md         # AI界面重构说明
├── devices/                # 设备脚本目录
└── webui/                  # 前端界面
    ├── index.html          # 主界面
    ├── app.js              # 前端逻辑
    ├── styles.css          # 样式文件
    └── vendor/
        └── echarts.min.js  # 图表库
```

## 快速开始

### 1. 安装依赖

```bash
pip install -r requirements.txt
```

### 2. 配置设备

编辑 `device_config.json` 添加或修改设备配置。

### 3. 启动服务

```bash
python iiot_server.py
```

### 4. 访问界面

打开浏览器访问：
```
http://127.0.0.1:8090
```

## 功能特性

### 核心功能
- ✅ 动态设备注册与管理（数据驱动的设备注册表）
- ✅ 布局引擎自动排版：新增设备自动归入对应区域并重排栅格
- ✅ AI 界面重构：输入自然语言需求 + 选择新设备 → 生成本地排版方案/变更清单/提示词 → 一键应用
- ✅ 联动规则引擎：IF 测点超阈值 THEN 执行器动作，实时触发与告警
- ✅ 实时数据可视化（仪表 + 趋势，ECharts）
- ✅ 场景联动控制、告警队列与事件日志

### 查看演示
- 已启动服务后访问 `http://127.0.0.1:8090`
- 或直接双击 `webui/index.html`（自带仿真数据引擎，可离线预览全部功能）

> 说明：前端内置设备注册表与仿真数据引擎，可在无后端/无硬件时为演示自解释运行；正式接入时按 `device_config.json` 的协议字段（Modbus/GPIO/WebSocket）对接 `demo-real` 与 K1 边缘节点即可。

### 已集成设备
- 十合一环境传感器 (10.60.0.222)
- 执行器控制面板 (10.60.0.223)
- K1 边缘计算节点（板载 GPIO + PWM）
- 小智语音网关 (10.60.0.224)

### 可扩展性
- 支持新增Modbus设备
- 支持新增MQTT设备
- 支持REST API设备
- AI自动生成界面布局

## API接口

### GET接口

| 接口 | 说明 |
|------|------|
| `/api/status` | 获取系统状态 |
| `/api/devices` | 获取所有设备 |
| `/api/device/{id}` | 获取单个设备 |
| `/api/scenes` | 获取场景列表 |
| `/api/alerts` | 获取告警列表 |
| `/api/events` | 获取事件日志 |
| `/api/system/info` | 获取系统信息 |
| `/api/layouts` | 获取可用布局 |

### POST接口

| 接口 | 说明 |
|------|------|
| `/api/control/coil` | 控制线圈 |
| `/api/control/brightness` | 设置亮度 |
| `/api/control/fan` | 设置风扇 |
| `/api/control/scene` | 应用场景 |
| `/api/device/add` | 添加设备 |
| `/api/device/remove` | 移除设备 |
| `/api/ai/reconstruct` | AI界面重构 |

## 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `MODBUS_10IN1_HOST` | 10.60.0.222 | 传感器IP |
| `MODBUS_10IN1_PORT` | 502 | 传感器端口 |
| `MODBUS_AIMO_HOST` | 10.60.0.223 | 执行器IP |
| `MODBUS_AIMO_PORT` | 502 | 执行器端口 |
| `IIOT_PORT` | 8090 | Web服务端口 |

## 项目来源

本框架基于 `D:\2026嵌入式\7788\demo-real` 项目扩展开发：
- 保留了原有的Modbus通信协议
- 增强了设备管理能力
- 添加了AI重构接口
- 优化了界面响应式布局

## 下一步计划

1. 对接本地Ollama进行真实AI重构
2. 添加设备拓扑图可视化
3. 实现拖拽式布局编辑器
4. 添加多语言支持
5. 支持数据导出与报表

---

*框架版本: 1.0.0*
*创建日期: 2026-08-18*

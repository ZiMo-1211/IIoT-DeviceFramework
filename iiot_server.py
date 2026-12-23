# -*- coding: utf-8 -*-
"""
IIoT 工业互联网设备监测与联动控制系统
Web API 服务器
"""

from __future__ import annotations

import json
import logging
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from device_registry import DeviceRegistry

# 配置
HOST = "0.0.0.0"
PORT = 8090
STATIC_DIR = Path(__file__).parent / "webui"
CONFIG_PATH = Path(__file__).parent / "device_config.json"

# 全局状态
registry = DeviceRegistry(str(CONFIG_PATH))
alerts_queue = []
event_log = []

logger = logging.getLogger("IIoTServer")
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")


class IIoTHandler(BaseHTTPRequestHandler):
    """HTTP请求处理器"""
    
    def _send_json(self, data: dict, status: int = 200):
        """发送JSON响应"""
        try:
            body = json.dumps(data, ensure_ascii=False, default=str).encode("utf-8")
            self.send_response_only(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception as e:
            logger.error(f"发送响应失败: {e}")
    
    def _send_file(self, file_path: Path):
        """发送静态文件"""
        if not file_path.exists() or not file_path.is_file():
            self.send_error(404, "File not found")
            return
        
        try:
            content = file_path.read_bytes()
            suffix = file_path.suffix.lower()
            mime_types = {
                ".html": "text/html; charset=utf-8",
                ".css": "text/css; charset=utf-8",
                ".js": "application/javascript; charset=utf-8",
                ".json": "application/json; charset=utf-8"
            }
            mime = mime_types.get(suffix, "application/octet-stream")
            
            self.send_response_only(200)
            self.send_header("Content-Type", mime)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            logger.error(f"发送文件失败: {e}")
            self.send_error(500, "Internal error")
    
    def _read_json(self) -> dict:
        """读取JSON请求体"""
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(content_length) if content_length > 0 else b"{}"
            return json.loads(raw.decode("utf-8"))
        except Exception as e:
            return {}
    
    def do_OPTIONS(self):
        """处理CORS预检请求"""
        self.send_response_only(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
    
    def do_GET(self):
        """处理GET请求"""
        parsed = urlparse(self.path)
        path = parsed.path
        
        try:
            # API端点
            if path == "/api/status":
                self._handle_get_status()
            elif path == "/api/devices":
                self._handle_get_devices()
            elif path.startswith("/api/device/"):
                device_id = path.split("/")[-1]
                self._handle_get_device(device_id)
            elif path == "/api/scenes":
                self._handle_get_scenes()
            elif path == "/api/alerts":
                self._handle_get_alerts()
            elif path == "/api/events":
                self._handle_get_events()
            elif path == "/api/system/info":
                self._handle_get_system_info()
            elif path == "/api/layouts":
                self._handle_get_layouts()
            
            # 静态文件（安全解析到 webui 目录，供 /styles.css /app.js /vendor/* 等引用）
            elif path in ("/", "/index.html"):
                self._send_file(STATIC_DIR / "index.html")
            else:
                safe_path = (STATIC_DIR / path.lstrip("/")).resolve()
                if str(safe_path).startswith(str(STATIC_DIR.resolve())):
                    self._send_file(safe_path)
                else:
                    self._send_json({"error": "Forbidden"}, 403)
        except Exception as e:
            logger.error(f"GET处理错误: {e}")
            self._send_json({"error": str(e)}, 500)
    
    def do_POST(self):
        """处理POST请求"""
        parsed = urlparse(self.path)
        path = parsed.path
        
        try:
            payload = self._read_json()
            
            if path == "/api/control/coil":
                self._handle_set_coil(payload)
            elif path == "/api/control/brightness":
                self._handle_set_brightness(payload)
            elif path == "/api/control/fan":
                self._handle_set_fan(payload)
            elif path == "/api/control/scene":
                self._handle_apply_scene(payload)
            elif path == "/api/device/add":
                self._handle_add_device(payload)
            elif path == "/api/device/remove":
                self._handle_remove_device(payload)
            elif path == "/api/ai/reconstruct":
                self._handle_ai_reconstruct(payload)
            else:
                self._send_json({"error": f"unknown path: {path}"}, 404)
        except Exception as e:
            logger.error(f"POST处理错误: {e}")
            self._send_json({"error": str(e)}, 500)
    
    # ========== GET 处理器 ==========
    
    def _handle_get_status(self):
        """获取系统状态（模拟数据）"""
        self._send_json({
            "success": True,
            "meta": {
                "updated_at": None,
                "runtime": "simulated",
                "bridge_connected": False
            },
            "sensor": {
                "online": False,
                "values": [0.0] * 10,
                "pretty": [],
                "updated_at": None
            },
            "actuators": {
                "coils": {},
                "brightness_percent": 0,
                "fan_percent": 0,
                "updated_at": None
            }
        })
    
    def _handle_get_devices(self):
        """获取所有设备"""
        self._send_json({
            "success": True,
            "devices": registry.get_all_devices(),
            "count": len(registry.devices)
        })
    
    def _handle_get_device(self, device_id: str):
        """获取单个设备"""
        device = registry.get_device(device_id)
        if device:
            self._send_json({"success": True, "device": device})
        else:
            self._send_json({"error": f"设备不存在: {device_id}"}, 404)
    
    def _handle_get_scenes(self):
        """获取场景列表"""
        self._send_json({"success": True, "scenes": registry.get_scene_list()})
    
    def _handle_get_alerts(self):
        """获取告警列表"""
        self._send_json({"success": True, "alerts": alerts_queue[:20]})
    
    def _handle_get_events(self):
        """获取事件日志"""
        self._send_json({"success": True, "events": event_log[:20]})
    
    def _handle_get_system_info(self):
        """获取系统信息"""
        self._send_json({
            "success": True,
            "info": registry.get_system_info()
        })
    
    def _handle_get_layouts(self):
        """获取可用布局"""
        self._send_json({
            "success": True,
            "layouts": registry.config.get("layouts", {})
        })
    
    # ========== POST 处理器 ==========
    
    def _handle_set_coil(self, payload: dict):
        """设置线圈状态"""
        name = payload.get("name", "")
        enabled = bool(payload.get("enabled", False))
        add_event(f"线圈 {name} 已{'开启' if enabled else '关闭'}", "control")
        self._send_json({"success": True})
    
    def _handle_set_brightness(self, payload: dict):
        """设置亮度"""
        percent = float(payload.get("percent", 0))
        add_event(f"小灯亮度设置为 {percent}%", "control")
        self._send_json({"success": True})
    
    def _handle_set_fan(self, payload: dict):
        """设置风扇"""
        percent = float(payload.get("percent", 0))
        add_event(f"风扇转速设置为 {percent}%", "control")
        self._send_json({"success": True})
    
    def _handle_apply_scene(self, payload: dict):
        """应用场景"""
        scene_id = payload.get("scene_id", "")
        add_event(f"场景 '{scene_id}' 已应用", "scene")
        self._send_json({"success": True})
    
    def _handle_add_device(self, payload: dict):
        """动态添加设备"""
        device_config = payload.get("device", {})
        if not device_config.get("id"):
            self._send_json({"error": "设备ID不能为空"}, 400)
            return
        
        success = registry.add_device(device_config)
        if success:
            add_event(f"设备已添加: {device_config.get('name', device_config.get('id'))}", "system")
            self._send_json({"success": True, "device_id": device_config["id"]})
        else:
            self._send_json({"error": "添加设备失败"}, 400)
    
    def _handle_remove_device(self, payload: dict):
        """移除设备"""
        device_id = payload.get("device_id", "")
        success = registry.remove_device(device_id)
        if success:
            add_event(f"设备已移除: {device_id}", "system")
            self._send_json({"success": True})
        else:
            self._send_json({"error": f"设备不存在: {device_id}"}, 404)
    
    def _handle_ai_reconstruct(self, payload: dict):
        """AI界面重构"""
        add_event("AI界面重构请求已处理", "ai")
        self._send_json({
            "success": True,
            "message": "AI重构功能已激活",
            "supported_models": ["qwen2.5", "deepseek", "llama3"],
            "endpoint": "http://127.0.0.1:11434/api/generate"
        })
    
    def log_message(self, format: str, *args: Any) -> None:
        """自定义日志格式"""
        logger.info(f"[{self.log_date_time_string()}] {args[0] % args[1:] if args else ''}")


def add_event(message: str, event_type: str = "info"):
    """添加事件日志"""
    from datetime import datetime, timezone
    event = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "type": event_type,
        "message": message
    }
    event_log.insert(0, event)
    if len(event_log) > 30:
        event_log.pop()


def run_server():
    """启动服务器"""
    STATIC_DIR.mkdir(exist_ok=True)
    
    server = ThreadingHTTPServer((HOST, PORT), IIoTHandler)
    logger.info(f"IIoT服务器启动: http://{HOST}:{PORT}")
    logger.info(f"配置文件: {CONFIG_PATH}")
    logger.info(f"设备数量: {len(registry.devices)}")
    
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logger.info("服务器关闭...")
    finally:
        server.server_close()


if __name__ == "__main__":
    run_server()


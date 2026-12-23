# -*- coding: utf-8 -*-
"""
设备注册与管理模块
支持动态设备加载、状态同步、协议适配
"""

from __future__ import annotations

import json
import asyncio
import threading
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional
from datetime import datetime, timezone
from dataclasses import dataclass, field, asdict
from enum import Enum

logger = logging.getLogger(__name__)


class DeviceStatus(Enum):
    ONLINE = "online"
    OFFLINE = "offline"
    ERROR = "error"
    CONNECTING = "connecting"


@dataclass
class ParameterSnapshot:
    """参数快照"""
    id: str
    name: str
    value: float = 0.0
    unit: str = ""
    status: str = "normal"
    updated_at: str = ""
    
    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class DeviceState:
    """设备状态"""
    id: str
    name: str
    type: str
    category: str
    status: str = "offline"
    parameters: List[ParameterSnapshot] = field(default_factory=list)
    outputs: Dict[str, Any] = field(default_factory=dict)
    last_updated: str = ""
    error_message: str = ""
    
    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "type": self.type,
            "category": self.category,
            "status": self.status,
            "parameters": [p.to_dict() for p in self.parameters],
            "outputs": self.outputs,
            "last_updated": self.last_updated,
            "error_message": self.error_message
        }


class DeviceRegistry:
    """
    设备注册中心
    负责设备加载、状态管理、协议适配
    """
    
    def __init__(self, config_path: str = "device_config.json"):
        self.config_path = Path(config_path)
        self.devices: Dict[str, DeviceState] = {}
        self.config: Dict[str, Any] = {}
        self._lock = threading.Lock()
        self._polling = False
        self._poll_thread: Optional[threading.Thread] = None
        self._callbacks: List[callable] = []
        
        self._load_config()
        self._init_devices()
    
    def _load_config(self) -> None:
        """加载配置文件"""
        try:
            with open(self.config_path, 'r', encoding='utf-8') as f:
                self.config = json.load(f)
            logger.info(f"配置文件加载成功: {self.config_path}")
        except FileNotFoundError:
            logger.warning(f"配置文件不存在: {self.config_path}, 使用空配置")
            self.config = {"system": {}, "devices": [], "modules": [], "scenes": []}
        except json.JSONDecodeError as e:
            logger.error(f"配置文件JSON解析失败: {e}")
            self.config = {"system": {}, "devices": [], "modules": [], "scenes": []}
    
    def _init_devices(self) -> None:
        """初始化所有已启用的设备"""
        for device_config in self.config.get("devices", []):
            if not device_config.get("enabled", True):
                continue
            
            device_id = device_config["id"]
            device_state = DeviceState(
                id=device_id,
                name=device_config.get("name", device_id),
                type=device_config.get("type", "unknown"),
                category=device_config.get("category", "other")
            )
            
            # 初始化参数
            for param in device_config.get("parameters", []):
                snapshot = ParameterSnapshot(
                    id=param["id"],
                    name=param["name"],
                    unit=param.get("unit", "")
                )
                device_state.parameters.append(snapshot)
            
            # 初始化输出
            for output_group in device_config.get("outputs", {}).values():
                for output in output_group:
                    device_state.outputs[output["id"]] = {
                        "name": output["name"],
                        "value": 0,
                        "enabled": False
                    }
            
            self.devices[device_id] = device_state
        
        logger.info(f"已初始化 {len(self.devices)} 个设备")
    
    def get_all_devices(self) -> Dict[str, Dict]:
        """获取所有设备状态"""
        with self._lock:
            return {did: ds.to_dict() for did, ds in self.devices.items()}
    
    def get_device(self, device_id: str) -> Optional[Dict]:
        """获取单个设备状态"""
        with self._lock:
            device = self.devices.get(device_id)
            return device.to_dict() if device else None
    
    def get_devices_by_category(self, category: str) -> List[Dict]:
        """按类别获取设备"""
        with self._lock:
            return [ds.to_dict() for ds in self.devices.values() 
                    if ds.category == category]
    
    def get_sensor_devices(self) -> List[Dict]:
        """获取所有传感器设备"""
        return self.get_devices_by_category("environment")
    
    def get_actuator_devices(self) -> List[Dict]:
        """获取所有执行器设备"""
        return self.get_devices_by_category("control")
    
    def get_scene_list(self) -> List[Dict]:
        """获取所有场景列表"""
        return self.config.get("scenes", [])
    
    def add_device(self, device_config: Dict[str, Any]) -> bool:
        """动态添加设备"""
        with self._lock:
            device_id = device_config.get("id")
            if not device_id:
                logger.error("设备ID不能为空")
                return False
            
            if device_id in self.devices:
                logger.warning(f"设备已存在: {device_id}")
                return False
            
            device_state = DeviceState(
                id=device_id,
                name=device_config.get("name", device_id),
                type=device_config.get("type", "unknown"),
                category=device_config.get("category", "other"),
                status=DeviceStatus.OFFLINE.value
            )
            
            for param in device_config.get("parameters", []):
                snapshot = ParameterSnapshot(
                    id=param["id"],
                    name=param["name"],
                    unit=param.get("unit", "")
                )
                device_state.parameters.append(snapshot)
            
            for output_id, output_config in device_config.get("outputs", {}).items():
                if isinstance(output_config, list):
                    for output in output_config:
                        device_state.outputs[output["id"]] = {
                            "name": output["name"],
                            "value": 0,
                            "enabled": False
                        }
                elif isinstance(output_config, dict):
                    device_state.outputs[output_id] = output_config
            
            self.devices[device_id] = device_state
            
            self.config.setdefault("devices", []).append(device_config)
            self._save_config()
            
            logger.info(f"设备已添加: {device_id}")
            self._notify_change(device_id)
            return True
    
    def remove_device(self, device_id: str) -> bool:
        """移除设备"""
        with self._lock:
            if device_id not in self.devices:
                return False
            
            del self.devices[device_id]
            
            self.config["devices"] = [
                d for d in self.config.get("devices", [])
                if d.get("id") != device_id
            ]
            self._save_config()
            
            logger.info(f"设备已移除: {device_id}")
            self._notify_change(device_id)
            return True
    
    def update_device_status(self, device_id: str, status: str, error: str = "") -> None:
        """更新设备状态"""
        with self._lock:
            device = self.devices.get(device_id)
            if device:
                device.status = status
                device.error_message = error
                device.last_updated = datetime.now(timezone.utc).isoformat()
                self._notify_change(device_id)
    
    def update_parameter(self, device_id: str, param_id: str, value: float) -> None:
        """更新参数值"""
        with self._lock:
            device = self.devices.get(device_id)
            if not device:
                return
            
            for param in device.parameters:
                if param.id == param_id:
                    param.value = value
                    param.updated_at = datetime.now(timezone.utc).isoformat()
                    param.status = self._check_alarm_status(device_id, param_id, value)
                    break
            device.last_updated = datetime.now(timezone.utc).isoformat()
            self._notify_change(device_id)
    
    def set_output(self, device_id: str, output_id: str, value: Any) -> bool:
        """设置输出值"""
        with self._lock:
            device = self.devices.get(device_id)
            if not device or output_id not in device.outputs:
                return False
            
            device.outputs[output_id]["value"] = value
            device.outputs[output_id]["enabled"] = bool(value)
            device.last_updated = datetime.now(timezone.utc).isoformat()
            self._notify_change(device_id)
            return True
    
    def _check_alarm_status(self, device_id: str, param_id: str, value: float) -> str:
        """检查告警状态"""
        device_config = None
        for d in self.config.get("devices", []):
            if d.get("id") == device_id:
                device_config = d
                break
        
        if not device_config:
            return "normal"
        
        alarm_rules = device_config.get("alarm_rules", {}).get(param_id, {})
        if not alarm_rules:
            return "normal"
        
        if "critical" in alarm_rules:
            if value >= alarm_rules["critical"]:
                return "critical"
        if "critical_high" in alarm_rules:
            if value >= alarm_rules["critical_high"]:
                return "critical"
        if "critical_low" in alarm_rules:
            if value <= alarm_rules["critical_low"]:
                return "critical"
        
        if "warn" in alarm_rules:
            if value >= alarm_rules["warn"]:
                return "warn"
        if "warn_high" in alarm_rules:
            if value >= alarm_rules["warn_high"]:
                return "warn"
        if "warn_low" in alarm_rules:
            if value <= alarm_rules["warn_low"]:
                return "warn"
        
        return "normal"
    
    def register_callback(self, callback: callable) -> None:
        """注册状态变更回调"""
        self._callbacks.append(callback)
    
    def _notify_change(self, device_id: str = None) -> None:
        """通知状态变更"""
        for callback in self._callbacks:
            try:
                callback(device_id)
            except Exception as e:
                logger.error(f"回调执行失败: {e}")
    
    def _save_config(self) -> None:
        """保存配置文件"""
        try:
            with open(self.config_path, 'w', encoding='utf-8') as f:
                json.dump(self.config, f, ensure_ascii=False, indent=2)
        except Exception as e:
            logger.error(f"保存配置失败: {e}")
    
    def start_polling(self, interval: float = 1.0) -> None:
        """启动轮询（子类实现）"""
        self._polling = True
        self._poll_thread = threading.Thread(
            target=self._poll_loop,
            args=(interval,),
            daemon=True
        )
        self._poll_thread.start()
    
    def stop_polling(self) -> None:
        """停止轮询"""
        self._polling = False
    
    def _poll_loop(self, interval: float) -> None:
        """轮询循环（子类重写）"""
        pass
    
    def get_system_info(self) -> Dict:
        """获取系统信息"""
        return {
            "system": self.config.get("system", {}),
            "device_count": len(self.devices),
            "online_count": sum(1 for d in self.devices.values() if d.status == "online"),
            "categories": list(set(d.category for d in self.devices.values())),
            "layouts": list(self.config.get("layouts", {}).keys()),
            "scenes": len(self.config.get("scenes", []))
        }



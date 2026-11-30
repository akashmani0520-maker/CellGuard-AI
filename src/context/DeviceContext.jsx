import { createContext, useContext, useState, useCallback, useEffect } from "react";
import { DEFAULT_DEVICE_ID } from "../lib/api";

const DeviceContext = createContext(null);

function readStoredDevice() {
  try {
    return localStorage.getItem("cellguard.device") || DEFAULT_DEVICE_ID;
  } catch {
    return DEFAULT_DEVICE_ID;
  }
}

function readStoredRefresh() {
  try {
    return Number(localStorage.getItem("cellguard.refresh")) || 5000;
  } catch {
    return 5000;
  }
}

function readStoredTempOffset() {
  try {
    const val = localStorage.getItem("cellguard.temp_offset");
    return val !== null && !isNaN(Number(val)) ? Number(val) : 15.0;
  } catch {
    return 15.0;
  }
}

function readStoredCurrentMode() {
  try {
    return localStorage.getItem("cellguard.current_mode") || "modulus";
  } catch {
    return "modulus";
  }
}

export function DeviceProvider({ children }) {
  const [deviceId, setDeviceIdState] = useState(readStoredDevice);
  const [refreshMs, setRefreshMs] = useState(readStoredRefresh);
  const [tempOffset, setTempOffsetState] = useState(readStoredTempOffset);
  const [currentMode, setCurrentModeState] = useState(readStoredCurrentMode);

  const setDeviceId = useCallback((id) => {
    const next = (id || DEFAULT_DEVICE_ID).trim() || DEFAULT_DEVICE_ID;
    setDeviceIdState(next);
    try {
      localStorage.setItem("cellguard.device", next);
    } catch {}
  }, []);

  const setTempOffset = useCallback((offset) => {
    const val = Number(offset) || 0;
    setTempOffsetState(val);
    try {
      localStorage.setItem("cellguard.temp_offset", String(val));
    } catch {}
  }, []);

  const setCurrentMode = useCallback((mode) => {
    const next = mode || "modulus";
    setCurrentModeState(next);
    try {
      localStorage.setItem("cellguard.current_mode", next);
    } catch {}
  }, []);

  // Persist refresh rate
  useEffect(() => {
    try {
      localStorage.setItem("cellguard.refresh", String(refreshMs));
    } catch {}
  }, [refreshMs]);

  const value = {
    deviceId,
    setDeviceId,
    refreshMs,
    setRefreshMs,
    tempOffset,
    setTempOffset,
    currentMode,
    setCurrentMode,
  };

  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
}

export function useDevice() {
  const ctx = useContext(DeviceContext);
  if (!ctx) throw new Error("useDevice must be used within DeviceProvider");
  return ctx;
}

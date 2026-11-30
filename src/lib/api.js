// CellGuard AWS data layer.
// Backs onto the API Gateway /bms resource backed by AWS Lambda.
// Live records are shaped like:
//   { analysis:{is_safe,anomalies[]}, device_id, timestamp, telemetry:{...} }
// Normalises both raw/ESP32 shapes (camelCase and cumulative taps) and snake_case models.

export const DEFAULT_DEVICE_ID = "NANO_ESP_BMS_NODE_01";
export const API_URL = "https://tj9rsj7k76.execute-api.us-east-1.amazonaws.com/bms";

export function getStoredTempOffset() {
  try {
    const val = localStorage.getItem("cellguard.temp_offset");
    return val !== null && !isNaN(Number(val)) ? Number(val) : 15.0;
  } catch {
    return 15.0;
  }
}

export function getStoredCurrentMode() {
  try {
    return localStorage.getItem("cellguard.current_mode") || "modulus";
  } catch {
    return "modulus";
  }
}

/**
 * Estimate State of Charge (SOC) from resting/average cell voltage using 3S Li-ion OCV curve.
 */
export function estimateSocFromVoltage(v) {
  const V = [3.00, 3.30, 3.60, 3.70, 3.80, 3.90, 4.00, 4.10, 4.20];
  const S = [0.0, 5.0, 20.0, 40.0, 60.0, 75.0, 85.0, 93.0, 100.0];
  if (v <= V[0]) return 0;
  if (v >= V[V.length - 1]) return 100;
  for (let i = 1; i < V.length; i++) {
    if (v <= V[i]) {
      return S[i - 1] + ((S[i] - S[i - 1]) * (v - V[i - 1])) / (V[i] - V[i - 1]);
    }
  }
  return 100;
}

/**
 * Calculate individual 3S cell voltages.
 * When cumulative taps are provided:
 *   c0 = ~12.4V (Pack / 3S tap)
 *   c1 = ~8.24V (2S tap)
 *   c2 = ~4.15V (1S tap)
 *
 * Cell 1 (bottom cell) = c2 (~4.15V)
 * Cell 2 (middle cell) = c1 - c2 (~4.09V) ("cell 2 vol is calculated by cell2 - cell 3")
 * Cell 3 (top cell)    = c0 - cell2 - cell1 = c0 - c1 (~4.17V) ("cell 3 by cell 3-cell2-cell1")
 */
export function calculateCellVoltages(rawCells) {
  if (!Array.isArray(rawCells) || rawCells.length === 0) return [];

  const parsed = rawCells.map((x) => Number(x) || 0);
  if (parsed.length !== 3) {
    return parsed.map((v) => Number(Number(v).toFixed(4)));
  }

  const [c0, c1, c2] = parsed;

  // If all are zero or near-zero (e.g. boot-up or unpowered state)
  if (Math.abs(c0) < 0.1 && Math.abs(c1) < 0.1 && Math.abs(c2) < 0.1) {
    return [0, 0, 0];
  }

  // Case 1: Descending cumulative taps (c0 ~12.4V, c1 ~8.2V, c2 ~4.15V)
  if (c0 > 5.5) {
    const cell1 = Math.max(0, c2);
    const cell2 = Math.max(0, c1 - c2);
    const cell3 = Math.max(0, c0 - cell2 - cell1);
    return [
      Number(cell1.toFixed(4)),
      Number(cell2.toFixed(4)),
      Number(cell3.toFixed(4)),
    ];
  }

  // Case 2: Ascending cumulative taps (c0 ~4.15V, c1 ~8.2V, c2 ~12.4V)
  if (c2 > 5.5) {
    const cell1 = Math.max(0, c0);
    const cell2 = Math.max(0, c1 - c0);
    const cell3 = Math.max(0, c2 - cell2 - cell1);
    return [
      Number(cell1.toFixed(4)),
      Number(cell2.toFixed(4)),
      Number(cell3.toFixed(4)),
    ];
  }

  // Case 3: Already individual cell voltages (e.g. all <= 5.0V)
  return parsed.map((v) => Number(Number(v).toFixed(4)));
}

/**
 * Normalise any telemetry record (wrapped or flat, camelCase or snake_case)
 * into a standard, robust format consumed by the dashboard components.
 */
export function normalizeTelemetry(item, options = {}) {
  if (!item || typeof item !== "object") return null;

  const hasWrapper = item.telemetry && typeof item.telemetry === "object";
  const raw = hasWrapper ? item.telemetry : item;
  const analysis = item.analysis && typeof item.analysis === "object" ? item.analysis : {};

  const tempOffset = options.tempOffset !== undefined ? Number(options.tempOffset) : getStoredTempOffset();
  const currentMode = options.currentMode || getStoredCurrentMode();

  const telemetry = { ...raw };

  // 1. Cell voltages & drift metrics
  const rawCells = raw.cell_voltage ?? raw.cellVoltage ?? [];
  const cells = calculateCellVoltages(rawCells);
  telemetry.cell_voltage = cells;
  telemetry.cellVoltage = cells;

  if (cells.length > 0) {
    const max = Math.max(...cells);
    const min = Math.min(...cells);
    const avg = cells.reduce((a, b) => a + b, 0) / cells.length;
    telemetry.max_cell_voltage = Number(max.toFixed(4));
    telemetry.min_cell_voltage = Number(min.toFixed(4));
    telemetry.cell_delta = Number((max - min).toFixed(4));
    telemetry.drift = Number(Math.max(...cells.map((v) => Math.abs(v - avg))).toFixed(4));
  } else {
    telemetry.max_cell_voltage = 0;
    telemetry.min_cell_voltage = 0;
    telemetry.cell_delta = 0;
    telemetry.drift = 0;
  }

  // 2. Pack Voltage, Current, Power
  const rawPackVoltage = Number(raw.pack_voltage ?? raw.packVoltage ?? 0) || 0;
  let pack_voltage = rawPackVoltage;
  if (pack_voltage <= 0 && cells.length === 3) {
    pack_voltage = Number((cells[0] + cells[1] + cells[2]).toFixed(3));
  } else if (pack_voltage > 13.0 && cells.length === 3) {
    const sum3 = cells.reduce((a, b) => a + b, 0);
    if (sum3 >= 8.5 && sum3 <= 12.9) {
      pack_voltage = Number(sum3.toFixed(3));
    }
  } else {
    pack_voltage = Number(pack_voltage.toFixed(3));
  }
  telemetry.pack_voltage = pack_voltage;
  telemetry.packVoltage = pack_voltage;

  const rawCurrent = Number(raw.pack_current ?? raw.packCurrent ?? 0) || 0;

  // Current handling: support modulus (|I|), inverted (-I), or raw (I)
  let pack_current = rawCurrent;
  if (currentMode === "modulus") {
    pack_current = Math.abs(rawCurrent);
  } else if (currentMode === "invert") {
    pack_current = -rawCurrent;
  }

  let rawPower = Number(raw.pack_power ?? raw.packPower ?? 0);
  let pack_power = rawPower;
  if (currentMode === "modulus") {
    pack_power = Math.abs(rawPower || (pack_voltage * pack_current));
  } else if (currentMode === "invert") {
    pack_power = -rawPower;
  } else if (Number.isNaN(pack_power) || (pack_power === 0 && pack_voltage !== 0 && pack_current !== 0)) {
    pack_power = Number((pack_voltage * pack_current).toFixed(3));
  }

  telemetry.raw_current = rawCurrent;
  telemetry.pack_current = pack_current;
  telemetry.packCurrent = pack_current;
  telemetry.pack_power = Math.abs(pack_power);
  telemetry.packPower = telemetry.pack_power;
  telemetry.current_mode = currentMode;

  // 3. Status Flags decoding
  // Bits in ESP32 firmware:
  // (1<<0): charger_relay
  // (1<<1): load_relay
  // (1<<2): charger_detected
  // (1<<3): load_detected
  // (1<<4): charging
  // (1<<5): wifi_online
  // (1<<6): aws_online
  // (1<<7): bms_online (STATUS_NANO)
  // (1<<8): aux_relay
  const statusFlags = Number(raw.statusFlags ?? raw.status_flags ?? 0);
  telemetry.status_flags = statusFlags;
  telemetry.statusFlags = statusFlags;
  telemetry.charger_relay = Boolean(raw.charger_relay ?? (statusFlags & (1 << 0)));
  telemetry.load_relay = Boolean(raw.load_relay ?? (statusFlags & (1 << 1)));
  telemetry.charger_detected = Boolean(raw.charger_detected ?? (statusFlags & (1 << 2)));
  telemetry.load_detected = Boolean(raw.load_detected ?? (statusFlags & (1 << 3)));
  telemetry.charging = Boolean(raw.charging ?? (statusFlags & (1 << 4)));
  telemetry.wifi_online = Boolean(raw.wifi_online ?? ((statusFlags & (1 << 5)) || statusFlags > 0));
  telemetry.aws_online = Boolean(raw.aws_online ?? ((statusFlags & (1 << 6)) || statusFlags > 0));
  telemetry.bms_online = Boolean(raw.bms_online ?? (statusFlags & (1 << 7)));
  telemetry.aux_relay = Boolean(raw.auxRelay ?? raw.aux_relay ?? (statusFlags & (1 << 8)));

  // 4. Fault flags
  let faultFlags = Number(raw.fault_flags ?? raw.faultFlags ?? 0);
  let lastFaultFlags = Number(raw.last_fault_flags ?? raw.lastFaultFlags ?? 0);

  // If cumulative taps caused false CELL_OV (bit 0) or false CELL_SENSOR (bit 11),
  // but calculated 3S cells are healthy (all between 2.8V and 4.35V), mask them out:
  if (cells.length === 3 && cells.every((v) => v >= 2.8 && v <= 4.35)) {
    faultFlags &= ~(1 << 0);  // clear false CELL_OV
    faultFlags &= ~(1 << 11); // clear false CELL_SENSOR
    lastFaultFlags &= ~(1 << 0);
    lastFaultFlags &= ~(1 << 11);
  }

  telemetry.fault_flags = faultFlags;
  telemetry.faultFlags = faultFlags;
  telemetry.last_fault_flags = lastFaultFlags;
  telemetry.fault_count = faultFlags > 0 ? Number(raw.fault_count ?? 1) : 0;

  // 5. State of Charge (SOC) & State of Health (SOH)
  let soc = Number(raw.soc);
  if (Number.isNaN(soc) || soc < 0) soc = 0;
  // If SOC is 0 but cells are healthy (> 3.0V), estimate SOC via OCV curve
  if (soc === 0 && cells.length === 3) {
    const avgV = (cells[0] + cells[1] + cells[2]) / 3;
    if (avgV > 3.0) {
      soc = Number(estimateSocFromVoltage(avgV).toFixed(1));
    }
  }
  telemetry.soc = soc;
  telemetry.soh_percent = Number(raw.soh_percent ?? raw.soh ?? 100);
  telemetry.soh = telemetry.soh_percent;

  // 6. Energy & Capacity
  telemetry.amp_hours_in = Number(raw.amp_hours_in ?? raw.ahIn ?? 0) || 0;
  telemetry.ahIn = telemetry.amp_hours_in;
  telemetry.amp_hours_out = Number(raw.amp_hours_out ?? raw.ahOut ?? 0) || 0;
  telemetry.ahOut = telemetry.amp_hours_out;
  telemetry.energy_in_wh = Number(raw.energy_in_wh ?? raw.whIn ?? 0) || 0;
  telemetry.whIn = telemetry.energy_in_wh;
  telemetry.energy_out_wh = Number(raw.energy_out_wh ?? raw.whOut ?? 0) || 0;
  telemetry.whOut = telemetry.energy_out_wh;
  telemetry.cycle_count = Number(raw.cycle_count ?? raw.cycleCount ?? 0) || 0;
  telemetry.cycleCount = telemetry.cycle_count;

  const fullCapacity = Number(raw.full_capacity_ah ?? raw.fullCapacityAh ?? 2.5);
  telemetry.full_capacity_ah = fullCapacity;
  let remainingCapacity = Number(raw.remaining_capacity ?? raw.remainingAh ?? 0);
  if (remainingCapacity === 0 && soc > 0 && fullCapacity > 0) {
    remainingCapacity = Number(((fullCapacity * soc) / 100).toFixed(3));
  }
  telemetry.remaining_capacity = remainingCapacity;
  telemetry.remainingAh = remainingCapacity;

  // 7. Temperature & Ambient (with calibration offset applied)
  const rawTemps = Array.isArray(raw.temperature) ? raw.temperature.map(Number) : [];
  telemetry.temperature = rawTemps.map((t) => Number((t + tempOffset).toFixed(2)));
  telemetry.raw_temperature = rawTemps;
  telemetry.temp_offset = tempOffset;
  telemetry.dsTemp = Array.isArray(raw.dsTemp) ? raw.dsTemp.map(Number) : [];
  telemetry.ambientC = raw.ambientC !== undefined ? Number(raw.ambientC) : null;
  telemetry.humidity = raw.humidity !== undefined ? Number(raw.humidity) : null;

  // 8. Device info, RSSI & Uptime
  telemetry.node_id = raw.node_id || "node_01";
  telemetry.rssi = Number(raw.rssi || -55);
  telemetry.uptime_ms = Number(raw.uptime_ms ?? 0);

  // Enforce 3S battery constraints across all ingested data
  if (Array.isArray(telemetry.cell_voltage)) {
    telemetry.cell_voltage = telemetry.cell_voltage.slice(0, 3).map(Number);
    // If pack_voltage was 4S (e.g. ~14.4V), recompute true 3S sum
    if (telemetry.cell_voltage.length === 3 && telemetry.pack_voltage > 13.0) {
      const sum3 = telemetry.cell_voltage.reduce((a, b) => a + b, 0);
      if (sum3 >= 8.5 && sum3 <= 12.9) {
        telemetry.pack_voltage = Number(sum3.toFixed(3));
        telemetry.packVoltage = telemetry.pack_voltage;
      }
    }
  }

  // Ensure power is always a positive magnitude in Watts
  if (telemetry.pack_power !== undefined) {
    telemetry.pack_power = Math.abs(Number(telemetry.pack_power) || 0);
  }

  // Extract anomalies list from wrapped analysis or flat item
  const anomalies = Array.isArray(analysis.anomalies)
    ? [...analysis.anomalies]
    : Array.isArray(item.anomalies)
    ? [...item.anomalies]
    : [];

  // Determine true safety status
  let isSafe = true;
  if (typeof analysis.is_safe === "boolean") {
    isSafe = analysis.is_safe;
  } else if (typeof item.is_safe === "boolean") {
    isSafe = item.is_safe;
  } else {
    // If not explicitly set, evaluate telemetry parameters:
    const faults = Number(telemetry.fault_flags) || 0;
    const maxT = Math.max(0, ...(telemetry.temperature || []).map(Number));
    const cells = telemetry.cell_voltage || [];
    const hasCellFault = cells.some((v) => v < 2.85 || v > 4.28);
    isSafe = faults === 0 && maxT <= 45 && !hasCellFault && anomalies.length === 0;
  }

  return {
    deviceId: String(item.device_id || telemetry.device_id || raw.deviceId || DEFAULT_DEVICE_ID),
    timestamp: item.timestamp || telemetry.timestamp || (raw.ts ? String(raw.ts * 1000) : String(Date.now())),
    telemetry,
    analysis: {
      is_safe: isSafe,
      anomalies,
      ...analysis,
      is_safe: isSafe,
    },
  };
}

export async function fetchLatestTelemetry(deviceId = DEFAULT_DEVICE_ID, options = {}) {
  const url = `${API_URL}?enquiry=latest&device_id=${encodeURIComponent(deviceId)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Latest telemetry request failed (${res.status})`);
  return normalizeTelemetry(await res.json(), options);
}

export async function fetchBatteryHistory(
  deviceId = DEFAULT_DEVICE_ID,
  start = 0,
  end = 2147483647000,
  options = {}
) {
  const url = `${API_URL}?enquiry=history&device_id=${encodeURIComponent(deviceId)}&start=${start}&end=${end}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`History request failed (${res.status})`);
  const list = await res.json();
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => normalizeTelemetry(item, options))
    .filter(Boolean)
    .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
}

export async function sendCommand(deviceId = DEFAULT_DEVICE_ID, command, state = 0) {
  const res = await fetch(API_URL, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ device_id: deviceId, command, state }),
  });
  if (!res.ok) {
    let detail = "";
    try {
      const e = await res.json();
      detail = e?.detail || e?.error || "";
    } catch {}
    throw new Error(`Command '${command}' failed (${res.status})${detail ? `: ${detail}` : ""}`);
  }
  return res.json();
}

/**
 * POST a mock telemetry snapshot directly to DynamoDB via the Lambda POST handler.
 * Bypasses the ESP32 -> IoT Core path so the demo console can verify the full pipeline.
 * @param {object} snapshot  Normalised snapshot from generateSnapshot()
 * @param {string} deviceId  Optional device_id override (defaults to MOCK_DEMO_DEVICE)
 */
export async function publishMockTelemetry(snapshot, deviceId = "MOCK_DEMO_DEVICE") {
  const payload = {
    device_id: deviceId,
    timestamp: String(Date.now()),
    ...snapshot.telemetry,
    // Wrap analysis fields at the top level so Lambda stores them
    is_safe: snapshot.analysis?.is_safe ?? true,
    anomalies: snapshot.analysis?.anomalies ?? [],
  };

  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Publish failed (${res.status}): ${json?.error || res.statusText}`);
  }
  return json;
}

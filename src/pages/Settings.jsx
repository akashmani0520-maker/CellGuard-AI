import { useState } from "react";
import { Link } from "react-router-dom";
import { Save, RefreshCcw, Plug, Wifi, Cloud, Sparkles, Trash2, Palette, Check, Eye, EyeOff, Sliders, Shield, Thermometer, Activity } from "lucide-react";
import { Card, Pill, Readout } from "../components/ui";
import { useDevice } from "../context/DeviceContext";
import { useTelemetryCtx } from "../context/TelemetryContext";
import { fmtUptime, ago } from "../lib/format";
import { THEMES, getTheme, setTheme } from "../lib/theme";
import {
  getApiKey, setApiKey, clearApiKey, getModel, setModel,
  getSystemPrompt, setSystemPrompt, resetSystemPrompt,
  callChatCompletion, DEFAULT_MODEL, AVAILABLE_MODELS, sanitizeKey
} from "../lib/deepseek";

const REFRESH_OPTIONS = [3000, 5000, 10000, 30000];

export default function Settings() {
  const {
    deviceId, setDeviceId,
    refreshMs, setRefreshMs,
    tempOffset, setTempOffset,
    currentMode, setCurrentMode,
  } = useDevice();

  const { latest, status, refetch } = useTelemetryCtx();
  const [draft, setDraft] = useState(deviceId);
  const [theme, setThemeState] = useState(getTheme());

  const chooseTheme = (id) => {
    setTheme(id);
    setThemeState(id);
  };

  const [saved, setSaved] = useState(false);
  const [tempDraft, setTempDraft] = useState(String(tempOffset));
  const [tempSaved, setTempSaved] = useState(false);

  const [apiKey, setApiKeyDraft] = useState(getApiKey());
  const [model, setModelDraft] = useState(getModel());
  const [prompt, setPromptDraft] = useState(getSystemPrompt());
  const [aiSaved, setAiSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState("");
  const t = latest?.telemetry || {};

  const [showKey, setShowKey] = useState(false);

  const saveDevice = () => {
    setDeviceId(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const saveTemp = () => {
    const val = Number(tempDraft) || 0;
    setTempOffset(val);
    setTempSaved(true);
    setTimeout(() => setTempSaved(false), 1500);
    refetch();
  };

  const saveAI = () => {
    const cleanKey = sanitizeKey(apiKey);
    setApiKey(cleanKey);
    setApiKeyDraft(cleanKey);
    setModel(model);
    setSystemPrompt(prompt);
    setAiSaved(true);
    setTestResult("");
    setTimeout(() => setAiSaved(false), 1500);
  };

  const resetAI = () => {
    clearApiKey();
    setModel(DEFAULT_MODEL);
    resetSystemPrompt();
    setPromptDraft(getSystemPrompt());
    setApiKeyDraft("");
    setModelDraft(DEFAULT_MODEL);
    setTestResult("API key cleared (current tab only).");
  };

  const testAI = async () => {
    setTesting(true);
    setTestResult("");
    try {
      await callChatCompletion({
        messages: [
          { role: "system", content: prompt },
          { role: "user", content: "Reply with exactly: OK" },
        ],
      });
      setTestResult("Connection OK — DeepSeek responded.");
    } catch (e) {
      setTestResult(`Failed: ${e.message}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Settings</h2>
        <p className="text-sm text-slate-400">Device, sensor calibration, polling and connection configuration.</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card title="Device" subtitle="BMS node identifier used for all API calls" icon={<Plug className="h-4 w-4 text-cyan-300" />} className="xl:col-span-1">
          <label className="text-xs text-slate-400 block mb-1.5">Device ID</label>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-500"
          />
          <button onClick={saveDevice} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20">
            <Save className="h-3.5 w-3.5" /> {saved ? "Saved" : "Save device"}
          </button>
        </Card>

        <Card title="Polling" subtitle="How often the UI refreshes telemetry" icon={<RefreshCcw className="h-4 w-4 text-emerald-300" />}>
          <div className="flex flex-wrap gap-2">
            {REFRESH_OPTIONS.map((ms) => (
              <button
                key={ms}
                onClick={() => setRefreshMs(ms)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${refreshMs === ms ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-200" : "border-slate-700 bg-slate-900/50 text-slate-400 hover:text-slate-200"}`}
              >
                {ms / 1000}s
              </button>
            ))}
          </div>
          <div className="mt-4 text-xs text-slate-500">Current: {refreshMs / 1000}s interval</div>
        </Card>

        <Card title="Connection" subtitle="Latest uplink status" icon={<Wifi className="h-4 w-4 text-blue-300" />}>
          <div className="space-y-2.5">
            <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-sm text-slate-300"><Plug className="h-4 w-4 text-slate-500" /> BMS</span><Pill toneKey={t.bms_online ? "safe" : "danger"} pulse={t.bms_online}>{t.bms_online ? "Online" : "Offline"}</Pill></div>
            <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-sm text-slate-300"><Wifi className="h-4 w-4 text-slate-500" /> WiFi</span><Pill toneKey={t.wifi_online !== false ? "safe" : "danger"}>{t.wifi_online !== false ? `${t.rssi} dBm` : "Offline"}</Pill></div>
            <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-sm text-slate-300"><Cloud className="h-4 w-4 text-slate-500" /> AWS</span><Pill toneKey={t.aws_online !== false ? "safe" : "danger"}>{t.aws_online !== false ? "Connected" : "Offline"}</Pill></div>
            <div className="pt-2 border-t border-slate-800 text-xs text-slate-400">
              <button onClick={refetch} className="text-cyan-300 hover:underline mr-1">Refresh now</button>· last {ago(status.updatedAt)} · API {status.online ? "reachable" : "unreachable"}
            </div>
          </div>
        </Card>

        {/* SENSOR CALIBRATION: TEMPERATURE OFFSET & CURRENT MODULUS */}
        <Card
          title="Sensor Calibration & Polarity"
          subtitle="Configure temperature offset and current polarity / modulus"
          icon={<Thermometer className="h-4 w-4 text-amber-300" />}
          className="xl:col-span-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Temperature Offset */}
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1">
                  Temperature Reading Offset (°C)
                </label>
                <p className="text-[11px] text-slate-500 mb-2.5">
                  Adds an offset to the RTD temperature sensors (e.g. +14.5°C to match room ambient).
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    value={tempDraft}
                    onChange={(e) => setTempDraft(e.target.value)}
                    className="w-32 rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-500 tabular"
                  />
                  <span className="text-sm font-medium text-slate-400">°C</span>
                  <button
                    onClick={saveTemp}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 transition-colors"
                  >
                    <Save className="h-3.5 w-3.5" /> {tempSaved ? "Saved" : "Save offset"}
                  </button>
                </div>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-slate-500 mr-1">Presets:</span>
                {[0, 5, 10, 14.5, 15, 20].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setTempDraft(String(val));
                      setTempOffset(val);
                      setTempSaved(true);
                      setTimeout(() => setTempSaved(false), 1500);
                      refetch();
                    }}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      Number(tempDraft) === val
                        ? "border-amber-500/60 bg-amber-500/20 text-amber-200"
                        : "border-slate-800 bg-slate-900/40 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {val >= 0 ? `+${val}°C` : `${val}°C`}
                  </button>
                ))}
              </div>

              {/* Live Preview */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/30 p-3 text-xs text-slate-400 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Active offset:</span>
                  <span className="font-semibold text-amber-300 tabular">{tempOffset >= 0 ? `+${tempOffset}` : tempOffset}°C</span>
                </div>
                {Array.isArray(t.temperature) && t.temperature.length > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Live sensors:</span>
                    <span className="font-mono text-slate-200 tabular">{t.temperature.map((v) => `${Number(v).toFixed(1)}°C`).join(" / ")}</span>
                  </div>
                )}
                {t.ambientC !== null && t.ambientC !== -127 && (
                  <div className="flex items-center justify-between text-slate-500">
                    <span>Reference ambient:</span>
                    <span className="font-mono tabular">{Number(t.ambientC).toFixed(1)}°C</span>
                  </div>
                )}
              </div>
            </div>

            {/* Current Mode */}
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1">
                  Current Polarity & Modulus
                </label>
                <p className="text-[11px] text-slate-500 mb-2.5">
                  Choose how current and power are signed and formatted across all views.
                </p>
                <div className="flex flex-col gap-2">
                  {[
                    { id: "modulus", label: "Modulus / Absolute (|I|)", desc: "Always positive magnitude (e.g. 0.53 A)" },
                    { id: "invert", label: "Inverted (-I)", desc: "Flips sensor sign (-0.53 A becomes +0.53 A)" },
                    { id: "raw", label: "Raw / Signed (±I)", desc: "Pass-through as reported by hardware" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setCurrentMode(opt.id);
                        refetch();
                      }}
                      className={`text-left rounded-xl border p-3 transition-colors ${
                        currentMode === opt.id
                          ? "border-cyan-500/60 bg-cyan-500/10 text-cyan-200"
                          : "border-slate-800 bg-slate-900/40 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-200">{opt.label}</span>
                        {currentMode === opt.id && <Check className="h-3.5 w-3.5 text-cyan-300" />}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/30 p-3 text-xs text-slate-400 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Live current:</span>
                  <span className="font-semibold text-cyan-300 font-mono tabular">{Number(t.pack_current ?? 0).toFixed(2)} A</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Live power:</span>
                  <span className="font-semibold text-amber-300 font-mono tabular">{Number(t.pack_power ?? 0).toFixed(1)} W</span>
                </div>
              </div>
            </div>
          </div>
        </Card>

        <Card title="Appearance" subtitle="Choose the dashboard theme" icon={<Palette className="h-4 w-4 text-pink-300" />} className="xl:col-span-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {THEMES.map((th) => {
              const active = theme === th.id;
              return (
                <button
                  key={th.id}
                  id={`theme-${th.id}`}
                  onClick={() => chooseTheme(th.id)}
                  className={`group text-left rounded-xl border p-3 transition-all ${active ? "border-cyan-500/60 ring-1 ring-cyan-500/40 bg-cyan-500/5" : "border-slate-700 hover:border-slate-500"}`}
                >
                  <div className="flex h-14 overflow-hidden rounded-lg border border-slate-700">
                    <div className="flex-1" style={{ background: th.swatch[0] }} />
                    <div className="flex-1" style={{ background: th.swatch[1] }} />
                    <div className="w-6" style={{ background: th.swatch[2] }} />
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium text-slate-100">{th.label}</div>
                      <div className="text-[11px] text-slate-500">{th.desc}</div>
                    </div>
                    {active && <Check className="h-4 w-4 text-cyan-300" />}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        <Card
          title="AI Assistant — DeepSeek"
          subtitle="Connected to DeepSeek API with function-calling support"
          icon={<Sparkles className="h-4 w-4 text-purple-300" />}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-4">
              <div>
                <label className="text-xs text-slate-400 block mb-1.5">DeepSeek API Key</label>
                <div className="relative">
                  <input
                    type={showKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => setApiKeyDraft(e.target.value)}
                    placeholder="sk-..."
                    autoComplete="off"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 pr-10 text-sm font-mono text-slate-100 outline-none focus:border-purple-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                    title={showKey ? "Hide API key" : "Show API key"}
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Keys start with <code className="text-purple-300">sk-</code>. Stored securely in your browser.
                </p>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1.5">Model</label>
                <select
                  value={model}
                  onChange={(e) => setModelDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-sm text-slate-100 outline-none focus:border-purple-500"
                >
                  {AVAILABLE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {AVAILABLE_MODELS.find((m) => m.id === model)?.desc || "OpenAI-compatible DeepSeek model"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={saveAI}
                  className="inline-flex items-center gap-2 rounded-lg border border-purple-500/40 bg-purple-500/10 px-3 py-2 text-xs font-medium text-purple-200 hover:bg-purple-500/20"
                >
                  <Save className="h-3.5 w-3.5" />
                  {aiSaved ? "Saved" : "Save configuration"}
                </button>
                <button
                  onClick={testAI}
                  disabled={testing || !apiKey}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
                >
                  {testing ? <RefreshCcw className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />} Test connection
                </button>
                <button
                  onClick={resetAI}
                  className="inline-flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Clear
                </button>
              </div>
              {testResult && (
                <div className="text-xs text-slate-300 rounded-lg border border-slate-700 bg-slate-900/40 px-3 py-2 whitespace-pre-wrap">
                  {testResult}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-slate-400">System prompt</label>
                <button
                  onClick={() => {
                    resetSystemPrompt();
                    setPromptDraft(getSystemPrompt());
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-300"
                >
                  Reset
                </button>
              </div>
              <textarea
                value={prompt}
                onChange={(e) => setPromptDraft(e.target.value)}
                rows={12}
                className="w-full rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-xs text-slate-200 outline-none focus:border-purple-500 font-mono"
              />
            </div>
          </div>
        </Card>

        <Card
          title="Demo & Mock Physics Simulator"
          subtitle="Internal testing console for 3S pack scenarios and viva defense"
          icon={<Sliders className="h-4 w-4 text-amber-300" />}
          className="xl:col-span-3"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-300">
                Access the secret demo console to test 18 viva protection scenarios, dynamic load simulator (0–15A), IR voltage sag, and publish simulated telemetry to AWS.
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-mono">
                Passphrase: <span className="text-slate-400">cellguard-demo</span> · Accessible via <span className="text-slate-400">/demo</span> or <span className="text-slate-400">/mock</span>
              </p>
            </div>
            <Link
              to="/demo"
              className="shrink-0 inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 transition-colors"
            >
              <Shield className="h-3.5 w-3.5 text-amber-400" />
              Open Demo Console
            </Link>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Readout label="API" value={status.online ? "Online" : "Offline"} toneKey={status.online ? "ok" : "danger"} />
        <Readout label="Uptime" value={fmtUptime(t.uptime_ms)} />
        <Readout label="Node" value={t.node_id || "—"} />
        <Readout label="Sample Age" value={latest?.timestamp ? ago(latest.timestamp) : "—"} />
      </div>
    </div>
  );
}

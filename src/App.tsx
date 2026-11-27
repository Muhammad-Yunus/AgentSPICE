import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { Menu, X } from 'lucide-react';
import { ConsoleWorkspace } from './components/ConsoleWorkspace';
import { ModelsWorkspace } from './components/ModelsWorkspace';
import { PlotsWorkspace } from './components/PlotsWorkspace';
import { SchematicWorkspace } from './components/SchematicWorkspace';
import { EXAMPLE_PRESETS } from './data/examples';
import { DEFAULT_SPICE_MODELS, PART_MAP } from './data/partsLibrary';
import { generateNetlistFromSheet } from './engine/netlistGenerator';
import { parseSpiceNetlist } from './engine/netlistParser';
import {
  computeFFTFromVector,
  runFullSimulation,
  solveNonlinearRFSweep,
  solveOscillatorVCO,
  solveSParameters,
  solveTemperatureSweep,
} from './engine/solver';
import {
  CompatMode,
  MainTab,
  PlotDisplay,
  ProjectState,
  ScalarExpression,
  SchematicSheet,
  SimulationResults,
  SpiceModelDef,
} from './types/spice';

const COMPAT_LABELS: Record<CompatMode, string> = {
  all: 'Compatibility: all',
  ltspice_pspice: 'Compatibility: LTspice + PSpice',
  ngspice: 'Compatibility: ngspice',
  qucs_rf: 'Compatibility: Qucs / RF',
};

export default function App() {
  const defaultPreset = EXAMPLE_PRESETS[0];

  const [project, setProject] = useState<ProjectState>(() => structuredClone(defaultPreset.project));
  const [displays, setDisplays] = useState<PlotDisplay[]>(() => structuredClone(defaultPreset.displays));
  const [expressions, setExpressions] = useState<ScalarExpression[]>([]);
  const [activeTab, setActiveTab] = useState<MainTab>('schematic');
  const [results, setResults] = useState<SimulationResults | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [homeModalOpen, setHomeModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const openFileInputRef = useRef<HTMLInputElement | null>(null);
  const abortFlagRef = useRef(false);

  const activeSheet = useMemo(
    () => project.sheets.find((s) => s.id === project.activeSheetId) || project.sheets[0],
    [project.sheets, project.activeSheetId]
  );

  const generatedNetlist = useMemo(
    () => generateNetlistFromSheet(project.name, activeSheet, PART_MAP, project.models),
    [project.name, activeSheet, project.models]
  );

  const activeNetlist = project.rawNetlistOverride ?? generatedNetlist;

  const executeSimulation = useCallback(
    (netlistText: string, compat: CompatMode) => {
      abortFlagRef.current = false;
      setIsRunning(true);
      setTimeout(() => {
        if (abortFlagRef.current) {
          setIsRunning(false);
          return;
        }
        try {
          const parsed = parseSpiceNetlist(netlistText);
          const simRes = runFullSimulation(parsed, COMPAT_LABELS[compat]);
          setResults(simRes);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setResults((prev) => ({
            timestamp: new Date().toLocaleString(),
            circuitTitle: project.name,
            op: prev?.op ?? null,
            tran: prev?.tran ?? null,
            ac: prev?.ac ?? null,
            sp: prev?.sp ?? null,
            fft: prev?.fft ?? null,
            nonlinear: prev?.nonlinear ?? null,
            tempSweep: prev?.tempSweep ?? null,
            oscSweep: prev?.oscSweep ?? null,
            consoleLog: `${prev?.consoleLog || ''}\nError: ${msg}`,
            elapsedMs: 0,
            error: msg,
          }));
        } finally {
          setIsRunning(false);
        }
      }, 15);
    },
    [project.name]
  );

  // Initial simulation on mount so Schematic V/I bias, Plots, and Console are immediately populated with real physics
  useEffect(() => {
    executeSimulation(activeNetlist, project.compatMode);
  }, []);

  const handleLoadExample = (presetId: string) => {
    const preset = EXAMPLE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const clonedProj = structuredClone(preset.project);
    const clonedDisplays = structuredClone(preset.displays);
    setProject(clonedProj);
    setDisplays(clonedDisplays);
    setExpressions([]);
    setHomeModalOpen(false);
    setMobileMenuOpen(false);

    const sheet = clonedProj.sheets[0];
    const net = generateNetlistFromSheet(clonedProj.name, sheet, PART_MAP, clonedProj.models);
    executeSimulation(net, clonedProj.compatMode);
  };

  const handleNewBlank = () => {
    const blankSheet: SchematicSheet = {
      id: `sheet_${Date.now()}`,
      name: 'SCHEMATIC1',
      components: [],
      wires: [],
      labels: [],
      notes: [],
      analysisDirectives: ['.op', '.tran 1u 1m 0'],
    };
    setProject({
      id: `proj_${Date.now()}`,
      name: 'UNTITLED',
      compatMode: 'all',
      sheets: [blankSheet],
      activeSheetId: blankSheet.id,
      models: DEFAULT_SPICE_MODELS,
      rawNetlistOverride: null,
      expressions: [],
    });
    setDisplays([
      { id: 'd_op', title: 'Operating Point', kind: 'op_table', cell: 'R1,C2', traces: [] },
    ]);
    setResults(null);
    setActiveTab('schematic');
    setHomeModalOpen(false);
    setMobileMenuOpen(false);
  };

  const handleSaveFile = () => {
    const payload = JSON.stringify({ project, displays, expressions }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name || 'circuit'}.agentspice.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportZIP = async () => {
    const zip = new JSZip();
    zip.file(`${project.name}.agentspice.json`, JSON.stringify({ project, displays, expressions }, null, 2));
    zip.file(`${project.name}.cir`, activeNetlist);
    zip.file(`models.lib`, project.models.map((m) => m.rawText).join('\n\n'));
    if (results?.consoleLog) {
      zip.file('solver_console.log', results.consoleLog);
    }
    if (results?.tran) {
      const vecNames = Object.keys(results.tran.vectors);
      const rows = [['time', ...vecNames].join(',')];
      for (let i = 0; i < results.tran.time.length; i++) {
        rows.push([results.tran.time[i], ...vecNames.map((vn) => results.tran!.vectors[vn][i])].join(','));
      }
      zip.file('transient_results.csv', rows.join('\n'));
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name || 'AgentSPICE_bundle'}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(text);
        if (parsed.project && Array.isArray(parsed.project.sheets)) {
          setProject(parsed.project);
          if (Array.isArray(parsed.displays)) setDisplays(parsed.displays);
          if (Array.isArray(parsed.expressions)) setExpressions(parsed.expressions);
          const net =
            parsed.project.rawNetlistOverride ??
            generateNetlistFromSheet(
              parsed.project.name,
              parsed.project.sheets[0],
              PART_MAP,
              parsed.project.models || DEFAULT_SPICE_MODELS
            );
          executeSimulation(net, parsed.project.compatMode || 'all');
        }
      } else {
        // Open raw SPICE .cir / .sp / .net file directly into rawNetlistOverride
        setProject((p) => ({
          ...p,
          name: file.name.replace(/\.[^.]+$/, ''),
          rawNetlistOverride: text,
        }));
        executeSimulation(text, project.compatMode);
      }
    } catch {
      // Fallback: treat as raw SPICE netlist
      setProject((p) => ({ ...p, rawNetlistOverride: text }));
      executeSimulation(text, project.compatMode);
    }
    e.target.value = '';
  };

  // Advanced RF / Sweep handlers triggered from PlotsWorkspace
  const handleRunSParam = (cfg: {
    fstart: number;
    fstop: number;
    points: number;
    sweep: 'lin' | 'log';
    z0: number;
    p1Node: string;
    p2Node: string;
  }) => {
    const parsed = parseSpiceNetlist(activeNetlist);
    const sp = solveSParameters(parsed, cfg);
    if (!sp) return;
    setResults((prev) => (prev ? { ...prev, sp } : null));
    setDisplays((prev) => {
      const hasSp = prev.some((d) => d.title.includes('S-Parameter'));
      if (hasSp) return prev;
      return [
        ...prev,
        {
          id: `disp_sp_${Date.now()}`,
          title: 'S-Parameters (dB)',
          kind: 'xy',
          cell: 'R2,C1',
          logX: cfg.sweep === 'log',
          traces: [
            {
              id: `tr_s21_${Date.now()}`,
              xResult: 'sp',
              xQuantity: 'freq',
              xUnits: 'MHz',
              yResult: 'sp',
              yQuantity: 'db(S_2_1)',
              yUnits: 'dB',
              yAxis: 'left',
              pane: 1,
              style: 'line',
              color: '#1d4ed8',
              visible: true,
            },
            {
              id: `tr_s11_${Date.now()}`,
              xResult: 'sp',
              xQuantity: 'freq',
              xUnits: 'MHz',
              yResult: 'sp',
              yQuantity: 'db(S_1_1)',
              yUnits: 'dB',
              yAxis: 'left',
              pane: 1,
              style: 'line',
              color: '#dc2626',
              visible: true,
            },
          ],
        },
      ];
    });
  };

  const handleRunTempSweep = (cfg: { tmin: number; tmax: number; tstep: number }) => {
    const parsed = parseSpiceNetlist(activeNetlist);
    const tempSweep = solveTemperatureSweep(parsed, cfg.tmin, cfg.tmax, cfg.tstep);
    setResults((prev) => (prev ? { ...prev, tempSweep } : null));
    const firstNode = Object.keys(tempSweep.vectors)[0] || 'v(out)';
    setDisplays((prev) => [
      ...prev.filter((d) => d.id !== 'disp_temp'),
      {
        id: 'disp_temp',
        title: 'Temperature Sweep',
        kind: 'xy',
        cell: 'R2,C1',
        traces: [
          {
            id: `tr_temp_${Date.now()}`,
            xResult: 'temp',
            xQuantity: 'tempC',
            xUnits: '°C',
            yResult: 'temp',
            yQuantity: firstNode,
            yUnits: 'V',
            yAxis: 'left',
            pane: 1,
            style: 'line_markers',
            color: '#059669',
            visible: true,
          },
        ],
      },
    ]);
  };

  const handleRunNonlinearRF = (cfg: {
    pinStart: number;
    pinStop: number;
    points: number;
    freqHz: number;
    outNode: string;
    zLoad: number;
  }) => {
    const parsed = parseSpiceNetlist(activeNetlist);
    const nonlinear = solveNonlinearRFSweep(parsed, {
      pinStartDbm: cfg.pinStart,
      pinStopDbm: cfg.pinStop,
      points: cfg.points,
      freqHz: cfg.freqHz,
      outNode: cfg.outNode,
      zLoad: cfg.zLoad,
    });
    setResults((prev) => (prev ? { ...prev, nonlinear } : null));
    setDisplays((prev) => [
      ...prev.filter((d) => d.id !== 'disp_nl_amam' && d.id !== 'disp_nl_ampm'),
      {
        id: 'disp_nl_amam',
        title: 'AM-AM & PAE (%)',
        kind: 'xy',
        cell: 'R2,C1',
        traces: [
          {
            id: `tr_nl_pout_${Date.now()}`,
            xResult: 'nonlinear',
            xQuantity: 'pinDbm',
            xUnits: 'dBm',
            yResult: 'nonlinear',
            yQuantity: 'poutDbm',
            yUnits: 'dBm',
            yAxis: 'left',
            pane: 1,
            style: 'line_markers',
            color: '#1d4ed8',
            visible: true,
          },
          {
            id: `tr_nl_pae_${Date.now()}`,
            xResult: 'nonlinear',
            xQuantity: 'pinDbm',
            xUnits: 'dBm',
            yResult: 'nonlinear',
            yQuantity: 'paePercent',
            yUnits: '%',
            yAxis: 'right',
            pane: 1,
            style: 'line_markers',
            color: '#059669',
            visible: true,
          },
        ],
      },
      {
        id: 'disp_nl_ampm',
        title: 'Gain & AM-PM Compression',
        kind: 'xy',
        cell: 'R2,C2',
        traces: [
          {
            id: `tr_nl_gain_${Date.now()}`,
            xResult: 'nonlinear',
            xQuantity: 'pinDbm',
            xUnits: 'dBm',
            yResult: 'nonlinear',
            yQuantity: 'gainDb',
            yUnits: 'dB',
            yAxis: 'left',
            pane: 1,
            style: 'line_markers',
            color: '#7c3aed',
            visible: true,
          },
          {
            id: `tr_nl_pm_${Date.now()}`,
            xResult: 'nonlinear',
            xQuantity: 'pinDbm',
            xUnits: 'dBm',
            yResult: 'nonlinear',
            yQuantity: 'amPmDeg',
            yUnits: 'deg',
            yAxis: 'right',
            pane: 1,
            style: 'line_markers',
            color: '#dc2626',
            visible: true,
          },
        ],
      },
    ]);
  };

  const handleRunOscVCO = (cfg: { vctrlMin: number; vctrlMax: number; points: number; outNode: string }) => {
    const parsed = parseSpiceNetlist(activeNetlist);
    const oscSweep = solveOscillatorVCO(parsed, cfg);
    setResults((prev) => (prev ? { ...prev, oscSweep } : null));
    setDisplays((prev) => [
      ...prev.filter((d) => d.id !== 'disp_osc'),
      {
        id: 'disp_osc',
        title: 'VCO Tuning Curve (f_osc vs Vctrl)',
        kind: 'xy',
        cell: 'R2,C1',
        traces: [
          {
            id: `tr_osc_${Date.now()}`,
            xResult: 'osc',
            xQuantity: 'vctrl',
            xUnits: 'V',
            yResult: 'osc',
            yQuantity: 'freqHz',
            yUnits: 'MHz',
            yAxis: 'left',
            pane: 1,
            style: 'line_markers',
            color: '#1d4ed8',
            visible: true,
          },
        ],
      },
    ]);
  };

  const handleRecomputeFFT = (vec: string, win: 'hann' | 'hamming' | 'blackman' | 'rect') => {
    if (!results?.tran) return;
    const values = results.tran.vectors[vec];
    if (!values) return;
    const fft = computeFFTFromVector(results.tran.time, values, vec, win);
    setResults((prev) => (prev ? { ...prev, fft } : null));
    setDisplays((prev) => [
      ...prev.filter((d) => d.id !== 'disp_fft'),
      {
        id: 'disp_fft',
        title: `FFT Spectrum · ${vec}`,
        kind: 'xy',
        cell: 'R2,C1',
        traces: [
          {
            id: `tr_fft_${Date.now()}`,
            xResult: 'fft',
            xQuantity: 'freq',
            xUnits: 'MHz',
            yResult: 'fft',
            yQuantity: 'magDbm',
            yUnits: 'dBm',
            yAxis: 'left',
            pane: 1,
            style: 'line',
            color: '#1d4ed8',
            visible: true,
          },
        ],
      },
    ]);
  };

  const activePlotCount = displays.filter((d) => d.cell !== null).length;

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* Global Top Bar (exact match to Screenshots 1, 2, 3, 4) */}
      <header className="bg-white border-b border-slate-200 px-3 py-1.5 flex items-center gap-2 shrink-0">
        {/* Brand Wordmark + R1 Badge */}
        <div className="flex items-center gap-1.5 shrink-0 mr-1">
          <span className="text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap">AgentSPICE</span>
          <span className="bg-slate-900 text-white text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded leading-none">
            R1
          </span>
        </div>

        {/* Desktop & Tablet Controls */}
        <div className="hidden md:flex items-center gap-1.5 flex-1 min-w-0">
          <button
            onClick={() => setHomeModalOpen(true)}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            Home
          </button>
          <button
            onClick={handleNewBlank}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            New
          </button>
          <select
            value={project.compatMode}
            onChange={(e) => setProject((p) => ({ ...p, compatMode: e.target.value as CompatMode }))}
            className="px-2 py-1 text-xs text-slate-700 bg-white border border-slate-300 rounded max-w-[205px] truncate shrink-0"
            aria-label="SPICE Compatibility Mode"
          >
            <option value="ltspice_pspice">Compatibility: LTspice + PSpice</option>
            <option value="all">Compatibility: all</option>
            <option value="ngspice">Compatibility: ngspice</option>
            <option value="qucs_rf">Compatibility: Qucs / RF</option>
          </select>

          <button
            onClick={() => executeSimulation(activeNetlist, project.compatMode)}
            disabled={isRunning}
            className="px-3.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded shrink-0 cursor-pointer"
          >
            {isRunning ? 'Running...' : 'Run'}
          </button>
          <button
            onClick={() => {
              abortFlagRef.current = true;
              setIsRunning(false);
            }}
            disabled={!isRunning}
            className="px-2.5 py-1 text-xs font-medium text-slate-500 bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-50 shrink-0 cursor-pointer"
          >
            Stop
          </button>

          <button
            onClick={handleExportZIP}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 shrink-0 cursor-pointer whitespace-nowrap"
          >
            Export ZIP
          </button>
          <button
            onClick={() => openFileInputRef.current?.click()}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            Open...
          </button>
          <button
            onClick={handleSaveFile}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 shrink-0 cursor-pointer whitespace-nowrap"
          >
            Save file
          </button>

          <select
            value=""
            onChange={(e) => {
              if (e.target.value) handleLoadExample(e.target.value);
            }}
            className="ml-auto px-2.5 py-1 text-xs text-slate-700 bg-white border border-slate-300 rounded min-w-[160px] max-w-[280px] truncate"
            aria-label="Load Built-in Example"
          >
            <option value="">Examples...</option>
            {EXAMPLE_PRESETS.map((ex) => (
              <option key={ex.id} value={ex.id}>
                [{ex.category}] {ex.label}
              </option>
            ))}
          </select>
        </div>

        {/* Mobile Compact Bar */}
        <div className="flex md:hidden items-center gap-1.5 ml-auto">
          <button
            onClick={() => executeSimulation(activeNetlist, project.compatMode)}
            disabled={isRunning}
            className="px-3 py-1 text-xs font-semibold text-white bg-blue-600 rounded cursor-pointer"
          >
            {isRunning ? '...' : 'Run'}
          </button>
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="p-1.5 border border-slate-300 rounded bg-white text-slate-700 cursor-pointer"
            aria-label="Menu"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={openFileInputRef}
          type="file"
          accept=".json,.cir,.sp,.net,.txt"
          onChange={handleOpenFile}
          className="hidden"
        />
      </header>

      {/* Mobile Dropdown Toolbar */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-white border-b border-slate-200 px-3 py-2 space-y-2 shrink-0">
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => setHomeModalOpen(true)} className="px-2.5 py-1 text-xs border border-slate-300 rounded">
              Home
            </button>
            <button onClick={handleNewBlank} className="px-2.5 py-1 text-xs border border-slate-300 rounded">
              New
            </button>
            <button onClick={() => openFileInputRef.current?.click()} className="px-2.5 py-1 text-xs border border-slate-300 rounded">
              Open...
            </button>
            <button onClick={handleSaveFile} className="px-2.5 py-1 text-xs border border-slate-300 rounded">
              Save file
            </button>
            <button onClick={handleExportZIP} className="px-2.5 py-1 text-xs border border-slate-300 rounded">
              Export ZIP
            </button>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            <select
              value={project.compatMode}
              onChange={(e) => setProject((p) => ({ ...p, compatMode: e.target.value as CompatMode }))}
              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="ltspice_pspice">Compatibility: LTspice + PSpice</option>
              <option value="all">Compatibility: all</option>
              <option value="ngspice">Compatibility: ngspice</option>
              <option value="qucs_rf">Compatibility: Qucs / RF</option>
            </select>
            <select
              value=""
              onChange={(e) => e.target.value && handleLoadExample(e.target.value)}
              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="">Examples...</option>
              {EXAMPLE_PRESETS.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  [{ex.category}] {ex.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Primary Workspace Tabs (Schematic | Models | Plots | Console) */}
      <nav className="bg-slate-100/80 border-b border-slate-200 px-3 pt-1.5 flex items-end gap-1 shrink-0">
        {(['schematic', 'models', 'plots', 'console'] as MainTab[]).map((tab) => {
          const active = activeTab === tab;
          const label = tab.charAt(0).toUpperCase() + tab.slice(1);
          return (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-3.5 py-1.5 text-xs rounded-t border-t border-x cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white text-slate-900 font-semibold border-slate-200 -mb-px pb-[7px]'
                  : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              {label}
            </button>
          );
        })}
      </nav>

      {/* Main Active Workspace */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {activeTab === 'schematic' && (
          <SchematicWorkspace
            project={project}
            activeSheet={activeSheet}
            generatedNetlist={generatedNetlist}
            opResult={results?.op || null}
            onUpdateSheet={(updater) =>
              setProject((p) => ({
                ...p,
                sheets: p.sheets.map((s) => (s.id === activeSheet.id ? updater(s) : s)),
              }))
            }
            onSelectSheet={(sheetId) => setProject((p) => ({ ...p, activeSheetId: sheetId }))}
            onAddSheet={() => {
              const newId = `sheet_${Date.now()}`;
              const newName = `SHEET${project.sheets.length + 1}`;
              setProject((p) => ({
                ...p,
                sheets: [
                  ...p.sheets,
                  { id: newId, name: newName, components: [], wires: [], labels: [], notes: [], analysisDirectives: ['.op'] },
                ],
                activeSheetId: newId,
              }));
            }}
            onRenameSheet={(sheetId, name) =>
              setProject((p) => ({
                ...p,
                sheets: p.sheets.map((s) => (s.id === sheetId ? { ...s, name } : s)),
              }))
            }
            onSetRawNetlist={(raw) => setProject((p) => ({ ...p, rawNetlistOverride: raw }))}
            onAddCustomModels={(newMods) =>
              setProject((p) => ({ ...p, models: [...p.models, ...newMods] }))
            }
            onRunOpBias={() => executeSimulation(activeNetlist, project.compatMode)}
          />
        )}

        {activeTab === 'models' && (
          <ModelsWorkspace
            models={project.models}
            onUpdateModel={(updated) =>
              setProject((p) => ({
                ...p,
                models: p.models.map((m) => (m.id === updated.id ? updated : m)),
              }))
            }
            onAddModel={(created) => setProject((p) => ({ ...p, models: [...p.models, created] }))}
          />
        )}

        {activeTab === 'plots' && (
          <PlotsWorkspace
            results={results}
            displays={displays}
            onUpdateDisplays={setDisplays}
            expressions={expressions}
            onUpdateExpressions={setExpressions}
            onRunSParam={handleRunSParam}
            onRunTempSweep={handleRunTempSweep}
            onRunNonlinearRF={handleRunNonlinearRF}
            onRunOscVCO={handleRunOscVCO}
            onRecomputeFFT={handleRecomputeFFT}
          />
        )}

        {activeTab === 'console' && (
          <ConsoleWorkspace
            consoleLog={results?.consoleLog || ''}
            onClear={() => setResults((r) => (r ? { ...r, consoleLog: '' } : null))}
          />
        )}
      </main>

      {/* Bottom Status Bar (matching Screenshots 1-4) */}
      <footer className="bg-slate-100 border-t border-slate-200 px-3 py-1 flex items-center justify-between gap-4 text-[11px] text-slate-500 shrink-0">
        <span className="truncate">
          {isRunning
            ? 'Simulation running...'
            : results?.error
            ? `Solver error: ${results.error}`
            : results
            ? `Completed · ${activePlotCount} plot(s) · DC bias shown on schematic`
            : 'Ready · Build schematic or load an example'}
        </span>
        <span className="hidden sm:inline truncate text-slate-400">
          AgentSPICE · persistent XY/Smith display definitions · explicit R/C destinations · runs entirely in your browser · designs are saved locally
        </span>
      </footer>

      {/* Home / Quick-Start Modal */}
      {homeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-slate-900">AgentSPICE</span>
                <span className="text-xs text-slate-500">Analog, RF &amp; Audio SPICE Simulation Workstation</span>
              </div>
              <button onClick={() => setHomeModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleNewBlank}
                  className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
                >
                  + New Blank Schematic
                </button>
                <button
                  onClick={() => {
                    setHomeModalOpen(false);
                    openFileInputRef.current?.click();
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded hover:bg-slate-50 cursor-pointer"
                >
                  Open .agentspice.json / .cir Netlist
                </button>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 mb-2">Reference Analog, RF &amp; Audio Circuits</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {EXAMPLE_PRESETS.map((ex) => (
                    <button
                      key={ex.id}
                      onClick={() => handleLoadExample(ex.id)}
                      className="p-3 text-left border border-slate-200 rounded hover:border-blue-400 hover:bg-blue-50/40 transition-colors cursor-pointer"
                    >
                      <div className="text-[10.5px] font-mono text-blue-700 mb-0.5">{ex.category}</div>
                      <div className="text-xs font-semibold text-slate-900">{ex.label}</div>
                      <div className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                        {ex.project.sheets[0].notes[0]?.text.split('\n')[0]}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

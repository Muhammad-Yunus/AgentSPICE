import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import { formatBiasCompact, formatEng, UNIT_SCALE_MAP } from '../engine/units';
import {
  OperatingPointResult,
  PlotCellId,
  PlotDisplay,
  PlotLayoutMode,
  PlotMarker,
  PlotStyle,
  ResultDatasetKey,
  ScalarExpression,
  SimulationResults,
  TraceSpec,
} from '../types/spice';

interface PlotsWorkspaceProps {
  results: SimulationResults | null;
  displays: PlotDisplay[];
  onUpdateDisplays: React.Dispatch<React.SetStateAction<PlotDisplay[]>>;
  expressions: ScalarExpression[];
  onUpdateExpressions: React.Dispatch<React.SetStateAction<ScalarExpression[]>>;
  onRunSParam: (cfg: { fstart: number; fstop: number; points: number; sweep: 'lin' | 'log'; z0: number; p1Node: string; p2Node: string }) => void;
  onRunTempSweep: (cfg: { tmin: number; tmax: number; tstep: number }) => void;
  onRunNonlinearRF: (cfg: { pinStart: number; pinStop: number; points: number; freqHz: number; outNode: string; zLoad: number }) => void;
  onRunOscVCO: (cfg: { vctrlMin: number; vctrlMax: number; points: number; outNode: string }) => void;
  onRecomputeFFT: (vec: string, win: 'hann' | 'hamming' | 'blackman' | 'rect') => void;
}

const TRACE_COLORS = ['#1d4ed8', '#dc2626', '#059669', '#7c3aed', '#d97706', '#0891b2'];

function getAvailableQuantities(results: SimulationResults | null, ds: ResultDatasetKey): string[] {
  if (!results) return [];
  switch (ds) {
    case 'op': {
      if (!results.op) return [];
      return [
        ...Object.keys(results.op.nodeVoltages).map((n) => `v(${n})`),
        ...Object.keys(results.op.branchCurrents).map((b) => `i(${b})`),
      ];
    }
    case 'tran': {
      if (!results.tran) return [];
      return ['time', ...Object.keys(results.tran.vectors)];
    }
    case 'ac': {
      if (!results.ac) return [];
      const keys = Object.keys(results.ac.complexVectors);
      const out = ['freq'];
      for (const k of keys) {
        out.push(`db(${k})`, `mag(${k})`, `phase(${k})`);
      }
      return out;
    }
    case 'sp': {
      if (!results.sp) return [];
      return [
        'freq',
        'db(S_2_1)',
        'db(S_1_1)',
        'db(S_2_2)',
        'db(S_1_2)',
        'phase(S_2_1)',
        'phase(S_1_1)',
        'S_1_1',
        'S_2_2',
        'S_2_1',
        'S_1_2',
        'K_factor',
        'VSWR1',
        'VSWR2',
        'MSG_dB',
        'Zin_Re',
        'Zin_Im',
      ];
    }
    case 'fft':
      return results.fft ? ['freq', 'magDb', 'magDbm', 'phaseDeg'] : [];
    case 'nonlinear':
      return results.nonlinear
        ? ['pinDbm', 'poutDbm', 'gainDb', 'amPmDeg', 'iddMa', 'paePercent', 'h1Dbm', 'h2Dbm', 'h3Dbm', 'h4Dbm', 'h5Dbm']
        : [];
    case 'temp':
      return results.tempSweep ? ['tempC', ...Object.keys(results.tempSweep.vectors)] : [];
    case 'osc':
      return results.oscSweep ? ['vctrl', 'freqHz', 'vpp', 'kvcoHzPerV'] : [];
  }
}

interface ExtractedSeries {
  x: number[];
  y: number[];
  complexY?: { re: number[]; im: number[] };
}

function extractTraceSeries(results: SimulationResults | null, trace: TraceSpec): ExtractedSeries {
  if (!results) return { x: [], y: [] };

  const xScale = UNIT_SCALE_MAP[trace.xUnits] ?? 1;
  const yScale = UNIT_SCALE_MAP[trace.yUnits] ?? 1;

  const getRealArray = (ds: ResultDatasetKey, qty: string): number[] => {
    if (ds === 'tran' && results.tran) {
      if (qty === 'time') return results.tran.time;
      return results.tran.vectors[qty] || [];
    }
    if (ds === 'ac' && results.ac) {
      if (qty === 'freq') return results.ac.freq;
      const mDb = qty.match(/^db\((.+)\)$/i);
      const mMag = qty.match(/^mag\((.+)\)$/i);
      const mPh = qty.match(/^phase\((.+)\)$/i);
      const inner = (mDb?.[1] || mMag?.[1] || mPh?.[1] || qty).toLowerCase();
      const cv = results.ac.complexVectors[inner];
      if (!cv) return [];
      if (mPh) return cv.re.map((r, i) => (Math.atan2(cv.im[i], r) * 180) / Math.PI);
      if (mMag) return cv.re.map((r, i) => Math.hypot(r, cv.im[i]));
      return cv.re.map((r, i) => 20 * Math.log10(Math.max(1e-12, Math.hypot(r, cv.im[i]))));
    }
    if (ds === 'sp' && results.sp) {
      const sp = results.sp;
      if (qty === 'freq') return sp.freq;
      if (qty === 'K_factor') return sp.kFactor;
      if (qty === 'VSWR1') return sp.vswr1;
      if (qty === 'VSWR2') return sp.vswr2;
      if (qty === 'MSG_dB') return sp.msgMagDb;
      if (qty === 'Zin_Re') return sp.zinRe;
      if (qty === 'Zin_Im') return sp.zinIm;

      const pickS = (name: string) => {
        if (name.includes('1_1') || name.includes('11')) return sp.s11;
        if (name.includes('2_1') || name.includes('21')) return sp.s21;
        if (name.includes('1_2') || name.includes('12')) return sp.s12;
        return sp.s22;
      };
      const sMat = pickS(qty);
      if (qty.startsWith('phase')) return sMat.re.map((r, i) => (Math.atan2(sMat.im[i], r) * 180) / Math.PI);
      if (qty.startsWith('mag')) return sMat.re.map((r, i) => Math.hypot(r, sMat.im[i]));
      return sMat.re.map((r, i) => 20 * Math.log10(Math.max(1e-12, Math.hypot(r, sMat.im[i]))));
    }
    if (ds === 'fft' && results.fft) {
      if (qty === 'freq') return results.fft.freq;
      if (qty === 'magDbm') return results.fft.magDbm;
      if (qty === 'phaseDeg') return results.fft.phaseDeg;
      return results.fft.magDb;
    }
    if (ds === 'nonlinear' && results.nonlinear) {
      const nl = results.nonlinear;
      return (nl as unknown as Record<string, number[]>)[qty] || [];
    }
    if (ds === 'temp' && results.tempSweep) {
      if (qty === 'tempC') return results.tempSweep.tempC;
      return results.tempSweep.vectors[qty] || [];
    }
    if (ds === 'osc' && results.oscSweep) {
      return (results.oscSweep as unknown as Record<string, number[]>)[qty] || [];
    }
    if (ds === 'op' && results.op) {
      const vm = qty.match(/^v\((.+)\)$/i);
      if (vm) return [results.op.nodeVoltages[vm[1].toLowerCase()] ?? 0];
      const im = qty.match(/^i\((.+)\)$/i);
      if (im) return [results.op.branchCurrents[im[1].toLowerCase()] ?? 0];
    }
    return [];
  };

  let complexY: { re: number[]; im: number[] } | undefined;
  if (trace.style === 'smith' && trace.yResult === 'sp' && results.sp) {
    const sp = results.sp;
    if (trace.yQuantity.includes('1_1') || trace.yQuantity.includes('11')) complexY = sp.s11;
    else if (trace.yQuantity.includes('2_2') || trace.yQuantity.includes('22')) complexY = sp.s22;
    else if (trace.yQuantity.includes('2_1') || trace.yQuantity.includes('21')) complexY = sp.s21;
    else complexY = sp.s12;
  }

  const rawX = getRealArray(trace.xResult, trace.xQuantity);
  const rawY = getRealArray(trace.yResult, trace.yQuantity);
  const len = Math.min(rawX.length, rawY.length);

  return {
    x: rawX.slice(0, len).map((v) => v * xScale),
    y: rawY.slice(0, len).map((v) => v * yScale),
    complexY,
  };
}

function evaluateScalarExpression(exprStr: string, results: SimulationResults | null): string {
  if (!results) return '—';
  const s = exprStr.trim();
  const rmsRange = s.match(/^rmsrange\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)$/i);
  if (rmsRange && results.tran) {
    const vecName = rmsRange[1].trim().toLowerCase();
    const vec = results.tran.vectors[vecName];
    if (!vec || vec.length === 0) return 'N/A';
    const tMin = parseFloat(rmsRange[2]) * (rmsRange[2].includes('u') ? 1e-6 : rmsRange[2].includes('m') ? 1e-3 : 1);
    const tMax = parseFloat(rmsRange[3]) * (rmsRange[3].includes('u') ? 1e-6 : rmsRange[3].includes('m') ? 1e-3 : 1);
    let sum2 = 0,
      cnt = 0;
    results.tran.time.forEach((t, i) => {
      if (t >= tMin && t <= tMax) {
        sum2 += vec[i] * vec[i];
        cnt++;
      }
    });
    return cnt > 0 ? formatEng(Math.sqrt(sum2 / cnt), 'V') : 'N/A';
  }
  const fnMatch = s.match(/^(max|min|mean|rms|pp|peaktopeak)\s*\(\s*([^)]+)\s*\)$/i);
  if (fnMatch) {
    const fn = fnMatch[1].toLowerCase();
    const target = fnMatch[2].trim().toLowerCase();
    let arr: number[] = [];
    if (results.tran?.vectors[target]) arr = results.tran.vectors[target];
    else if (target === 'db(s_2_1)' && results.sp)
      arr = results.sp.s21.re.map((r, i) => 20 * Math.log10(Math.max(1e-12, Math.hypot(r, results.sp!.s21.im[i]))));
    if (arr.length === 0) return 'N/A';
    if (fn === 'max') return Math.max(...arr).toPrecision(5);
    if (fn === 'min') return Math.min(...arr).toPrecision(5);
    if (fn === 'pp' || fn === 'peaktopeak') return (Math.max(...arr) - Math.min(...arr)).toPrecision(5);
    if (fn === 'mean') return (arr.reduce((a, b) => a + b, 0) / arr.length).toPrecision(5);
    if (fn === 'rms') return Math.sqrt(arr.reduce((a, b) => a + b * b, 0) / arr.length).toPrecision(5);
  }
  if (s.toLowerCase().startsWith('thd') && results.fft) {
    return `${results.fft.thdPercent.toFixed(3)} %`;
  }
  return '—';
}

export const PlotsWorkspace: React.FC<PlotsWorkspaceProps> = ({
  results,
  displays,
  onUpdateDisplays,
  expressions,
  onUpdateExpressions,
  onRunSParam,
  onRunTempSweep,
  onRunNonlinearRF,
  onRunOscVCO,
  onRecomputeFFT,
}) => {
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [layoutMode, setLayoutMode] = useState<PlotLayoutMode>('2x2');
  const [selectedCell, setSelectedCell] = useState<PlotCellId>('R1,C1');
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);

  // Plot Interaction Tools
  const [activeTool, setActiveTool] = useState<'none' | 'cursors' | 'marker'>('none');
  const [cursors, setCursors] = useState<{ c1Frac: number; c2Frac: number }>({ c1Frac: 0.25, c2Frac: 0.75 });
  const [markers, setMarkers] = useState<PlotMarker[]>([]);
  const [statsScope, setStatsScope] = useState<'whole' | 'cursors'>('whole');
  const [dragSourceCell, setDragSourceCell] = useState<PlotCellId | null>(null);

  // Left Accordion State (exact match to Screenshot 1)
  const [accordions, setAccordions] = useState<Record<string, boolean>>({
    builder: true,
    displays: true,
    dataBrowser: false,
    expressions: false,
    fft: false,
    sparam: false,
    temp: false,
    osc: false,
    nonlinear: false,
  });
  const toggleAcc = (k: string) => setAccordions((p) => ({ ...p, [k]: !p[k] }));

  // XY Plot Builder Form State
  const [xRes, setXRes] = useState<ResultDatasetKey>('tran');
  const [xQty, setXQty] = useState('time');
  const [xUnits, setXUnits] = useState('s');
  const [targetCell, setTargetCell] = useState<PlotCellId>('R1,C1');
  const [yRes, setYRes] = useState<ResultDatasetKey>('tran');
  const [yQty, setYQty] = useState('v(out)');
  const [yUnits, setYUnits] = useState('V');
  const [yAxis, setYAxis] = useState<'left' | 'right'>('left');
  const [traceStyle, setTraceStyle] = useState<PlotStyle>('line');

  // Setup Panel Forms
  const [spCfg, setSpCfg] = useState({ fstart: '1Meg', fstop: '100Meg', points: 101, sweep: 'log' as 'lin' | 'log', z0: 50, p1Node: 'in', p2Node: 'out' });
  const [tempCfg, setTempCfg] = useState({ tmin: -40, tmax: 125, tstep: 15 });
  const [nlCfg, setNlCfg] = useState({ pinStart: -10, pinStop: 30, points: 12, freqHz: '14.1Meg', outNode: 'out', zLoad: 50 });
  const [oscCfg, setOscCfg] = useState({ vctrlMin: 0.5, vctrlMax: 9, points: 7, outNode: 'out' });
  const [fftWin, setFftWin] = useState<'hann' | 'hamming' | 'blackman' | 'rect'>('hann');
  const [fftVec, setFftVec] = useState('v(out)');
  const [exprName, setExprName] = useState('VOUT_RMS');
  const [exprFormula, setExprFormula] = useState('rmsrange(v(out),10u,50u)');

  const activeCells: PlotCellId[] =
    layoutMode === '1x1'
      ? ['R1,C1']
      : layoutMode === '2x1'
      ? ['R1,C1', 'R2,C1']
      : layoutMode === '1x2'
      ? ['R1,C1', 'R1,C2']
      : ['R1,C1', 'R1,C2', 'R2,C1', 'R2,C2'];

  const getDisplayForCell = (cell: PlotCellId) => displays.find((d) => d.cell === cell) || null;
  const selectedDisplay = getDisplayForCell(selectedCell);

  const selectedTrace = useMemo(() => {
    if (!selectedDisplay || selectedDisplay.traces.length === 0) return null;
    return selectedDisplay.traces.find((t) => t.id === selectedTraceId) || selectedDisplay.traces[0];
  }, [selectedDisplay, selectedTraceId]);

  const xQuantities = useMemo(() => getAvailableQuantities(results, xRes), [results, xRes]);
  const yQuantities = useMemo(() => getAvailableQuantities(results, yRes), [results, yRes]);

  const handleAddOrUpdateTrace = () => {
    const cellToUse = targetCell;
    const isSmith = traceStyle === 'smith';
    const newTrace: TraceSpec = {
      id: `tr_${Date.now()}`,
      xResult: xRes,
      xQuantity: xQty || xQuantities[0] || 'time',
      xUnits,
      yResult: yRes,
      yQuantity: yQty || yQuantities[1] || 'v(out)',
      yUnits,
      yAxis,
      pane: 1,
      style: traceStyle,
      color: TRACE_COLORS[(selectedDisplay?.traces.length ?? 0) % TRACE_COLORS.length],
      visible: true,
    };

    onUpdateDisplays((prev) => {
      const existing = prev.find((d) => d.cell === cellToUse);
      if (existing) {
        return prev.map((d) =>
          d.cell === cellToUse
            ? {
                ...d,
                kind: isSmith ? 'smith' : 'xy',
                traces: [...d.traces, newTrace],
              }
            : d
        );
      }
      const newDisp: PlotDisplay = {
        id: `disp_${Date.now()}`,
        title: isSmith ? 'Smith Chart' : `${yRes.toUpperCase()} Plot`,
        kind: isSmith ? 'smith' : 'xy',
        cell: cellToUse,
        panes: 1,
        traces: [newTrace],
      };
      return [...prev, newDisp];
    });
    setSelectedCell(cellToUse);
  };

  const handleClearPlot = (cell: PlotCellId) => {
    onUpdateDisplays((prev) => prev.map((d) => (d.cell === cell ? { ...d, cell: null } : d)));
  };

  const handleAssignDisplayToSelectedCell = (displayId: string) => {
    onUpdateDisplays((prev) =>
      prev.map((d) => {
        if (d.id === displayId) return { ...d, cell: selectedCell };
        if (d.cell === selectedCell) return { ...d, cell: null };
        return d;
      })
    );
  };

  const handleSwapCells = (c1: PlotCellId, c2: PlotCellId) => {
    if (c1 === c2) return;
    onUpdateDisplays((prev) =>
      prev.map((d) => {
        if (d.cell === c1) return { ...d, cell: c2 };
        if (d.cell === c2) return { ...d, cell: c1 };
        return d;
      })
    );
  };

  const handleDropPeakOrMin = (mode: 'peak' | 'min') => {
    if (!selectedDisplay || !selectedTrace) return;
    const series = extractTraceSeries(results, selectedTrace);
    if (series.x.length === 0) return;
    let bestIdx = 0;
    for (let i = 1; i < series.y.length; i++) {
      if (mode === 'peak' ? series.y[i] > series.y[bestIdx] : series.y[i] < series.y[bestIdx]) bestIdx = i;
    }
    setMarkers((prev) => [
      ...prev,
      {
        id: `mk_${Date.now()}`,
        plotId: selectedDisplay.id,
        traceId: selectedTrace.id,
        label: mode === 'peak' ? 'Peak' : 'Min',
        x: series.x[bestIdx],
        y: series.y[bestIdx],
      },
    ]);
  };

  // Export CSV of selected plot
  const handleExportCSV = () => {
    if (!selectedDisplay || selectedDisplay.traces.length === 0) return;
    const first = extractTraceSeries(results, selectedDisplay.traces[0]);
    const allSeries = selectedDisplay.traces.map((tr) => ({ tr, data: extractTraceSeries(results, tr) }));
    const headers = [`${selectedDisplay.traces[0].xQuantity}(${selectedDisplay.traces[0].xUnits})`, ...allSeries.map((s) => `${s.tr.yQuantity}(${s.tr.yUnits})`)];
    const rows = [headers.join(',')];
    for (let i = 0; i < first.x.length; i++) {
      const vals = [first.x[i], ...allSeries.map((s) => s.data.y[i] ?? '')];
      rows.push(vals.join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedDisplay.title.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export PNG of selected plot SVG
  const plotSvgRefs = useRef<Record<string, SVGSVGElement | null>>({});
  const handleExportPNG = () => {
    const svg = plotSvgRefs.current[selectedCell];
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = svg.clientWidth * 2 || 1200;
      canvas.height = svg.clientHeight * 2 || 800;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${(selectedDisplay?.title || 'plot').replace(/\s+/g, '_')}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  // Trace Statistics computation (whole trace or between cursors)
  const traceStats = useMemo(() => {
    if (!selectedTrace) return null;
    const ser = extractTraceSeries(results, selectedTrace);
    if (ser.x.length === 0) return null;

    let xArr = ser.x;
    let yArr = ser.y;
    if (statsScope === 'cursors' && activeTool === 'cursors') {
      const minX = Math.min(...ser.x);
      const maxX = Math.max(...ser.x);
      const cA = minX + Math.min(cursors.c1Frac, cursors.c2Frac) * (maxX - minX);
      const cB = minX + Math.max(cursors.c1Frac, cursors.c2Frac) * (maxX - minX);
      const filtered = ser.x
        .map((xv, i) => ({ x: xv, y: ser.y[i] }))
        .filter((pt) => pt.x >= cA && pt.x <= cB);
      if (filtered.length > 0) {
        xArr = filtered.map((p) => p.x);
        yArr = filtered.map((p) => p.y);
      }
    }

    let maxV = -Infinity,
      maxX = xArr[0],
      minV = Infinity,
      minX = xArr[0],
      sum = 0,
      sum2 = 0;
    for (let i = 0; i < yArr.length; i++) {
      const y = yArr[i];
      if (y > maxV) {
        maxV = y;
        maxX = xArr[i];
      }
      if (y < minV) {
        minV = y;
        minX = xArr[i];
      }
      sum += y;
      sum2 += y * y;
    }
    const mean = sum / yArr.length;
    const rms = Math.sqrt(sum2 / yArr.length);
    const acRms = Math.sqrt(Math.max(0, rms * rms - mean * mean));

    return {
      points: yArr.length,
      xStart: xArr[0],
      xEnd: xArr[xArr.length - 1],
      maxV,
      maxX,
      minV,
      minX,
      pp: maxV - minV,
      mean,
      rms,
      acRms,
    };
  }, [selectedTrace, results, statsScope, activeTool, cursors]);

  const parseFreqInput = (str: string): number => {
    const s = str.trim().toLowerCase();
    const m = s.match(/^([\d.]+)\s*(ghz|meg|mhz|khz|hz|g|m|k)?$/);
    if (!m) return 1e6;
    const v = parseFloat(m[1]);
    const u = m[2] || '';
    if (u === 'ghz' || u === 'g') return v * 1e9;
    if (u === 'meg' || u === 'mhz' || u === 'm') return v * 1e6;
    if (u === 'khz' || u === 'k') return v * 1e3;
    return v;
  };

  const leftPanelContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 overflow-y-auto text-xs select-none">
      {/* XY PLOT BUILDER */}
      <div className="border-b border-slate-200">
        <button
          onClick={() => toggleAcc('builder')}
          className="w-full flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold tracking-wide text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {accordions.builder ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          XY PLOT BUILDER
        </button>
        {accordions.builder && (
          <div className="px-3 pb-3 space-y-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">X results</label>
              <select
                value={xRes}
                onChange={(e) => {
                  const ds = e.target.value as ResultDatasetKey;
                  setXRes(ds);
                  const qs = getAvailableQuantities(results, ds);
                  if (qs[0]) setXQty(qs[0]);
                }}
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              >
                <option value="op">Operating Point</option>
                <option value="tran">Transient Analysis</option>
                <option value="ac">AC Small-Signal</option>
                <option value="sp">S-Parameter (RF)</option>
                <option value="fft">FFT Spectrum</option>
                <option value="nonlinear">Nonlinear RF Sweep</option>
                <option value="temp">Temperature Sweep</option>
                <option value="osc">Oscillator / VCO Sweep</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">X quantity / expression</label>
              <select
                value={xQty}
                onChange={(e) => setXQty(e.target.value)}
                className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
              >
                {xQuantities.length === 0 ? (
                  <option value={xQty}>{xQty}</option>
                ) : (
                  xQuantities.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">X units</label>
                <select value={xUnits} onChange={(e) => setXUnits(e.target.value)} className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white">
                  {['s', 'ms', 'µs', 'ns', 'Hz', 'kHz', 'MHz', 'GHz', 'V', 'dBm', '°C'].map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Into plot</label>
                <select
                  value={targetCell}
                  onChange={(e) => setTargetCell(e.target.value as PlotCellId)}
                  className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                >
                  <option value="R1,C1">R1,C1 · Plot 1</option>
                  <option value="R1,C2">R1,C2 · Plot 2</option>
                  <option value="R2,C1">R2,C1 · Plot 3</option>
                  <option value="R2,C2">R2,C2 · Plot 4</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Y results</label>
              <select
                value={yRes}
                onChange={(e) => {
                  const ds = e.target.value as ResultDatasetKey;
                  setYRes(ds);
                  const qs = getAvailableQuantities(results, ds);
                  if (qs[1]) setYQty(qs[1]);
                  else if (qs[0]) setYQty(qs[0]);
                }}
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              >
                <option value="op">Operating Point</option>
                <option value="tran">Transient Analysis</option>
                <option value="ac">AC Small-Signal</option>
                <option value="sp">S-Parameter (RF)</option>
                <option value="fft">FFT Spectrum</option>
                <option value="nonlinear">Nonlinear RF Sweep</option>
                <option value="temp">Temperature Sweep</option>
                <option value="osc">Oscillator / VCO Sweep</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Y quantity / expression</label>
              <select
                value={yQty}
                onChange={(e) => setYQty(e.target.value)}
                className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
              >
                {yQuantities.length === 0 ? (
                  <option value={yQty}>{yQty}</option>
                ) : (
                  yQuantities.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Y units</label>
                <select value={yUnits} onChange={(e) => setYUnits(e.target.value)} className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white">
                  {['V', 'mV', 'A', 'mA', 'µA', 'dB', 'dBm', 'deg', 'Ω', '%', 'Hz', 'MHz'].map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Y axis</label>
                <select
                  value={yAxis}
                  onChange={(e) => setYAxis(e.target.value as 'left' | 'right')}
                  className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                >
                  <option value="left">Left (Y1)</option>
                  <option value="right">Right (Y2)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Style</label>
              <select
                value={traceStyle}
                onChange={(e) => setTraceStyle(e.target.value as PlotStyle)}
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              >
                <option value="line">Line</option>
                <option value="markers">Markers</option>
                <option value="line_markers">Line + Markers</option>
                <option value="stem">Stem</option>
                <option value="smith">Smith Chart</option>
              </select>
            </div>

            <button
              onClick={handleAddOrUpdateTrace}
              className="w-full py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded cursor-pointer"
            >
              + Add / update Y trace
            </button>

            {/* Active Traces in targeted plot */}
            {(getDisplayForCell(targetCell)?.traces || []).map((tr) => (
              <div
                key={tr.id}
                className="flex items-center justify-between px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px] font-mono text-slate-700"
              >
                <span className="truncate">
                  {tr.yQuantity} · {tr.yUnits || 'raw'} · {tr.yAxis === 'left' ? 'Left' : 'Right'} · {tr.style}
                </span>
                <button
                  onClick={() =>
                    onUpdateDisplays((prev) =>
                      prev.map((d) =>
                        d.cell === targetCell ? { ...d, traces: d.traces.filter((t) => t.id !== tr.id) } : d
                      )
                    )
                  }
                  className="text-slate-400 hover:text-rose-600 ml-1 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}

            <button
              onClick={() => handleClearPlot(targetCell)}
              className="w-full py-1.5 px-3 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium border border-slate-300 rounded cursor-pointer"
            >
              Clear this plot
            </button>

            <p className="text-[10.5px] leading-relaxed text-slate-500">
              Choose any result for X, then any compatible result for Y. Quantity names are unitless; choose display units separately. Smith uses the raw complex Y quantity (normally S11/S22) and ignores the Y-units/axis controls. Destinations are explicit Rn,Cm cells. In multi-plot layouts, drag a plot by its small Rn,Cm handle to swap/rearrange displays.
            </p>
          </div>
        )}
      </div>

      {/* DISPLAYS */}
      <div className="border-b border-slate-200">
        <button
          onClick={() => toggleAcc('displays')}
          className="w-full flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold tracking-wide text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {accordions.displays ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          DISPLAYS
        </button>
        {accordions.displays && (
          <div className="px-2 pb-2 space-y-1">
            {displays.map((d) => {
              const isAssigned = d.cell === selectedCell;
              return (
                <button
                  key={d.id}
                  onClick={() => handleAssignDisplayToSelectedCell(d.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs text-left cursor-pointer ${
                    isAssigned
                      ? 'bg-blue-50 text-blue-800 border border-blue-200 font-medium'
                      : 'text-slate-700 hover:bg-slate-100 border border-transparent'
                  }`}
                >
                  <span className="truncate">{d.title}</span>
                  {d.cell && <span className="text-[10px] font-mono text-slate-400">{d.cell}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* DATA BROWSER */}
      <div className="border-b border-slate-200">
        <button
          onClick={() => toggleAcc('dataBrowser')}
          className="w-full flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold tracking-wide text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {accordions.dataBrowser ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          DATA BROWSER
        </button>
        {accordions.dataBrowser && (
          <div className="px-3 pb-2.5 space-y-1 max-h-48 overflow-y-auto font-mono text-[11px]">
            {results?.tran &&
              Object.keys(results.tran.vectors).map((vName) => (
                <button
                  key={vName}
                  onClick={() => {
                    setXRes('tran');
                    setXQty('time');
                    setYRes('tran');
                    setYQty(vName);
                    setYUnits(vName.startsWith('i(') ? 'mA' : 'V');
                  }}
                  className="w-full text-left px-1.5 py-0.5 rounded hover:bg-blue-50 text-slate-700 truncate cursor-pointer"
                >
                  tran.{vName}
                </button>
              ))}
            {results?.sp &&
              ['db(S_2_1)', 'db(S_1_1)', 'db(S_2_2)', 'S_1_1', 'S_2_2', 'K_factor', 'VSWR1'].map((q) => (
                <button
                  key={q}
                  onClick={() => {
                    setXRes('sp');
                    setXQty('freq');
                    setXUnits('MHz');
                    setYRes('sp');
                    setYQty(q);
                    setTraceStyle(q === 'S_1_1' || q === 'S_2_2' ? 'smith' : 'line');
                  }}
                  className="w-full text-left px-1.5 py-0.5 rounded hover:bg-blue-50 text-slate-700 truncate cursor-pointer"
                >
                  sp.{q}
                </button>
              ))}
          </div>
        )}
      </div>

      {/* EXPRESSIONS & TEMPLATES */}
      <div className="border-b border-slate-200">
        <button
          onClick={() => toggleAcc('expressions')}
          className="w-full flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold tracking-wide text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {accordions.expressions ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          EXPRESSIONS &amp; TEMPLATES
        </button>
        {accordions.expressions && (
          <div className="px-3 pb-3 space-y-2">
            <div className="grid grid-cols-3 gap-1">
              <input
                value={exprName}
                onChange={(e) => setExprName(e.target.value)}
                placeholder="Name"
                className="col-span-1 px-1.5 py-1 text-[11px] font-mono border border-slate-300 rounded"
              />
              <input
                value={exprFormula}
                onChange={(e) => setExprFormula(e.target.value)}
                placeholder="rmsrange(v(out),10u,50u)"
                className="col-span-2 px-1.5 py-1 text-[11px] font-mono border border-slate-300 rounded"
              />
            </div>
            <button
              onClick={() => {
                if (!exprName.trim() || !exprFormula.trim()) return;
                onUpdateExpressions((prev) => [...prev, { id: `ex_${Date.now()}`, name: exprName.trim(), expr: exprFormula.trim() }]);
              }}
              className="w-full py-1 px-2 text-[11px] font-medium bg-slate-800 text-white rounded hover:bg-slate-900 cursor-pointer"
            >
              + Add Scalar Expression
            </button>
          </div>
        )}
      </div>

      {/* FFT DATASET */}
      <div className="border-b border-slate-200">
        <button
          onClick={() => toggleAcc('fft')}
          className="w-full flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold tracking-wide text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {accordions.fft ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          FFT DATASET
        </button>
        {accordions.fft && (
          <div className="px-3 pb-3 space-y-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Signal vector</label>
              <select value={fftVec} onChange={(e) => setFftVec(e.target.value)} className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white">
                {results?.tran ? (
                  Object.keys(results.tran.vectors).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))
                ) : (
                  <option value="v(out)">v(out)</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Window</label>
              <select
                value={fftWin}
                onChange={(e) => setFftWin(e.target.value as 'hann' | 'hamming' | 'blackman' | 'rect')}
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              >
                <option value="hann">Hann</option>
                <option value="hamming">Hamming</option>
                <option value="blackman">Blackman</option>
                <option value="rect">Rectangular</option>
              </select>
            </div>
            <button
              onClick={() => onRecomputeFFT(fftVec, fftWin)}
              className="w-full py-1.5 px-2 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
            >
              Compute &amp; Plot FFT
            </button>
            {results?.fft && (
              <div className="text-[11px] font-mono text-slate-600 space-y-0.5 pt-1">
                <div>f0: {formatEng(results.fft.fundamentalFreq, 'Hz')}</div>
                <div>THD: {results.fft.thdPercent.toFixed(3)} %</div>
                <div>SFDR: {results.fft.sfdrDbc.toFixed(2)} dBc</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* S-PARAMETER SETUP */}
      <div className="border-b border-slate-200">
        <button
          onClick={() => toggleAcc('sparam')}
          className="w-full flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold tracking-wide text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {accordions.sparam ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          S-PARAMETER SETUP
        </button>
        {accordions.sparam && (
          <div className="px-3 pb-3 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[10.5px] text-slate-500">Start</label>
                <input
                  value={spCfg.fstart}
                  onChange={(e) => setSpCfg((s) => ({ ...s, fstart: e.target.value }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Stop</label>
                <input
                  value={spCfg.fstop}
                  onChange={(e) => setSpCfg((s) => ({ ...s, fstop: e.target.value }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Points</label>
                <input
                  type="number"
                  value={spCfg.points}
                  onChange={(e) => setSpCfg((s) => ({ ...s, points: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Z0 (Ω)</label>
                <input
                  type="number"
                  value={spCfg.z0}
                  onChange={(e) => setSpCfg((s) => ({ ...s, z0: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Port 1 node</label>
                <input
                  value={spCfg.p1Node}
                  onChange={(e) => setSpCfg((s) => ({ ...s, p1Node: e.target.value }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Port 2 node</label>
                <input
                  value={spCfg.p2Node}
                  onChange={(e) => setSpCfg((s) => ({ ...s, p2Node: e.target.value }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>
            <button
              onClick={() =>
                onRunSParam({
                  fstart: parseFreqInput(spCfg.fstart),
                  fstop: parseFreqInput(spCfg.fstop),
                  points: spCfg.points,
                  sweep: spCfg.sweep,
                  z0: spCfg.z0,
                  p1Node: spCfg.p1Node,
                  p2Node: spCfg.p2Node,
                })
              }
              className="w-full py-1.5 px-2 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
            >
              Run S-Parameter Sweep
            </button>
          </div>
        )}
      </div>

      {/* TEMPERATURE SWEEP SETUP */}
      <div className="border-b border-slate-200">
        <button
          onClick={() => toggleAcc('temp')}
          className="w-full flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold tracking-wide text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {accordions.temp ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          TEMPERATURE SWEEP SETUP
        </button>
        {accordions.temp && (
          <div className="px-3 pb-3 space-y-2">
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-[10.5px] text-slate-500">Tmin (°C)</label>
                <input
                  type="number"
                  value={tempCfg.tmin}
                  onChange={(e) => setTempCfg((s) => ({ ...s, tmin: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Tmax (°C)</label>
                <input
                  type="number"
                  value={tempCfg.tmax}
                  onChange={(e) => setTempCfg((s) => ({ ...s, tmax: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Step</label>
                <input
                  type="number"
                  value={tempCfg.tstep}
                  onChange={(e) => setTempCfg((s) => ({ ...s, tstep: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>
            <button
              onClick={() => onRunTempSweep(tempCfg)}
              className="w-full py-1.5 px-2 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
            >
              Run Temperature Sweep
            </button>
          </div>
        )}
      </div>

      {/* OSCILLATOR / VCO SETUP */}
      <div className="border-b border-slate-200">
        <button
          onClick={() => toggleAcc('osc')}
          className="w-full flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold tracking-wide text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {accordions.osc ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          OSCILLATOR / VCO SETUP
        </button>
        {accordions.osc && (
          <div className="px-3 pb-3 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[10.5px] text-slate-500">Vctrl Min (V)</label>
                <input
                  type="number"
                  value={oscCfg.vctrlMin}
                  onChange={(e) => setOscCfg((s) => ({ ...s, vctrlMin: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Vctrl Max (V)</label>
                <input
                  type="number"
                  value={oscCfg.vctrlMax}
                  onChange={(e) => setOscCfg((s) => ({ ...s, vctrlMax: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Points</label>
                <input
                  type="number"
                  value={oscCfg.points}
                  onChange={(e) => setOscCfg((s) => ({ ...s, points: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Output Node</label>
                <input
                  value={oscCfg.outNode}
                  onChange={(e) => setOscCfg((s) => ({ ...s, outNode: e.target.value }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>
            <button
              onClick={() => onRunOscVCO(oscCfg)}
              className="w-full py-1.5 px-2 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
            >
              Run VCO Sweep
            </button>
          </div>
        )}
      </div>

      {/* NONLINEAR SWEEP SETUP */}
      <div className="border-b border-slate-200">
        <button
          onClick={() => toggleAcc('nonlinear')}
          className="w-full flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold tracking-wide text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          {accordions.nonlinear ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          NONLINEAR SWEEP SETUP
        </button>
        {accordions.nonlinear && (
          <div className="px-3 pb-3 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[10.5px] text-slate-500">Pin Start (dBm)</label>
                <input
                  type="number"
                  value={nlCfg.pinStart}
                  onChange={(e) => setNlCfg((s) => ({ ...s, pinStart: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Pin Stop (dBm)</label>
                <input
                  type="number"
                  value={nlCfg.pinStop}
                  onChange={(e) => setNlCfg((s) => ({ ...s, pinStop: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Tone Freq</label>
                <input
                  value={nlCfg.freqHz}
                  onChange={(e) => setNlCfg((s) => ({ ...s, freqHz: e.target.value }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-500">Load Z (Ω)</label>
                <input
                  type="number"
                  value={nlCfg.zLoad}
                  onChange={(e) => setNlCfg((s) => ({ ...s, zLoad: Number(e.target.value) }))}
                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>
            <button
              onClick={() =>
                onRunNonlinearRF({
                  pinStart: nlCfg.pinStart,
                  pinStop: nlCfg.pinStop,
                  points: nlCfg.points,
                  freqHz: parseFreqInput(nlCfg.freqHz),
                  outNode: nlCfg.outNode,
                  zLoad: nlCfg.zLoad,
                })
              }
              className="w-full py-1.5 px-2 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
            >
              Run RF 1-Tone Sweep
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-50 relative">
      {/* Desktop Left Builder Sidebar */}
      <aside className="hidden lg:block w-[270px] shrink-0 h-full">{leftPanelContent}</aside>

      {/* Mobile/Tablet Slide-Over Plot Builder Drawer */}
      {sidebarMobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full bg-white shadow-xl">{leftPanelContent}</div>
          <div className="flex-1 bg-slate-900/30" onClick={() => setSidebarMobileOpen(false)} />
        </div>
      )}

      {/* Main Plot Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto">
        {/* Top Plot Toolbar (matching Screenshot 1) */}
        <div className="bg-white border-b border-slate-200 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <button
            onClick={() => setSidebarMobileOpen(true)}
            className="lg:hidden inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-slate-100 border border-slate-300 rounded text-slate-700 shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Builder
          </button>

          <button
            onClick={() => setCursors({ c1Frac: 0.25, c2Frac: 0.75 })}
            className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            Autoscale
          </button>
          <button
            onClick={() =>
              selectedDisplay &&
              onUpdateDisplays((p) => p.map((d) => (d.id === selectedDisplay.id ? { ...d, logX: !d.logX } : d)))
            }
            className={`px-2 py-1 text-[11px] font-medium border rounded shrink-0 cursor-pointer ${
              selectedDisplay?.logX ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Log X
          </button>
          <button
            onClick={() =>
              selectedDisplay &&
              onUpdateDisplays((p) => p.map((d) => (d.id === selectedDisplay.id ? { ...d, logY: !d.logY } : d)))
            }
            className={`px-2 py-1 text-[11px] font-medium border rounded shrink-0 cursor-pointer ${
              selectedDisplay?.logY ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Log Y
          </button>
          <button
            onClick={() =>
              selectedDisplay &&
              onUpdateDisplays((p) =>
                p.map((d) => (d.id === selectedDisplay.id ? { ...d, panes: Math.min(4, (d.panes || 1) + 1) } : d))
              )
            }
            className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            + Pane
          </button>

          <span className="h-4 w-px bg-slate-200 mx-0.5 shrink-0" />

          <button
            onClick={() => setActiveTool((t) => (t === 'cursors' ? 'none' : 'cursors'))}
            className={`px-2 py-1 text-[11px] font-medium border rounded shrink-0 cursor-pointer ${
              activeTool === 'cursors' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Cursors
          </button>
          <button
            onClick={() => setActiveTool((t) => (t === 'marker' ? 'none' : 'marker'))}
            className={`px-2 py-1 text-[11px] font-medium border rounded shrink-0 cursor-pointer ${
              activeTool === 'marker' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Marker
          </button>
          <button
            onClick={() => handleDropPeakOrMin('peak')}
            className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            Peak
          </button>
          <button
            onClick={() => handleDropPeakOrMin('min')}
            className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            Min
          </button>
          <button
            onClick={() => setMarkers([])}
            className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            Clear markers
          </button>

          <span className="h-4 w-px bg-slate-200 mx-0.5 shrink-0" />

          <div className="flex items-center gap-1 shrink-0 text-[11px] text-slate-600">
            <span>Layout</span>
            <select
              value={layoutMode}
              onChange={(e) => setLayoutMode(e.target.value as PlotLayoutMode)}
              className="px-1.5 py-0.5 text-[11px] border border-slate-300 rounded bg-white"
            >
              <option value="2x2">2x2</option>
              <option value="1x2">1x2</option>
              <option value="2x1">2x1</option>
              <option value="1x1">1x1</option>
            </select>
          </div>

          <div className="flex items-center gap-1 shrink-0 text-[11px] text-slate-600">
            <span>Style</span>
            <select
              value={selectedTrace?.style || traceStyle}
              onChange={(e) => {
                const nextStyle = e.target.value as PlotStyle;
                setTraceStyle(nextStyle);
                if (selectedDisplay && selectedTrace) {
                  onUpdateDisplays((prev) =>
                    prev.map((d) =>
                      d.id === selectedDisplay.id
                        ? {
                            ...d,
                            kind: nextStyle === 'smith' ? 'smith' : d.kind === 'op_table' ? 'op_table' : 'xy',
                            traces: d.traces.map((t) => (t.id === selectedTrace.id ? { ...t, style: nextStyle } : t)),
                          }
                        : d
                    )
                  );
                }
              }}
              className="px-1.5 py-0.5 text-[11px] border border-slate-300 rounded bg-white"
              aria-label="Plot trace style"
            >
              <option value="line">Line</option>
              <option value="markers">Markers</option>
              <option value="line_markers">Line + Markers</option>
              <option value="stem">Stem</option>
              <option value="smith">Smith</option>
            </select>
          </div>

          <div className="flex items-center gap-1 shrink-0 text-[11px] text-slate-600">
            <span>Stats over</span>
            <select
              value={statsScope}
              onChange={(e) => setStatsScope(e.target.value as 'whole' | 'cursors')}
              className="px-1.5 py-0.5 text-[11px] border border-slate-300 rounded bg-white"
            >
              <option value="whole">whole trace</option>
              <option value="cursors">between cursors</option>
            </select>
          </div>

          <div className="flex-1" />

          <button
            onClick={handleExportPNG}
            className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            PNG
          </button>
          <button
            onClick={handleExportCSV}
            className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
          >
            CSV
          </button>
          <button
            onClick={() => handleClearPlot(selectedCell)}
            className="px-2 py-1 text-[11px] font-medium bg-white border border-rose-200 rounded text-rose-700 hover:bg-rose-50 shrink-0 cursor-pointer"
          >
            Clear graph
          </button>
        </div>

        {/* Multi-Plot Grid */}
        <div
          className={`p-2 gap-2 grid flex-1 min-h-[420px] ${
            layoutMode === '1x1'
              ? 'grid-cols-1 grid-rows-1'
              : layoutMode === '2x1'
              ? 'grid-cols-1 grid-rows-2'
              : layoutMode === '1x2'
              ? 'grid-cols-1 md:grid-cols-2 grid-rows-1'
              : 'grid-cols-1 md:grid-cols-2 md:grid-rows-2'
          }`}
        >
          {activeCells.map((cellId) => {
            const disp = getDisplayForCell(cellId);
            const isSelected = selectedCell === cellId;
            return (
              <div
                key={cellId}
                onClick={() => setSelectedCell(cellId)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragSourceCell) handleSwapCells(dragSourceCell, cellId);
                  setDragSourceCell(null);
                }}
                className={`bg-white rounded flex flex-col min-h-[260px] overflow-hidden transition-colors ${
                  isSelected ? 'border-2 border-blue-600' : 'border border-slate-200'
                }`}
              >
                {/* Cell Header */}
                <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-100 shrink-0">
                  <span className="text-xs font-semibold text-slate-800 truncate">
                    {disp ? disp.title : ''}
                  </span>
                  <span
                    draggable
                    onDragStart={() => setDragSourceCell(cellId)}
                    title="Drag to swap plot display"
                    className="px-1.5 py-0.5 text-[10px] font-mono text-slate-500 border border-slate-200 rounded bg-slate-50 cursor-grab active:cursor-grabbing"
                  >
                    {cellId}
                  </span>
                </div>

                {/* Cell Body */}
                <div className="flex-1 min-h-0 relative overflow-hidden">
                  {!disp ? (
                    <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 px-4 text-center">
                      Select this cell, then click a graph on the left
                    </div>
                  ) : disp.kind === 'op_table' ? (
                    <OperatingPointTable op={results?.op || null} />
                  ) : disp.kind === 'smith' ? (
                    <SmithChartSvg
                      refEl={(el) => (plotSvgRefs.current[cellId] = el)}
                      display={disp}
                      results={results}
                    />
                  ) : (
                    <XYPlotSvg
                      refEl={(el) => (plotSvgRefs.current[cellId] = el)}
                      display={disp}
                      results={results}
                      activeTool={isSelected ? activeTool : 'none'}
                      cursors={cursors}
                      onChangeCursors={setCursors}
                      markers={markers.filter((m) => m.plotId === disp.id)}
                      onDropMarker={(m) => setMarkers((prev) => [...prev, m])}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom 2x2 Inspector Panels (Traces, Measurements, Statistics, Markers) matching Screenshot 1 */}
        <div className="px-2 pb-2 grid grid-cols-1 md:grid-cols-2 gap-2 shrink-0">
          {/* Traces */}
          <div className="bg-white border border-slate-200 rounded p-2.5 min-h-[110px]">
            <div className="text-xs font-semibold text-slate-800 mb-2">Traces</div>
            {!selectedDisplay || selectedDisplay.traces.length === 0 ? (
              <div className="text-[11px] text-slate-400">No traces in selected plot.</div>
            ) : (
              <div className="space-y-1.5">
                {selectedDisplay.traces.map((tr) => (
                  <div
                    key={tr.id}
                    onClick={() => setSelectedTraceId(tr.id)}
                    className={`flex items-center gap-2 px-2 py-1 rounded border text-xs cursor-pointer ${
                      selectedTrace?.id === tr.id ? 'border-blue-300 bg-blue-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={tr.visible}
                      onChange={(e) => {
                        e.stopPropagation();
                        onUpdateDisplays((prev) =>
                          prev.map((d) =>
                            d.id === selectedDisplay.id
                              ? { ...d, traces: d.traces.map((t) => (t.id === tr.id ? { ...t, visible: !t.visible } : t)) }
                              : d
                          )
                        );
                      }}
                    />
                    <span className="w-3 h-3 rounded-xs shrink-0" style={{ backgroundColor: tr.color }} />
                    <span className="flex-1 font-mono text-[11px] truncate text-slate-800">{tr.yQuantity}</span>
                    <select
                      value={tr.yAxis}
                      onChange={(e) =>
                        onUpdateDisplays((prev) =>
                          prev.map((d) =>
                            d.id === selectedDisplay.id
                              ? {
                                  ...d,
                                  traces: d.traces.map((t) =>
                                    t.id === tr.id ? { ...t, yAxis: e.target.value as 'left' | 'right' } : t
                                  ),
                                }
                              : d
                          )
                        )
                      }
                      className="px-1.5 py-0.5 text-[11px] border border-slate-300 rounded bg-white"
                    >
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                    </select>
                    <select
                      value={tr.pane}
                      onChange={(e) =>
                        onUpdateDisplays((prev) =>
                          prev.map((d) =>
                            d.id === selectedDisplay.id
                              ? {
                                  ...d,
                                  traces: d.traces.map((t) => (t.id === tr.id ? { ...t, pane: Number(e.target.value) } : t)),
                                }
                              : d
                          )
                        )
                      }
                      className="px-1.5 py-0.5 text-[11px] border border-slate-300 rounded bg-white"
                    >
                      {Array.from({ length: selectedDisplay.panes || 1 }, (_, i) => i + 1).map((p) => (
                        <option key={p} value={p}>
                          P{p}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateDisplays((prev) =>
                          prev.map((d) =>
                            d.id === selectedDisplay.id ? { ...d, traces: d.traces.filter((t) => t.id !== tr.id) } : d
                          )
                        );
                      }}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Measurements */}
          <div className="bg-white border border-slate-200 rounded p-2.5 min-h-[110px]">
            <div className="text-xs font-semibold text-slate-800 mb-2">Measurements</div>
            {expressions.length === 0 ? (
              <div className="text-[11px] text-slate-400">
                No scalar named Expressions. Example: VOUT_RMS = rmsrange(v(out),5u,10u)
              </div>
            ) : (
              <div className="space-y-1 font-mono text-[11px]">
                {expressions.map((ex) => (
                  <div key={ex.id} className="flex items-center justify-between py-0.5 border-b border-slate-100">
                    <span className="text-slate-700 font-semibold">{ex.name}</span>
                    <span className="text-slate-500 truncate mx-2">{ex.expr}</span>
                    <span className="text-blue-700 font-semibold">{evaluateScalarExpression(ex.expr, results)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Statistics */}
          <div className="bg-white border border-slate-200 rounded p-2.5 min-h-[140px]">
            <div className="text-xs font-semibold text-slate-800 mb-2">
              Statistics {selectedTrace ? `· ${selectedTrace.yQuantity}` : ''}
            </div>
            {!traceStats ? (
              <div className="text-[11px] text-slate-400">Select a trace to view calculated waveform statistics.</div>
            ) : (
              <div className="space-y-1 text-[11px]">
                {[
                  ['Points', String(traceStats.points)],
                  [
                    'X range',
                    `${formatEng(traceStats.xStart, selectedTrace?.xUnits || '')} → ${formatEng(
                      traceStats.xEnd,
                      selectedTrace?.xUnits || ''
                    )}`,
                  ],
                  [
                    'Maximum',
                    `${formatEng(traceStats.maxV, selectedTrace?.yUnits || '')} @ ${formatEng(
                      traceStats.maxX,
                      selectedTrace?.xUnits || ''
                    )}`,
                  ],
                  [
                    'Minimum',
                    `${formatEng(traceStats.minV, selectedTrace?.yUnits || '')} @ ${formatEng(
                      traceStats.minX,
                      selectedTrace?.xUnits || ''
                    )}`,
                  ],
                  ['Peak-peak', formatEng(traceStats.pp, selectedTrace?.yUnits || '')],
                  ['Mean', formatEng(traceStats.mean, selectedTrace?.yUnits || '')],
                  ['RMS', formatEng(traceStats.rms, selectedTrace?.yUnits || '')],
                  ['AC RMS', formatEng(traceStats.acRms, selectedTrace?.yUnits || '')],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between border-b border-slate-100 py-0.5">
                    <span className="text-slate-500">{label}</span>
                    <span className="font-mono tabular-nums text-slate-800">{val}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Markers */}
          <div className="bg-white border border-slate-200 rounded p-2.5 min-h-[140px]">
            <div className="text-xs font-semibold text-slate-800 mb-2">Markers</div>
            {markers.length === 0 ? (
              <div className="text-[11px] text-slate-400">
                Marker tool (M): click a trace to drop a marker. Peak / Min place one on the selected trace.
              </div>
            ) : (
              <div className="space-y-1 text-[11px] font-mono">
                {markers.map((mk) => (
                  <div key={mk.id} className="flex items-center justify-between border-b border-slate-100 py-0.5">
                    <span className="text-slate-700 font-semibold">{mk.label}</span>
                    <span className="text-slate-600">
                      X={mk.x.toPrecision(4)}, Y={mk.y.toPrecision(4)}
                    </span>
                    <button
                      onClick={() => setMarkers((prev) => prev.filter((m) => m.id !== mk.id))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* Operating Point Multi-Column Table (exact match to R1,C2 in Screenshot 1) */
const OperatingPointTable: React.FC<{ op: OperatingPointResult | null }> = ({ op }) => {
  if (!op) {
    return <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">Run simulation to compute Operating Point</div>;
  }

  const rows: Array<{ name: string; val: string }> = [
    ...Object.entries(op.nodeVoltages).map(([k, v]) => ({ name: `v(${k})`, val: formatBiasCompact(v, 'V') })),
    ...Object.entries(op.branchCurrents).map(([k, v]) => ({ name: `i(${k})`, val: formatBiasCompact(v, 'A') })),
  ];

  // Split into 2 or 3 neat columns matching Screenshot 1 (R1,C2)
  const cols =
    rows.length > 24
      ? [
          rows.slice(0, Math.ceil(rows.length / 3)),
          rows.slice(Math.ceil(rows.length / 3), Math.ceil((2 * rows.length) / 3)),
          rows.slice(Math.ceil((2 * rows.length) / 3)),
        ]
      : [rows.slice(0, Math.ceil(rows.length / 2)), rows.slice(Math.ceil(rows.length / 2))];

  return (
    <div className="w-full h-full overflow-auto p-2.5 font-mono text-[11px] leading-snug text-slate-800">
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${rows.length > 24 ? 'xl:grid-cols-3' : ''} gap-x-4`}>
        {cols.map((col, cIdx) => (
          <div key={cIdx} className="space-y-0.5">
            {col.map((r) => (
              <div key={r.name} className="flex items-center justify-between gap-2 hover:bg-slate-50 px-1 rounded">
                <span className="text-slate-600 truncate">{r.name}</span>
                <span className="text-slate-900 tabular-nums shrink-0">{r.val}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

/* Crisp SVG Scientific XY / Bode / Waveform Plotter */
interface XYPlotSvgProps {
  refEl: (el: SVGSVGElement | null) => void;
  display: PlotDisplay;
  results: SimulationResults | null;
  activeTool: 'none' | 'cursors' | 'marker';
  cursors: { c1Frac: number; c2Frac: number };
  onChangeCursors: (c: { c1Frac: number; c2Frac: number }) => void;
  markers: PlotMarker[];
  onDropMarker: (m: PlotMarker) => void;
}

const XYPlotSvg: React.FC<XYPlotSvgProps> = ({
  refEl,
  display,
  results,
  activeTool,
  cursors,
  onChangeCursors,
  markers,
  onDropMarker,
}) => {
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; px: number; py: number } | null>(null);
  const [draggingCursor, setDraggingCursor] = useState<'c1' | 'c2' | null>(null);

  const W = 620;
  const H = 320;
  const padL = 56;
  const padR = display.traces.some((t) => t.yAxis === 'right' && t.visible) ? 50 : 18;
  const padT = 22;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const visibleTraces = display.traces.filter((t) => t.visible);
  const seriesList = visibleTraces.map((tr) => ({ tr, ...extractTraceSeries(results, tr) })).filter((s) => s.x.length > 0);

  if (seriesList.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
        No trace data yet — click Run to simulate
      </div>
    );
  }

  let xMin = Infinity,
    xMax = -Infinity;
  for (const s of seriesList) {
    for (const v of s.x) {
      if (display.logX && v <= 0) continue;
      xMin = Math.min(xMin, v);
      xMax = Math.max(xMax, v);
    }
  }
  if (!Number.isFinite(xMin) || xMin === xMax) {
    xMin = 0;
    xMax = 1;
  }

  const computeYRange = (axis: 'left' | 'right') => {
    let mn = Infinity,
      mx = -Infinity;
    for (const s of seriesList) {
      if (s.tr.yAxis !== axis) continue;
      for (const v of s.y) {
        mn = Math.min(mn, v);
        mx = Math.max(mx, v);
      }
    }
    if (!Number.isFinite(mn)) return { min: -1, max: 1 };
    if (Math.abs(mx - mn) < 1e-12) return { min: mn - 1, max: mx + 1 };
    const pad = (mx - mn) * 0.08;
    return { min: mn - pad, max: mx + pad };
  };

  const y1Range = computeYRange('left');
  const y2Range = computeYRange('right');

  const mapX = (xv: number) => {
    if (display.logX && xMin > 0 && xv > 0) {
      return padL + ((Math.log10(xv) - Math.log10(xMin)) / Math.max(1e-9, Math.log10(xMax) - Math.log10(xMin))) * plotW;
    }
    return padL + ((xv - xMin) / (xMax - xMin)) * plotW;
  };

  const mapY = (yv: number, axis: 'left' | 'right') => {
    const r = axis === 'right' ? y2Range : y1Range;
    return padT + plotH - ((yv - r.min) / (r.max - r.min)) * plotH;
  };

  const xTicks = Array.from({ length: 6 }, (_, i) => {
    if (display.logX && xMin > 0) {
      return xMin * Math.pow(xMax / xMin, i / 5);
    }
    return xMin + ((xMax - xMin) * i) / 5;
  });

  const yTicks = Array.from({ length: 7 }, (_, i) => y1Range.min + ((y1Range.max - y1Range.min) * i) / 6);

  const primarySeries = seriesList[0];

  return (
    <svg
      ref={refEl}
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-full select-none cursor-crosshair"
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const sx = ((e.clientX - rect.left) / rect.width) * W;
        const sy = ((e.clientY - rect.top) / rect.height) * H;
        const frac = Math.max(0, Math.min(1, (sx - padL) / plotW));
        if (draggingCursor === 'c1') onChangeCursors({ ...cursors, c1Frac: frac });
        else if (draggingCursor === 'c2') onChangeCursors({ ...cursors, c2Frac: frac });

        if (sx >= padL && sx <= padL + plotW && sy >= padT && sy <= padT + plotH) {
          const xVal = xMin + frac * (xMax - xMin);
          const idx = Math.min(primarySeries.x.length - 1, Math.round(frac * (primarySeries.x.length - 1)));
          setHoverInfo({ x: primarySeries.x[idx] ?? xVal, y: primarySeries.y[idx] ?? 0, px: sx, py: sy });
        } else {
          setHoverInfo(null);
        }
      }}
      onMouseUp={() => setDraggingCursor(null)}
      onMouseLeave={() => {
        setHoverInfo(null);
        setDraggingCursor(null);
      }}
      onClick={(e) => {
        if (activeTool !== 'marker') return;
        const rect = e.currentTarget.getBoundingClientRect();
        const sx = ((e.clientX - rect.left) / rect.width) * W;
        const frac = Math.max(0, Math.min(1, (sx - padL) / plotW));
        const idx = Math.min(primarySeries.x.length - 1, Math.round(frac * (primarySeries.x.length - 1)));
        onDropMarker({
          id: `mk_${Date.now()}`,
          plotId: display.id,
          traceId: primarySeries.tr.id,
          label: `M${markers.length + 1}`,
          x: primarySeries.x[idx],
          y: primarySeries.y[idx],
        });
      }}
    >
      {/* Grid & Frame */}
      <rect x={padL} y={padT} width={plotW} height={plotH} fill="#ffffff" stroke="#cbd5e1" strokeWidth={1} />
      {xTicks.map((xv, i) => {
        const px = mapX(xv);
        return (
          <g key={i}>
            <line x1={px} y1={padT} x2={px} y2={padT + plotH} stroke="#f1f5f9" strokeWidth={1} />
            <text x={px} y={padT + plotH + 14} textAnchor="middle" fontSize={9.5} fill="#64748b" fontFamily="JetBrains Mono, monospace">
              {Number(xv.toPrecision(3))}
            </text>
          </g>
        );
      })}
      {yTicks.map((yv, i) => {
        const py = mapY(yv, 'left');
        return (
          <g key={i}>
            <line x1={padL} y1={py} x2={padL + plotW} y2={py} stroke="#f1f5f9" strokeWidth={1} />
            <text x={padL - 6} y={py + 3} textAnchor="end" fontSize={9.5} fill="#64748b" fontFamily="JetBrains Mono, monospace">
              {Number(yv.toPrecision(3))}
            </text>
          </g>
        );
      })}

      {/* Axis Titles */}
      <text x={padL + plotW / 2} y={H - 4} textAnchor="middle" fontSize={10} fill="#475569">
        {primarySeries.tr.xQuantity} ({primarySeries.tr.xUnits || 'raw'})
      </text>
      <text
        x={12}
        y={padT + plotH / 2}
        textAnchor="middle"
        fontSize={10}
        fill="#475569"
        transform={`rotate(-90 12 ${padT + plotH / 2})`}
      >
        {primarySeries.tr.yQuantity} ({primarySeries.tr.yUnits || 'raw'})
      </text>

      {/* Corner Min/Max Limit Badges matching Screenshot 1 */}
      <text x={padL - 4} y={padT + 8} textAnchor="end" fontSize={8.5} fill="#334155" fontFamily="JetBrains Mono, monospace">
        {Number(y1Range.max.toPrecision(6))}
      </text>
      <text x={padL - 4} y={padT + plotH} textAnchor="end" fontSize={8.5} fill="#334155" fontFamily="JetBrains Mono, monospace">
        {Number(y1Range.min.toPrecision(6))}
      </text>

      {/* Traces */}
      <g clipPath="url(#plotClip)">
        <defs>
          <clipPath id="plotClip">
            <rect x={padL} y={padT} width={plotW} height={plotH} />
          </clipPath>
        </defs>
        {seriesList.map(({ tr, x, y }) => {
          // Downsample slightly if > 1500 points for razor-sharp SVG speed while preserving peaks
          const step = x.length > 1800 ? Math.floor(x.length / 1800) : 1;
          const pts: string[] = [];
          for (let i = 0; i < x.length; i += step) {
            pts.push(`${mapX(x[i]).toFixed(1)},${mapY(y[i], tr.yAxis).toFixed(1)}`);
          }
          return (
            <g key={tr.id}>
              {tr.style !== 'markers' && tr.style !== 'stem' && (
                <polyline points={pts.join(' ')} fill="none" stroke={tr.color} strokeWidth={1.35} />
              )}
              {(tr.style === 'markers' || tr.style === 'line_markers') &&
                x.filter((_, i) => i % Math.max(1, Math.floor(x.length / 60)) === 0).map((xv, i) => (
                  <circle
                    key={i}
                    cx={mapX(xv)}
                    cy={mapY(y[i * Math.max(1, Math.floor(x.length / 60))], tr.yAxis)}
                    r={2.5}
                    fill={tr.color}
                  />
                ))}
              {tr.style === 'stem' &&
                x.filter((_, i) => i % Math.max(1, Math.floor(x.length / 80)) === 0).map((xv, idx) => {
                  const origI = idx * Math.max(1, Math.floor(x.length / 80));
                  const px = mapX(xv);
                  const py = mapY(y[origI], tr.yAxis);
                  const py0 = mapY(Math.max(y1Range.min, -120), tr.yAxis);
                  return <line key={idx} x1={px} y1={py0} x2={px} y2={py} stroke={tr.color} strokeWidth={1.5} />;
                })}
            </g>
          );
        })}
      </g>

      {/* Legend Bar Top-Left inside Plot */}
      <g transform={`translate(${padL + 8}, ${padT + 12})`}>
        {seriesList.map(({ tr }, idx) => (
          <g key={tr.id} transform={`translate(${idx * 105}, 0)`}>
            <line x1={0} y1={-3} x2={14} y2={-3} stroke={tr.color} strokeWidth={2} />
            <text x={18} y={0} fontSize={9.5} fontWeight={600} fill="#1e293b" fontFamily="JetBrains Mono, monospace">
              {tr.yQuantity}
            </text>
          </g>
        ))}
      </g>

      {/* Cursors C1 & C2 */}
      {activeTool === 'cursors' && (
        <g>
          {[
            { key: 'c1' as const, frac: cursors.c1Frac, color: '#ea580c' },
            { key: 'c2' as const, frac: cursors.c2Frac, color: '#0284c7' },
          ].map((c) => {
            const cx = padL + c.frac * plotW;
            return (
              <g key={c.key} onMouseDown={() => setDraggingCursor(c.key)} className="cursor-ew-resize">
                <line x1={cx} y1={padT} x2={cx} y2={padT + plotH} stroke={c.color} strokeWidth={1.3} strokeDasharray="4 2" />
                <rect x={cx - 10} y={padT} width={20} height={13} rx={2} fill={c.color} />
                <text x={cx} y={padT + 9.5} textAnchor="middle" fontSize={8.5} fill="#ffffff" fontFamily="monospace">
                  {c.key.toUpperCase()}
                </text>
              </g>
            );
          })}
          <text x={padL + plotW - 6} y={padT + 13} textAnchor="end" fontSize={9.5} fill="#0f172a" fontFamily="JetBrains Mono, monospace">
            ΔX={formatEng(Math.abs(cursors.c2Frac - cursors.c1Frac) * (xMax - xMin), primarySeries.tr.xUnits)}
          </text>
        </g>
      )}

      {/* Dropped Markers */}
      {markers.map((mk) => {
        const px = mapX(mk.x);
        const py = mapY(mk.y, 'left');
        return (
          <g key={mk.id} transform={`translate(${px}, ${py})`}>
            <polygon points="0,-6 5,0 0,6 -5,0" fill="#dc2626" stroke="#ffffff" strokeWidth={1} />
            <text x={7} y={-4} fontSize={9} fontWeight={600} fill="#991b1b" fontFamily="JetBrains Mono, monospace">
              {mk.label}: {mk.y.toPrecision(4)}
            </text>
          </g>
        );
      })}

      {/* Hover Crosshair Readout */}
      {hoverInfo && (
        <g className="pointer-events-none">
          <line x1={hoverInfo.px} y1={padT} x2={hoverInfo.px} y2={padT + plotH} stroke="#94a3b8" strokeWidth={0.8} strokeDasharray="2 2" />
          <text x={padL + plotW - 6} y={padT + plotH - 6} textAnchor="end" fontSize={9.5} fill="#334155" fontFamily="JetBrains Mono, monospace">
            X={hoverInfo.x.toPrecision(4)} · Y={hoverInfo.y.toPrecision(4)}
          </text>
        </g>
      )}
    </svg>
  );
};

/* Qucs-style RF Impedance Smith Chart */
const SmithChartSvg: React.FC<{
  refEl: (el: SVGSVGElement | null) => void;
  display: PlotDisplay;
  results: SimulationResults | null;
}> = ({ refEl, display, results }) => {
  const cx = 200;
  const cy = 160;
  const R = 135;

  const rCircles = [0, 0.2, 0.5, 1, 2, 5];
  const xArcs = [0.2, 0.5, 1, 2, 5];

  const traces = display.traces
    .filter((t) => t.visible)
    .map((tr) => ({ tr, ...extractTraceSeries(results, tr) }))
    .filter((s) => s.complexY && s.complexY.re.length > 0);

  return (
    <svg ref={refEl} viewBox="0 0 400 320" className="w-full h-full select-none">
      <defs>
        <clipPath id={`smithClip_${display.id}`}>
          <circle cx={cx} cy={cy} r={R} />
        </clipPath>
      </defs>

      <circle cx={cx} cy={cy} r={R} fill="#ffffff" stroke="#64748b" strokeWidth={1.2} />
      <line x1={cx - R} y1={cy} x2={cx + R} y2={cy} stroke="#cbd5e1" strokeWidth={1} />

      <g clipPath={`url(#smithClip_${display.id})`} fill="none" stroke="#e2e8f0" strokeWidth={0.9}>
        {/* Constant Resistance Circles: center (r/(1+r), 0), radius 1/(1+r) */}
        {rCircles.map((r) => (
          <circle
            key={`r_${r}`}
            cx={cx + (r / (1 + r)) * R}
            cy={cy}
            r={(1 / (1 + r)) * R}
            stroke={r === 1 ? '#cbd5e1' : '#e2e8f0'}
          />
        ))}
        {/* Constant Reactance Circles: center (1, 1/x), radius 1/|x| */}
        {xArcs.map((x) => (
          <React.Fragment key={`x_${x}`}>
            <circle cx={cx + R} cy={cy - (1 / x) * R} r={(1 / x) * R} />
            <circle cx={cx + R} cy={cy + (1 / x) * R} r={(1 / x) * R} />
          </React.Fragment>
        ))}
        {/* VSWR = 2.0 dashed reference circle (|Gamma| = 1/3) */}
        <circle cx={cx} cy={cy} r={R / 3} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth={0.8} />
      </g>

      {/* Center 50 ohm match dot */}
      <circle cx={cx} cy={cy} r={2} fill="#64748b" />
      <text x={cx + 4} y={cy - 4} fontSize={8} fill="#64748b" fontFamily="monospace">
        50Ω
      </text>

      {/* S-parameter trajectories */}
      {traces.map(({ tr, complexY }, idx) => {
        if (!complexY) return null;
        const pts = complexY.re.map((re, i) => {
          const im = complexY.im[i];
          const px = cx + re * R;
          const py = cy - im * R; // +jX is upper half of Smith Chart!
          return `${px.toFixed(1)},${py.toFixed(1)}`;
        });
        const firstRe = complexY.re[0];
        const firstIm = complexY.im[0];
        const lastRe = complexY.re[complexY.re.length - 1];
        const lastIm = complexY.im[complexY.im.length - 1];
        return (
          <g key={tr.id}>
            <polyline points={pts.join(' ')} fill="none" stroke={tr.color} strokeWidth={1.6} />
            <circle cx={cx + firstRe * R} cy={cy - firstIm * R} r={3} fill="#ffffff" stroke={tr.color} strokeWidth={1.5} />
            <circle cx={cx + lastRe * R} cy={cy - lastIm * R} r={3.5} fill={tr.color} />
            <text x={14} y={20 + idx * 14} fontSize={9.5} fontWeight={600} fill={tr.color} fontFamily="JetBrains Mono, monospace">
              {tr.yQuantity}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

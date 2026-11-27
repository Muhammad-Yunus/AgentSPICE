import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderOpen,
  PanelLeft,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { GENERIC_PARTS, PART_MAP } from '../data/partsLibrary';
import { computeNetConnectivity, getPinWorldPosition } from '../engine/netlistGenerator';
import { formatSchematicTag } from '../engine/units';
import {
  OperatingPointResult,
  PartDefinition,
  PartKind,
  ProjectState,
  SchematicComponent,
  SchematicSheet,
  SpiceModelDef,
  WireSegment,
} from '../types/spice';
import { PartThumbnailSvg, SchematicSymbolGroup } from './SchematicSymbolSvg';

interface SchematicWorkspaceProps {
  project: ProjectState;
  activeSheet: SchematicSheet;
  generatedNetlist: string;
  opResult: OperatingPointResult | null;
  onUpdateSheet: (updater: (sheet: SchematicSheet) => SchematicSheet) => void;
  onSelectSheet: (sheetId: string) => void;
  onAddSheet: () => void;
  onRenameSheet: (sheetId: string, name: string) => void;
  onSetRawNetlist: (raw: string | null) => void;
  onAddCustomModels: (models: SpiceModelDef[]) => void;
  onRunOpBias: () => void;
}

type ToolMode = 'select' | 'wire' | 'place';

export const SchematicWorkspace: React.FC<SchematicWorkspaceProps> = ({
  project,
  activeSheet,
  generatedNetlist,
  opResult,
  onUpdateSheet,
  onSelectSheet,
  onAddSheet,
  onRenameSheet,
  onSetRawNetlist,
  onAddCustomModels,
  onRunOpBias,
}) => {
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [partSearch, setPartSearch] = useState('');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    defaultLib: true,
    myLib: true,
    genericParts: true,
    Passives: true,
    'Voltage sources': false,
    'Current sources': false,
    'Controlled & behavioural': false,
    Diodes: false,
    Transistors: false,
    'Op-Amps & ICs': false,
    'RF & S-Parameter': true,
    libDiodes: false,
    libTransistors: false,
    libICs: false,
  });

  // Canvas interaction state
  const [toolMode, setToolMode] = useState<ToolMode>('select');
  const [placingPart, setPlacingPart] = useState<{ type: PartKind; model?: string; value?: string } | null>(null);
  const [placingRot, setPlacingRot] = useState(0);
  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [wireStart, setWireStart] = useState<{ x: number; y: number } | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number }>({ x: 300, y: 300 });

  // View toggles matching Screenshot 2 & 4
  const [showVBias, setShowVBias] = useState(true);
  const [showIBias, setShowIBias] = useState(true);
  const [showNetNames, setShowNetNames] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [gridUnit, setGridUnit] = useState<number>(20);
  const [hierarchicalMode, setHierarchicalMode] = useState(true);
  const [biasMode, setBiasMode] = useState<'current' | 'run_op'>('current');

  // Pan & Zoom
  const [pan, setPan] = useState({ x: 40, y: 20 });
  const [zoom, setZoom] = useState(0.82);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);
  const dragCompRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Bottom Netlist Panel height
  const [netlistHeight, setNetlistHeight] = useState(210);
  const resizingNetlistRef = useRef<{ startY: number; origH: number } | null>(null);

  // Sheet rename modal/inline
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(activeSheet.name);

  // My Libraries file input ref
  const libFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRenameDraft(activeSheet.name);
  }, [activeSheet.id, activeSheet.name]);

  const connectivity = useMemo(
    () => computeNetConnectivity(activeSheet, PART_MAP),
    [activeSheet]
  );

  const toggleSection = (key: string) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const snap = useCallback(
    (val: number) => (snapToGrid ? Math.round(val / gridUnit) * gridUnit : Math.round(val)),
    [snapToGrid, gridUnit]
  );

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const rect = svg.getBoundingClientRect();
      const x = (clientX - rect.left - pan.x) / zoom;
      const y = (clientY - rect.top - pan.y) / zoom;
      return { x: snap(x), y: snap(y) };
    },
    [pan, zoom, snap]
  );

  const nextRefDes = useCallback(
    (prefix: string) => {
      let maxNum = 0;
      for (const c of activeSheet.components) {
        if (c.refDes.toUpperCase().startsWith(prefix.toUpperCase())) {
          const num = parseInt(c.refDes.slice(prefix.length), 10);
          if (Number.isFinite(num)) maxNum = Math.max(maxNum, num);
        }
      }
      return `${prefix}${maxNum + 1}`;
    },
    [activeSheet.components]
  );

  const startPlacePart = (type: PartKind, model?: string, value?: string) => {
    setPlacingPart({ type, model, value });
    setPlacingRot(0);
    setToolMode('place');
    setWireStart(null);
    setSidebarOpenMobile(false);
  };

  const handleZoomFit = useCallback(() => {
    const svg = svgRef.current;
    if (!svg || activeSheet.components.length === 0) {
      setPan({ x: 40, y: 20 });
      setZoom(0.85);
      return;
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const c of activeSheet.components) {
      minX = Math.min(minX, c.x - 70);
      minY = Math.min(minY, c.y - 70);
      maxX = Math.max(maxX, c.x + 70);
      maxY = Math.max(maxY, c.y + 70);
    }
    const rect = svg.getBoundingClientRect();
    const w = Math.max(200, maxX - minX);
    const h = Math.max(200, maxY - minY);
    const nextZoom = Math.max(0.35, Math.min(1.5, Math.min((rect.width - 60) / w, (rect.height - 60) / h)));
    setZoom(nextZoom);
    setPan({
      x: (rect.width - w * nextZoom) / 2 - minX * nextZoom,
      y: (rect.height - h * nextZoom) / 2 - minY * nextZoom,
    });
  }, [activeSheet.components]);

  useEffect(() => {
    handleZoomFit();
  }, [activeSheet.id]); // Fit whenever switching examples/sheets

  // Toolbar actions on selected component
  const rotateSelected = useCallback(() => {
    if (toolMode === 'place') {
      setPlacingRot((r) => (r + 90) % 360);
      return;
    }
    if (!selectedCompId) return;
    onUpdateSheet((s) => ({
      ...s,
      components: s.components.map((c) => (c.id === selectedCompId ? { ...c, rotation: (c.rotation + 90) % 360 } : c)),
    }));
  }, [selectedCompId, toolMode, onUpdateSheet]);

  const mirrorSelected = useCallback(() => {
    if (!selectedCompId) return;
    onUpdateSheet((s) => ({
      ...s,
      components: s.components.map((c) => (c.id === selectedCompId ? { ...c, mirrored: !c.mirrored } : c)),
    }));
  }, [selectedCompId, onUpdateSheet]);

  const deleteSelected = useCallback(() => {
    if (selectedCompId) {
      onUpdateSheet((s) => ({
        ...s,
        components: s.components.filter((c) => c.id !== selectedCompId),
      }));
      setSelectedCompId(null);
    } else if (selectedWireId) {
      onUpdateSheet((s) => ({
        ...s,
        wires: s.wires.filter((w) => w.id !== selectedWireId),
      }));
      setSelectedWireId(null);
    }
  }, [selectedCompId, selectedWireId, onUpdateSheet]);

  const toggleDisableSelected = useCallback(() => {
    if (!selectedCompId) return;
    onUpdateSheet((s) => ({
      ...s,
      components: s.components.map((c) => (c.id === selectedCompId ? { ...c, disabled: !c.disabled, thru: false } : c)),
    }));
  }, [selectedCompId, onUpdateSheet]);

  const toggleThruSelected = useCallback(() => {
    if (!selectedCompId) return;
    onUpdateSheet((s) => ({
      ...s,
      components: s.components.map((c) => (c.id === selectedCompId ? { ...c, thru: !c.thru, disabled: false } : c)),
    }));
  }, [selectedCompId, onUpdateSheet]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        setToolMode('select');
        setPlacingPart(null);
        setWireStart(null);
        setSelectedCompId(null);
        setSelectedWireId(null);
      } else if ((e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey) {
        rotateSelected();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelected();
      } else if (e.key === 'w' || e.key === 'W') {
        setToolMode((m) => (m === 'wire' ? 'select' : 'wire'));
        setPlacingPart(null);
        setWireStart(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rotateSelected, deleteSelected]);

  // Netlist panel resize drag (mouse + touch/pointer)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!resizingNetlistRef.current) return;
      const dy = resizingNetlistRef.current.startY - e.clientY;
      setNetlistHeight(Math.max(100, Math.min(480, resizingNetlistRef.current.origH + dy)));
    };
    const onUp = () => {
      resizingNetlistRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToWorld(e.clientX, e.clientY);

    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      setIsPanning(true);
      panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
      return;
    }

    if (toolMode === 'place' && placingPart && e.button === 0) {
      const def = PART_MAP[placingPart.type];
      if (!def) return;
      const newComp: SchematicComponent = {
        id: `comp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: placingPart.type,
        refDes: nextRefDes(def.prefix),
        value: placingPart.value ?? def.defaultValue,
        model: placingPart.model ?? def.defaultModel,
        params: def.defaultParams ? { ...def.defaultParams } : undefined,
        x: pt.x,
        y: pt.y,
        rotation: placingRot,
      };
      onUpdateSheet((s) => ({ ...s, components: [...s.components, newComp] }));
      return;
    }

    if (toolMode === 'wire' && e.button === 0) {
      if (!wireStart) {
        setWireStart(pt);
      } else {
        // Create Manhattan wire segment(s)
        const newWires: WireSegment[] = [];
        if (wireStart.x !== pt.x && wireStart.y !== pt.y) {
          newWires.push({
            id: `w_${Date.now()}_a`,
            x1: wireStart.x,
            y1: wireStart.y,
            x2: pt.x,
            y2: wireStart.y,
          });
          newWires.push({
            id: `w_${Date.now()}_b`,
            x1: pt.x,
            y1: wireStart.y,
            x2: pt.x,
            y2: pt.y,
          });
        } else if (wireStart.x !== pt.x || wireStart.y !== pt.y) {
          newWires.push({
            id: `w_${Date.now()}`,
            x1: wireStart.x,
            y1: wireStart.y,
            x2: pt.x,
            y2: pt.y,
          });
        }
        if (newWires.length > 0) {
          onUpdateSheet((s) => ({ ...s, wires: [...s.wires, ...newWires] }));
        }
        setWireStart(null);
      }
      return;
    }

    // Background click in select mode -> pan
    if (e.target === svgRef.current || (e.target as SVGElement).dataset?.bg === '1') {
      setSelectedCompId(null);
      setSelectedWireId(null);
      setIsPanning(true);
      panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToWorld(e.clientX, e.clientY);
    setCursorWorld(pt);

    if (isPanning && panStartRef.current) {
      const dx = e.clientX - panStartRef.current.mx;
      const dy = e.clientY - panStartRef.current.my;
      setPan({ x: panStartRef.current.px + dx, y: panStartRef.current.py + dy });
      return;
    }

    if (dragCompRef.current) {
      const { id, startX, startY, origX, origY } = dragCompRef.current;
      const dx = pt.x - startX;
      const dy = pt.y - startY;
      onUpdateSheet((s) => ({
        ...s,
        components: s.components.map((c) => (c.id === id ? { ...c, x: snap(origX + dx), y: snap(origY + dy) } : c)),
      }));
    }
  };

  const handleSvgPointerUp = () => {
    setIsPanning(false);
    panStartRef.current = null;
    dragCompRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    const nextZoom = Math.max(0.25, Math.min(2.8, zoom * factor));
    setPan({
      x: mx - ((mx - pan.x) / zoom) * nextZoom,
      y: my - ((my - pan.y) / zoom) * nextZoom,
    });
    setZoom(nextZoom);
  };

  // Load external SPICE model library files
  const handleLibFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const imported: SpiceModelDef[] = [];
    for (const file of Array.from(files)) {
      const text = await file.text();
      const modelMatches = text.matchAll(/\.model\s+([^\s(]+)\s+([^\s(]+)/gi);
      for (const m of modelMatches) {
        const name = m[1];
        const kindRaw = m[2].toUpperCase();
        const kind = (['D', 'NPN', 'PNP', 'NMOS', 'PMOS', 'NJF', 'PJF'].includes(kindRaw) ? kindRaw : 'D') as SpiceModelDef['kind'];
        imported.push({
          id: `imp_${name}_${Date.now()}`,
          name,
          kind,
          category: kind === 'D' ? 'Diodes' : 'Transistors',
          rawText: m[0],
          params: {},
          description: `Imported from ${file.name}`,
        });
      }
    }
    if (imported.length > 0) onAddCustomModels(imported);
    e.target.value = '';
  };

  const filteredParts = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    if (!q) return GENERIC_PARTS;
    return GENERIC_PARTS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [partSearch]);

  const filteredModels = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    if (!q) return project.models;
    return project.models.filter(
      (m) => m.name.toLowerCase().includes(q) || (m.description || '').toLowerCase().includes(q)
    );
  }, [partSearch, project.models]);

  const categories: Array<PartDefinition['category']> = [
    'Passives',
    'Voltage sources',
    'Current sources',
    'Controlled & behavioural',
    'Diodes',
    'Transistors',
    'Op-Amps & ICs',
    'RF & S-Parameter',
  ];

  // Compute wire junction dots (where 3+ endpoints or T-junctions meet)
  const junctionPoints = useMemo(() => {
    const counts = new Map<string, { x: number; y: number; n: number }>();
    const addPt = (x: number, y: number) => {
      const k = `${Math.round(x)},${Math.round(y)}`;
      const rec = counts.get(k);
      if (rec) rec.n++;
      else counts.set(k, { x: Math.round(x), y: Math.round(y), n: 1 });
    };
    for (const w of activeSheet.wires) {
      addPt(w.x1, w.y1);
      addPt(w.x2, w.y2);
    }
    for (const c of activeSheet.components) {
      const def = PART_MAP[c.type];
      if (!def) continue;
      for (const pin of def.pins) {
        const p = getPinWorldPosition(c, pin.dx, pin.dy);
        addPt(p.x, p.y);
      }
    }
    return Array.from(counts.values()).filter((p) => p.n >= 3);
  }, [activeSheet.wires, activeSheet.components]);

  // Unique node voltage tag positions for V bias overlay
  const nodeBiasTags = useMemo(() => {
    if (!showVBias || !opResult) return [];
    const seenNets = new Set<string>();
    const tags: Array<{ net: string; x: number; y: number; val: number }> = [];

    // Prefer explicit net labels first
    for (const lbl of activeSheet.labels) {
      const net = connectivity.pointNetMap.get(`${Math.round(lbl.x)},${Math.round(lbl.y)}`) ?? lbl.name;
      const lower = net.toLowerCase();
      if (lower === '0' || seenNets.has(lower)) continue;
      if (lower in opResult.nodeVoltages) {
        seenNets.add(lower);
        tags.push({ net, x: lbl.x, y: lbl.y - 18, val: opResult.nodeVoltages[lower] });
      }
    }

    // Then key component pins for remaining major nodes
    for (const comp of activeSheet.components) {
      if (comp.disabled || comp.type === 'ground') continue;
      const def = PART_MAP[comp.type];
      if (!def) continue;
      for (const pin of def.pins) {
        const pos = getPinWorldPosition(comp, pin.dx, pin.dy);
        const net = connectivity.pinNetMap.get(`${comp.id}:${pin.id}`);
        if (!net || net === '0') continue;
        const lower = net.toLowerCase();
        if (seenNets.has(lower)) continue;
        if (lower in opResult.nodeVoltages) {
          seenNets.add(lower);
          tags.push({ net, x: pos.x, y: pos.y - 16, val: opResult.nodeVoltages[lower] });
        }
      }
    }
    return tags;
  }, [showVBias, opResult, activeSheet, connectivity]);

  const editingComp = editingCompId ? activeSheet.components.find((c) => c.id === editingCompId) : null;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 select-none overflow-hidden">
      {/* Project Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200">
        <span className="text-xs font-semibold text-slate-800">Project</span>
        <button
          onClick={onAddSheet}
          title="Add schematic sheet"
          className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-sm cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Sheet Tree */}
      <div className="px-2 py-1.5 border-b border-slate-200 max-h-28 overflow-y-auto space-y-0.5">
        {project.sheets.map((sh) => {
          const active = sh.id === activeSheet.id;
          return (
            <button
              key={sh.id}
              onClick={() => onSelectSheet(sh.id)}
              className={`w-full flex items-center gap-2 px-2 py-1 rounded text-xs text-left cursor-pointer ${
                active ? 'bg-blue-50 text-blue-700 font-semibold border border-blue-200' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span className={`w-2 h-2 rounded-xs shrink-0 ${active ? 'bg-blue-600' : 'bg-slate-400'}`} />
              <span className="truncate">{sh.name}</span>
            </button>
          );
        })}
      </div>

      {/* Place Header & Search */}
      <div className="px-3 pt-2.5 pb-2 border-b border-slate-200 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800">Place</span>
          <span className="text-[11px] text-slate-400 tabular-nums">
            {GENERIC_PARTS.length + project.models.length} parts
          </span>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={partSearch}
            onChange={(e) => setPartSearch(e.target.value)}
            placeholder="Search parts, e.g. 2N3904, zener..."
            className="w-full pl-7 pr-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Scrollable Accordion Parts */}
      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {/* Default library */}
        <div className="border border-slate-200 rounded bg-slate-50/40">
          <button
            onClick={() => toggleSection('defaultLib')}
            className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              {expandedSections.defaultLib ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              Default library
            </span>
            <span className="text-[11px] font-normal text-slate-400 tabular-nums">{filteredModels.length}</span>
          </button>
          {expandedSections.defaultLib && (
            <div className="px-1.5 pb-1.5 space-y-1">
              {(['Diodes', 'Transistors', 'ICs'] as const).map((cat) => {
                const items = filteredModels.filter((m) => m.category === cat);
                if (items.length === 0) return null;
                const key = `lib${cat}`;
                return (
                  <div key={cat}>
                    <button
                      onClick={() => toggleSection(key)}
                      className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                    >
                      <span className="flex items-center gap-1">
                        {expandedSections[key] || partSearch ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                        {cat}
                      </span>
                      <span className="text-slate-400 tabular-nums">{items.length}</span>
                    </button>
                    {(expandedSections[key] || Boolean(partSearch)) && (
                      <div className="pl-3 space-y-0.5 mt-0.5">
                        {items.map((m) => {
                          const pKind: PartKind =
                            m.kind === 'D'
                              ? m.name.includes('BZX')
                                ? 'zener'
                                : m.name.includes('BBY')
                                ? 'varactor'
                                : m.name.includes('BAT')
                                ? 'schottky'
                                : 'diode'
                              : m.kind === 'PNP'
                              ? 'pnp'
                              : m.kind === 'NPN'
                              ? 'npn'
                              : m.kind === 'NMOS'
                              ? 'nmos'
                              : m.name.includes('MRF')
                              ? 'ldmos'
                              : 'opamp';
                          return (
                            <button
                              key={m.id}
                              onClick={() => startPlacePart(pKind, m.name, m.name)}
                              className="w-full flex items-center gap-2 px-2 py-1 text-[11px] text-slate-700 hover:bg-blue-50 hover:text-blue-700 rounded text-left cursor-pointer"
                              title={m.description}
                            >
                              <PartThumbnailSvg type={pKind} />
                              <span className="truncate font-mono">{m.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* My libraries */}
        <div className="border border-slate-200 rounded bg-slate-50/40">
          <button
            onClick={() => toggleSection('myLib')}
            className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              {expandedSections.myLib ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              My libraries
            </span>
          </button>
          {expandedSections.myLib && (
            <div className="px-2.5 pb-2.5 pt-0.5 space-y-2">
              <p className="text-[11px] leading-snug text-slate-500">
                Load .lib, .mod, or .sub SPICE model files from your PC. Imported models appear in Default library.
              </p>
              <input
                ref={libFileInputRef}
                type="file"
                multiple
                accept=".lib,.mod,.sub,.cir,.txt,.spi"
                onChange={handleLibFiles}
                className="hidden"
              />
              <button
                onClick={() => libFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
              >
                <FolderOpen className="w-3 h-3" />
                Link folder...
              </button>
            </div>
          )}
        </div>

        {/* Generic parts */}
        <div className="border border-slate-200 rounded bg-slate-50/40">
          <button
            onClick={() => toggleSection('genericParts')}
            className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              {expandedSections.genericParts ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              Generic parts
            </span>
            <span className="text-[11px] font-normal text-slate-400 tabular-nums">{filteredParts.length}</span>
          </button>
          {expandedSections.genericParts && (
            <div className="px-1.5 pb-1.5 space-y-1">
              {categories.map((cat) => {
                const items = filteredParts.filter((p) => p.category === cat);
                if (items.length === 0) return null;
                const isOpen = expandedSections[cat] || Boolean(partSearch);
                return (
                  <div key={cat}>
                    <button
                      onClick={() => toggleSection(cat)}
                      className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
                    >
                      <span className="flex items-center gap-1">
                        {isOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                        {cat}
                      </span>
                      <span className="text-slate-400 tabular-nums">{items.length}</span>
                    </button>
                    {isOpen && (
                      <div className="space-y-0.5 mt-0.5">
                        {items.map((part) => {
                          const isPlacing = toolMode === 'place' && placingPart?.type === part.type && !placingPart.model;
                          return (
                            <button
                              key={part.type}
                              onClick={() => startPlacePart(part.type)}
                              className={`w-full flex items-center gap-2 px-2 py-1 text-[11px] rounded text-left cursor-pointer ${
                                isPlacing ? 'bg-blue-100 text-blue-800 font-semibold' : 'text-slate-700 hover:bg-slate-100'
                              }`}
                              title={part.description}
                            >
                              <PartThumbnailSvg type={part.type} />
                              <span className="truncate">{part.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden relative bg-slate-50">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 h-full">{sidebarContent}</aside>

      {/* Mobile/Tablet Slide-Over Library Drawer */}
      {sidebarOpenMobile && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full bg-white shadow-xl">{sidebarContent}</div>
          <div className="flex-1 bg-slate-900/30" onClick={() => setSidebarOpenMobile(false)} />
        </div>
      )}

      {/* Center Schematic + Bottom Netlist */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Schematic Sheet Header & Toolbar */}
        <div className="bg-white border-b border-slate-200 px-3 py-1.5 flex flex-col gap-1.5 shrink-0">
          {/* Row 1: Sheet Name + Rename + Hierarchical */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSidebarOpenMobile(true)}
                className="lg:hidden inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-slate-100 border border-slate-300 rounded text-slate-700 cursor-pointer"
              >
                <PanelLeft className="w-3.5 h-3.5" />
                Parts
              </button>
              {renaming ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renameDraft.trim()) onRenameSheet(activeSheet.id, renameDraft.trim());
                    setRenaming(false);
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => setRenaming(false)}
                    className="px-2 py-0.5 text-xs font-semibold border border-blue-400 rounded w-36"
                  />
                </form>
              ) : (
                <span className="text-xs font-semibold text-slate-800 tracking-wide">{activeSheet.name}</span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setRenaming(true)}
                className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Rename
              </button>
              <button
                onClick={() => setHierarchicalMode((h) => !h)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded border cursor-pointer whitespace-nowrap ${
                  hierarchicalMode ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                hierarchical
              </button>
            </div>
          </div>

          {/* Row 2: CAD Tools Toolbar */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            <button
              onClick={() => {
                setToolMode((m) => (m === 'wire' ? 'select' : 'wire'));
                setPlacingPart(null);
                setWireStart(null);
              }}
              className={`px-2 py-1 text-[11px] font-medium rounded border shrink-0 cursor-pointer ${
                toolMode === 'wire' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Wire
            </button>
            <button
              onClick={() => startPlacePart('ground')}
              className={`px-2 py-1 text-[11px] font-medium rounded border shrink-0 cursor-pointer ${
                toolMode === 'place' && placingPart?.type === 'ground'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              + Ground
            </button>
            <button
              onClick={rotateSelected}
              disabled={!selectedCompId && toolMode !== 'place'}
              className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 shrink-0 cursor-pointer"
            >
              Rotate
            </button>
            <button
              onClick={mirrorSelected}
              disabled={!selectedCompId}
              className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 shrink-0 cursor-pointer"
            >
              Mirror
            </button>
            <button
              onClick={deleteSelected}
              disabled={!selectedCompId && !selectedWireId}
              className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 shrink-0 cursor-pointer"
            >
              Delete
            </button>
            <button
              onClick={toggleDisableSelected}
              disabled={!selectedCompId}
              className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 shrink-0 cursor-pointer"
            >
              Disable
            </button>
            <button
              onClick={toggleThruSelected}
              disabled={!selectedCompId}
              className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 shrink-0 cursor-pointer"
            >
              Thru
            </button>

            <span className="h-4 w-px bg-slate-200 mx-0.5 shrink-0" />

            <button
              onClick={() => setShowVBias((v) => !v)}
              className={`px-2 py-1 text-[11px] font-medium rounded border shrink-0 cursor-pointer ${
                showVBias ? 'bg-pink-50 text-pink-800 border-pink-300' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              V bias
            </button>
            <button
              onClick={() => setShowIBias((v) => !v)}
              className={`px-2 py-1 text-[11px] font-medium rounded border shrink-0 cursor-pointer ${
                showIBias ? 'bg-rose-50 text-rose-800 border-rose-300' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              I bias
            </button>
            <button
              onClick={() => setShowNetNames((v) => !v)}
              className={`px-2 py-1 text-[11px] font-medium rounded border shrink-0 cursor-pointer ${
                showNetNames ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              Net names
            </button>

            <select
              value={activeSheet.id}
              onChange={(e) => onSelectSheet(e.target.value)}
              className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded text-slate-700 shrink-0"
              aria-label="Sheet root selector"
            >
              <option value={activeSheet.id}>Root</option>
              {project.sheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <button
              onClick={() => {
                setBiasMode((m) => (m === 'current' ? 'run_op' : 'current'));
                onRunOpBias();
              }}
              className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
              title="Run DC Operating Point (.op) for schematic bias annotations"
            >
              {biasMode === 'current' ? 'bias: current' : 'bias: run .op'}
            </button>

            <span className="h-4 w-px bg-slate-200 mx-0.5 shrink-0" />

            <button
              onClick={handleZoomFit}
              className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
            >
              Zoom Fit
            </button>
            <button
              onClick={() => setShowGrid((g) => !g)}
              className={`px-2 py-1 text-[11px] font-medium rounded border shrink-0 cursor-pointer ${
                showGrid ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              Grid
            </button>
            <button
              onClick={() => setSnapToGrid((s) => !s)}
              className={`px-2 py-1 text-[11px] font-medium rounded border shrink-0 cursor-pointer ${
                snapToGrid ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-slate-600 border-slate-300'
              }`}
            >
              Snap
            </button>

            <select
              value={gridUnit}
              onChange={(e) => setGridUnit(Number(e.target.value))}
              className="px-1.5 py-1 text-[11px] bg-white border border-slate-300 rounded text-slate-700 shrink-0"
              aria-label="Grid snap units"
            >
              <option value={10}>10 units</option>
              <option value={20}>20 units</option>
              <option value={40}>40 units</option>
            </select>

            <span className="hidden xl:inline text-[11px] text-slate-400 pl-2 whitespace-nowrap">
              wheel = zoom · drag background = pan
            </span>
          </div>
        </div>

        {/* Interactive Schematic SVG Viewport */}
        <div className="flex-1 relative min-h-0 bg-white overflow-hidden">
          <svg
            ref={svgRef}
            onPointerDown={handleSvgPointerDown}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerCancel={handleSvgPointerUp}
            onPointerLeave={handleSvgPointerUp}
            onWheel={handleWheel}
            className={`w-full h-full block touch-none ${
              toolMode === 'wire' || toolMode === 'place' ? 'cursor-crosshair' : isPanning ? 'cursor-grabbing' : 'cursor-default'
            }`}
          >
            <defs>
              <pattern
                id="schGridMinor"
                width={gridUnit * zoom}
                height={gridUnit * zoom}
                patternUnits="userSpaceOnUse"
                x={pan.x % (gridUnit * zoom)}
                y={pan.y % (gridUnit * zoom)}
              >
                <path
                  d={`M ${gridUnit * zoom} 0 L 0 0 0 ${gridUnit * zoom}`}
                  fill="none"
                  stroke="#f1f5f9"
                  strokeWidth="1"
                />
              </pattern>
              <pattern
                id="schGridMajor"
                width={gridUnit * 5 * zoom}
                height={gridUnit * 5 * zoom}
                patternUnits="userSpaceOnUse"
                x={pan.x % (gridUnit * 5 * zoom)}
                y={pan.y % (gridUnit * 5 * zoom)}
              >
                <rect width={gridUnit * 5 * zoom} height={gridUnit * 5 * zoom} fill="url(#schGridMinor)" />
                <path
                  d={`M ${gridUnit * 5 * zoom} 0 L 0 0 0 ${gridUnit * 5 * zoom}`}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
              </pattern>
            </defs>

            <rect
              data-bg="1"
              width="100%"
              height="100%"
              fill={showGrid ? 'url(#schGridMajor)' : '#ffffff'}
            />

            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* Text Notes (italic technical captions matching Screenshot 2 & 4) */}
              {activeSheet.notes.map((note) => (
                <text
                  key={note.id}
                  x={note.x}
                  y={note.y}
                  fontSize={10.5}
                  fontStyle="italic"
                  fill="#64748b"
                  className="select-none pointer-events-none"
                >
                  {note.text.split('\n').map((line, idx) => (
                    <tspan key={idx} x={note.x} dy={idx === 0 ? 0 : 15}>
                      {line}
                    </tspan>
                  ))}
                </text>
              ))}

              {/* Wires */}
              {activeSheet.wires.map((w) => {
                const isSel = selectedWireId === w.id;
                return (
                  <g key={w.id}>
                    <line
                      x1={w.x1}
                      y1={w.y1}
                      x2={w.x2}
                      y2={w.y2}
                      stroke="transparent"
                      strokeWidth={10}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedWireId(w.id);
                        setSelectedCompId(null);
                      }}
                    />
                    <line
                      x1={w.x1}
                      y1={w.y1}
                      x2={w.x2}
                      y2={w.y2}
                      stroke={isSel ? '#2563eb' : '#334155'}
                      strokeWidth={isSel ? 2.4 : 1.5}
                      strokeLinecap="round"
                      className="pointer-events-none"
                    />
                  </g>
                );
              })}

              {/* Rubberband Wire Preview */}
              {toolMode === 'wire' && wireStart && (
                <polyline
                  points={`${wireStart.x},${wireStart.y} ${cursorWorld.x},${wireStart.y} ${cursorWorld.x},${cursorWorld.y}`}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={1.6}
                  strokeDasharray="4 3"
                />
              )}

              {/* Junction Dots */}
              {junctionPoints.map((pt, idx) => (
                <circle key={idx} cx={pt.x} cy={pt.y} r={3} fill="#1e293b" className="pointer-events-none" />
              ))}

              {/* Components */}
              {activeSheet.components.map((comp) => {
                const isSel = selectedCompId === comp.id;
                const def = PART_MAP[comp.type];
                const portNum = comp.params?.PORT || comp.refDes.replace(/\D/g, '') || '1';
                const iBias =
                  showIBias && !comp.disabled && opResult
                    ? opResult.componentCurrents[comp.id.toLowerCase()] ??
                      opResult.componentCurrents[comp.refDes.toLowerCase()] ??
                      opResult.branchCurrents[comp.refDes.toLowerCase()]
                    : undefined;

                return (
                  <g
                    key={comp.id}
                    transform={`translate(${comp.x}, ${comp.y})`}
                    onPointerDown={(e) => {
                      if (toolMode !== 'select') return;
                      e.stopPropagation();
                      setSelectedCompId(comp.id);
                      setSelectedWireId(null);
                      const pt = clientToWorld(e.clientX, e.clientY);
                      dragCompRef.current = {
                        id: comp.id,
                        startX: pt.x,
                        startY: pt.y,
                        origX: comp.x,
                        origY: comp.y,
                      };
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingCompId(comp.id);
                    }}
                    className="cursor-move"
                  >
                    {/* Invisible hit target */}
                    <rect x={-38} y={-38} width={76} height={76} fill="transparent" />

                    <g transform={`rotate(${comp.rotation}) scale(${comp.mirrored ? -1 : 1}, 1)`}>
                      <SchematicSymbolGroup
                        type={comp.type}
                        disabled={comp.disabled}
                        thru={comp.thru}
                        selected={isSel}
                        portNum={portNum}
                      />
                    </g>

                    {/* RefDes & Value Labels */}
                    {comp.type !== 'ground' && (
                      <g className="pointer-events-none select-none">
                        <text
                          x={comp.rotation === 90 ? 18 : 0}
                          y={comp.rotation === 90 ? -4 : -22}
                          textAnchor={comp.rotation === 90 ? 'start' : 'middle'}
                          fontSize={10.5}
                          fontWeight={600}
                          fill={isSel ? '#2563eb' : '#1e293b'}
                        >
                          {comp.refDes}
                        </text>
                        <text
                          x={comp.rotation === 90 ? 18 : 0}
                          y={comp.rotation === 90 ? 9 : 30}
                          textAnchor={comp.rotation === 90 ? 'start' : 'middle'}
                          fontSize={9.5}
                          fill="#64748b"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {comp.value.length > 22 ? comp.value.slice(0, 22) + '…' : comp.value}
                        </text>
                      </g>
                    )}

                    {/* I Bias Annotation (red arrow + current value matching Screenshots 2 & 4) */}
                    {iBias !== undefined && Math.abs(iBias) > 1e-12 && comp.type !== 'ground' && (
                      <g transform="translate(0, 44)" className="pointer-events-none select-none">
                        <text
                          x={0}
                          y={0}
                          textAnchor="middle"
                          fontSize={9.5}
                          fontWeight={600}
                          fill="#be123c"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {iBias >= 0 ? '→ ' : '← '}
                          {formatSchematicTag(Math.abs(iBias), 'A')}
                        </text>
                      </g>
                    )}

                    {/* Show Pin Net Names if toggled */}
                    {showNetNames &&
                      def?.pins.map((pin) => {
                        const net = connectivity.pinNetMap.get(`${comp.id}:${pin.id}`);
                        if (!net || net === '0') return null;
                        const wp = getPinWorldPosition(comp, pin.dx, pin.dy);
                        return (
                          <text
                            key={pin.id}
                            x={wp.x - comp.x}
                            y={wp.y - comp.y - 6}
                            fontSize={8.5}
                            fill="#0369a1"
                            textAnchor="middle"
                            fontFamily="JetBrains Mono, monospace"
                            className="pointer-events-none"
                          >
                            {net}
                          </text>
                        );
                      })}
                  </g>
                );
              })}

              {/* Net Labels */}
              {activeSheet.labels.map((lbl) => (
                <g key={lbl.id} transform={`translate(${lbl.x}, ${lbl.y})`} className="pointer-events-none select-none">
                  <rect
                    x={-lbl.name.length * 3.5 - 5}
                    y={-15}
                    width={lbl.name.length * 7 + 10}
                    height={14}
                    rx={2}
                    fill="#f8fafc"
                    stroke="#94a3b8"
                    strokeWidth={0.9}
                  />
                  <text
                    x={0}
                    y={-5}
                    textAnchor="middle"
                    fontSize={9.5}
                    fontWeight={600}
                    fill="#334155"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {lbl.name}
                  </text>
                </g>
              ))}

              {/* V Bias Node Voltage Tags (pink/magenta rounded boxes matching Screenshots 2 & 4) */}
              {nodeBiasTags.map((tag) => {
                const txt = formatSchematicTag(tag.val, 'V');
                const w = Math.max(30, txt.length * 6.5 + 8);
                return (
                  <g key={tag.net} transform={`translate(${tag.x}, ${tag.y})`} className="pointer-events-none select-none">
                    <rect
                      x={-w / 2}
                      y={-12}
                      width={w}
                      height={15}
                      rx={3}
                      fill="#fdf2f8"
                      stroke="#db2777"
                      strokeWidth={0.9}
                    />
                    <text
                      x={0}
                      y={-1}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontWeight={600}
                      fill="#9d174d"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {txt}
                    </text>
                  </g>
                );
              })}

              {/* Ghost Part Preview during Place Mode */}
              {toolMode === 'place' && placingPart && (
                <g
                  transform={`translate(${cursorWorld.x}, ${cursorWorld.y}) rotate(${placingRot})`}
                  opacity={0.55}
                  className="pointer-events-none"
                >
                  <SchematicSymbolGroup type={placingPart.type} />
                </g>
              )}
            </g>
          </svg>

          {/* Active Placement / Wire Hint Pill */}
          {(toolMode === 'place' || toolMode === 'wire') && (
            <div className="absolute top-2.5 left-1/2 -translate-x-1/2 bg-slate-900/90 text-white text-[11px] px-3 py-1 rounded shadow-sm flex items-center gap-2">
              <span>
                {toolMode === 'wire'
                  ? wireStart
                    ? 'Click destination to finish wire · Esc to cancel'
                    : 'Click start point to draw wire · Esc to exit'
                  : `Placing ${PART_MAP[placingPart?.type || 'resistor']?.name} · Press R to rotate · Esc to cancel`}
              </span>
              <button
                onClick={() => {
                  setToolMode('select');
                  setPlacingPart(null);
                  setWireStart(null);
                }}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Selected Component Quick Floating Bar */}
          {selectedCompId && !editingComp && (
            <div className="absolute bottom-2.5 right-3 bg-white border border-slate-300 rounded shadow-sm px-2.5 py-1 flex items-center gap-2 text-xs">
              <span className="font-mono font-semibold text-slate-800">
                {activeSheet.components.find((c) => c.id === selectedCompId)?.refDes}
              </span>
              <span className="text-slate-400">·</span>
              <button
                onClick={() => setEditingCompId(selectedCompId)}
                className="text-blue-600 hover:underline font-medium cursor-pointer"
              >
                Edit parameters
              </button>
            </div>
          )}
        </div>

        {/* Resizable Bottom SPICE Netlist Panel */}
        <div style={{ height: netlistHeight }} className="bg-white border-t border-slate-200 flex flex-col shrink-0">
          {/* Resize Handle */}
          <div
            onPointerDown={(e) => {
              resizingNetlistRef.current = { startY: e.clientY, origH: netlistHeight };
            }}
            className="h-2.5 bg-slate-100 hover:bg-blue-100 border-b border-slate-200 flex items-center justify-center cursor-ns-resize touch-none"
            title="Drag to resize SPICE netlist panel"
          >
            <span className="w-10 h-1 rounded-full bg-slate-300" />
          </div>

          <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-200 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-800">SPICE netlist</span>
              {project.rawNetlistOverride !== null && (
                <span className="text-[11px] text-amber-700 font-medium">Custom raw netlist active</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {project.rawNetlistOverride !== null && (
                <button
                  onClick={() => onSetRawNetlist(null)}
                  className="px-2 py-0.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                >
                  Revert to schematic
                </button>
              )}
              <button
                onClick={() => {
                  if (project.rawNetlistOverride === null) {
                    onSetRawNetlist(generatedNetlist);
                  } else {
                    onSetRawNetlist(null);
                  }
                }}
                className={`px-2.5 py-0.5 text-[11px] font-medium rounded border cursor-pointer ${
                  project.rawNetlistOverride !== null
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {project.rawNetlistOverride !== null ? 'Sync from schematic' : 'Edit raw netlist'}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {project.rawNetlistOverride !== null ? (
              <textarea
                value={project.rawNetlistOverride}
                onChange={(e) => onSetRawNetlist(e.target.value)}
                spellCheck={false}
                className="w-full h-full p-3 font-mono text-[11.5px] leading-relaxed text-slate-800 bg-white resize-none focus:outline-none"
              />
            ) : (
              <pre className="w-full h-full p-3 font-mono text-[11.5px] leading-relaxed text-slate-800 overflow-auto whitespace-pre">
                {generatedNetlist}
              </pre>
            )}
          </div>
        </div>
      </div>

      {/* Component Parameter Editor Modal */}
      {editingComp && (
        <ComponentEditorModal
          component={editingComp}
          models={project.models}
          onClose={() => setEditingCompId(null)}
          onSave={(updated) => {
            onUpdateSheet((s) => ({
              ...s,
              components: s.components.map((c) => (c.id === updated.id ? updated : c)),
            }));
            setEditingCompId(null);
          }}
        />
      )}
    </div>
  );
};

interface ComponentEditorModalProps {
  component: SchematicComponent;
  models: SpiceModelDef[];
  onClose: () => void;
  onSave: (updated: SchematicComponent) => void;
}

const ComponentEditorModal: React.FC<ComponentEditorModalProps> = ({ component, models, onClose, onSave }) => {
  const [refDes, setRefDes] = useState(component.refDes);
  const [value, setValue] = useState(component.value);
  const [model, setModel] = useState(component.model || '');
  const [disabled, setDisabled] = useState(Boolean(component.disabled));
  const [thru, setThru] = useState(Boolean(component.thru));

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-lg w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-slate-50">
          <h3 className="text-sm font-semibold text-slate-900">Edit Component · {component.refDes}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              ...component,
              refDes: refDes.trim() || component.refDes,
              value: value.trim() || component.value,
              model: model.trim() || undefined,
              disabled,
              thru,
            });
          }}
          className="p-4 space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reference Designator</label>
            <input
              value={refDes}
              onChange={(e) => setRefDes(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              SPICE Value / Waveform (e.g. 10k, 100n, SIN(0 0.08 14.1Meg), DC 50)
            </label>
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:border-blue-500"
            />
          </div>
          {models.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SPICE Model / Subcircuit (optional)</label>
              <select
                value={model}
                onChange={(e) => {
                  setModel(e.target.value);
                  if (e.target.value) setValue(e.target.value);
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
              >
                <option value="">-- None / Use Value --</option>
                {models.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name} ({m.kind})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={disabled}
                onChange={(e) => {
                  setDisabled(e.target.checked);
                  if (e.target.checked) setThru(false);
                }}
              />
              Disable (red X)
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={thru}
                onChange={(e) => {
                  setThru(e.target.checked);
                  if (e.target.checked) setDisabled(false);
                }}
              />
              Thru (short)
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 cursor-pointer"
            >
              Apply
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

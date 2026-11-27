import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { parseSpiceNetlist } from '../engine/netlistParser';
import { runFullSimulation } from '../engine/solver';
import { SpiceModelDef } from '../types/spice';

interface ModelsWorkspaceProps {
  models: SpiceModelDef[];
  onUpdateModel: (model: SpiceModelDef) => void;
  onAddModel: (model: SpiceModelDef) => void;
}

export const ModelsWorkspace: React.FC<ModelsWorkspaceProps> = ({ models, onUpdateModel, onAddModel }) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(models[0]?.id || '');
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newName, setNewName] = useState('CUSTOM_NPN');
  const [newKind, setNewKind] = useState<SpiceModelDef['kind']>('NPN');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) => m.name.toLowerCase().includes(q) || m.kind.toLowerCase().includes(q) || (m.description || '').toLowerCase().includes(q)
    );
  }, [models, search]);

  const selectedModel = models.find((m) => m.id === selectedId) || filtered[0] || null;

  // Real MNA Curve Tracer computed from the SPICE model equations
  const ivCurves = useMemo(() => {
    if (!selectedModel) return [];
    const curves: Array<{ label: string; color: string; pts: Array<{ x: number; y: number }> }> = [];
    const colors = ['#1d4ed8', '#059669', '#d97706', '#dc2626'];

    if (selectedModel.kind === 'D') {
      const pts: Array<{ x: number; y: number }> = [];
      for (let v = -2; v <= 1.2; v += 0.1) {
        const net = `* diode test\nV1 in 0 DC ${v}\nD1 in 0 ${selectedModel.name}\n${selectedModel.rawText}\n.op\n.end`;
        const res = runFullSimulation(parseSpiceNetlist(net), 'all');
        const id = res.op?.componentCurrents['d1'] ?? 0;
        pts.push({ x: v, y: id * 1000 });
      }
      curves.push({ label: 'Id (mA)', color: colors[0], pts });
    } else if (selectedModel.kind === 'NPN' || selectedModel.kind === 'PNP') {
      const s = selectedModel.kind === 'PNP' ? -1 : 1;
      const ibSteps = [10e-6, 30e-6, 60e-6, 100e-6];
      ibSteps.forEach((ib, idx) => {
        const pts: Array<{ x: number; y: number }> = [];
        for (let vce = 0; vce <= 12; vce += 1.0) {
          const net = `* bjt test\nVce c 0 DC ${s * vce}\nIb 0 b DC ${s * ib}\nQ1 c b 0 ${selectedModel.name}\n${selectedModel.rawText}\n.op\n.end`;
          const res = runFullSimulation(parseSpiceNetlist(net), 'all');
          const ic = Math.abs(res.op?.componentCurrents['q1'] ?? 0);
          pts.push({ x: vce, y: ic * 1000 });
        }
        curves.push({ label: `Ib=${Math.round(ib * 1e6)}µA`, color: colors[idx % colors.length], pts });
      });
    } else if (selectedModel.kind === 'NMOS' || selectedModel.kind === 'PMOS' || selectedModel.name.includes('MRF')) {
      const vgsSteps = [2.5, 3.0, 3.5, 4.0];
      vgsSteps.forEach((vgs, idx) => {
        const pts: Array<{ x: number; y: number }> = [];
        for (let vds = 0; vds <= 24; vds += 2) {
          const callLine =
            selectedModel.kind === 'SUBCKT'
              ? `XQ1 d g 0 ${selectedModel.name}`
              : `M1 d g 0 0 ${selectedModel.name}`;
          const net = `* mos test\nVds d 0 DC ${vds}\nVgs g 0 DC ${vgs}\n${callLine}\n${selectedModel.rawText}\n.op\n.end`;
          const res = runFullSimulation(parseSpiceNetlist(net), 'all');
          const id = Math.abs(res.op?.branchCurrents['vds'] ?? 0);
          pts.push({ x: vds, y: id });
        }
        curves.push({ label: `Vgs=${vgs}V`, color: colors[idx % colors.length], pts });
      });
    }
    return curves;
  }, [selectedModel]);

  const allY = ivCurves.flatMap((c) => c.pts.map((p) => p.y));
  const yMin = allY.length ? Math.min(0, ...allY) : 0;
  const yMax = allY.length ? Math.max(1e-3, ...allY) * 1.1 : 10;
  const allX = ivCurves.flatMap((c) => c.pts.map((p) => p.x));
  const xMin = allX.length ? Math.min(...allX) : 0;
  const xMax = allX.length ? Math.max(...allX) : 10;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-50 flex-col md:flex-row">
      {/* Left Models List */}
      <aside className="w-full md:w-72 border-b md:border-b-0 md:border-r border-slate-200 bg-white flex flex-col max-h-60 md:max-h-none shrink-0">
        <div className="p-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">SPICE Models &amp; Subcircuits</span>
          <button
            onClick={() => setNewModalOpen(true)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            New
          </button>
        </div>
        <div className="p-2 border-b border-slate-200">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter models..."
              className="w-full pl-7 pr-2 py-1 text-xs border border-slate-300 rounded focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {filtered.map((m) => (
            <button
              key={m.id}
              onClick={() => setSelectedId(m.id)}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs text-left cursor-pointer ${
                selectedModel?.id === m.id ? 'bg-blue-50 text-blue-800 border border-blue-200 font-semibold' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span className="font-mono truncate">{m.name}</span>
              <span className="text-[10px] font-mono text-slate-400 ml-2">{m.kind}</span>
            </button>
          ))}
        </div>
      </aside>

      {/* Right Model Editor + Live Curve Tracer */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 p-3 gap-3 overflow-y-auto">
        {selectedModel ? (
          <>
            <div className="bg-white border border-slate-200 rounded p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 font-mono">{selectedModel.name}</h2>
                  <p className="text-xs text-slate-500">{selectedModel.description || `${selectedModel.kind} SPICE card`}</p>
                </div>
                <span className="text-xs font-mono text-slate-600">
                  {selectedModel.category} · {selectedModel.kind}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">SPICE .model / .subckt definition</label>
                <textarea
                  value={selectedModel.rawText}
                  onChange={(e) => onUpdateModel({ ...selectedModel, rawText: e.target.value })}
                  rows={8}
                  spellCheck={false}
                  className="w-full p-2.5 font-mono text-xs border border-slate-300 rounded bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {ivCurves.length > 0 && (
              <div className="bg-white border border-slate-200 rounded p-3 flex-1 min-h-[260px] flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-800">
                    MNA Curve Tracer ({selectedModel.kind === 'D' ? 'Id vs Vd' : selectedModel.kind === 'NPN' || selectedModel.kind === 'PNP' ? 'Ic (mA) vs Vce (V)' : 'Id (A) vs Vds (V)'})
                  </span>
                  <div className="flex items-center gap-3 text-[11px] font-mono">
                    {ivCurves.map((c) => (
                      <span key={c.label} className="inline-flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: c.color }} />
                        {c.label}
                      </span>
                    ))}
                  </div>
                </div>

                <svg viewBox="0 0 600 240" className="w-full h-56 select-none">
                  <rect x={54} y={14} width={526} height={194} fill="#ffffff" stroke="#cbd5e1" />
                  {ivCurves.map((c) => {
                    const pts = c.pts.map((p) => {
                      const px = 54 + ((p.x - xMin) / Math.max(1e-9, xMax - xMin)) * 526;
                      const py = 14 + 194 - ((p.y - yMin) / Math.max(1e-9, yMax - yMin)) * 194;
                      return `${px.toFixed(1)},${py.toFixed(1)}`;
                    });
                    return <polyline key={c.label} points={pts.join(' ')} fill="none" stroke={c.color} strokeWidth={1.8} />;
                  })}
                  <text x={48} y={22} textAnchor="end" fontSize={9.5} fill="#64748b" fontFamily="monospace">
                    {yMax.toPrecision(3)}
                  </text>
                  <text x={48} y={208} textAnchor="end" fontSize={9.5} fill="#64748b" fontFamily="monospace">
                    {yMin.toPrecision(3)}
                  </text>
                  <text x={54} y={224} fontSize={9.5} fill="#64748b" fontFamily="monospace">
                    {xMin} V
                  </text>
                  <text x={580} y={224} textAnchor="end" fontSize={9.5} fill="#64748b" fontFamily="monospace">
                    {xMax} V
                  </text>
                </svg>
              </div>
            )}
          </>
        ) : (
          <div className="text-xs text-slate-500">Select a SPICE model to inspect or edit.</div>
        )}
      </div>

      {newModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg shadow-lg w-full max-w-sm p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Create New SPICE Model</h3>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Model Name</label>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Device Type</label>
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as SpiceModelDef['kind'])}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
              >
                <option value="NPN">NPN BJT</option>
                <option value="PNP">PNP BJT</option>
                <option value="NMOS">NMOSFET</option>
                <option value="PMOS">PMOSFET</option>
                <option value="D">Diode</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setNewModalOpen(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const id = `m_${Date.now()}`;
                  const template =
                    newKind === 'D'
                      ? `.model ${newName} D(IS=1e-14 N=1 RS=0.5 CJO=10p BV=50)`
                      : newKind === 'NMOS' || newKind === 'PMOS'
                      ? `.model ${newName} ${newKind}(VTO=2.0 KP=1.5 LAMBDA=0.01 CGS=50p CGD=15p)`
                      : `.model ${newName} ${newKind}(IS=1e-14 BF=150 VAF=80 CJE=5p CJC=3p TF=0.3n)`;
                  onAddModel({
                    id,
                    name: newName.trim() || 'CUSTOM',
                    kind: newKind,
                    category: newKind === 'D' ? 'Diodes' : 'Transistors',
                    rawText: template,
                    params: {},
                    description: 'User-defined SPICE model',
                  });
                  setSelectedId(id);
                  setNewModalOpen(false);
                }}
                className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

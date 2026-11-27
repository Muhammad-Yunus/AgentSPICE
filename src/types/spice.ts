export type CompatMode = 'all' | 'ltspice_pspice' | 'ngspice' | 'qucs_rf';

export type MainTab = 'schematic' | 'models' | 'plots' | 'console';

export type PartKind =
  | 'resistor'
  | 'resistor_iec'
  | 'var_resistor'
  | 'potentiometer'
  | 'thermistor_ntc'
  | 'thermistor_ptc'
  | 'capacitor'
  | 'capacitor_pol'
  | 'var_capacitor'
  | 'capacitor_esr'
  | 'inductor'
  | 'var_inductor'
  | 'inductor_dcr'
  | 'ferrite_bead'
  | 'crystal'
  | 'fuse'
  | 'vsource_dc'
  | 'vsource_ac'
  | 'vsource_sin'
  | 'vsource_pulse'
  | 'isource_dc'
  | 'isource_sin'
  | 'isource_pulse'
  | 'vcvs'
  | 'vccs'
  | 'cccs'
  | 'ccvs'
  | 'behavioral_v'
  | 'behavioral_i'
  | 'diode'
  | 'schottky'
  | 'zener'
  | 'varactor'
  | 'npn'
  | 'pnp'
  | 'nmos'
  | 'pmos'
  | 'ldmos'
  | 'njfet'
  | 'opamp'
  | 'rf_port'
  | 'transformer_ct'
  | 'transformer_2w'
  | 'tline'
  | 'ground'
  | 'net_port';

export interface PinDef {
  id: string;
  name: string;
  dx: number; // relative to component center in grid units (1 unit = 1px in world coords, base grid = 20)
  dy: number;
}

export interface PartDefinition {
  type: PartKind;
  name: string;
  category: 'Passives' | 'Voltage sources' | 'Current sources' | 'Controlled & behavioural' | 'Diodes' | 'Transistors' | 'Op-Amps & ICs' | 'RF & S-Parameter';
  librarySection: 'Generic parts' | 'Default library';
  subCategory?: string;
  prefix: string;
  defaultValue: string;
  defaultModel?: string;
  defaultParams?: Record<string, string>;
  pins: PinDef[];
  description: string;
}

export interface SchematicComponent {
  id: string;
  type: PartKind;
  refDes: string;
  value: string;
  model?: string;
  spiceLine?: string;
  params?: Record<string, string>;
  x: number;
  y: number;
  rotation: number; // 0, 90, 180, 270
  mirrored?: boolean;
  disabled?: boolean;
  thru?: boolean;
  labelOffset?: { dx: number; dy: number };
}

export interface WireSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface NetLabel {
  id: string;
  name: string;
  x: number;
  y: number;
  style?: 'flag' | 'plain' | 'supply';
}

export interface TextNote {
  id: string;
  x: number;
  y: number;
  text: string;
}

export interface SchematicSheet {
  id: string;
  name: string;
  components: SchematicComponent[];
  wires: WireSegment[];
  labels: NetLabel[];
  notes: TextNote[];
  analysisDirectives: string[];
}

export interface SpiceModelDef {
  id: string;
  name: string;
  kind: 'D' | 'NPN' | 'PNP' | 'NMOS' | 'PMOS' | 'NJF' | 'PJF' | 'SUBCKT';
  category: string;
  rawText: string;
  params: Record<string, number>;
  description?: string;
}

export interface ProjectState {
  id: string;
  name: string;
  compatMode: CompatMode;
  sheets: SchematicSheet[];
  activeSheetId: string;
  models: SpiceModelDef[];
  rawNetlistOverride: string | null;
  expressions: ScalarExpression[];
}

export interface OperatingPointResult {
  converged: boolean;
  iterations: number;
  temperature: number;
  nodeVoltages: Record<string, number>;
  branchCurrents: Record<string, number>;
  componentCurrents: Record<string, number>;
  powerDissipation: Record<string, number>;
}

export interface TransientResult {
  time: number[];
  vectors: Record<string, number[]>;
  dt: number;
  tstart: number;
  tstop: number;
}

export interface ACResult {
  freq: number[];
  complexVectors: Record<string, { re: number[]; im: number[] }>;
}

export interface SParamResult {
  freq: number[];
  z0: number;
  s11: { re: number[]; im: number[] };
  s21: { re: number[]; im: number[] };
  s12: { re: number[]; im: number[] };
  s22: { re: number[]; im: number[] };
  kFactor: number[];
  deltaMag: number[];
  vswr1: number[];
  vswr2: number[];
  msgMagDb: number[];
  zinRe: number[];
  zinIm: number[];
}

export interface FFTResult {
  freq: number[];
  magDb: number[];
  magDbm: number[];
  phaseDeg: number[];
  sourceVector: string;
  windowType: 'hann' | 'hamming' | 'blackman' | 'rect';
  fundamentalFreq: number;
  thdPercent: number;
  sfdrDbc: number;
  harmonics: Array<{ order: number; freq: number; ampV: number; dBc: number; dBm: number }>;
}

export interface NonlinearSweepResult {
  pinDbm: number[];
  poutDbm: number[];
  gainDb: number[];
  amPmDeg: number[];
  iddMa: number[];
  paePercent: number[];
  h1Dbm: number[];
  h2Dbm: number[];
  h3Dbm: number[];
  h4Dbm: number[];
  h5Dbm: number[];
  p1dbIn: number | null;
  p1dbOut: number | null;
}

export interface TempSweepResult {
  tempC: number[];
  vectors: Record<string, number[]>;
}

export interface OscSweepResult {
  vctrl: number[];
  freqHz: number[];
  vpp: number[];
  kvcoHzPerV: number[];
}

export interface SimulationResults {
  timestamp: string;
  circuitTitle: string;
  op: OperatingPointResult | null;
  tran: TransientResult | null;
  ac: ACResult | null;
  sp: SParamResult | null;
  fft: FFTResult | null;
  nonlinear: NonlinearSweepResult | null;
  tempSweep: TempSweepResult | null;
  oscSweep: OscSweepResult | null;
  consoleLog: string;
  elapsedMs: number;
  error?: string;
}

export type ResultDatasetKey =
  | 'op'
  | 'tran'
  | 'ac'
  | 'sp'
  | 'fft'
  | 'nonlinear'
  | 'temp'
  | 'osc';

export type PlotStyle = 'line' | 'markers' | 'line_markers' | 'stem' | 'smith' | 'polar';

export interface TraceSpec {
  id: string;
  xResult: ResultDatasetKey;
  xQuantity: string;
  xUnits: string;
  yResult: ResultDatasetKey;
  yQuantity: string;
  yUnits: string;
  yAxis: 'left' | 'right';
  pane: number; // 1-based pane index
  style: PlotStyle;
  color: string;
  visible: boolean;
}

export type PlotCellId = 'R1,C1' | 'R1,C2' | 'R2,C1' | 'R2,C2';
export type PlotLayoutMode = '1x1' | '2x1' | '1x2' | '2x2';

export interface PlotDisplay {
  id: string;
  title: string;
  kind: 'xy' | 'op_table' | 'smith';
  cell: PlotCellId | null;
  traces: TraceSpec[];
  logX?: boolean;
  logY?: boolean;
  panes?: number;
}

export interface PlotMarker {
  id: string;
  plotId: string;
  traceId: string;
  label: string;
  x: number;
  y: number;
}

export interface ScalarExpression {
  id: string;
  name: string;
  expr: string;
}

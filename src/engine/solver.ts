import {
  ACResult,
  FFTResult,
  NonlinearSweepResult,
  OperatingPointResult,
  OscSweepResult,
  SimulationResults,
  SParamResult,
  TempSweepResult,
  TransientResult,
} from '../types/spice';
import { ParsedCircuit, ParsedElement, ParsedModel, WaveformSpec } from './netlistParser';
import { evalSpiceExpr, formatEng } from './units';

const K_BOLTZ = 1.380649e-23;
const Q_ELEC = 1.602176634e-19;

function vtAtTemp(tempC: number): number {
  return (K_BOLTZ * (tempC + 273.15)) / Q_ELEC;
}

function pnjlim(vNew: number, vOld: number, vt: number, vcrit: number): number {
  if (vNew > vcrit && Math.abs(vNew - vOld) > 2 * vt) {
    if (vOld > 0) {
      const arg = 1 + (vNew - vOld) / vt;
      if (arg > 0) {
        return vOld + vt * Math.log(arg);
      }
      return vcrit;
    }
    return vt * Math.log(Math.max(1e-12, vNew / vt));
  }
  return vNew;
}

function safeExp(x: number): number {
  if (x > 38) {
    const e38 = Math.exp(38);
    return e38 * (1 + (x - 38));
  }
  if (x < -60) return Math.exp(-60);
  return Math.exp(x);
}

function solveRealLinear(A: Float64Array, b: Float64Array, n: number): Float64Array | null {
  // Gaussian elimination with partial pivoting on flat n x n matrix
  const mat = new Float64Array(A);
  const rhs = new Float64Array(b);

  for (let k = 0; k < n; k++) {
    let maxRow = k;
    let maxVal = Math.abs(mat[k * n + k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.abs(mat[i * n + k]);
      if (v > maxVal) {
        maxVal = v;
        maxRow = i;
      }
    }
    if (maxVal < 1e-18) {
      // Singular pivot -> inject minimal regularization
      mat[k * n + k] += 1e-12;
    }
    if (maxRow !== k) {
      for (let j = k; j < n; j++) {
        const tmp = mat[k * n + j];
        mat[k * n + j] = mat[maxRow * n + j];
        mat[maxRow * n + j] = tmp;
      }
      const tr = rhs[k];
      rhs[k] = rhs[maxRow];
      rhs[maxRow] = tr;
    }

    const pivot = mat[k * n + k];
    if (Math.abs(pivot) < 1e-24) return null;

    for (let i = k + 1; i < n; i++) {
      const factor = mat[i * n + k] / pivot;
      if (factor === 0) continue;
      for (let j = k + 1; j < n; j++) {
        mat[i * n + j] -= factor * mat[k * n + j];
      }
      rhs[i] -= factor * rhs[k];
    }
  }

  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = rhs[i];
    for (let j = i + 1; j < n; j++) {
      sum -= mat[i * n + j] * x[j];
    }
    x[i] = sum / mat[i * n + i];
    if (!Number.isFinite(x[i])) x[i] = 0;
  }
  return x;
}

function solveComplexLinear(
  reA: Float64Array,
  imA: Float64Array,
  reB: Float64Array,
  imB: Float64Array,
  n: number
): { re: Float64Array; im: Float64Array } {
  const mr = new Float64Array(reA);
  const mi = new Float64Array(imA);
  const br = new Float64Array(reB);
  const bi = new Float64Array(imB);

  for (let k = 0; k < n; k++) {
    let maxRow = k;
    let maxMag = mr[k * n + k] * mr[k * n + k] + mi[k * n + k] * mi[k * n + k];
    for (let i = k + 1; i < n; i++) {
      const mag = mr[i * n + k] * mr[i * n + k] + mi[i * n + k] * mi[i * n + k];
      if (mag > maxMag) {
        maxMag = mag;
        maxRow = i;
      }
    }
    if (maxMag < 1e-24) {
      mr[k * n + k] += 1e-12;
    }
    if (maxRow !== k) {
      for (let j = k; j < n; j++) {
        let tmp = mr[k * n + j];
        mr[k * n + j] = mr[maxRow * n + j];
        mr[maxRow * n + j] = tmp;
        tmp = mi[k * n + j];
        mi[k * n + j] = mi[maxRow * n + j];
        mi[maxRow * n + j] = tmp;
      }
      let tb = br[k];
      br[k] = br[maxRow];
      br[maxRow] = tb;
      tb = bi[k];
      bi[k] = bi[maxRow];
      bi[maxRow] = tb;
    }

    const pr = mr[k * n + k];
    const pi = mi[k * n + k];
    const pDen = pr * pr + pi * pi || 1e-24;

    for (let i = k + 1; i < n; i++) {
      const ar = mr[i * n + k];
      const ai = mi[i * n + k];
      const fr = (ar * pr + ai * pi) / pDen;
      const fi = (ai * pr - ar * pi) / pDen;
      if (fr === 0 && fi === 0) continue;
      for (let j = k + 1; j < n; j++) {
        const kr = mr[k * n + j];
        const ki = mi[k * n + j];
        mr[i * n + j] -= fr * kr - fi * ki;
        mi[i * n + j] -= fr * ki + fi * kr;
      }
      const bkr = br[k];
      const bki = bi[k];
      br[i] -= fr * bkr - fi * bki;
      bi[i] -= fr * bki + fi * bkr;
    }
  }

  const xr = new Float64Array(n);
  const xi = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sr = br[i];
    let si = bi[i];
    for (let j = i + 1; j < n; j++) {
      const ar = mr[i * n + j];
      const ai = mi[i * n + j];
      sr -= ar * xr[j] - ai * xi[j];
      si -= ar * xi[j] + ai * xr[j];
    }
    const pr = mr[i * n + i];
    const pi = mi[i * n + i];
    const pDen = pr * pr + pi * pi || 1e-24;
    xr[i] = (sr * pr + si * pi) / pDen;
    xi[i] = (si * pr - sr * pi) / pDen;
  }
  return { re: xr, im: xi };
}

function evalWaveform(wf: WaveformSpec | undefined, dcVal: number, t: number): number {
  if (!wf) return dcVal;
  if (wf.kind === 'SIN') {
    const [vo = 0, va = 0, freq = 1e3, td = 0, theta = 0, phi = 0] = wf.params;
    if (t < td) return vo + va * Math.sin((phi * Math.PI) / 180);
    const dt = t - td;
    return vo + va * Math.exp(-theta * dt) * Math.sin(2 * Math.PI * freq * dt + (phi * Math.PI) / 180);
  }
  if (wf.kind === 'PULSE') {
    const [v1 = 0, v2 = 5, td = 0, tr = 1e-9, tf = 1e-9, pw = 5e-4, per = 1e-3] = wf.params;
    if (t < td) return v1;
    const period = Math.max(1e-12, per);
    const tau = (t - td) % period;
    const tRise = Math.max(1e-13, tr);
    const tFall = Math.max(1e-13, tf);
    if (tau < tRise) return v1 + ((v2 - v1) * tau) / tRise;
    if (tau < tRise + pw) return v2;
    if (tau < tRise + pw + tFall) return v2 - ((v2 - v1) * (tau - tRise - pw)) / tFall;
    return v1;
  }
  if (wf.kind === 'PWL' && wf.pwlPairs && wf.pwlPairs.length > 0) {
    const pairs = wf.pwlPairs;
    if (t <= pairs[0][0]) return pairs[0][1];
    for (let i = 1; i < pairs.length; i++) {
      if (t <= pairs[i][0]) {
        const [t0, v0] = pairs[i - 1];
        const [t1, v1] = pairs[i];
        const frac = (t - t0) / Math.max(1e-15, t1 - t0);
        return v0 + frac * (v1 - v0);
      }
    }
    return pairs[pairs.length - 1][1];
  }
  if (wf.kind === 'EXP') {
    const [v1 = 0, v2 = 5, td1 = 0, tau1 = 1e-6, td2 = 1e-5, tau2 = 2e-6] = wf.params;
    if (t < td1) return v1;
    if (t < td2) return v1 + (v2 - v1) * (1 - Math.exp(-(t - td1) / Math.max(1e-12, tau1)));
    return (
      v1 +
      (v2 - v1) * (1 - Math.exp(-(t - td1) / Math.max(1e-12, tau1))) +
      (v1 - v2) * (1 - Math.exp(-(t - td2) / Math.max(1e-12, tau2)))
    );
  }
  return dcVal;
}

interface InternalCircuit {
  nodeNames: string[]; // 1..N (0 is ground -> index -1)
  nodeIndex: Record<string, number>;
  elements: ParsedElement[];
  models: Record<string, ParsedModel>;
  branchElements: Array<{ el: ParsedElement; branchIdx: number }>; // V, L, E, H, B(V), T_port1, T_port2
  branchById: Record<string, number>;
  inductorIndexById: Record<string, number>;
  mutualPairs: Array<{ idx1: number; idx2: number; m: number }>;
  totalDim: number;
  numNodes: number;
}

function buildInternalCircuit(parsed: ParsedCircuit): InternalCircuit {
  const nodeSet = new Set<string>(parsed.nodes.filter((n) => n !== '0'));
  const expandedElements: ParsedElement[] = [];

  // Create internal nodes for diodes/BJTs/MOSFETs with parasitic Rs/Rb/Rc/Re/Rg/Rd
  for (const el of parsed.elements) {
    if (el.kind === 'D') {
      const mod = el.modelName ? parsed.models[el.modelName] : undefined;
      const rs = mod?.params.RS ?? el.params.RS ?? 0;
      if (rs > 1e-4) {
        const intNode = `${el.id}.anode_i`;
        nodeSet.add(intNode);
        expandedElements.push({ id: `${el.id}_rs`, kind: 'R', nodes: [el.nodes[0], intNode], value: rs, params: {} });
        expandedElements.push({ ...el, nodes: [intNode, el.nodes[1]] });
        continue;
      }
    }
    if (el.kind === 'Q') {
      const mod = el.modelName ? parsed.models[el.modelName] : undefined;
      const rc = mod?.params.RC ?? 0;
      const rb = mod?.params.RB ?? 0;
      const re = mod?.params.RE ?? 0;
      let [nc, nb, ne] = el.nodes;
      if (rc > 1e-4) {
        const ci = `${el.id}.ci`;
        nodeSet.add(ci);
        expandedElements.push({ id: `${el.id}_rc`, kind: 'R', nodes: [nc, ci], value: rc, params: {} });
        nc = ci;
      }
      if (rb > 1e-4) {
        const bi = `${el.id}.bi`;
        nodeSet.add(bi);
        expandedElements.push({ id: `${el.id}_rb`, kind: 'R', nodes: [nb, bi], value: rb, params: {} });
        nb = bi;
      }
      if (re > 1e-4) {
        const ei = `${el.id}.ei`;
        nodeSet.add(ei);
        expandedElements.push({ id: `${el.id}_re`, kind: 'R', nodes: [ne, ei], value: re, params: {} });
        ne = ei;
      }
      expandedElements.push({ ...el, nodes: [nc, nb, ne] });
      continue;
    }
    if (el.kind === 'M') {
      const mod = el.modelName ? parsed.models[el.modelName] : undefined;
      const rd = mod?.params.RD ?? 0;
      const rg = mod?.params.RG ?? 0;
      const rs = mod?.params.RS ?? 0;
      let [nd, ng, ns, nb] = el.nodes;
      if (rd > 1e-4) {
        const di = `${el.id}.di`;
        nodeSet.add(di);
        expandedElements.push({ id: `${el.id}_rd`, kind: 'R', nodes: [nd, di], value: rd, params: {} });
        nd = di;
      }
      if (rg > 1e-4) {
        const gi = `${el.id}.gi`;
        nodeSet.add(gi);
        expandedElements.push({ id: `${el.id}_rg`, kind: 'R', nodes: [ng, gi], value: rg, params: {} });
        ng = gi;
      }
      if (rs > 1e-4) {
        const si = `${el.id}.si`;
        nodeSet.add(si);
        expandedElements.push({ id: `${el.id}_rs`, kind: 'R', nodes: [ns, si], value: rs, params: {} });
        ns = si;
      }
      expandedElements.push({ ...el, nodes: [nd, ng, ns, nb] });
      continue;
    }
    expandedElements.push(el);
  }

  const nodeNames = Array.from(nodeSet);
  const nodeIndex: Record<string, number> = { '0': -1 };
  nodeNames.forEach((n, idx) => {
    nodeIndex[n] = idx;
  });

  const numNodes = nodeNames.length;
  const branchElements: Array<{ el: ParsedElement; branchIdx: number }> = [];
  const branchById: Record<string, number> = {};
  const inductorIndexById: Record<string, number> = {};

  let nextBranch = numNodes;
  for (const el of expandedElements) {
    if (
      el.kind === 'V' ||
      el.kind === 'L' ||
      el.kind === 'E' ||
      el.kind === 'H' ||
      (el.kind === 'B' && el.bMode === 'V')
    ) {
      branchById[el.id] = nextBranch;
      if (el.kind === 'L') inductorIndexById[el.id] = branchElements.length;
      branchElements.push({ el, branchIdx: nextBranch });
      nextBranch++;
    }
  }

  const mutualPairs: Array<{ idx1: number; idx2: number; m: number }> = [];
  for (const el of expandedElements) {
    if (el.kind === 'K' && el.inductor1 && el.inductor2) {
      const bi1 = inductorIndexById[el.inductor1];
      const bi2 = inductorIndexById[el.inductor2];
      if (bi1 !== undefined && bi2 !== undefined) {
        const l1 = branchElements[bi1].el.value;
        const l2 = branchElements[bi2].el.value;
        const m = el.value * Math.sqrt(l1 * l2);
        mutualPairs.push({ idx1: bi1, idx2: bi2, m });
      }
    }
  }

  return {
    nodeNames,
    nodeIndex,
    elements: expandedElements,
    models: parsed.models,
    branchElements,
    branchById,
    inductorIndexById,
    mutualPairs,
    totalDim: nextBranch,
    numNodes,
  };
}

interface DiodeEval {
  id: number;
  gd: number;
  cd: number;
  ieq: number;
}

function evalDiode(vd: number, model: ParsedModel | undefined, tempC: number, area = 1): DiodeEval {
  const vt = vtAtTemp(tempC);
  const tRatio = (tempC + 273.15) / 300.15;
  const n = model?.params.N ?? 1.0;
  const is0 = (model?.params.IS ?? 1e-14) * area;
  const eg = model?.params.EG ?? 1.11;
  const xti = model?.params.XTI ?? 3.0;
  const is = is0 * Math.pow(tRatio, xti / n) * Math.exp(((eg / (n * vt)) * (tRatio - 1)));
  const bv = model?.params.BV ?? 0;
  const ibv = model?.params.IBV ?? 1e-3;
  const cjo = (model?.params.CJO ?? 0) * area;
  const vj = model?.params.VJ ?? 0.7;
  const m = model?.params.M ?? 0.5;
  const tt = model?.params.TT ?? 0;

  const nvt = n * vt;
  const gMin = 1e-12;

  // Forward exponential
  const expF = safeExp(vd / nvt);
  let id = is * (expF - 1) + gMin * vd;
  let gd = (is / nvt) * expF + gMin;

  // Zener / Reverse breakdown
  if (bv > 0 && vd < -bv + 10 * nvt) {
    const vRev = -(vd + bv);
    const expR = safeExp(vRev / nvt);
    id -= ibv * expR;
    gd += (ibv / nvt) * expR;
  }

  // Junction + diffusion capacitance
  let cd = tt * gd;
  if (cjo > 0) {
    if (vd < 0.5 * vj) {
      cd += cjo / Math.pow(Math.max(0.05, 1 - vd / vj), m);
    } else {
      const f1 = Math.pow(0.5, -m);
      cd += cjo * f1 * (1 + (m * (vd - 0.5 * vj)) / (0.5 * vj));
    }
  }

  return { id, gd, cd, ieq: id - gd * vd };
}

interface BjtEval {
  ic: number;
  ib: number;
  ie: number;
  gm: number;
  gpi: number;
  go: number;
  gmu: number;
  cpi: number;
  cmu: number;
}

function evalBjt(
  vbeIn: number,
  vbcIn: number,
  model: ParsedModel | undefined,
  tempC: number,
  area = 1
): BjtEval {
  const isPnp = model?.type === 'PNP';
  const s = isPnp ? -1 : 1;
  const vbe = s * vbeIn;
  const vbc = s * vbcIn;

  const vt = vtAtTemp(tempC);
  const tRatio = (tempC + 273.15) / 300.15;
  const bf = Math.max(1, model?.params.BF ?? 100);
  const br = Math.max(0.1, model?.params.BR ?? 1);
  const nf = model?.params.NF ?? 1;
  const nr = model?.params.NR ?? 1;
  const vaf = model?.params.VAF ?? 100;
  const ikf = (model?.params.IKF ?? 1e6) * area;
  const is0 = (model?.params.IS ?? 1e-14) * area;
  const eg = model?.params.EG ?? 1.11;
  const xti = model?.params.XTI ?? 3;
  const is = is0 * Math.pow(tRatio, xti / nf) * Math.exp((eg / (nf * vt)) * (tRatio - 1));
  const ise = (model?.params.ISE ?? 0) * area;
  const ne = model?.params.NE ?? 1.5;

  const nvtF = nf * vt;
  const nvtR = nr * vt;
  const expBe = safeExp(vbe / nvtF);
  const expBc = safeExp(vbc / nvtR);

  const ifwd = is * (expBe - 1);
  const irev = is * (expBc - 1);
  const gFwd = (is / nvtF) * expBe;
  const gRev = (is / nvtR) * expBc;

  const vce = vbe - vbc;
  const earlyFactor = vaf > 0 ? Math.max(0.2, 1 + Math.max(-0.5 * vaf, vce) / vaf) : 1;
  const q1 = earlyFactor;
  const highInj = ikf < 1e5 ? 1 + ifwd / Math.max(1e-12, ikf) : 1;
  const qb = Math.max(0.2, (q1 * (1 + Math.sqrt(Math.max(1, 1 + 4 * highInj)))) / 2);

  let ic = (ifwd - irev) / qb - irev / br + 1e-12 * (vbe - vbc);
  let ib = ifwd / bf + irev / br + 1e-12 * (vbe + vbc);

  if (ise > 0) {
    const expLeak = safeExp(vbe / (ne * vt));
    ib += ise * (expLeak - 1);
  }

  const gm = gFwd / qb;
  const gpi = gFwd / bf + 1e-12;
  const gmu = gRev / br + 1e-12;
  const go = Math.max(1e-12, (ifwd / Math.max(1, vaf)) + gRev / qb);

  const cje = (model?.params.CJE ?? 2e-12) * area;
  const cjc = (model?.params.CJC ?? 2e-12) * area;
  const tf = model?.params.TF ?? 0.3e-9;
  const tr = model?.params.TR ?? 5e-9;
  const vje = model?.params.VJE ?? 0.75;
  const vjc = model?.params.VJC ?? 0.75;

  const cpi = cje / Math.pow(Math.max(0.1, 1 - Math.min(0.6 * vje, vbe) / vje), 0.33) + tf * gm;
  const cmu = cjc / Math.pow(Math.max(0.1, 1 - Math.min(0.6 * vjc, vbc) / vjc), 0.33) + tr * gmu;

  return {
    ic: s * ic,
    ib: s * ib,
    ie: s * -(ic + ib),
    gm,
    gpi,
    go,
    gmu,
    cpi,
    cmu,
  };
}

interface MosEval {
  id: number;
  gm: number;
  gds: number;
  cgs: number;
  cgd: number;
  cds: number;
  ibd: number;
  gbd: number;
}

function evalMos(
  vgsIn: number,
  vdsIn: number,
  model: ParsedModel | undefined,
  params: Record<string, number>,
  tempC: number
): MosEval {
  const isPmos = model?.type === 'PMOS';
  const s = isPmos ? -1 : 1;
  let vgs = s * vgsIn;
  let vds = s * vdsIn;

  const vto = Math.abs(model?.params.VTO ?? 2.0);
  const kp = model?.params.KP ?? 0.05;
  const w = params.W ?? model?.params.W ?? 1;
  const l = params.L ?? model?.params.L ?? 1;
  const mMult = params.M ?? model?.params.M ?? 1;
  const beta = kp * (w / Math.max(1e-9, l)) * mMult;
  const lambda = model?.params.LAMBDA ?? 0.01;
  const vt = vtAtTemp(tempC);

  // Handle source-drain swap cleanly if vds < 0
  const reversed = vds < 0;
  if (reversed) {
    vgs = vgs - vds;
    vds = -vds;
  }

  // Smooth overdrive Vov using softplus so subthreshold + threshold transition is C1 continuous
  const nSub = 2.0 * vt;
  const x = (vgs - vto) / nSub;
  const vov = x > 30 ? vgs - vto : nSub * Math.log(1 + Math.exp(x));
  const dvovDvgs = x > 30 ? 1 : 1 / (1 + Math.exp(-x));

  let id = 0;
  let gm = 0;
  let gds = 1e-11;

  if (vds < vov) {
    // Triode
    id = beta * (vov * vds - 0.5 * vds * vds) * (1 + lambda * vds);
    gm = beta * vds * (1 + lambda * vds) * dvovDvgs;
    gds = beta * (vov - vds) * (1 + lambda * vds) + beta * (vov * vds - 0.5 * vds * vds) * lambda + 1e-11;
  } else {
    // Saturation
    id = 0.5 * beta * vov * vov * (1 + lambda * vds);
    gm = beta * vov * (1 + lambda * vds) * dvovDvgs;
    gds = 0.5 * beta * vov * vov * lambda + 1e-11;
  }

  const gmEff = reversed ? -gm : gm;
  const gdsEff = reversed ? gm + gds : gds;
  if (reversed) {
    id = -id;
  }

  // Body diode (S -> D in NMOS, D -> S in PMOS)
  const isBody = model?.params.IS ?? 1e-13;
  const vBody = reversed ? vds : -vds; // forward when D < S in NMOS
  let ibd = 0;
  let gbd = 1e-12;
  if (isBody > 0) {
    const expB = safeExp(vBody / vt);
    ibd = isBody * (expB - 1);
    gbd = (isBody / vt) * expB;
  }

  const cgs = (model?.params.CGS ?? model?.params.CGSO ?? 5e-12) * mMult;
  const cgd = (model?.params.CGD ?? model?.params.CGDO ?? 2e-12) * mMult;
  const cds = (model?.params.CDS ?? 5e-12) * mMult;

  return {
    id: s * (id - ibd),
    gm: gmEff,
    gds: gdsEff + gbd,
    cgs,
    cgd,
    cds,
    ibd: s * ibd,
    gbd,
  };
}

function stampConductance(A: Float64Array, n: number, i: number, j: number, g: number) {
  if (i >= 0) A[i * n + i] += g;
  if (j >= 0) A[j * n + j] += g;
  if (i >= 0 && j >= 0) {
    A[i * n + j] -= g;
    A[j * n + i] -= g;
  }
}

function stampCurrent(b: Float64Array, i: number, j: number, val: number) {
  // Current flows from node i to node j
  if (i >= 0) b[i] -= val;
  if (j >= 0) b[j] += val;
}

function evalBehavioralValue(
  el: ParsedElement,
  ic: InternalCircuit,
  xVec: Float64Array,
  params: Record<string, number>,
  time: number
): number {
  if (!el.bExpr) return 0;
  return evalSpiceExpr(el.bExpr, {
    params,
    time,
    getNodeV: (node: string) => {
      const idx = ic.nodeIndex[node.toLowerCase()];
      return idx !== undefined && idx >= 0 ? xVec[idx] : 0;
    },
    getBranchI: (name: string) => {
      const bIdx = ic.branchById[name.toLowerCase()];
      return bIdx !== undefined ? xVec[bIdx] : 0;
    },
  });
}

function solveNonlinearMNA(
  ic: InternalCircuit,
  parsed: ParsedCircuit,
  xInit: Float64Array,
  options: {
    tempC: number;
    time: number;
    sourceScale: number;
    gmin: number;
    transientState?: {
      dt: number;
      method: 'be' | 'trap';
      prevX: Float64Array;
      capPrevCurrent: Map<string, number>;
      capPrevVoltage: Map<string, number>;
      indPrevVoltage: Map<string, number>;
      tlineHistory: Map<string, Array<{ t: number; v1: number; v2: number; i1: number; i2: number }>>;
    };
  }
): { x: Float64Array; converged: boolean; iterations: number } {
  const n = ic.totalDim;
  const x = new Float64Array(xInit);
  const { tempC, time, sourceScale, gmin, transientState } = options;
  const vt = vtAtTemp(tempC);
  const maxIter = transientState ? 35 : 160;
  let converged = false;
  let iter = 0;

  // Store previous junction voltages for pnjlim
  const prevDiodeV = new Map<string, number>();
  const prevBjtV = new Map<string, [number, number]>();

  const getV = (vec: Float64Array, node: string): number => {
    const idx = ic.nodeIndex[node];
    return idx !== undefined && idx >= 0 ? vec[idx] : 0;
  };

  for (iter = 1; iter <= maxIter; iter++) {
    const A = new Float64Array(n * n);
    const b = new Float64Array(n);

    // GMIN on every node to ground to guarantee non-singular DC path
    for (let k = 0; k < ic.numNodes; k++) {
      A[k * n + k] += gmin;
    }

    for (const el of ic.elements) {
      if (el.kind === 'R') {
        const i = ic.nodeIndex[el.nodes[0]];
        const j = ic.nodeIndex[el.nodes[1]];
        // Temperature coefficient support
        const tc1 = el.params.TC1 ?? 0;
        const tc2 = el.params.TC2 ?? 0;
        const dT = tempC - 27;
        const rEff = Math.max(1e-6, el.value * (1 + tc1 * dT + tc2 * dT * dT));
        stampConductance(A, n, i, j, 1 / rEff);
      } else if (el.kind === 'I') {
        const i = ic.nodeIndex[el.nodes[0]];
        const j = ic.nodeIndex[el.nodes[1]];
        const iVal = (transientState ? evalWaveform(el.waveform, el.value, time) : el.value) * sourceScale;
        stampCurrent(b, i, j, iVal);
      } else if (el.kind === 'V') {
        const bi = ic.branchById[el.id];
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        if (np >= 0) {
          A[np * n + bi] += 1;
          A[bi * n + np] += 1;
        }
        if (nn >= 0) {
          A[nn * n + bi] -= 1;
          A[bi * n + nn] -= 1;
        }
        const vVal = (transientState ? evalWaveform(el.waveform, el.value, time) : el.value) * sourceScale;
        b[bi] += vVal;
      } else if (el.kind === 'C') {
        if (transientState) {
          const i = ic.nodeIndex[el.nodes[0]];
          const j = ic.nodeIndex[el.nodes[1]];
          const cVal = el.value;
          const vPrev = (getV(transientState.prevX, el.nodes[0]) - getV(transientState.prevX, el.nodes[1]));
          const iPrev = transientState.capPrevCurrent.get(el.id) ?? 0;
          if (transientState.method === 'trap') {
            const geq = (2 * cVal) / transientState.dt;
            const ieq = -geq * vPrev - iPrev;
            stampConductance(A, n, i, j, geq);
            stampCurrent(b, i, j, ieq);
          } else {
            const geq = cVal / transientState.dt;
            const ieq = -geq * vPrev;
            stampConductance(A, n, i, j, geq);
            stampCurrent(b, i, j, ieq);
          }
        }
      } else if (el.kind === 'L') {
        const bi = ic.branchById[el.id];
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        if (np >= 0) {
          A[np * n + bi] += 1;
          A[bi * n + np] += 1;
        }
        if (nn >= 0) {
          A[nn * n + bi] -= 1;
          A[bi * n + nn] -= 1;
        }
        const rSer = el.params.RSER ?? 1e-4;
        A[bi * n + bi] -= rSer;

        if (transientState) {
          const lIdx = ic.inductorIndexById[el.id];
          const iPrev = transientState.prevX[bi];
          const vPrev = transientState.indPrevVoltage.get(el.id) ?? 0;
          if (transientState.method === 'trap') {
            const req = (2 * el.value) / transientState.dt;
            A[bi * n + bi] -= req;
            b[bi] -= req * iPrev + vPrev - rSer * iPrev;
            // Mutual inductance contribution for coupled coils
            for (const mp of ic.mutualPairs) {
              if (mp.idx1 === lIdx || mp.idx2 === lIdx) {
                const otherIdx = mp.idx1 === lIdx ? mp.idx2 : mp.idx1;
                const otherBi = ic.branchElements[otherIdx].branchIdx;
                const meq = (2 * mp.m) / transientState.dt;
                A[bi * n + otherBi] -= meq;
                b[bi] -= meq * transientState.prevX[otherBi];
              }
            }
          } else {
            const req = el.value / transientState.dt;
            A[bi * n + bi] -= req;
            b[bi] -= req * iPrev;
            for (const mp of ic.mutualPairs) {
              if (mp.idx1 === lIdx || mp.idx2 === lIdx) {
                const otherIdx = mp.idx1 === lIdx ? mp.idx2 : mp.idx1;
                const otherBi = ic.branchElements[otherIdx].branchIdx;
                const meq = mp.m / transientState.dt;
                A[bi * n + otherBi] -= meq;
                b[bi] -= meq * transientState.prevX[otherBi];
              }
            }
          }
        }
      } else if (el.kind === 'E') {
        const bi = ic.branchById[el.id];
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const ncp = ic.nodeIndex[el.nodes[2]];
        const ncn = ic.nodeIndex[el.nodes[3]];
        if (np >= 0) {
          A[np * n + bi] += 1;
          A[bi * n + np] += 1;
        }
        if (nn >= 0) {
          A[nn * n + bi] -= 1;
          A[bi * n + nn] -= 1;
        }
        if (ncp >= 0) A[bi * n + ncp] -= el.value;
        if (ncn >= 0) A[bi * n + ncn] += el.value;
      } else if (el.kind === 'G') {
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const ncp = ic.nodeIndex[el.nodes[2]];
        const ncn = ic.nodeIndex[el.nodes[3]];
        if (np >= 0 && ncp >= 0) A[np * n + ncp] += el.value;
        if (np >= 0 && ncn >= 0) A[np * n + ncn] -= el.value;
        if (nn >= 0 && ncp >= 0) A[nn * n + ncp] -= el.value;
        if (nn >= 0 && ncn >= 0) A[nn * n + ncn] += el.value;
      } else if (el.kind === 'F' && el.ctrlSource) {
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const ctrlBi = ic.branchById[el.ctrlSource];
        if (ctrlBi !== undefined) {
          if (np >= 0) A[np * n + ctrlBi] += el.value;
          if (nn >= 0) A[nn * n + ctrlBi] -= el.value;
        }
      } else if (el.kind === 'H' && el.ctrlSource) {
        const bi = ic.branchById[el.id];
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const ctrlBi = ic.branchById[el.ctrlSource];
        if (np >= 0) {
          A[np * n + bi] += 1;
          A[bi * n + np] += 1;
        }
        if (nn >= 0) {
          A[nn * n + bi] -= 1;
          A[bi * n + nn] -= 1;
        }
        if (ctrlBi !== undefined) A[bi * n + ctrlBi] -= el.value;
      } else if (el.kind === 'D') {
        const na = ic.nodeIndex[el.nodes[0]];
        const nk = ic.nodeIndex[el.nodes[1]];
        const mod = el.modelName ? ic.models[el.modelName] : undefined;
        let vd = getV(x, el.nodes[0]) - getV(x, el.nodes[1]);
        const vOld = prevDiodeV.get(el.id) ?? vd;
        const nF = mod?.params.N ?? 1;
        const isVal = mod?.params.IS ?? 1e-14;
        const bvVal = mod?.params.BV ?? 0;
        const ibvVal = mod?.params.IBV ?? 1e-3;
        const vcrit = nF * vt * Math.log((nF * vt) / (Math.SQRT2 * Math.max(1e-18, isVal)));
        if (iter > 1) {
          if (bvVal > 0 && vd < -0.5 * bvVal) {
            const vCritRev = nF * vt * Math.log((nF * vt) / (Math.SQRT2 * Math.max(1e-18, ibvVal)));
            const vRev = pnjlim(-(vd + bvVal), -(vOld + bvVal), nF * vt, vCritRev);
            vd = -(vRev + bvVal);
          } else {
            vd = pnjlim(vd, vOld, nF * vt, vcrit);
          }
        }
        prevDiodeV.set(el.id, vd);

        const dEval = evalDiode(vd, mod, tempC, el.area ?? 1);
        stampConductance(A, n, na, nk, dEval.gd);
        stampCurrent(b, na, nk, dEval.ieq);

        if (transientState && dEval.cd > 0) {
          const vPrev = getV(transientState.prevX, el.nodes[0]) - getV(transientState.prevX, el.nodes[1]);
          const geq = dEval.cd / transientState.dt;
          stampConductance(A, n, na, nk, geq);
          stampCurrent(b, na, nk, -geq * vPrev);
        }
      } else if (el.kind === 'Q') {
        const nc = ic.nodeIndex[el.nodes[0]];
        const nb = ic.nodeIndex[el.nodes[1]];
        const ne = ic.nodeIndex[el.nodes[2]];
        const mod = el.modelName ? ic.models[el.modelName] : undefined;
        const isPnp = mod?.type === 'PNP';
        const s = isPnp ? -1 : 1;

        let vbe = getV(x, el.nodes[1]) - getV(x, el.nodes[2]);
        let vbc = getV(x, el.nodes[1]) - getV(x, el.nodes[0]);
        if (iter > 1) {
          const [oldVbe, oldVbc] = prevBjtV.get(el.id) ?? [vbe, vbc];
          const isVal = mod?.params.IS ?? 1e-14;
          const vcrit = vt * Math.log(vt / (Math.SQRT2 * Math.max(1e-18, isVal)));
          vbe = s * pnjlim(s * vbe, s * oldVbe, vt, vcrit);
          vbc = s * pnjlim(s * vbc, s * oldVbc, vt, vcrit);
        }
        prevBjtV.set(el.id, [vbe, vbc]);

        const qEval = evalBjt(vbe, vbc, mod, tempC, el.area ?? 1);
        const vce = vbe - vbc;
        // Linearized companion stamp:
        // ib = gpi*vbe + gmu*vbc + ib_eq
        // ic = gm*vbe + go*vce - gmu*vbc + ic_eq
        const ibEq = qEval.ib - qEval.gpi * vbe - qEval.gmu * vbc;
        const icEq = qEval.ic - qEval.gm * vbe - qEval.go * vce + qEval.gmu * vbc;

        // Conductances
        stampConductance(A, n, nb, ne, qEval.gpi);
        stampConductance(A, n, nb, nc, qEval.gmu);
        stampConductance(A, n, nc, ne, qEval.go);

        // Transconductance gm * (Vb - Ve) flowing C -> E
        if (nc >= 0 && nb >= 0) A[nc * n + nb] += qEval.gm;
        if (nc >= 0 && ne >= 0) A[nc * n + ne] -= qEval.gm;
        if (ne >= 0 && nb >= 0) A[ne * n + nb] -= qEval.gm;
        if (ne >= 0 && ne >= 0) A[ne * n + ne] += qEval.gm;

        stampCurrent(b, nb, ne, ibEq);
        stampCurrent(b, nc, ne, icEq);

        if (transientState) {
          const vbePrev = getV(transientState.prevX, el.nodes[1]) - getV(transientState.prevX, el.nodes[2]);
          const vbcPrev = getV(transientState.prevX, el.nodes[1]) - getV(transientState.prevX, el.nodes[0]);
          const gCpi = qEval.cpi / transientState.dt;
          const gCmu = qEval.cmu / transientState.dt;
          stampConductance(A, n, nb, ne, gCpi);
          stampCurrent(b, nb, ne, -gCpi * vbePrev);
          stampConductance(A, n, nb, nc, gCmu);
          stampCurrent(b, nb, nc, -gCmu * vbcPrev);
        }
      } else if (el.kind === 'M') {
        const nd = ic.nodeIndex[el.nodes[0]];
        const ng = ic.nodeIndex[el.nodes[1]];
        const ns = ic.nodeIndex[el.nodes[2]];
        const mod = el.modelName ? ic.models[el.modelName] : undefined;
        const vgs = getV(x, el.nodes[1]) - getV(x, el.nodes[2]);
        const vds = getV(x, el.nodes[0]) - getV(x, el.nodes[2]);
        const mEval = evalMos(vgs, vds, mod, el.params, tempC);

        const idEq = mEval.id - mEval.gm * vgs - mEval.gds * vds;
        stampConductance(A, n, nd, ns, mEval.gds);
        if (nd >= 0 && ng >= 0) A[nd * n + ng] += mEval.gm;
        if (nd >= 0 && ns >= 0) A[nd * n + ns] -= mEval.gm;
        if (ns >= 0 && ng >= 0) A[ns * n + ng] -= mEval.gm;
        if (ns >= 0 && ns >= 0) A[ns * n + ns] += mEval.gm;
        stampCurrent(b, nd, ns, idEq);

        // Gate leakage guard 1e-12
        stampConductance(A, n, ng, ns, 1e-12);

        if (transientState) {
          const vgsPrev = getV(transientState.prevX, el.nodes[1]) - getV(transientState.prevX, el.nodes[2]);
          const vgdPrev = getV(transientState.prevX, el.nodes[1]) - getV(transientState.prevX, el.nodes[0]);
          const vdsPrev = getV(transientState.prevX, el.nodes[0]) - getV(transientState.prevX, el.nodes[2]);
          const gCgs = mEval.cgs / transientState.dt;
          const gCgd = mEval.cgd / transientState.dt;
          const gCds = mEval.cds / transientState.dt;
          stampConductance(A, n, ng, ns, gCgs);
          stampCurrent(b, ng, ns, -gCgs * vgsPrev);
          stampConductance(A, n, ng, nd, gCgd);
          stampCurrent(b, ng, nd, -gCgd * vgdPrev);
          stampConductance(A, n, nd, ns, gCds);
          stampCurrent(b, nd, ns, -gCds * vdsPrev);
        }
      } else if (el.kind === 'B') {
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const f0 = evalBehavioralValue(el, ic, x, parsed.params, time);
        const eps = 1e-5;

        // Collect referenced variables for Jacobian finite difference
        const deps = new Set<number>();
        for (let idx = 0; idx < n; idx++) {
          if (n <= 40) deps.add(idx);
        }
        if (n > 40 && el.bExpr) {
          const vMatches = el.bExpr.matchAll(/V\s*\(\s*([^)]+)\s*\)/gi);
          for (const m of vMatches) {
            m[1].split(',').forEach((nm) => {
              const ni = ic.nodeIndex[nm.trim().toLowerCase()];
              if (ni !== undefined && ni >= 0) deps.add(ni);
            });
          }
          const iMatches = el.bExpr.matchAll(/I\s*\(\s*([^)]+)\s*\)/gi);
          for (const m of iMatches) {
            const bi = ic.branchById[m[1].trim().toLowerCase()];
            if (bi !== undefined) deps.add(bi);
          }
        }

        if (el.bMode === 'V') {
          const bi = ic.branchById[el.id];
          if (np >= 0) {
            A[np * n + bi] += 1;
            A[bi * n + np] += 1;
          }
          if (nn >= 0) {
            A[nn * n + bi] -= 1;
            A[bi * n + nn] -= 1;
          }
          let rhsVal = f0;
          for (const idx of deps) {
            const orig = x[idx];
            x[idx] = orig + eps;
            const f1 = evalBehavioralValue(el, ic, x, parsed.params, time);
            x[idx] = orig;
            const dfdx = (f1 - f0) / eps;
            if (Math.abs(dfdx) > 1e-15) {
              A[bi * n + idx] -= dfdx;
              rhsVal -= dfdx * orig;
            }
          }
          b[bi] += rhsVal;
        } else {
          // Behavioral current source I = f(V, I) flowing np -> nn
          let iEq = f0;
          for (const idx of deps) {
            const orig = x[idx];
            x[idx] = orig + eps;
            const f1 = evalBehavioralValue(el, ic, x, parsed.params, time);
            x[idx] = orig;
            const dfdx = (f1 - f0) / eps;
            if (Math.abs(dfdx) > 1e-15) {
              if (np >= 0) A[np * n + idx] += dfdx;
              if (nn >= 0) A[nn * n + idx] -= dfdx;
              iEq -= dfdx * orig;
            }
          }
          stampCurrent(b, np, nn, iEq);
        }
      } else if (el.kind === 'T') {
        const n1p = ic.nodeIndex[el.nodes[0]];
        const n1n = ic.nodeIndex[el.nodes[1]];
        const n2p = ic.nodeIndex[el.nodes[2]];
        const n2n = ic.nodeIndex[el.nodes[3]];
        const z0 = Math.max(1e-3, el.params.Z0 ?? 50);
        const td = Math.max(1e-12, el.params.TD ?? 1e-9);
        if (!transientState) {
          // In DC OP, lossless T-line acts as short between port1+ & port2+, and port1- & port2-
          stampConductance(A, n, n1p, n2p, 1e4);
          stampConductance(A, n, n1n, n2n, 1e4);
        } else {
          // Bergeron traveling wave companion: i1 = v1/Z0 + I1_hist, i2 = v2/Z0 + I2_hist
          const g0 = 1 / z0;
          stampConductance(A, n, n1p, n1n, g0);
          stampConductance(A, n, n2p, n2n, g0);
          const hist = transientState.tlineHistory.get(el.id);
          if (hist && hist.length > 0 && time >= td) {
            const tTarget = time - td;
            // Linear interpolate history
            let hRec = hist[0];
            for (let k = hist.length - 1; k >= 0; k--) {
              if (hist[k].t <= tTarget) {
                if (k + 1 < hist.length) {
                  const a = hist[k];
                  const c = hist[k + 1];
                  const f = (tTarget - a.t) / Math.max(1e-15, c.t - a.t);
                  hRec = {
                    t: tTarget,
                    v1: a.v1 + f * (c.v1 - a.v1),
                    v2: a.v2 + f * (c.v2 - a.v2),
                    i1: a.i1 + f * (c.i1 - a.i1),
                    i2: a.i2 + f * (c.i2 - a.i2),
                  };
                } else {
                  hRec = hist[k];
                }
                break;
              }
            }
            const iHist1 = -(hRec.v2 / z0 + hRec.i2);
            const iHist2 = -(hRec.v1 / z0 + hRec.i1);
            stampCurrent(b, n1p, n1n, iHist1);
            stampCurrent(b, n2p, n2n, iHist2);
          }
        }
      }
    }

    const nextX = solveRealLinear(A, b, n);
    if (!nextX) break;

    // Proportionally damped Newton update preserving the exact tangent direction
    let maxDiff = 0;
    let maxNodeDiff = 0;
    for (let k = 0; k < n; k++) {
      const ad = Math.abs(nextX[k] - x[k]);
      maxDiff = Math.max(maxDiff, ad);
      if (k < ic.numNodes) maxNodeDiff = Math.max(maxNodeDiff, ad);
    }
    const alpha = maxNodeDiff > 5 ? 5 / maxNodeDiff : 1;
    for (let k = 0; k < n; k++) {
      x[k] += alpha * (nextX[k] - x[k]);
    }

    if (maxDiff < 1e-6 && iter >= 2) {
      converged = true;
      break;
    }
  }

  return { x, converged, iterations: iter };
}

function solveOperatingPointInternal(
  ic: InternalCircuit,
  parsed: ParsedCircuit,
  tempC: number
): { x: Float64Array; converged: boolean; iterations: number } {
  const n = ic.totalDim;
  let x: Float64Array = new Float64Array(n);

  // Attempt 1: direct Newton-Raphson with gmin = 1e-12
  let res = solveNonlinearMNA(ic, parsed, x, { tempC, time: 0, sourceScale: 1, gmin: 1e-12 });
  if (res.converged) return res;

  // Attempt 2: GMIN stepping from 1e-4 down to 1e-12 (starting from clean zero vector)
  let totalIters = res.iterations;
  x = new Float64Array(n);
  const gmins = [1e-4, 3e-5, 1e-5, 3e-6, 1e-6, 1e-7, 1e-8, 1e-10, 1e-12];
  for (const gm of gmins) {
    res = solveNonlinearMNA(ic, parsed, x, { tempC, time: 0, sourceScale: 1, gmin: gm });
    totalIters += res.iterations;
    x = res.x;
  }
  if (res.converged) return { x, converged: true, iterations: totalIters };

  // Attempt 3: Source stepping 0.1 -> 1.0
  x = new Float64Array(n);
  for (const scale of [0.1, 0.25, 0.5, 0.75, 0.9, 1.0]) {
    res = solveNonlinearMNA(ic, parsed, x, { tempC, time: 0, sourceScale: scale, gmin: 1e-10 });
    totalIters += res.iterations;
    x = res.x;
  }
  if (!res.converged) {
    res = solveNonlinearMNA(ic, parsed, x, { tempC, time: 0, sourceScale: 1.0, gmin: 1e-11 });
    totalIters += res.iterations;
    x = res.x;
  }
  return { x, converged: res.converged, iterations: totalIters };
}

function extractOPResult(
  ic: InternalCircuit,
  parsed: ParsedCircuit,
  x: Float64Array,
  converged: boolean,
  iterations: number,
  tempC: number
): OperatingPointResult {
  const nodeVoltages: Record<string, number> = {};
  ic.nodeNames.forEach((name, idx) => {
    nodeVoltages[name] = x[idx];
  });

  const getV = (node: string): number => {
    if (node === '0') return 0;
    const idx = ic.nodeIndex[node];
    return idx !== undefined && idx >= 0 ? x[idx] : 0;
  };

  const branchCurrents: Record<string, number> = {};
  for (const be of ic.branchElements) {
    branchCurrents[be.el.id] = x[be.branchIdx];
  }

  const componentCurrents: Record<string, number> = {};
  const powerDissipation: Record<string, number> = {};

  for (const el of parsed.elements) {
    if (el.kind === 'R') {
      const v = getV(el.nodes[0]) - getV(el.nodes[1]);
      const curr = v / el.value;
      componentCurrents[el.id] = curr;
      powerDissipation[el.id] = v * curr;
    } else if (el.kind === 'V' || el.kind === 'L') {
      const curr = branchCurrents[el.id] ?? 0;
      componentCurrents[el.id] = curr;
      const v = getV(el.nodes[0]) - getV(el.nodes[1]);
      powerDissipation[el.id] = Math.abs(v * curr);
    } else if (el.kind === 'I') {
      componentCurrents[el.id] = el.value;
    } else if (el.kind === 'D') {
      const mod = el.modelName ? parsed.models[el.modelName] : undefined;
      const v = getV(el.nodes[0]) - getV(el.nodes[1]);
      const d = evalDiode(v, mod, tempC, el.area ?? 1);
      componentCurrents[el.id] = d.id;
      powerDissipation[el.id] = v * d.id;
    } else if (el.kind === 'Q') {
      const mod = el.modelName ? parsed.models[el.modelName] : undefined;
      const vb = getV(el.nodes[1]);
      const vc = getV(el.nodes[0]);
      const ve = getV(el.nodes[2]);
      const q = evalBjt(vb - ve, vb - vc, mod, tempC, el.area ?? 1);
      componentCurrents[el.id] = q.ic;
      powerDissipation[el.id] = Math.abs((vc - ve) * q.ic + (vb - ve) * q.ib);
    } else if (el.kind === 'M') {
      const mod = el.modelName ? parsed.models[el.modelName] : undefined;
      const vd = getV(el.nodes[0]);
      const vg = getV(el.nodes[1]);
      const vs = getV(el.nodes[2]);
      const m = evalMos(vg - vs, vd - vs, mod, el.params, tempC);
      componentCurrents[el.id] = m.id;
      powerDissipation[el.id] = Math.abs((vd - vs) * m.id);
    } else if (el.kind === 'C') {
      componentCurrents[el.id] = 0;
    }
  }

  return {
    converged,
    iterations,
    temperature: tempC,
    nodeVoltages,
    branchCurrents,
    componentCurrents,
    powerDissipation,
  };
}

function solveACAtFrequencies(
  ic: InternalCircuit,
  parsed: ParsedCircuit,
  xOp: Float64Array,
  freqs: number[],
  tempC: number,
  overrideAcSource?: { nodePos: string; nodeNeg: string; acMag: number; acPhaseDeg?: number }
): ACResult {
  const n = ic.totalDim;
  const complexVectors: Record<string, { re: number[]; im: number[] }> = {};
  for (const name of ic.nodeNames) {
    complexVectors[`v(${name})`] = { re: [], im: [] };
  }
  for (const be of ic.branchElements) {
    complexVectors[`i(${be.el.id})`] = { re: [], im: [] };
  }

  const getV = (node: string): number => {
    const idx = ic.nodeIndex[node];
    return idx !== undefined && idx >= 0 ? xOp[idx] : 0;
  };

  for (const freq of freqs) {
    const omega = 2 * Math.PI * freq;
    const reA = new Float64Array(n * n);
    const imA = new Float64Array(n * n);
    const reB = new Float64Array(n);
    const imB = new Float64Array(n);

    for (let k = 0; k < ic.numNodes; k++) {
      reA[k * n + k] += 1e-12;
    }

    const stampG = (i: number, j: number, gr: number, gi = 0) => {
      if (i >= 0) {
        reA[i * n + i] += gr;
        imA[i * n + i] += gi;
      }
      if (j >= 0) {
        reA[j * n + j] += gr;
        imA[j * n + j] += gi;
      }
      if (i >= 0 && j >= 0) {
        reA[i * n + j] -= gr;
        imA[i * n + j] -= gi;
        reA[j * n + i] -= gr;
        imA[j * n + i] -= gi;
      }
    };

    for (const el of ic.elements) {
      if (el.kind === 'R') {
        stampG(ic.nodeIndex[el.nodes[0]], ic.nodeIndex[el.nodes[1]], 1 / el.value);
      } else if (el.kind === 'C') {
        stampG(ic.nodeIndex[el.nodes[0]], ic.nodeIndex[el.nodes[1]], 0, omega * el.value);
      } else if (el.kind === 'L') {
        const bi = ic.branchById[el.id];
        const lIdx = ic.inductorIndexById[el.id];
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        if (np >= 0) {
          reA[np * n + bi] += 1;
          reA[bi * n + np] += 1;
        }
        if (nn >= 0) {
          reA[nn * n + bi] -= 1;
          reA[bi * n + nn] -= 1;
        }
        reA[bi * n + bi] -= el.params.RSER ?? 1e-4;
        imA[bi * n + bi] -= omega * el.value;

        for (const mp of ic.mutualPairs) {
          if (mp.idx1 === lIdx || mp.idx2 === lIdx) {
            const otherIdx = mp.idx1 === lIdx ? mp.idx2 : mp.idx1;
            const otherBi = ic.branchElements[otherIdx].branchIdx;
            imA[bi * n + otherBi] -= omega * mp.m;
          }
        }
      } else if (el.kind === 'V') {
        const bi = ic.branchById[el.id];
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        if (np >= 0) {
          reA[np * n + bi] += 1;
          reA[bi * n + np] += 1;
        }
        if (nn >= 0) {
          reA[nn * n + bi] -= 1;
          reA[bi * n + nn] -= 1;
        }
        if (!overrideAcSource && el.acMag) {
          const rad = ((el.acPhaseDeg ?? 0) * Math.PI) / 180;
          reB[bi] += el.acMag * Math.cos(rad);
          imB[bi] += el.acMag * Math.sin(rad);
        }
      } else if (el.kind === 'I') {
        if (!overrideAcSource && el.acMag) {
          const np = ic.nodeIndex[el.nodes[0]];
          const nn = ic.nodeIndex[el.nodes[1]];
          const rad = ((el.acPhaseDeg ?? 0) * Math.PI) / 180;
          const ir = el.acMag * Math.cos(rad);
          const ii = el.acMag * Math.sin(rad);
          if (np >= 0) {
            reB[np] -= ir;
            imB[np] -= ii;
          }
          if (nn >= 0) {
            reB[nn] += ir;
            imB[nn] += ii;
          }
        }
      } else if (el.kind === 'E') {
        const bi = ic.branchById[el.id];
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const ncp = ic.nodeIndex[el.nodes[2]];
        const ncn = ic.nodeIndex[el.nodes[3]];
        if (np >= 0) {
          reA[np * n + bi] += 1;
          reA[bi * n + np] += 1;
        }
        if (nn >= 0) {
          reA[nn * n + bi] -= 1;
          reA[bi * n + nn] -= 1;
        }
        if (ncp >= 0) reA[bi * n + ncp] -= el.value;
        if (ncn >= 0) reA[bi * n + ncn] += el.value;
      } else if (el.kind === 'G') {
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const ncp = ic.nodeIndex[el.nodes[2]];
        const ncn = ic.nodeIndex[el.nodes[3]];
        if (np >= 0 && ncp >= 0) reA[np * n + ncp] += el.value;
        if (np >= 0 && ncn >= 0) reA[np * n + ncn] -= el.value;
        if (nn >= 0 && ncp >= 0) reA[nn * n + ncp] -= el.value;
        if (nn >= 0 && ncn >= 0) reA[nn * n + ncn] += el.value;
      } else if (el.kind === 'F' && el.ctrlSource) {
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const ctrlBi = ic.branchById[el.ctrlSource];
        if (ctrlBi !== undefined) {
          if (np >= 0) reA[np * n + ctrlBi] += el.value;
          if (nn >= 0) reA[nn * n + ctrlBi] -= el.value;
        }
      } else if (el.kind === 'H' && el.ctrlSource) {
        const bi = ic.branchById[el.id];
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const ctrlBi = ic.branchById[el.ctrlSource];
        if (np >= 0) {
          reA[np * n + bi] += 1;
          reA[bi * n + np] += 1;
        }
        if (nn >= 0) {
          reA[nn * n + bi] -= 1;
          reA[bi * n + nn] -= 1;
        }
        if (ctrlBi !== undefined) reA[bi * n + ctrlBi] -= el.value;
      } else if (el.kind === 'D') {
        const na = ic.nodeIndex[el.nodes[0]];
        const nk = ic.nodeIndex[el.nodes[1]];
        const mod = el.modelName ? ic.models[el.modelName] : undefined;
        const vd = getV(el.nodes[0]) - getV(el.nodes[1]);
        const dEval = evalDiode(vd, mod, tempC, el.area ?? 1);
        stampG(na, nk, dEval.gd, omega * dEval.cd);
      } else if (el.kind === 'Q') {
        const nc = ic.nodeIndex[el.nodes[0]];
        const nb = ic.nodeIndex[el.nodes[1]];
        const ne = ic.nodeIndex[el.nodes[2]];
        const mod = el.modelName ? ic.models[el.modelName] : undefined;
        const vbe = getV(el.nodes[1]) - getV(el.nodes[2]);
        const vbc = getV(el.nodes[1]) - getV(el.nodes[0]);
        const qEval = evalBjt(vbe, vbc, mod, tempC, el.area ?? 1);
        stampG(nb, ne, qEval.gpi, omega * qEval.cpi);
        stampG(nb, nc, qEval.gmu, omega * qEval.cmu);
        stampG(nc, ne, qEval.go, 0);
        if (nc >= 0 && nb >= 0) reA[nc * n + nb] += qEval.gm;
        if (nc >= 0 && ne >= 0) reA[nc * n + ne] -= qEval.gm;
        if (ne >= 0 && nb >= 0) reA[ne * n + nb] -= qEval.gm;
        if (ne >= 0 && ne >= 0) reA[ne * n + ne] += qEval.gm;
      } else if (el.kind === 'M') {
        const nd = ic.nodeIndex[el.nodes[0]];
        const ng = ic.nodeIndex[el.nodes[1]];
        const ns = ic.nodeIndex[el.nodes[2]];
        const mod = el.modelName ? ic.models[el.modelName] : undefined;
        const vgs = getV(el.nodes[1]) - getV(el.nodes[2]);
        const vds = getV(el.nodes[0]) - getV(el.nodes[2]);
        const mEval = evalMos(vgs, vds, mod, el.params, tempC);
        stampG(nd, ns, mEval.gds, omega * mEval.cds);
        stampG(ng, ns, 1e-12, omega * mEval.cgs);
        stampG(ng, nd, 0, omega * mEval.cgd);
        if (nd >= 0 && ng >= 0) reA[nd * n + ng] += mEval.gm;
        if (nd >= 0 && ns >= 0) reA[nd * n + ns] -= mEval.gm;
        if (ns >= 0 && ng >= 0) reA[ns * n + ng] -= mEval.gm;
        if (ns >= 0 && ns >= 0) reA[ns * n + ns] += mEval.gm;
      } else if (el.kind === 'B') {
        const np = ic.nodeIndex[el.nodes[0]];
        const nn = ic.nodeIndex[el.nodes[1]];
        const f0 = evalBehavioralValue(el, ic, xOp, parsed.params, 0);
        const eps = 1e-5;
        if (el.bMode === 'V') {
          const bi = ic.branchById[el.id];
          if (np >= 0) {
            reA[np * n + bi] += 1;
            reA[bi * n + np] += 1;
          }
          if (nn >= 0) {
            reA[nn * n + bi] -= 1;
            reA[bi * n + nn] -= 1;
          }
          for (let idx = 0; idx < n; idx++) {
            const orig = xOp[idx];
            xOp[idx] = orig + eps;
            const dfdx = (evalBehavioralValue(el, ic, xOp, parsed.params, 0) - f0) / eps;
            xOp[idx] = orig;
            if (Math.abs(dfdx) > 1e-15) reA[bi * n + idx] -= dfdx;
          }
        } else {
          for (let idx = 0; idx < n; idx++) {
            const orig = xOp[idx];
            xOp[idx] = orig + eps;
            const dfdx = (evalBehavioralValue(el, ic, xOp, parsed.params, 0) - f0) / eps;
            xOp[idx] = orig;
            if (Math.abs(dfdx) > 1e-15) {
              if (np >= 0) reA[np * n + idx] += dfdx;
              if (nn >= 0) reA[nn * n + idx] -= dfdx;
            }
          }
        }
      } else if (el.kind === 'T') {
        // Exact lossless transmission line Y-matrix (with small loss floor for stability)
        const n1p = ic.nodeIndex[el.nodes[0]];
        const n1n = ic.nodeIndex[el.nodes[1]];
        const n2p = ic.nodeIndex[el.nodes[2]];
        const n2n = ic.nodeIndex[el.nodes[3]];
        const z0 = Math.max(1e-3, el.params.Z0 ?? 50);
        const td = Math.max(1e-12, el.params.TD ?? 1e-9);
        const bl = omega * td;
        const alpha = 1e-4; // tiny loss tangent for stability at half-wave resonances
        // cosh(gamma l) and sinh(gamma l) where gamma l = alpha + j bl
        const ca = Math.cosh(alpha);
        const sa = Math.sinh(alpha);
        const cosBl = Math.cos(bl);
        const sinBl = Math.sin(bl);
        const coshRe = ca * cosBl;
        const coshIm = sa * sinBl;
        const sinhRe = sa * cosBl;
        const sinhIm = ca * sinBl;
        const sDen = sinhRe * sinhRe + sinhIm * sinhIm || 1e-12;
        // Y11 = cosh / (Z0 * sinh), Y12 = -1 / (Z0 * sinh)
        const y11Re = (coshRe * sinhRe + coshIm * sinhIm) / (z0 * sDen);
        const y11Im = (coshIm * sinhRe - coshRe * sinhIm) / (z0 * sDen);
        const y12Re = -sinhRe / (z0 * sDen);
        const y12Im = sinhIm / (z0 * sDen);

        stampG(n1p, n1n, y11Re, y11Im);
        stampG(n2p, n2n, y11Re, y11Im);
        // Cross terms between port 1 and port 2
        if (n1p >= 0 && n2p >= 0) {
          reA[n1p * n + n2p] += y12Re;
          imA[n1p * n + n2p] += y12Im;
          reA[n2p * n + n1p] += y12Re;
          imA[n2p * n + n1p] += y12Im;
        }
        if (n1n >= 0 && n2n >= 0) {
          reA[n1n * n + n2n] += y12Re;
          imA[n1n * n + n2n] += y12Im;
          reA[n2n * n + n1n] += y12Re;
          imA[n2n * n + n1n] += y12Im;
        }
        if (n1p >= 0 && n2n >= 0) {
          reA[n1p * n + n2n] -= y12Re;
          imA[n1p * n + n2n] -= y12Im;
          reA[n2n * n + n1p] -= y12Re;
          imA[n2n * n + n1p] -= y12Im;
        }
        if (n1n >= 0 && n2p >= 0) {
          reA[n1n * n + n2p] -= y12Re;
          imA[n1n * n + n2p] -= y12Im;
          reA[n2p * n + n1n] -= y12Re;
          imA[n2p * n + n1n] -= y12Im;
        }
      }
    }

    if (overrideAcSource) {
      // Inject Norton equivalent current source I_test = (acMag / 1) into port nodes (used for S-parameter excitation)
      const np = ic.nodeIndex[overrideAcSource.nodePos];
      const nn = ic.nodeIndex[overrideAcSource.nodeNeg];
      const rad = ((overrideAcSource.acPhaseDeg ?? 0) * Math.PI) / 180;
      const ir = overrideAcSource.acMag * Math.cos(rad);
      const ii = overrideAcSource.acMag * Math.sin(rad);
      if (np >= 0) {
        reB[np] += ir;
        imB[np] += ii;
      }
      if (nn >= 0) {
        reB[nn] -= ir;
        imB[nn] -= ii;
      }
    } else if (!ic.elements.some((el) => (el.kind === 'V' || el.kind === 'I') && Boolean(el.acMag)) && parsed.rfPorts.length > 0) {
      // Fallback for RF-port schematics run with .ac: excite Port 1 with Voc = 2V behind Z0 (matched 1V incident wave)
      const p1 = parsed.rfPorts.find((p) => p.portNum === 1) || parsed.rfPorts[0];
      const iTest = 2 / Math.max(1e-3, p1.z0);
      const np = ic.nodeIndex[p1.posNode];
      const nn = ic.nodeIndex[p1.negNode];
      if (np >= 0) reB[np] += iTest;
      if (nn >= 0) reB[nn] -= iTest;
    }

    const sol = solveComplexLinear(reA, imA, reB, imB, n);
    ic.nodeNames.forEach((name, idx) => {
      complexVectors[`v(${name})`].re.push(sol.re[idx]);
      complexVectors[`v(${name})`].im.push(sol.im[idx]);
    });
    for (const be of ic.branchElements) {
      complexVectors[`i(${be.el.id})`].re.push(sol.re[be.branchIdx]);
      complexVectors[`i(${be.el.id})`].im.push(sol.im[be.branchIdx]);
    }
  }

  return { freq: freqs, complexVectors };
}

export function buildFreqSweep(sweep: 'dec' | 'oct' | 'lin', points: number, fstart: number, fstop: number): number[] {
  const freqs: number[] = [];
  if (sweep === 'lin') {
    const count = Math.max(2, points);
    for (let i = 0; i < count; i++) {
      freqs.push(fstart + ((fstop - fstart) * i) / (count - 1));
    }
  } else {
    const decades = Math.log10(fstop / fstart);
    const totalPts = Math.max(5, Math.round((sweep === 'oct' ? decades * 3.3219 : decades) * points));
    for (let i = 0; i <= totalPts; i++) {
      freqs.push(fstart * Math.pow(fstop / fstart, i / totalPts));
    }
  }
  return freqs;
}

export function solveSParameters(
  parsed: ParsedCircuit,
  config?: { fstart?: number; fstop?: number; points?: number; sweep?: 'lin' | 'log'; z0?: number; p1Node?: string; p2Node?: string }
): SParamResult | null {
  const ic = buildInternalCircuit(parsed);
  const { x: xOp } = solveOperatingPointInternal(ic, parsed, parsed.temperature);

  const z0 = config?.z0 ?? parsed.sp?.z0 ?? parsed.rfPorts[0]?.z0 ?? 50;
  const fstart = config?.fstart ?? parsed.sp?.fstart ?? 1e6;
  const fstop = config?.fstop ?? parsed.sp?.fstop ?? 100e6;
  const points = config?.points ?? parsed.sp?.points ?? 101;
  const sweep = config?.sweep ?? parsed.sp?.sweep ?? 'log';

  const freqs = buildFreqSweep(sweep === 'log' ? 'dec' : 'lin', sweep === 'log' ? Math.max(10, Math.round(points / Math.max(1, Math.log10(fstop / fstart)))) : points, fstart, fstop);

  // Identify Port 1 and Port 2 nodes
  const p1Node = (config?.p1Node || parsed.rfPorts[0]?.posNode || 'in').toLowerCase();
  const p2Node = (config?.p2Node || parsed.rfPorts[1]?.posNode || 'out').toLowerCase();

  // Check if port termination resistors exist; if not, ensure circuit sees Z0 at p1 & p2 via modified elements
  const p1HasR = parsed.rfPorts.some((p) => p.posNode === p1Node);
  const p2HasR = parsed.rfPorts.some((p) => p.posNode === p2Node);

  // Create S-param circuit with 50 ohm port terminations if missing
  const spParsed: ParsedCircuit = {
    ...parsed,
    elements: [
      ...parsed.elements,
      ...(p1HasR ? [] : [{ id: '_sp_r1', kind: 'R' as const, nodes: [p1Node, '0'], value: z0, params: {} }]),
      ...(p2HasR || p2Node === p1Node ? [] : [{ id: '_sp_r2', kind: 'R' as const, nodes: [p2Node, '0'], value: z0, params: {} }]),
    ],
  };
  const spIc = buildInternalCircuit(spParsed);

  // Excite Port 1 with Thévenin Voc = 2V behind Z0 -> Norton I_test = 2 / Z0
  const iTest = 2.0 / z0;
  const acP1 = solveACAtFrequencies(spIc, spParsed, xOp, freqs, parsed.temperature, {
    nodePos: p1Node,
    nodeNeg: '0',
    acMag: iTest,
  });

  // Excite Port 2 with Thévenin Voc = 2V behind Z0 -> Norton I_test = 2 / Z0
  const acP2 = solveACAtFrequencies(spIc, spParsed, xOp, freqs, parsed.temperature, {
    nodePos: p2Node,
    nodeNeg: '0',
    acMag: iTest,
  });

  const v1_p1 = acP1.complexVectors[`v(${p1Node})`] ?? { re: freqs.map(() => 0), im: freqs.map(() => 0) };
  const v2_p1 = acP1.complexVectors[`v(${p2Node})`] ?? { re: freqs.map(() => 0), im: freqs.map(() => 0) };
  const v1_p2 = acP2.complexVectors[`v(${p1Node})`] ?? { re: freqs.map(() => 0), im: freqs.map(() => 0) };
  const v2_p2 = acP2.complexVectors[`v(${p2Node})`] ?? { re: freqs.map(() => 0), im: freqs.map(() => 0) };

  // With Voc = 2V (a = 1), S11 = V1 - 1, S21 = V2, S12 = V1_from_p2, S22 = V2_from_p2 - 1!
  const s11Re: number[] = [];
  const s11Im: number[] = [];
  const s21Re: number[] = [];
  const s21Im: number[] = [];
  const s12Re: number[] = [];
  const s12Im: number[] = [];
  const s22Re: number[] = [];
  const s22Im: number[] = [];
  const kFactor: number[] = [];
  const deltaMag: number[] = [];
  const vswr1: number[] = [];
  const vswr2: number[] = [];
  const msgMagDb: number[] = [];
  const zinRe: number[] = [];
  const zinIm: number[] = [];

  for (let i = 0; i < freqs.length; i++) {
    const s11r = v1_p1.re[i] - 1;
    const s11i = v1_p1.im[i];
    const s21r = v2_p1.re[i];
    const s21i = v2_p1.im[i];
    const s12r = v1_p2.re[i];
    const s12i = v1_p2.im[i];
    const s22r = v2_p2.re[i] - 1;
    const s22i = v2_p2.im[i];

    s11Re.push(s11r);
    s11Im.push(s11i);
    s21Re.push(s21r);
    s21Im.push(s21i);
    s12Re.push(s12r);
    s12Im.push(s12i);
    s22Re.push(s22r);
    s22Im.push(s22i);

    const m11 = Math.hypot(s11r, s11i);
    const m22 = Math.hypot(s22r, s22i);
    const m21 = Math.hypot(s21r, s21i);
    const m12 = Math.hypot(s12r, s12i);

    // Delta = S11*S22 - S12*S21
    const dRe = s11r * s22r - s11i * s22i - (s12r * s21r - s12i * s21i);
    const dIm = s11r * s22i + s11i * s22r - (s12r * s21i + s12i * s21r);
    const dMag = Math.hypot(dRe, dIm);
    deltaMag.push(dMag);

    const denom = 2 * m12 * m21;
    const k = denom > 1e-12 ? (1 - m11 * m11 - m22 * m22 + dMag * dMag) / denom : 99;
    kFactor.push(Math.min(100, Math.max(-10, k)));

    vswr1.push(m11 < 0.999 ? (1 + m11) / (1 - m11) : 999);
    vswr2.push(m22 < 0.999 ? (1 + m22) / (1 - m22) : 999);

    const ratio = m12 > 1e-12 ? m21 / m12 : m21 / 1e-12;
    const magGain = k > 1 ? ratio * (k - Math.sqrt(Math.max(0, k * k - 1))) : ratio;
    msgMagDb.push(20 * Math.log10(Math.max(1e-9, magGain)));

    // Zin = Z0 * (1 + S11) / (1 - S11)
    const numR = 1 + s11r;
    const numI = s11i;
    const denR = 1 - s11r;
    const denI = -s11i;
    const den2 = denR * denR + denI * denI || 1e-12;
    zinRe.push(z0 * ((numR * denR + numI * denI) / den2));
    zinIm.push(z0 * ((numI * denR - numR * denI) / den2));
  }

  return {
    freq: freqs,
    z0,
    s11: { re: s11Re, im: s11Im },
    s21: { re: s21Re, im: s21Im },
    s12: { re: s12Re, im: s12Im },
    s22: { re: s22Re, im: s22Im },
    kFactor,
    deltaMag,
    vswr1,
    vswr2,
    msgMagDb,
    zinRe,
    zinIm,
  };
}

function runTransientInternal(
  ic: InternalCircuit,
  parsed: ParsedCircuit,
  xOp: Float64Array,
  tstep: number,
  tstop: number,
  tstart: number,
  tempC: number,
  maxStepsCap = 4500
): TransientResult {
  const n = ic.totalDim;
  let dt = tstep;
  const totalStepsEst = Math.ceil(tstop / dt);
  if (totalStepsEst > maxStepsCap) {
    dt = tstop / maxStepsCap;
  }
  const steps = Math.max(10, Math.ceil(tstop / dt));

  const timeArr: number[] = [];
  const vectors: Record<string, number[]> = {};
  for (const name of ic.nodeNames) vectors[`v(${name})`] = [];
  for (const be of ic.branchElements) vectors[`i(${be.el.id})`] = [];

  const getV = (vec: Float64Array, node: string): number => {
    const idx = ic.nodeIndex[node];
    return idx !== undefined && idx >= 0 ? vec[idx] : 0;
  };

  let xCurr: Float64Array = new Float64Array(xOp);
  const capPrevCurrent = new Map<string, number>();
  const capPrevVoltage = new Map<string, number>();
  const indPrevVoltage = new Map<string, number>();
  const tlineHistory = new Map<string, Array<{ t: number; v1: number; v2: number; i1: number; i2: number }>>();

  for (const el of ic.elements) {
    if (el.kind === 'C') {
      capPrevCurrent.set(el.id, 0);
      capPrevVoltage.set(el.id, getV(xCurr, el.nodes[0]) - getV(xCurr, el.nodes[1]));
    } else if (el.kind === 'L') {
      indPrevVoltage.set(el.id, 0);
    } else if (el.kind === 'T') {
      tlineHistory.set(el.id, []);
    }
  }

  for (let step = 0; step <= steps; step++) {
    const t = step * dt;
    if (step > 0) {
      const method: 'be' | 'trap' = step <= 2 ? 'be' : 'trap';
      const solved = solveNonlinearMNA(ic, parsed, xCurr, {
        tempC,
        time: t,
        sourceScale: 1,
        gmin: 1e-11,
        transientState: {
          dt,
          method,
          prevX: xCurr,
          capPrevCurrent,
          capPrevVoltage,
          indPrevVoltage,
          tlineHistory,
        },
      });
      const nextX = solved.x;

      // Update companion state
      for (const el of ic.elements) {
        if (el.kind === 'C') {
          const vNew = getV(nextX, el.nodes[0]) - getV(nextX, el.nodes[1]);
          const vOld = capPrevVoltage.get(el.id) ?? vNew;
          const iOld = capPrevCurrent.get(el.id) ?? 0;
          const iNew = method === 'trap' ? ((2 * el.value) / dt) * (vNew - vOld) - iOld : (el.value / dt) * (vNew - vOld);
          capPrevCurrent.set(el.id, iNew);
          capPrevVoltage.set(el.id, vNew);
        } else if (el.kind === 'L') {
          const vNew = getV(nextX, el.nodes[0]) - getV(nextX, el.nodes[1]);
          indPrevVoltage.set(el.id, vNew);
        } else if (el.kind === 'T') {
          const v1 = getV(nextX, el.nodes[0]) - getV(nextX, el.nodes[1]);
          const v2 = getV(nextX, el.nodes[2]) - getV(nextX, el.nodes[3]);
          const z0 = Math.max(1e-3, el.params.Z0 ?? 50);
          const hist = tlineHistory.get(el.id) || [];
          const i1 = v1 / z0;
          const i2 = v2 / z0;
          hist.push({ t, v1, v2, i1, i2 });
          // Trim history older than 2*TD
          const td = el.params.TD ?? 1e-9;
          while (hist.length > 2 && hist[0].t < t - td * 1.5) hist.shift();
          tlineHistory.set(el.id, hist);
        }
      }
      xCurr = nextX;
    }

    if (t >= tstart - dt * 0.25) {
      timeArr.push(t);
      ic.nodeNames.forEach((name, idx) => {
        vectors[`v(${name})`].push(xCurr[idx]);
      });
      for (const be of ic.branchElements) {
        vectors[`i(${be.el.id})`].push(xCurr[be.branchIdx]);
      }
    }
  }

  return { time: timeArr, vectors, dt, tstart, tstop };
}

export function computeFFTFromVector(
  time: number[],
  values: number[],
  sourceVector: string,
  windowType: 'hann' | 'hamming' | 'blackman' | 'rect' = 'hann'
): FFTResult {
  if (time.length < 16 || values.length < 16) {
    return {
      freq: [0],
      magDb: [-120],
      magDbm: [-120],
      phaseDeg: [0],
      sourceVector,
      windowType,
      fundamentalFreq: 0,
      thdPercent: 0,
      sfdrDbc: 0,
      harmonics: [],
    };
  }

  // Resample onto uniform grid of power-of-2 length
  let N = 1024;
  while (N * 2 <= Math.min(4096, time.length * 2)) N *= 2;
  const t0 = time[0];
  const t1 = time[time.length - 1];
  const dur = Math.max(1e-15, t1 - t0);
  const dt = dur / N;

  const re = new Float64Array(N);
  const im = new Float64Array(N);

  // Mean removal
  let mean = 0;
  for (let i = 0; i < values.length; i++) mean += values[i];
  mean /= values.length;

  let srcIdx = 0;
  let winSum = 0;
  for (let i = 0; i < N; i++) {
    const ti = t0 + i * dt;
    while (srcIdx + 1 < time.length && time[srcIdx + 1] < ti) srcIdx++;
    let v = values[srcIdx];
    if (srcIdx + 1 < time.length) {
      const f = (ti - time[srcIdx]) / Math.max(1e-18, time[srcIdx + 1] - time[srcIdx]);
      v = values[srcIdx] + f * (values[srcIdx + 1] - values[srcIdx]);
    }
    let w = 1;
    if (windowType === 'hann') w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    else if (windowType === 'hamming') w = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (N - 1));
    else if (windowType === 'blackman')
      w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (N - 1));
    winSum += w;
    re[i] = (v - mean) * w;
  }

  // Cooley-Tukey Radix-2 FFT
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
    }
  }

  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenR = Math.cos(ang);
    const wlenI = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let wr = 1;
      let wi = 0;
      for (let j = 0; j < len / 2; j++) {
        const uR = re[i + j];
        const uI = im[i + j];
        const vR = re[i + j + len / 2] * wr - im[i + j + len / 2] * wi;
        const vI = re[i + j + len / 2] * wi + im[i + j + len / 2] * wr;
        re[i + j] = uR + vR;
        im[i + j] = uI + vI;
        re[i + j + len / 2] = uR - vR;
        im[i + j + len / 2] = uI - vI;
        const nextWr = wr * wlenR - wi * wlenI;
        wi = wr * wlenI + wi * wlenR;
        wr = nextWr;
      }
    }
  }

  const df = 1 / dur;
  const half = N / 2;
  const freq: number[] = [];
  const magDb: number[] = [];
  const magDbm: number[] = [];
  const phaseDeg: number[] = [];
  const ampVArr: number[] = [];

  let peakBin = 1;
  let peakAmp = 0;
  const scale = 2 / Math.max(1e-12, winSum);

  for (let k = 0; k < half; k++) {
    const f = k * df;
    const amp = Math.hypot(re[k], im[k]) * (k === 0 ? scale / 2 : scale);
    const db = 20 * Math.log10(Math.max(1e-9, amp));
    // dBm into 50 ohm: P = (Vpeak^2 / 2) / 50 = Vrms^2 / 50
    const pWatts = (amp * amp) / 100;
    const dbm = 10 * Math.log10(Math.max(1e-15, pWatts * 1000));
    freq.push(f);
    magDb.push(db);
    magDbm.push(dbm);
    phaseDeg.push((Math.atan2(im[k], re[k]) * 180) / Math.PI);
    ampVArr.push(amp);

    if (k >= 1 && amp > peakAmp) {
      peakAmp = amp;
      peakBin = k;
    }
  }

  const fundamentalFreq = freq[peakBin] || 0;
  const h1Dbm = magDbm[peakBin] ?? -120;
  const harmonics: FFTResult['harmonics'] = [];
  let harmPowerSum = 0;
  let secondPeakAmp = 0;

  for (let order = 1; order <= 7; order++) {
    const targetBin = Math.min(half - 1, Math.round(peakBin * order));
    if (targetBin <= 0 || targetBin >= half) break;
    // Find max in +-2 bins around harmonic while excluding fundamental window-leakage skirt for order >= 2
    const minSearchBin = order === 1 ? 1 : Math.max(peakBin + 3, targetBin - 2);
    const maxSearchBin = Math.min(half - 1, targetBin + 2);
    if (minSearchBin > maxSearchBin) continue;
    let bestBin = Math.max(minSearchBin, Math.min(maxSearchBin, targetBin));
    let bestA = ampVArr[bestBin];
    for (let b = minSearchBin; b <= maxSearchBin; b++) {
      if (ampVArr[b] > bestA) {
        bestA = ampVArr[b];
        bestBin = b;
      }
    }
    if (order >= 2) {
      harmPowerSum += bestA * bestA;
      secondPeakAmp = Math.max(secondPeakAmp, bestA);
    }
    harmonics.push({
      order,
      freq: freq[bestBin],
      ampV: bestA,
      dBc: 20 * Math.log10(Math.max(1e-9, bestA / Math.max(1e-12, peakAmp))),
      dBm: magDbm[bestBin],
    });
  }

  const thdPercent = peakAmp > 1e-12 ? (Math.sqrt(harmPowerSum) / peakAmp) * 100 : 0;
  const sfdrDbc = secondPeakAmp > 1e-12 ? 20 * Math.log10(peakAmp / secondPeakAmp) : 100;

  return {
    freq,
    magDb,
    magDbm,
    phaseDeg,
    sourceVector,
    windowType,
    fundamentalFreq,
    thdPercent,
    sfdrDbc,
    harmonics,
  };
}

export function solveNonlinearRFSweep(
  parsed: ParsedCircuit,
  config: {
    pinStartDbm: number;
    pinStopDbm: number;
    points: number;
    freqHz: number;
    driveSourceId?: string;
    outNode?: string;
    zLoad?: number;
    supplyId?: string;
  }
): NonlinearSweepResult {
  const pinDbm: number[] = [];
  const poutDbm: number[] = [];
  const gainDb: number[] = [];
  const amPmDeg: number[] = [];
  const iddMa: number[] = [];
  const paePercent: number[] = [];
  const h1Dbm: number[] = [];
  const h2Dbm: number[] = [];
  const h3Dbm: number[] = [];
  const h4Dbm: number[] = [];
  const h5Dbm: number[] = [];

  const driveEl =
    parsed.elements.find((e) => e.id === (config.driveSourceId || '').toLowerCase()) ||
    parsed.elements.find((e) => (e.kind === 'I' || e.kind === 'V') && e.waveform?.kind === 'SIN');

  const outNode = (config.outNode || (parsed.nodes.includes('out') ? 'out' : parsed.nodes[0] || '0')).toLowerCase();
  const zLoad = Math.max(1, config.zLoad ?? 50);
  const supEl =
    parsed.elements.find((e) => e.id === (config.supplyId || '').toLowerCase()) ||
    parsed.elements.find((e) => e.kind === 'V' && (e.id.includes('sup') || e.id.includes('vdd') || e.id.includes('vcc')) && e.value >= 5);

  const period = 1 / Math.max(1, config.freqHz);
  const numCycles = 20;
  const tstop = numCycles * period;
  const tstart = (numCycles - 4) * period;
  const tstep = period / 24;

  let basePhaseDeg: number | null = null;
  let smallSignalGain: number | null = null;
  let p1dbIn: number | null = null;
  let p1dbOut: number | null = null;

  const pts = Math.max(4, config.points);
  for (let i = 0; i < pts; i++) {
    const pin = config.pinStartDbm + ((config.pinStopDbm - config.pinStartDbm) * i) / (pts - 1);
    const pWattsIn = Math.pow(10, pin / 10) * 1e-3;
    // Convert Pin (dBm) into source peak amplitude across 50 ohm port
    const vPeakIn = Math.sqrt(2 * 50 * pWattsIn);
    const iPeakIn = (2 * vPeakIn) / 50; // Norton current for matched 50 ohm port

    const sweptElements = parsed.elements.map((el) => {
      if (driveEl && el.id === driveEl.id) {
        const amp = el.kind === 'I' ? iPeakIn : vPeakIn;
        return {
          ...el,
          waveform: { kind: 'SIN' as const, params: [0, amp, config.freqHz, 0, 0, 0] },
        };
      }
      return el;
    });

    const subParsed: ParsedCircuit = { ...parsed, elements: sweptElements };
    const ic = buildInternalCircuit(subParsed);
    const { x: xOp } = solveOperatingPointInternal(ic, subParsed, subParsed.temperature);
    const tran = runTransientInternal(ic, subParsed, xOp, tstep, tstop, tstart, subParsed.temperature, 1200);

    const outVec = tran.vectors[`v(${outNode})`] || [];
    const fft = computeFFTFromVector(tran.time, outVec, `v(${outNode})`, 'hann');

    const h1 = fft.harmonics.find((h) => h.order === 1);
    const h2 = fft.harmonics.find((h) => h.order === 2);
    const h3 = fft.harmonics.find((h) => h.order === 3);
    const h4 = fft.harmonics.find((h) => h.order === 4);
    const h5 = fft.harmonics.find((h) => h.order === 5);

    const v1Peak = h1?.ampV ?? 0;
    const pOutW = (v1Peak * v1Peak) / (2 * zLoad);
    const pOut = 10 * Math.log10(Math.max(1e-15, pOutW * 1000));
    const gain = pOut - pin;
    if (smallSignalGain === null) smallSignalGain = gain;
    if (p1dbIn === null && smallSignalGain - gain >= 1.0) {
      p1dbIn = pin;
      p1dbOut = pOut;
    }

    // Fundamental phase
    let peakBin = 1;
    let bestDb = -999;
    fft.freq.forEach((f, idx) => {
      if (Math.abs(f - config.freqHz) < config.freqHz * 0.25 && fft.magDb[idx] > bestDb) {
        bestDb = fft.magDb[idx];
        peakBin = idx;
      }
    });
    const ph = fft.phaseDeg[peakBin] ?? 0;
    if (basePhaseDeg === null) basePhaseDeg = ph;
    let dPh = ph - basePhaseDeg;
    while (dPh > 180) dPh -= 360;
    while (dPh < -180) dPh += 360;

    // Average DC supply current
    let avgIdd = 0;
    if (supEl) {
      const supVec = tran.vectors[`i(${supEl.id})`] || [];
      if (supVec.length > 0) {
        avgIdd = Math.abs(supVec.reduce((a, b) => a + b, 0) / supVec.length);
      }
    }
    const pDc = supEl ? Math.max(1e-6, supEl.value * avgIdd) : 1;
    const pae = supEl ? Math.max(0, Math.min(99, ((pOutW - pWattsIn) / pDc) * 100)) : 0;

    pinDbm.push(pin);
    poutDbm.push(pOut);
    gainDb.push(gain);
    amPmDeg.push(dPh);
    iddMa.push(avgIdd * 1000);
    paePercent.push(pae);
    h1Dbm.push(pOut);
    h2Dbm.push(h2 ? pOut + h2.dBc : -120);
    h3Dbm.push(h3 ? pOut + h3.dBc : -120);
    h4Dbm.push(h4 ? pOut + h4.dBc : -120);
    h5Dbm.push(h5 ? pOut + h5.dBc : -120);
  }

  return {
    pinDbm,
    poutDbm,
    gainDb,
    amPmDeg,
    iddMa,
    paePercent,
    h1Dbm,
    h2Dbm,
    h3Dbm,
    h4Dbm,
    h5Dbm,
    p1dbIn,
    p1dbOut,
  };
}

export function solveTemperatureSweep(
  parsed: ParsedCircuit,
  tmin: number,
  tmax: number,
  tstep: number
): TempSweepResult {
  const ic = buildInternalCircuit(parsed);
  const tempC: number[] = [];
  const vectors: Record<string, number[]> = {};
  for (const n of ic.nodeNames) vectors[`v(${n})`] = [];
  for (const be of ic.branchElements) vectors[`i(${be.el.id})`] = [];

  const step = Math.max(1, tstep);
  const temps: number[] = [];
  for (let t = tmin; t <= tmax + 1e-6; t += step) {
    temps.push(t);
  }

  // Anchor at the temperature closest to 27°C first, then march outward warm-starting each adjacent temperature
  let anchorIdx = 0;
  let bestDist = Infinity;
  temps.forEach((t, idx) => {
    const d = Math.abs(t - 27);
    if (d < bestDist) {
      bestDist = d;
      anchorIdx = idx;
    }
  });

  const solutions: Array<Float64Array> = new Array(temps.length);
  const solveWithWarmStart = (t: number, prevX?: Float64Array, prevT?: number): Float64Array => {
    if (prevX) {
      const warm = solveNonlinearMNA(ic, parsed, new Float64Array(prevX), {
        tempC: t,
        time: 0,
        sourceScale: 1,
        gmin: 1e-12,
      });
      if (warm.converged) return warm.x;
      // Warm GMIN stepping preserving the active operating basin
      let xG: Float64Array = new Float64Array(prevX);
      let gRes = warm;
      for (const gm of [1e-6, 1e-8, 1e-10, 1e-12]) {
        gRes = solveNonlinearMNA(ic, parsed, xG, { tempC: t, time: 0, sourceScale: 1, gmin: gm });
        xG = gRes.x;
      }
      if (gRes.converged) return xG;
      if (prevT !== undefined && Math.abs(t - prevT) > 3) {
        const subSteps = Math.min(8, Math.ceil(Math.abs(t - prevT) / 3));
        let xSub: Float64Array = new Float64Array(prevX);
        let ok = true;
        for (let s = 1; s <= subSteps; s++) {
          const ts = prevT + ((t - prevT) * s) / subSteps;
          const rSub = solveNonlinearMNA(ic, parsed, xSub, { tempC: ts, time: 0, sourceScale: 1, gmin: 1e-12 });
          if (!rSub.converged) {
            ok = false;
            break;
          }
          xSub = rSub.x;
        }
        if (ok) return xSub;
      }
    }
    return solveOperatingPointInternal(ic, parsed, t).x;
  };

  solutions[anchorIdx] = solveWithWarmStart(temps[anchorIdx]);
  for (let i = anchorIdx + 1; i < temps.length; i++) {
    solutions[i] = solveWithWarmStart(temps[i], solutions[i - 1], temps[i - 1]);
  }
  for (let i = anchorIdx - 1; i >= 0; i--) {
    solutions[i] = solveWithWarmStart(temps[i], solutions[i + 1], temps[i + 1]);
  }

  for (let i = 0; i < temps.length; i++) {
    tempC.push(temps[i]);
    const x = solutions[i];
    ic.nodeNames.forEach((n, idx) => vectors[`v(${n})`].push(x[idx]));
    for (const be of ic.branchElements) vectors[`i(${be.el.id})`].push(x[be.branchIdx]);
  }
  return { tempC, vectors };
}

export function solveOscillatorVCO(
  parsed: ParsedCircuit,
  config: { vctrlMin: number; vctrlMax: number; points: number; outNode: string; ctrlSourceId?: string; tstop?: number }
): OscSweepResult {
  const vctrl: number[] = [];
  const freqHz: number[] = [];
  const vpp: number[] = [];
  const kvcoHzPerV: number[] = [];

  const ctrlEl =
    parsed.elements.find((e) => e.id === (config.ctrlSourceId || '').toLowerCase()) ||
    parsed.elements.find((e) => e.kind === 'V' && (e.id.includes('ctrl') || e.id.includes('tune')));

  const outNode = (config.outNode || parsed.nodes[0] || '0').toLowerCase();
  const tstop = config.tstop ?? parsed.tran?.tstop ?? 5e-6;
  const tstep = parsed.tran?.tstep ?? tstop / 800;
  const pts = Math.max(3, config.points);

  for (let i = 0; i < pts; i++) {
    const vc = config.vctrlMin + ((config.vctrlMax - config.vctrlMin) * i) / (pts - 1);
    const modElements = parsed.elements.map((el) => (ctrlEl && el.id === ctrlEl.id ? { ...el, value: vc } : el));
    const subParsed = { ...parsed, elements: modElements };
    const ic = buildInternalCircuit(subParsed);
    const { x: xOp } = solveOperatingPointInternal(ic, subParsed, subParsed.temperature);
    // Inject small 1mV startup kick on outNode for oscillator startup
    const outIdx = ic.nodeIndex[outNode];
    if (outIdx !== undefined && outIdx >= 0) xOp[outIdx] += 1e-3;
    const tran = runTransientInternal(ic, subParsed, xOp, tstep, tstop, tstop * 0.4, subParsed.temperature, 1400);
    const vec = tran.vectors[`v(${outNode})`] || [];
    const fft = computeFFTFromVector(tran.time, vec, `v(${outNode})`, 'hann');
    const mn = vec.length ? Math.min(...vec) : 0;
    const mx = vec.length ? Math.max(...vec) : 0;
    vctrl.push(vc);
    freqHz.push(fft.fundamentalFreq);
    vpp.push(mx - mn);
  }

  for (let i = 0; i < vctrl.length; i++) {
    if (i === 0 && vctrl.length > 1) {
      kvcoHzPerV.push((freqHz[1] - freqHz[0]) / Math.max(1e-6, vctrl[1] - vctrl[0]));
    } else if (i > 0) {
      kvcoHzPerV.push((freqHz[i] - freqHz[i - 1]) / Math.max(1e-6, vctrl[i] - vctrl[i - 1]));
    } else {
      kvcoHzPerV.push(0);
    }
  }

  return { vctrl, freqHz, vpp, kvcoHzPerV };
}

export function runFullSimulation(
  parsed: ParsedCircuit,
  compatLabel: string,
  extraOptions?: {
    runSParam?: boolean;
    spConfig?: { fstart: number; fstop: number; points: number; sweep: 'lin' | 'log'; z0: number; p1Node?: string; p2Node?: string };
    fftWindow?: 'hann' | 'hamming' | 'blackman' | 'rect';
  }
): SimulationResults {
  const t0Perf = performance.now();
  const nowStr = new Date().toLocaleString('en-GB', { hour12: false });
  const logs: string[] = [];

  logs.push(`=== Run ${nowStr} ===`);
  logs.push(`AgentSPICE MNA/Newton-Raphson Nonlinear Solver`);
  logs.push(`Note: Compatibility mode selected: ${compatLabel}`);
  logs.push(`Circuit: * ${parsed.title}`);
  logs.push(`Doing analysis at TEMP = ${parsed.temperature.toFixed(6)} and TNOM = 27.000000`);
  if (parsed.warnings.length > 0) {
    parsed.warnings.forEach((w) => logs.push(`Warning: ${w}`));
  }

  const ic = buildInternalCircuit(parsed);
  logs.push(`Using Dense Partial-Pivoted LU MNA Solver (matrix dim: ${ic.totalDim} x ${ic.totalDim})`);
  logs.push(`No. of Nodes: ${ic.numNodes}, No. of Branch Equations: ${ic.branchElements.length}`);

  const opSolve = solveOperatingPointInternal(ic, parsed, parsed.temperature);
  const op = extractOPResult(ic, parsed, opSolve.x, opSolve.converged, opSolve.iterations, parsed.temperature);

  logs.push('');
  logs.push(parsed.tran ? 'Initial Transient Solution' : 'DC Operating Point Solution');
  logs.push('--------------------------');
  logs.push(`${'Node / Branch'.padEnd(28)}${'Value'.padStart(16)}`);
  logs.push(`${'-------------'.padEnd(28)}${'-----'.padStart(16)}`);
  for (const [k, v] of Object.entries(op.nodeVoltages)) {
    logs.push(`${k.padEnd(28)}${v.toPrecision(6).padStart(16)}`);
  }
  for (const [k, v] of Object.entries(op.branchCurrents)) {
    logs.push(`${`${k}#branch`.padEnd(28)}${v.toPrecision(6).padStart(16)}`);
  }
  logs.push('');
  logs.push(`DC convergence: ${op.converged ? 'CONVERGED' : 'BEST-EFFORT'} in ${op.iterations} Newton iterations`);

  let tran: TransientResult | null = null;
  let fft: FFTResult | null = null;

  if (parsed.tran) {
    const { tstep, tstop, tstart } = parsed.tran;
    tran = runTransientInternal(ic, parsed, opSolve.x, tstep, tstop, tstart, parsed.temperature);
    logs.push(`Transient analysis: tstep=${formatEng(tstep, 's')}, tstop=${formatEng(tstop, 's')}, tstart=${formatEng(tstart, 's')}`);
    logs.push(`No. of Data Rows : ${tran.time.length}`);

    const defaultOut =
      tran.vectors['v(out)'] ? 'v(out)' : Object.keys(tran.vectors).find((k) => k.startsWith('v(')) || Object.keys(tran.vectors)[0];
    if (defaultOut && tran.vectors[defaultOut]?.length >= 16) {
      fft = computeFFTFromVector(tran.time, tran.vectors[defaultOut], defaultOut, extraOptions?.fftWindow ?? 'hann');
      logs.push(
        `FFT (${defaultOut}): f0=${formatEng(fft.fundamentalFreq, 'Hz')}, THD=${fft.thdPercent.toFixed(3)}%, SFDR=${fft.sfdrDbc.toFixed(2)} dBc`
      );
    }
  }

  let ac: ACResult | null = null;
  if (parsed.ac) {
    const freqs = buildFreqSweep(parsed.ac.sweep, parsed.ac.points, parsed.ac.fstart, parsed.ac.fstop);
    ac = solveACAtFrequencies(ic, parsed, opSolve.x, freqs, parsed.temperature);
    logs.push(`AC analysis (${parsed.ac.sweep}): ${freqs.length} points from ${formatEng(parsed.ac.fstart, 'Hz')} to ${formatEng(parsed.ac.fstop, 'Hz')}`);
  }

  let sp: SParamResult | null = null;
  if (parsed.sp || extraOptions?.runSParam || parsed.rfPorts.length >= 1) {
    sp = solveSParameters(parsed, extraOptions?.spConfig);
    if (sp) {
      logs.push(`S-Parameter analysis (Z0=${sp.z0} Ω): ${sp.freq.length} points from ${formatEng(sp.freq[0], 'Hz')} to ${formatEng(sp.freq[sp.freq.length - 1], 'Hz')}`);
    }
  }

  let tempSweep: TempSweepResult | null = null;
  if (parsed.temp && parsed.temp.temps.length > 1) {
    const tmin = Math.min(...parsed.temp.temps);
    const tmax = Math.max(...parsed.temp.temps);
    tempSweep = solveTemperatureSweep(parsed, tmin, tmax, Math.max(5, (tmax - tmin) / 10));
  }

  const elapsedMs = performance.now() - t0Perf;
  logs.push('');
  logs.push(`Total analysis time (seconds) = ${(elapsedMs / 1000).toFixed(4)}`);

  return {
    timestamp: nowStr,
    circuitTitle: parsed.title,
    op,
    tran,
    ac,
    sp,
    fft,
    nonlinear: null,
    tempSweep,
    oscSweep: null,
    consoleLog: logs.join('\n'),
    elapsedMs,
  };
}

import { parseSpiceNumber } from './units';

export interface ParsedModel {
  name: string;
  type: 'D' | 'NPN' | 'PNP' | 'NMOS' | 'PMOS' | 'NJF' | 'PJF';
  params: Record<string, number>;
}

export interface WaveformSpec {
  kind: 'DC' | 'SIN' | 'PULSE' | 'PWL' | 'EXP';
  params: number[];
  pwlPairs?: Array<[number, number]>;
}

export interface ParsedElement {
  id: string;
  kind: 'R' | 'C' | 'L' | 'K' | 'V' | 'I' | 'D' | 'Q' | 'M' | 'J' | 'E' | 'G' | 'F' | 'H' | 'B' | 'T';
  nodes: string[];
  value: number;
  modelName?: string;
  params: Record<string, number>;
  acMag?: number;
  acPhaseDeg?: number;
  waveform?: WaveformSpec;
  // For K mutual inductor
  inductor1?: string;
  inductor2?: string;
  // For F/H current-controlled sources
  ctrlSource?: string;
  // For B behavioral source
  bMode?: 'V' | 'I';
  bExpr?: string;
  // For RF Port (tagged from RRP* or P*)
  rfPortNumber?: number;
  rfZ0?: number;
  // Multiplier / area
  area?: number;
  ic?: number;
}

export interface TranDirective {
  tstep: number;
  tstop: number;
  tstart: number;
  tmax?: number;
  uic?: boolean;
}

export interface AcDirective {
  sweep: 'dec' | 'oct' | 'lin';
  points: number;
  fstart: number;
  fstop: number;
}

export interface SpDirective {
  sweep: 'lin' | 'log';
  points: number;
  fstart: number;
  fstop: number;
  z0: number;
}

export interface TempDirective {
  temps: number[];
}

export interface ParsedCircuit {
  title: string;
  nodes: string[];
  elements: ParsedElement[];
  models: Record<string, ParsedModel>;
  params: Record<string, number>;
  tran?: TranDirective;
  ac?: AcDirective;
  sp?: SpDirective;
  temp?: TempDirective;
  runOp: boolean;
  temperature: number;
  rfPorts: Array<{ portNum: number; posNode: string; negNode: string; z0: number; elementId: string }>;
  warnings: string[];
}

interface SubcktDef {
  name: string;
  ports: string[];
  params: Record<string, number>;
  lines: string[];
}

function preprocessLines(rawNetlist: string): string[] {
  const rawLines = rawNetlist.split(/\r?\n/);
  const joined: string[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i].trim();
    if (!line) continue;
    if (line.startsWith('+') && joined.length > 0) {
      joined[joined.length - 1] += ' ' + line.slice(1).trim();
    } else {
      joined.push(line);
    }
  }
  return joined;
}

function stripInlineComment(line: string): string {
  // Don't strip inside quotes or behavioral expressions unless ';'
  const semiIdx = line.indexOf(';');
  if (semiIdx >= 0) return line.slice(0, semiIdx).trim();
  return line.trim();
}

function tokenizeLine(line: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < line.length) {
    while (i < line.length && /\s/.test(line[i])) i++;
    if (i >= line.length) break;

    if (line[i] === '"' || line[i] === "'") {
      const q = line[i++];
      const start = i;
      while (i < line.length && line[i] !== q) i++;
      tokens.push(line.slice(start, i));
      if (i < line.length) i++;
      continue;
    }

    // Keep {expr} together
    if (line[i] === '{') {
      let depth = 0;
      const start = i;
      while (i < line.length) {
        if (line[i] === '{') depth++;
        else if (line[i] === '}') {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        }
        i++;
      }
      tokens.push(line.slice(start, i));
      continue;
    }

    // Keep SIN(...) / PULSE(...) / PWL(...) / V=(...) / I=(...) together if parens present
    const start = i;
    let parenDepth = 0;
    while (i < line.length) {
      const ch = line[i];
      if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
      else if (/\s/.test(ch) && parenDepth === 0) break;
      i++;
    }
    tokens.push(line.slice(start, i));
  }
  return tokens;
}

function parseKeyValParams(tokens: string[], envParams: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const eq = tok.indexOf('=');
    if (eq > 0) {
      const k = tok.slice(0, eq).trim().toUpperCase();
      const vStr = tok.slice(eq + 1).trim();
      out[k] = parseSpiceNumber(vStr, envParams);
    }
  }
  return out;
}

function parseModelLine(line: string, envParams: Record<string, number>): ParsedModel | null {
  // .model NAME TYPE(params...) or .model NAME TYPE params...
  const cleaned = line.replace(/\(/g, ' ').replace(/\)/g, ' ');
  const tokens = tokenizeLine(cleaned);
  if (tokens.length < 3) return null;
  const name = tokens[1];
  const rawType = tokens[2].toUpperCase();
  let type: ParsedModel['type'] = 'D';
  if (rawType === 'D') type = 'D';
  else if (rawType === 'NPN') type = 'NPN';
  else if (rawType === 'PNP') type = 'PNP';
  else if (rawType === 'NMOS' || rawType === 'VDMOS') type = 'NMOS';
  else if (rawType === 'PMOS') type = 'PMOS';
  else if (rawType === 'NJF') type = 'NJF';
  else if (rawType === 'PJF') type = 'PJF';
  else return null;

  const params = parseKeyValParams(tokens.slice(3), envParams);
  return { name, type, params };
}

function parseSourceDetails(
  tokens: string[],
  envParams: Record<string, number>
): { dc: number; acMag: number; acPhaseDeg: number; waveform?: WaveformSpec } {
  let dc = 0;
  let acMag = 0;
  let acPhaseDeg = 0;
  let waveform: WaveformSpec | undefined;

  let idx = 0;
  // Check standalone first numeric value if not DC/AC/SIN/PULSE
  while (idx < tokens.length) {
    const t = tokens[idx];
    const upper = t.toUpperCase();

    if (upper === 'DC') {
      if (idx + 1 < tokens.length) {
        dc = parseSpiceNumber(tokens[idx + 1], envParams);
        idx += 2;
        continue;
      }
    } else if (upper === 'AC') {
      acMag = idx + 1 < tokens.length ? parseSpiceNumber(tokens[idx + 1], envParams) : 1;
      // Optional phase if next token is numeric
      if (idx + 2 < tokens.length && /^[+-]?[\d.{]/.test(tokens[idx + 2])) {
        acPhaseDeg = parseSpiceNumber(tokens[idx + 2], envParams);
        idx += 3;
      } else {
        idx += 2;
      }
      continue;
    } else if (/^SIN\s*\(/i.test(t)) {
      const inner = t.replace(/^SIN\s*\(/i, '').replace(/\)$/, '');
      const args = inner.split(/[\s,]+/).filter(Boolean).map((a) => parseSpiceNumber(a, envParams));
      waveform = { kind: 'SIN', params: args };
      if (dc === 0 && args.length >= 1) dc = args[0];
      idx++;
      continue;
    } else if (/^PULSE\s*\(/i.test(t)) {
      const inner = t.replace(/^PULSE\s*\(/i, '').replace(/\)$/, '');
      const args = inner.split(/[\s,]+/).filter(Boolean).map((a) => parseSpiceNumber(a, envParams));
      waveform = { kind: 'PULSE', params: args };
      if (dc === 0 && args.length >= 1) dc = args[0];
      idx++;
      continue;
    } else if (/^PWL\s*\(/i.test(t)) {
      const inner = t.replace(/^PWL\s*\(/i, '').replace(/\)$/, '');
      const nums = inner.split(/[\s,]+/).filter(Boolean).map((a) => parseSpiceNumber(a, envParams));
      const pairs: Array<[number, number]> = [];
      for (let k = 0; k + 1 < nums.length; k += 2) {
        pairs.push([nums[k], nums[k + 1]]);
      }
      waveform = { kind: 'PWL', params: [], pwlPairs: pairs };
      if (dc === 0 && pairs.length > 0) dc = pairs[0][1];
      idx++;
      continue;
    } else if (/^EXP\s*\(/i.test(t)) {
      const inner = t.replace(/^EXP\s*\(/i, '').replace(/\)$/, '');
      const args = inner.split(/[\s,]+/).filter(Boolean).map((a) => parseSpiceNumber(a, envParams));
      waveform = { kind: 'EXP', params: args };
      if (dc === 0 && args.length >= 1) dc = args[0];
      idx++;
      continue;
    } else if (/^[+-]?(\d|\.\d|\{)/.test(t) && idx === 0) {
      dc = parseSpiceNumber(t, envParams);
      idx++;
      continue;
    }
    idx++;
  }

  return { dc, acMag, acPhaseDeg, waveform };
}

function normNode(n: string): string {
  const lower = n.toLowerCase();
  if (lower === '0' || lower === 'gnd' || lower === 'gnd!' || lower === '0!') return '0';
  return lower;
}

export function parseSpiceNetlist(rawNetlist: string, extraModelsRaw = ''): ParsedCircuit {
  const combinedText = extraModelsRaw ? `${rawNetlist}\n${extraModelsRaw}` : rawNetlist;
  const allLines = preprocessLines(combinedText);

  const title = allLines.length > 0 && allLines[0].startsWith('*') ? allLines[0].slice(1).trim() : 'AgentSPICE Circuit';
  const globalParams: Record<string, number> = {
    temp: 27,
    tnom: 27,
    pi: Math.PI,
  };
  const models: Record<string, ParsedModel> = {};
  const subckts: Record<string, SubcktDef> = {};
  const topLines: string[] = [];
  const warnings: string[] = [];

  // First pass: collect .subckt blocks, .param, .model, and top-level lines
  let currentSubckt: SubcktDef | null = null;

  for (let i = 0; i < allLines.length; i++) {
    const line = stripInlineComment(allLines[i]);
    if (!line || line.startsWith('*')) continue;

    const lower = line.toLowerCase();
    if (lower.startsWith('.subckt ')) {
      const tokens = tokenizeLine(line);
      const name = tokens[1]?.toLowerCase() || 'subckt';
      const ports: string[] = [];
      const subParams: Record<string, number> = {};
      let inParams = false;
      for (let k = 2; k < tokens.length; k++) {
        const tk = tokens[k];
        if (tk.toLowerCase() === 'params:') {
          inParams = true;
          continue;
        }
        if (tk.includes('=') || inParams) {
          const eq = tk.indexOf('=');
          if (eq > 0) {
            subParams[tk.slice(0, eq).toLowerCase()] = parseSpiceNumber(tk.slice(eq + 1), globalParams);
          }
        } else {
          ports.push(tk.toLowerCase());
        }
      }
      currentSubckt = { name, ports, params: subParams, lines: [] };
      continue;
    }

    if (lower.startsWith('.ends')) {
      if (currentSubckt) {
        subckts[currentSubckt.name] = currentSubckt;
        currentSubckt = null;
      }
      continue;
    }

    if (currentSubckt) {
      currentSubckt.lines.push(line);
      continue;
    }

    if (lower.startsWith('.param ')) {
      const rest = line.slice(7).trim();
      const tokens = tokenizeLine(rest);
      for (const tk of tokens) {
        const eq = tk.indexOf('=');
        if (eq > 0) {
          const pname = tk.slice(0, eq).trim().toLowerCase();
          const pval = parseSpiceNumber(tk.slice(eq + 1).trim(), globalParams);
          globalParams[pname] = pval;
        }
      }
      continue;
    }

    if (lower.startsWith('.model ')) {
      const m = parseModelLine(line, globalParams);
      if (m) models[m.name.toLowerCase()] = m;
      continue;
    }

    if (lower.startsWith('.include') || lower.startsWith('.lib') || lower.startsWith('.end')) {
      continue;
    }

    topLines.push(line);
  }

  let tran: TranDirective | undefined;
  let ac: AcDirective | undefined;
  let sp: SpDirective | undefined;
  let tempDir: TempDirective | undefined;
  let runOp = true;
  let temperature = globalParams.temp ?? 27;

  const elements: ParsedElement[] = [];
  const rfPorts: ParsedCircuit['rfPorts'] = [];

  function mapSubNode(node: string, prefix: string, portMap: Record<string, string>): string {
    const ln = normNode(node);
    if (ln === '0') return '0';
    if (ln in portMap) return portMap[ln];
    return `${prefix}.${ln}`;
  }

  function processStatement(
    line: string,
    prefix: string,
    portMap: Record<string, string>,
    localParams: Record<string, number>,
    depth = 0
  ) {
    if (depth > 8) {
      warnings.push(`Max subcircuit nesting depth exceeded at ${line}`);
      return;
    }
    const lower = line.toLowerCase();

    // Directives
    if (lower.startsWith('.')) {
      if (lower.startsWith('.model ')) {
        const m = parseModelLine(line, localParams);
        if (m) models[m.name.toLowerCase()] = m;
        return;
      }
      if (lower.startsWith('.param ')) {
        const tokens = tokenizeLine(line.slice(7));
        for (const tk of tokens) {
          const eq = tk.indexOf('=');
          if (eq > 0) {
            localParams[tk.slice(0, eq).toLowerCase()] = parseSpiceNumber(tk.slice(eq + 1), localParams);
          }
        }
        return;
      }
      if (lower.startsWith('.op')) {
        runOp = true;
        return;
      }
      if (lower.startsWith('.tran')) {
        const tokens = tokenizeLine(line);
        const tstep = parseSpiceNumber(tokens[1] || '1u', localParams);
        const tstop = parseSpiceNumber(tokens[2] || '1m', localParams);
        let tstart = 0;
        let tmax: number | undefined;
        let uic = false;
        for (let k = 3; k < tokens.length; k++) {
          if (tokens[k].toLowerCase() === 'uic') uic = true;
          else if (k === 3) tstart = parseSpiceNumber(tokens[k], localParams);
          else if (k === 4) tmax = parseSpiceNumber(tokens[k], localParams);
        }
        tran = { tstep: Math.max(1e-12, tstep), tstop: Math.max(1e-11, tstop), tstart: Math.max(0, tstart), tmax, uic };
        return;
      }
      if (lower.startsWith('.ac')) {
        const tokens = tokenizeLine(line);
        const sweepRaw = (tokens[1] || 'dec').toLowerCase();
        const sweep = sweepRaw === 'oct' ? 'oct' : sweepRaw === 'lin' ? 'lin' : 'dec';
        const points = Math.max(2, Math.round(parseSpiceNumber(tokens[2] || '20', localParams)));
        const fstart = Math.max(1e-3, parseSpiceNumber(tokens[3] || '10', localParams));
        const fstop = Math.max(fstart * 1.01, parseSpiceNumber(tokens[4] || '100Meg', localParams));
        ac = { sweep, points, fstart, fstop };
        return;
      }
      if (lower.startsWith('.sp')) {
        const tokens = tokenizeLine(line);
        const sweepRaw = (tokens[1] || 'lin').toLowerCase();
        const sweep = sweepRaw === 'log' || sweepRaw === 'dec' ? 'log' : 'lin';
        const points = Math.max(5, Math.round(parseSpiceNumber(tokens[2] || '101', localParams)));
        const fstart = Math.max(1, parseSpiceNumber(tokens[3] || '1Meg', localParams));
        const fstop = Math.max(fstart * 1.01, parseSpiceNumber(tokens[4] || '100Meg', localParams));
        const kv = parseKeyValParams(tokens.slice(5), localParams);
        sp = { sweep, points, fstart, fstop, z0: kv.Z0 ?? 50 };
        return;
      }
      if (lower.startsWith('.temp')) {
        const tokens = tokenizeLine(line).slice(1);
        const temps = tokens.map((t) => parseSpiceNumber(t, localParams)).filter((n) => Number.isFinite(n));
        if (temps.length === 1) {
          temperature = temps[0];
        } else if (temps.length > 1) {
          tempDir = { temps };
        }
        return;
      }
      if (lower.startsWith('.options') || lower.startsWith('.option')) {
        const kv = parseKeyValParams(tokenizeLine(line).slice(1), localParams);
        if ('TEMP' in kv) temperature = kv.TEMP;
        return;
      }
      return;
    }

    const tokens = tokenizeLine(line);
    if (tokens.length < 2) return;

    const rawId = tokens[0];
    const id = prefix ? `${prefix}.${rawId.toLowerCase()}` : rawId.toLowerCase();
    const firstChar = rawId[0].toUpperCase();
    const resolveNode = (n: string) => (prefix ? mapSubNode(n, prefix, portMap) : normNode(n));

    if (firstChar === 'X') {
      // Subcircuit call: Xname n1 n2 ... subcktName [PARAMS: k=v ...]
      let paramStart = tokens.findIndex((tk) => tk.includes('=') || tk.toLowerCase() === 'params:');
      if (paramStart === -1) paramStart = tokens.length;
      const subName = tokens[paramStart - 1]?.toLowerCase();
      const subDef = subckts[subName];
      if (!subDef) {
        warnings.push(`Subcircuit "${subName}" not found for ${rawId}`);
        return;
      }
      const callNodes = tokens.slice(1, paramStart - 1).map(resolveNode);
      const nextPortMap: Record<string, string> = {};
      subDef.ports.forEach((p, idx) => {
        nextPortMap[p] = callNodes[idx] ?? '0';
      });
      const subParams: Record<string, number> = { ...localParams, ...subDef.params };
      for (let k = paramStart; k < tokens.length; k++) {
        const eq = tokens[k].indexOf('=');
        if (eq > 0) {
          subParams[tokens[k].slice(0, eq).toLowerCase()] = parseSpiceNumber(tokens[k].slice(eq + 1), localParams);
        }
      }
      for (const sLine of subDef.lines) {
        processStatement(sLine, id, nextPortMap, subParams, depth + 1);
      }
      return;
    }

    if (firstChar === 'R') {
      const n1 = resolveNode(tokens[1]);
      const n2 = resolveNode(tokens[2]);
      const val = Math.max(1e-6, parseSpiceNumber(tokens[3], localParams));
      const kv = parseKeyValParams(tokens.slice(4), localParams);
      const elem: ParsedElement = { id, kind: 'R', nodes: [n1, n2], value: val, params: kv };
      // Check RF Port convention (RRP1, RRP2, or PORT=...)
      const rfMatch = rawId.match(/^RRP(\d+)$/i);
      if (rfMatch || 'PORT' in kv) {
        const portNum = rfMatch ? parseInt(rfMatch[1], 10) : Math.round(kv.PORT || 1);
        elem.rfPortNumber = portNum;
        elem.rfZ0 = val;
        rfPorts.push({ portNum, posNode: n1, negNode: n2, z0: val, elementId: id });
      }
      elements.push(elem);
      return;
    }

    if (firstChar === 'C') {
      const n1 = resolveNode(tokens[1]);
      const n2 = resolveNode(tokens[2]);
      const val = Math.max(1e-18, parseSpiceNumber(tokens[3], localParams));
      const kv = parseKeyValParams(tokens.slice(4), localParams);
      elements.push({ id, kind: 'C', nodes: [n1, n2], value: val, params: kv, ic: kv.IC });
      return;
    }

    if (firstChar === 'L') {
      const n1 = resolveNode(tokens[1]);
      const n2 = resolveNode(tokens[2]);
      const val = Math.max(1e-15, parseSpiceNumber(tokens[3], localParams));
      const kv = parseKeyValParams(tokens.slice(4), localParams);
      elements.push({ id, kind: 'L', nodes: [n1, n2], value: val, params: kv, ic: kv.IC });
      return;
    }

    if (firstChar === 'K') {
      const l1 = prefix ? `${prefix}.${tokens[1].toLowerCase()}` : tokens[1].toLowerCase();
      const l2 = prefix ? `${prefix}.${tokens[2].toLowerCase()}` : tokens[2].toLowerCase();
      const kCoeff = Math.max(-0.9999, Math.min(0.9999, parseSpiceNumber(tokens[3], localParams)));
      elements.push({
        id,
        kind: 'K',
        nodes: [],
        value: kCoeff,
        params: {},
        inductor1: l1,
        inductor2: l2,
      });
      return;
    }

    if (firstChar === 'V' || firstChar === 'I') {
      const n1 = resolveNode(tokens[1]);
      const n2 = resolveNode(tokens[2]);
      const details = parseSourceDetails(tokens.slice(3), localParams);
      elements.push({
        id,
        kind: firstChar,
        nodes: [n1, n2],
        value: details.dc,
        acMag: details.acMag,
        acPhaseDeg: details.acPhaseDeg,
        waveform: details.waveform,
        params: {},
      });
      return;
    }

    if (firstChar === 'D') {
      const n1 = resolveNode(tokens[1]);
      const n2 = resolveNode(tokens[2]);
      const modelName = (tokens[3] || 'D_GENERIC').toLowerCase();
      const kv = parseKeyValParams(tokens.slice(4), localParams);
      elements.push({ id, kind: 'D', nodes: [n1, n2], value: 1, modelName, params: kv, area: kv.AREA ?? 1 });
      return;
    }

    if (firstChar === 'Q') {
      const nc = resolveNode(tokens[1]);
      const nb = resolveNode(tokens[2]);
      const ne = resolveNode(tokens[3]);
      // Optional substrate node if 4th token isn't model
      let modelIdx = 4;
      if (tokens[5] && !tokens[5].includes('=') && tokens[4].toLowerCase() in models === false && tokens[5].toLowerCase() in models) {
        modelIdx = 5;
      }
      const modelName = (tokens[modelIdx] || 'Q_NPN').toLowerCase();
      const kv = parseKeyValParams(tokens.slice(modelIdx + 1), localParams);
      elements.push({ id, kind: 'Q', nodes: [nc, nb, ne], value: 1, modelName, params: kv, area: kv.AREA ?? 1 });
      return;
    }

    if (firstChar === 'M') {
      const nd = resolveNode(tokens[1]);
      const ng = resolveNode(tokens[2]);
      const ns = resolveNode(tokens[3]);
      // Mname nd ng ns nb model [W=...] [L=...]
      let nb = ns;
      let modelIdx = 4;
      if (tokens.length >= 6 && !tokens[5].includes('=')) {
        nb = resolveNode(tokens[4]);
        modelIdx = 5;
      }
      const modelName = (tokens[modelIdx] || 'NMOS_STD').toLowerCase();
      const kv = parseKeyValParams(tokens.slice(modelIdx + 1), localParams);
      elements.push({ id, kind: 'M', nodes: [nd, ng, ns, nb], value: 1, modelName, params: kv });
      return;
    }

    if (firstChar === 'J') {
      const nd = resolveNode(tokens[1]);
      const ng = resolveNode(tokens[2]);
      const ns = resolveNode(tokens[3]);
      const modelName = (tokens[4] || 'NJF_STD').toLowerCase();
      const kv = parseKeyValParams(tokens.slice(5), localParams);
      elements.push({ id, kind: 'J', nodes: [nd, ng, ns], value: 1, modelName, params: kv });
      return;
    }

    if (firstChar === 'E' || firstChar === 'G') {
      const np = resolveNode(tokens[1]);
      const nn = resolveNode(tokens[2]);
      const ncp = resolveNode(tokens[3]);
      const ncn = resolveNode(tokens[4]);
      const gain = parseSpiceNumber(tokens[5] || '1', localParams);
      elements.push({ id, kind: firstChar, nodes: [np, nn, ncp, ncn], value: gain, params: {} });
      return;
    }

    if (firstChar === 'F' || firstChar === 'H') {
      const np = resolveNode(tokens[1]);
      const nn = resolveNode(tokens[2]);
      const ctrl = prefix ? `${prefix}.${tokens[3].toLowerCase()}` : tokens[3].toLowerCase();
      const gain = parseSpiceNumber(tokens[4] || '1', localParams);
      elements.push({ id, kind: firstChar, nodes: [np, nn], value: gain, ctrlSource: ctrl, params: {} });
      return;
    }

    if (firstChar === 'B') {
      const np = resolveNode(tokens[1]);
      const nn = resolveNode(tokens[2]);
      const exprToken = tokens.slice(3).join(' ');
      const m = exprToken.match(/^\s*([VI])\s*=\s*(.+)$/i);
      const bMode: 'V' | 'I' = m && m[1].toUpperCase() === 'I' ? 'I' : 'V';
      let rawExpr = m ? m[2].trim() : exprToken.trim();
      // Rewrite node references inside V(...) and I(...) when inside subcircuit
      if (prefix) {
        rawExpr = rawExpr.replace(/\bV\s*\(\s*([^)]+)\s*\)/gi, (_, inner) => {
          const parts = inner.split(',').map((p: string) => resolveNode(p.trim()));
          return `V(${parts.join(',')})`;
        });
        rawExpr = rawExpr.replace(/\bI\s*\(\s*([^)]+)\s*\)/gi, (_, inner) => {
          const name = inner.trim().toLowerCase();
          return `I(${prefix}.${name})`;
        });
      }
      elements.push({ id, kind: 'B', nodes: [np, nn], value: 0, bMode, bExpr: rawExpr, params: {} });
      return;
    }

    if (firstChar === 'T') {
      // Lossless transmission line: Tname n1 n2 n3 n4 Z0=50 TD=5n (or F=14Meg NL=0.25)
      const n1 = resolveNode(tokens[1]);
      const n2 = resolveNode(tokens[2]);
      const n3 = resolveNode(tokens[3]);
      const n4 = resolveNode(tokens[4]);
      const kv = parseKeyValParams(tokens.slice(5), localParams);
      const z0 = kv.Z0 ?? 50;
      let td = kv.TD ?? 1e-9;
      if (kv.F && kv.NL) {
        td = kv.NL / kv.F;
      }
      elements.push({ id, kind: 'T', nodes: [n1, n2, n3, n4], value: z0, params: { ...kv, Z0: z0, TD: td } });
      return;
    }
  }

  for (const line of topLines) {
    processStatement(line, '', {}, { ...globalParams }, 0);
  }

  // Collect unique non-ground nodes
  const nodeSet = new Set<string>();
  for (const el of elements) {
    for (const n of el.nodes) {
      if (n !== '0') nodeSet.add(n);
    }
  }

  return {
    title,
    nodes: Array.from(nodeSet),
    elements,
    models,
    params: globalParams,
    tran,
    ac,
    sp,
    temp: tempDir,
    runOp,
    temperature,
    rfPorts: rfPorts.sort((a, b) => a.portNum - b.portNum),
    warnings,
  };
}

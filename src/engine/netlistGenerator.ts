import { PartDefinition, SchematicComponent, SchematicSheet, SpiceModelDef } from '../types/spice';

export function getPinWorldPosition(
  comp: SchematicComponent,
  pinDx: number,
  pinDy: number
): { x: number; y: number } {
  let dx = pinDx;
  let dy = pinDy;
  if (comp.mirrored) {
    dx = -dx;
  }
  const rad = ((comp.rotation % 360) * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  return { x: Math.round(comp.x + rx), y: Math.round(comp.y + ry) };
}

class UnionFind {
  parent: Map<string, string> = new Map();

  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    let curr = x;
    while (curr !== root) {
      const next = this.parent.get(curr)!;
      this.parent.set(curr, root);
      curr = next;
    }
    return root;
  }

  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      // Prefer '0' or named labels as root
      if (ra === '0') this.parent.set(rb, ra);
      else if (rb === '0') this.parent.set(ra, rb);
      else this.parent.set(rb, ra);
    }
  }
}

function ptKey(x: number, y: number): string {
  return `${Math.round(x)},${Math.round(y)}`;
}

function pointOnSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number, tol = 2): boolean {
  const minX = Math.min(x1, x2) - tol;
  const maxX = Math.max(x1, x2) + tol;
  const minY = Math.min(y1, y2) - tol;
  const maxY = Math.max(y1, y2) + tol;
  if (px < minX || px > maxX || py < minY || py > maxY) return false;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1) return Math.hypot(px - x1, py - y1) <= tol;
  const cross = Math.abs((px - x1) * dy - (py - y1) * dx);
  return cross / Math.sqrt(len2) <= tol;
}

export interface NetConnectivity {
  pinNetMap: Map<string, string>; // `${compId}:${pinId}` -> netName
  pointNetMap: Map<string, string>; // `x,y` -> netName
  netPoints: Map<string, Array<{ x: number; y: number }>>;
}

export function computeNetConnectivity(
  sheet: SchematicSheet,
  partMap: Record<string, PartDefinition>
): NetConnectivity {
  const uf = new UnionFind();
  const allPoints: Array<{ x: number; y: number; key: string }> = [];

  const registerPt = (x: number, y: number): string => {
    const k = ptKey(x, y);
    uf.find(k);
    allPoints.push({ x: Math.round(x), y: Math.round(y), key: k });
    return k;
  };

  // Register wire endpoints
  for (const w of sheet.wires) {
    const k1 = registerPt(w.x1, w.y1);
    const k2 = registerPt(w.x2, w.y2);
    uf.union(k1, k2);
  }

  // Register component pins
  for (const comp of sheet.components) {
    if (comp.disabled) continue;
    const def = partMap[comp.type];
    if (!def) continue;
    const pinKeys: string[] = [];
    for (const pin of def.pins) {
      const pos = getPinWorldPosition(comp, pin.dx, pin.dy);
      const k = registerPt(pos.x, pos.y);
      pinKeys.push(k);
      if (comp.type === 'ground') {
        uf.union(k, '0');
      }
    }
    if (comp.thru && pinKeys.length >= 2) {
      uf.union(pinKeys[0], pinKeys[1]);
    }
  }

  // Register labels
  for (const lbl of sheet.labels) {
    registerPt(lbl.x, lbl.y);
  }

  // Check T-junctions: any point lying on a wire segment joins that wire
  for (const pt of allPoints) {
    for (const w of sheet.wires) {
      if (pointOnSegment(pt.x, pt.y, w.x1, w.y1, w.x2, w.y2, 2)) {
        uf.union(pt.key, ptKey(w.x1, w.y1));
      }
    }
  }

  // Group net labels by name -> all points with same label name share net!
  const labelByName = new Map<string, string[]>();
  const rootToPreferredName = new Map<string, string>();

  for (const lbl of sheet.labels) {
    const k = ptKey(lbl.x, lbl.y);
    const cleanName = lbl.name.trim();
    if (!cleanName) continue;
    if (!labelByName.has(cleanName)) labelByName.set(cleanName, []);
    labelByName.get(cleanName)!.push(k);
  }

  for (const [name, keys] of labelByName.entries()) {
    for (let i = 1; i < keys.length; i++) {
      uf.union(keys[0], keys[i]);
    }
  }

  // Assign names after all unions
  for (const [name, keys] of labelByName.entries()) {
    const root = uf.find(keys[0]);
    if (root === '0' || name.toLowerCase() === 'gnd' || name === '0') {
      rootToPreferredName.set(root, '0');
    } else if (!rootToPreferredName.has(root)) {
      rootToPreferredName.set(root, name);
    }
  }

  // Ground components force root -> '0'
  for (const comp of sheet.components) {
    if (comp.type === 'ground' && !comp.disabled) {
      const def = partMap[comp.type];
      if (def?.pins[0]) {
        const pos = getPinWorldPosition(comp, def.pins[0].dx, def.pins[0].dy);
        const r = uf.find(ptKey(pos.x, pos.y));
        rootToPreferredName.set(r, '0');
      }
    }
  }

  let autoIdx = 1;
  const getNetNameForRoot = (root: string): string => {
    if (root === '0') return '0';
    if (!rootToPreferredName.has(root)) {
      rootToPreferredName.set(root, `N${String(autoIdx++).padStart(3, '0')}`);
    }
    return rootToPreferredName.get(root)!;
  };

  const pinNetMap = new Map<string, string>();
  const pointNetMap = new Map<string, string>();
  const netPoints = new Map<string, Array<{ x: number; y: number }>>();

  for (const pt of allPoints) {
    const net = getNetNameForRoot(uf.find(pt.key));
    pointNetMap.set(pt.key, net);
    if (!netPoints.has(net)) netPoints.set(net, []);
    netPoints.get(net)!.push({ x: pt.x, y: pt.y });
  }

  for (const comp of sheet.components) {
    const def = partMap[comp.type];
    if (!def) continue;
    for (const pin of def.pins) {
      const pos = getPinWorldPosition(comp, pin.dx, pin.dy);
      const net = pointNetMap.get(ptKey(pos.x, pos.y)) ?? '0';
      pinNetMap.set(`${comp.id}:${pin.id}`, net);
    }
  }

  return { pinNetMap, pointNetMap, netPoints };
}

export function generateNetlistFromSheet(
  projectTitle: string,
  sheet: SchematicSheet,
  partMap: Record<string, PartDefinition>,
  models: SpiceModelDef[]
): string {
  const conn = computeNetConnectivity(sheet, partMap);
  const lines: string[] = [];
  lines.push(`* ${projectTitle}`);
  lines.push(`* Generated by AgentSPICE hierarchical schematic editor`);
  lines.push('');

  const getPinNet = (comp: SchematicComponent, pinIdx: number): string => {
    const def = partMap[comp.type];
    const pin = def?.pins[pinIdx];
    if (!pin) return '0';
    return conn.pinNetMap.get(`${comp.id}:${pin.id}`) ?? '0';
  };

  lines.push(`* Root sheet: ${sheet.name}`);

  for (const comp of sheet.components) {
    if (comp.type === 'ground' || comp.type === 'net_port') continue;
    if (comp.disabled) {
      lines.push(`* [DISABLED] ${comp.refDes} (${comp.type}) ${comp.value}`);
      continue;
    }
    if (comp.thru) {
      lines.push(`* [THRU] ${comp.refDes} shorted`);
      continue;
    }

    if (comp.spiceLine && comp.spiceLine.trim()) {
      // Allow component to specify template or custom lines with {pin0}, {pin1}...
      let custom = comp.spiceLine;
      const def = partMap[comp.type];
      if (def) {
        def.pins.forEach((p, idx) => {
          const net = conn.pinNetMap.get(`${comp.id}:${p.id}`) ?? '0';
          custom = custom.replace(new RegExp(`\\{pin${idx}\\}`, 'g'), net);
        });
      }
      lines.push(custom);
      continue;
    }

    const n0 = getPinNet(comp, 0);
    const n1 = getPinNet(comp, 1);
    const n2 = getPinNet(comp, 2);
    const n3 = getPinNet(comp, 3);

    switch (comp.type) {
      case 'resistor':
      case 'resistor_iec':
      case 'var_resistor':
      case 'thermistor_ntc':
      case 'thermistor_ptc':
      case 'fuse':
        lines.push(`${comp.refDes} ${n0} ${n1} ${comp.value}`);
        break;
      case 'potentiometer': {
        const wiper = comp.params?.WIPER ? parseFloat(comp.params.WIPER) : 0.5;
        const rTot = comp.value;
        lines.push(`R${comp.refDes}_A ${n0} ${n2} {${rTot}*(1-${wiper})}`);
        lines.push(`R${comp.refDes}_B ${n2} ${n1} {${rTot}*${wiper}}`);
        break;
      }
      case 'capacitor':
      case 'capacitor_pol':
      case 'var_capacitor':
      case 'capacitor_esr':
        lines.push(`${comp.refDes} ${n0} ${n1} ${comp.value}`);
        break;
      case 'inductor':
      case 'var_inductor':
      case 'inductor_dcr':
      case 'ferrite_bead': {
        const rser = comp.params?.RSER ? ` Rser=${comp.params.RSER}` : '';
        lines.push(`${comp.refDes} ${n0} ${n1} ${comp.value}${rser}`);
        break;
      }
      case 'crystal':
        lines.push(`L${comp.refDes}_M ${n0} ${comp.refDes}_x1 15m`);
        lines.push(`C${comp.refDes}_M ${comp.refDes}_x1 ${n1} 25f`);
        lines.push(`R${comp.refDes}_M ${n0} ${comp.refDes}_x1 18`);
        lines.push(`C${comp.refDes}_0 ${n0} ${n1} 4.5p`);
        break;
      case 'vsource_dc':
      case 'vsource_ac':
      case 'vsource_sin':
      case 'vsource_pulse':
        lines.push(`${comp.refDes} ${n0} ${n1} ${comp.value}`);
        break;
      case 'isource_dc':
      case 'isource_sin':
      case 'isource_pulse':
        lines.push(`${comp.refDes} ${n0} ${n1} ${comp.value}`);
        break;
      case 'vcvs':
      case 'vccs':
        lines.push(`${comp.refDes} ${n0} ${n1} ${n2} ${n3} ${comp.value}`);
        break;
      case 'cccs':
      case 'ccvs':
        lines.push(`${comp.refDes} ${n0} ${n1} ${comp.params?.CTRL || 'V1'} ${comp.value}`);
        break;
      case 'behavioral_v':
        lines.push(`${comp.refDes} ${n0} ${n1} V=${comp.value}`);
        break;
      case 'behavioral_i':
        lines.push(`${comp.refDes} ${n0} ${n1} I=${comp.value}`);
        break;
      case 'diode':
      case 'schottky':
      case 'zener':
      case 'varactor':
        lines.push(`${comp.refDes} ${n0} ${n1} ${comp.model || comp.value || '1N4148'}`);
        break;
      case 'npn':
      case 'pnp':
        lines.push(`${comp.refDes} ${n0} ${n1} ${n2} ${comp.model || comp.value || '2N3904'}`);
        break;
      case 'nmos':
      case 'pmos':
      case 'ldmos': {
        const mdl = comp.model || comp.value || 'NMOS_STD';
        const isSubckt = models.some((m) => m.kind === 'SUBCKT' && m.name.toLowerCase() === mdl.toLowerCase());
        if (isSubckt || comp.refDes.toUpperCase().startsWith('X')) {
          const ref = comp.refDes.toUpperCase().startsWith('X') ? comp.refDes : `X${comp.refDes}`;
          lines.push(`${ref} ${n0} ${n1} ${n2} ${mdl}`);
        } else {
          lines.push(`${comp.refDes} ${n0} ${n1} ${n2} ${n2} ${mdl}`);
        }
        break;
      }
      case 'njfet':
        lines.push(`${comp.refDes} ${n0} ${n1} ${n2} ${comp.model || comp.value || '2N3819'}`);
        break;
      case 'opamp': {
        // Pins: 0=in+, 1=in-, 2=out, 3=vp, 4=vn
        const n4 = getPinNet(comp, 4);
        const mdl = comp.model || comp.value || 'TL071';
        const ref = comp.refDes.toUpperCase().startsWith('X') ? comp.refDes : `X${comp.refDes}`;
        lines.push(`${ref} ${n0} ${n1} ${n2} ${n3} ${n4} ${mdl}`);
        break;
      }
      case 'rf_port': {
        const portNum = comp.params?.PORT || comp.refDes.replace(/\D/g, '') || '1';
        const z0 = comp.params?.Z0 || comp.value || '50';
        lines.push(`RRP${portNum} ${n0} ${n1} ${z0} PORT=${portNum}`);
        break;
      }
      case 'transformer_ct': {
        // 5-pin center-tapped transformer: 0=p1, 1=p2, 2=s1, 3=ct, 4=s2
        const n4 = getPinNet(comp, 4);
        const lp = comp.params?.LP || '50u';
        const ls = comp.params?.LS || '25u';
        const k = comp.params?.K || '0.995';
        const rp = comp.params?.RP || '0.05';
        const rs = comp.params?.RS || '0.03';
        const nm = comp.refDes;
        lines.push(`R${nm}_P ${n0} ${nm}_Pr ${rp}`);
        lines.push(`L${nm}_P ${nm}_Pr ${n1} ${lp}`);
        lines.push(`R${nm}_S1 ${n2} ${nm}_S1r ${rs}`);
        lines.push(`L${nm}_S1 ${nm}_S1r ${n3} {${ls}/4}`);
        lines.push(`R${nm}_S2 ${n3} ${nm}_S2r ${rs}`);
        lines.push(`L${nm}_S2 ${nm}_S2r ${n4} {${ls}/4}`);
        lines.push(`K${nm}_1 L${nm}_P L${nm}_S1 ${k}`);
        lines.push(`K${nm}_2 L${nm}_P L${nm}_S2 ${k}`);
        lines.push(`K${nm}_3 L${nm}_S1 L${nm}_S2 ${k}`);
        break;
      }
      case 'transformer_2w': {
        const lp = comp.params?.LP || '10u';
        const ls = comp.params?.LS || '10u';
        const k = comp.params?.K || '0.995';
        const nm = comp.refDes;
        lines.push(`L${nm}_P ${n0} ${n1} ${lp}`);
        lines.push(`L${nm}_S ${n2} ${n3} ${ls}`);
        lines.push(`K${nm} L${nm}_P L${nm}_S ${k}`);
        break;
      }
      case 'tline': {
        const z0 = comp.params?.Z0 || comp.value || '50';
        const td = comp.params?.TD || '5n';
        lines.push(`${comp.refDes} ${n0} ${n1} ${n2} ${n3} Z0=${z0} TD=${td}`);
        break;
      }
    }
  }

  // Append models referenced or in project
  if (models.length > 0) {
    lines.push('');
    lines.push('* AgentSPICE library models / subcircuits');
    for (const m of models) {
      lines.push(m.rawText.trim());
    }
  }

  if (sheet.analysisDirectives.length > 0) {
    lines.push('');
    lines.push('* Simulation directives');
    for (const dir of sheet.analysisDirectives) {
      lines.push(dir);
    }
  }

  lines.push('.end');
  return lines.join('\n');
}

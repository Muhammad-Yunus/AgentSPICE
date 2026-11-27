const SUFFIX_MAP: Record<string, number> = {
  t: 1e12,
  g: 1e9,
  meg: 1e6,
  k: 1e3,
  m: 1e-3,
  u: 1e-6,
  µ: 1e-6,
  n: 1e-9,
  p: 1e-12,
  f: 1e-15,
};

export function parseSpiceNumber(raw: string | number | undefined, params: Record<string, number> = {}): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  let s = String(raw).trim();
  if (!s) return 0;

  if (s.startsWith('{') && s.endsWith('}')) {
    s = s.slice(1, -1).trim();
    return evalSpiceExpr(s, params);
  }

  // Try direct numeric + SPICE suffix match
  const match = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(meg|[tgkmunpfµ])?(?:ohm|hz|v|a|f|h|s|w|db|deg|°c)?$/i);
  if (match) {
    const num = parseFloat(match[1]);
    const suf = (match[2] || '').toLowerCase();
    const mult = suf ? (SUFFIX_MAP[suf] ?? 1) : 1;
    return num * mult;
  }

  // Fallback to expression evaluator
  const evaluated = evalSpiceExpr(s, params);
  return Number.isFinite(evaluated) ? evaluated : 0;
}

export function formatEng(val: number, unit = '', sigFigs = 4): string {
  if (!Number.isFinite(val)) return `NaN${unit ? ' ' + unit : ''}`;
  if (Math.abs(val) < 1e-18) return `0${unit ? ' ' + unit : ''}`;

  const abs = Math.abs(val);
  const prefixes: Array<[number, string]> = [
    [1e12, 'T'],
    [1e9, 'G'],
    [1e6, 'M'],
    [1e3, 'k'],
    [1, ''],
    [1e-3, 'm'],
    [1e-6, 'µ'],
    [1e-9, 'n'],
    [1e-12, 'p'],
    [1e-15, 'f'],
  ];

  for (const [scale, prefix] of prefixes) {
    if (abs >= scale * 0.9995) {
      const scaled = val / scale;
      const formatted = Number(scaled.toPrecision(sigFigs)).toString();
      return `${formatted}${prefix ? ' ' + prefix : unit ? ' ' : ''}${unit}`.replace(/\s+([TGMkmµnpf])/, ' $1');
    }
  }
  return `${val.toExponential(2)}${unit ? ' ' + unit : ''}`;
}

export function formatBiasCompact(val: number, unit: 'V' | 'A'): string {
  if (!Number.isFinite(val)) return `0${unit}`;
  const abs = Math.abs(val);
  if (abs < 1e-15) return `0 ${unit}`;
  if (unit === 'V') {
    if (abs >= 1) return `${Number(val.toPrecision(4))} V`;
    if (abs >= 1e-3) return `${Number((val * 1e3).toPrecision(3))} mV`;
    if (abs >= 1e-6) return `${Number((val * 1e6).toPrecision(3))} µV`;
    return `${Number((val * 1e9).toPrecision(3))} nV`;
  }
  if (abs >= 1) return `${Number(val.toPrecision(4))} A`;
  if (abs >= 1e-3) return `${Number((val * 1e3).toPrecision(4))} mA`;
  if (abs >= 1e-6) return `${Number((val * 1e6).toPrecision(4))} µA`;
  if (abs >= 1e-9) return `${Number((val * 1e9).toPrecision(3))} nA`;
  return `${Number((val * 1e12).toPrecision(3))} pA`;
}

export function formatSchematicTag(val: number, unit: 'V' | 'A'): string {
  if (!Number.isFinite(val)) return `0${unit}`;
  const abs = Math.abs(val);
  if (abs < 1e-12) return `0${unit}`;
  if (unit === 'V') {
    if (abs >= 1) return `${Number(val.toPrecision(3))}${unit}`;
    if (abs >= 1e-3) return `${Number((val * 1e3).toPrecision(3))}m${unit}`;
    if (abs >= 1e-6) return `${Number((val * 1e6).toPrecision(3))}µ${unit}`;
    return `${Number((val * 1e9).toPrecision(3))}n${unit}`;
  }
  if (abs >= 1) return `${Number(val.toPrecision(3))}A`;
  if (abs >= 1e-3) return `${Number((val * 1e3).toPrecision(4))}mA`;
  if (abs >= 1e-6) return `${Number((val * 1e6).toPrecision(4))}µA`;
  if (abs >= 1e-9) return `${Number((val * 1e9).toPrecision(3))}nA`;
  return `${Number((val * 1e12).toPrecision(3))}pA`;
}

export interface ExprContext {
  params?: Record<string, number>;
  getNodeV?: (node: string) => number;
  getBranchI?: (name: string) => number;
  time?: number;
  freq?: number;
}

type Token =
  | { type: 'num'; val: number }
  | { type: 'id'; val: string }
  | { type: 'op'; val: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr.trim();
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (s.slice(i, i + 2) === '**') {
      tokens.push({ type: 'op', val: '^' });
      i += 2;
      continue;
    }
    if (['<=', '>=', '==', '!=', '&&', '||'].includes(s.slice(i, i + 2))) {
      tokens.push({ type: 'op', val: s.slice(i, i + 2) });
      i += 2;
      continue;
    }
    if ('+-*/^<>'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(s[i + 1] || ''))) {
      const rest = s.slice(i);
      const m = rest.match(/^(\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(meg|[tgkmunpfµ])?/i);
      if (m) {
        const base = parseFloat(m[0].replace(/(meg|[tgkmunpfµ])$/i, ''));
        const suf = (m[2] || '').toLowerCase();
        const mult = suf ? (SUFFIX_MAP[suf] ?? 1) : 1;
        tokens.push({ type: 'num', val: base * mult });
        i += m[0].length;
        continue;
      }
    }
    if (/[a-zA-Z_@#]/.test(ch)) {
      let j = i + 1;
      while (j < s.length && /[a-zA-Z0-9_.@#]/.test(s[j])) j++;
      tokens.push({ type: 'id', val: s.slice(i, j) });
      i = j;
      continue;
    }
    i++;
  }
  return tokens;
}

export function evalSpiceExpr(expr: string, paramsOrCtx: Record<string, number> | ExprContext = {}): number {
  const ctx: ExprContext =
    'params' in paramsOrCtx || 'getNodeV' in paramsOrCtx || 'getBranchI' in paramsOrCtx || 'time' in paramsOrCtx
      ? (paramsOrCtx as ExprContext)
      : { params: paramsOrCtx as Record<string, number> };

  const clean = expr.replace(/^\{|\}$/g, '').trim();
  if (!clean) return 0;

  const tokens = tokenize(clean);
  if (tokens.length === 0) return 0;
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => tokens[pos++];

  function parseComparison(): number {
    let left = parseAddSub();
    while (peek()?.type === 'op' && ['<', '>', '<=', '>=', '==', '!='].includes((peek() as { type: 'op'; val: string }).val)) {
      const op = (consume() as { type: 'op'; val: string }).val;
      const right = parseAddSub();
      if (op === '<') left = left < right ? 1 : 0;
      else if (op === '>') left = left > right ? 1 : 0;
      else if (op === '<=') left = left <= right ? 1 : 0;
      else if (op === '>=') left = left >= right ? 1 : 0;
      else if (op === '==') left = Math.abs(left - right) < 1e-12 ? 1 : 0;
      else if (op === '!=') left = Math.abs(left - right) >= 1e-12 ? 1 : 0;
    }
    return left;
  }

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && ((peek() as { type: 'op'; val: string }).val === '+' || (peek() as { type: 'op'; val: string }).val === '-')) {
      const op = (consume() as { type: 'op'; val: string }).val;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && ((peek() as { type: 'op'; val: string }).val === '*' || (peek() as { type: 'op'; val: string }).val === '/')) {
      const op = (consume() as { type: 'op'; val: string }).val;
      const right = parsePower();
      left = op === '*' ? left * right : right === 0 ? 0 : left / right;
    }
    return left;
  }

  function parsePower(): number {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; val: string }).val === '^') {
      consume();
      const right = parseUnary();
      left = Math.pow(left, right);
    }
    return left;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op') {
      const op = (peek() as { type: 'op'; val: string }).val;
      if (op === '-') {
        consume();
        return -parseUnary();
      }
      if (op === '+') {
        consume();
        return parseUnary();
      }
    }
    return parsePrimary();
  }

  function parseRawArgTokens(): string[] {
    // Special handling for V(a,b) or I(V1)
    const args: string[] = [];
    let current = '';
    let depth = 0;
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.type === 'rparen' && depth === 0) {
        consume();
        if (current) args.push(current);
        break;
      }
      if (t.type === 'comma' && depth === 0) {
        consume();
        args.push(current);
        current = '';
        continue;
      }
      consume();
      if (t.type === 'lparen') {
        depth++;
        current += '(';
      } else if (t.type === 'rparen') {
        depth--;
        current += ')';
      } else if (t.type === 'num') {
        current += String(t.val);
      } else if (t.type === 'id') {
        current += t.val;
      } else if (t.type === 'op') {
        current += t.val;
      }
    }
    return args;
  }

  function parsePrimary(): number {
    const t = consume();
    if (!t) return 0;
    if (t.type === 'num') return t.val;
    if (t.type === 'lparen') {
      const val = parseComparison();
      if (peek()?.type === 'rparen') consume();
      return val;
    }
    if (t.type === 'id') {
      const name = t.val.toLowerCase();
      if (peek()?.type === 'lparen') {
        consume(); // '('
        if (name === 'v') {
          const rawArgs = parseRawArgTokens();
          const n1 = (rawArgs[0] || '0').toLowerCase();
          const n2 = (rawArgs[1] || '0').toLowerCase();
          const v1 = ctx.getNodeV ? ctx.getNodeV(n1) : 0;
          const v2 = rawArgs.length > 1 && ctx.getNodeV ? ctx.getNodeV(n2) : 0;
          return v1 - v2;
        }
        if (name === 'i') {
          const rawArgs = parseRawArgTokens();
          const bName = (rawArgs[0] || '').toLowerCase();
          return ctx.getBranchI ? ctx.getBranchI(bName) : 0;
        }
        const args: number[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(parseComparison());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseComparison());
          }
        }
        if (peek()?.type === 'rparen') consume();

        switch (name) {
          case 'sin':
            return Math.sin(args[0] ?? 0);
          case 'cos':
            return Math.cos(args[0] ?? 0);
          case 'tan':
            return Math.tan(args[0] ?? 0);
          case 'atan':
            return Math.atan(args[0] ?? 0);
          case 'atan2':
            return Math.atan2(args[0] ?? 0, args[1] ?? 1);
          case 'exp':
            return Math.exp(Math.max(-80, Math.min(80, args[0] ?? 0)));
          case 'ln':
          case 'log':
            return Math.log(Math.max(1e-30, args[0] ?? 1));
          case 'log10':
            return Math.log10(Math.max(1e-30, args[0] ?? 1));
          case 'sqrt':
            return Math.sqrt(Math.max(0, args[0] ?? 0));
          case 'abs':
            return Math.abs(args[0] ?? 0);
          case 'sgn':
            return Math.sign(args[0] ?? 0);
          case 'tanh':
            return Math.tanh(args[0] ?? 0);
          case 'sinh':
            return Math.sinh(Math.max(-40, Math.min(40, args[0] ?? 0)));
          case 'cosh':
            return Math.cosh(Math.max(-40, Math.min(40, args[0] ?? 0)));
          case 'min':
            return Math.min(...args);
          case 'max':
            return Math.max(...args);
          case 'pow':
            return Math.pow(args[0] ?? 0, args[1] ?? 1);
          case 'pwr':
            return Math.pow(Math.abs(args[0] ?? 0), args[1] ?? 1);
          case 'pwrs': {
            const a = args[0] ?? 0;
            return Math.sign(a) * Math.pow(Math.abs(a), args[1] ?? 1);
          }
          case 'limit': {
            const x = args[0] ?? 0;
            const lo = Math.min(args[1] ?? 0, args[2] ?? 0);
            const hi = Math.max(args[1] ?? 0, args[2] ?? 0);
            return Math.max(lo, Math.min(hi, x));
          }
          case 'if':
            return (args[0] ?? 0) > 0.5 ? (args[1] ?? 0) : (args[2] ?? 0);
          case 'u':
            return (args[0] ?? 0) > 0 ? 1 : 0;
          case 'uramp':
            return Math.max(0, args[0] ?? 0);
          default:
            return args[0] ?? 0;
        }
      }

      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      if (name === 'time') return ctx.time ?? 0;
      if (name === 'freq' || name === 'hertz') return ctx.freq ?? 0;
      if (ctx.params) {
        if (name in ctx.params) return ctx.params[name];
        const foundKey = Object.keys(ctx.params).find((k) => k.toLowerCase() === name);
        if (foundKey) return ctx.params[foundKey];
      }
      return 0;
    }
    return 0;
  }

  return parseComparison();
}

export const UNIT_SCALE_MAP: Record<string, number> = {
  s: 1,
  ms: 1e3,
  µs: 1e6,
  us: 1e6,
  ns: 1e9,
  ps: 1e12,
  Hz: 1,
  kHz: 1e-3,
  MHz: 1e-6,
  GHz: 1e-9,
  V: 1,
  mV: 1e3,
  µV: 1e6,
  A: 1,
  mA: 1e3,
  µA: 1e6,
  W: 1,
  mW: 1e3,
  dB: 1,
  dBm: 1,
  dBc: 1,
  deg: 1,
  rad: 1,
  Ω: 1,
  kΩ: 1e-3,
  '%': 1,
  '°C': 1,
};

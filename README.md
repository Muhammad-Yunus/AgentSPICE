<div align="center">

# AgentSPICE

**Browser-Native Analog, RF & Audio SPICE Simulation Workstation**

*Hierarchical schematic capture, LTspice / PSpice / ngspice compatible netlist engine, Qucs-style 2-port S-parameter & Smith chart analysis, and real-time Modified Nodal Analysis (MNA) — running 100% client-side.*

<p>
  <img src="https://img.shields.io/badge/React-19.0-149ECA?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iLTExLjUgLTEwLjIzMiAyMyAyMC40NjMiPjxjaXJjbGUgcj0iMi4wNSIgZmlsbD0iI2ZmZiIvPjxnIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIxIiBmaWxsPSJub25lIj48ZWxsaXBzZSByeD0iMTEiIHJ5PSI0LjIiLz48ZWxsaXBzZSByeD0iMTEiIHJ5PSI0LjIiIHRyYW5zZm9ybT0icm90YXRlKDYwKSIvPjxlbGxpcHNlIHJ4PSIxMSIgcnk9IjQuMiIgdHJhbnNmb3JtPSJyb3RhdGUoMTIwKSIvPjwvZz48L3N2Zz4%3D" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8.3-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Solver-MNA_%2B_Newton--Raphson-0F172A?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMi4yIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPjxwYXRoIGQ9Ik0yIDEyaDNsMi41LTYgNCAxMiAzLTggMiAyaDUuNSIvPjwvc3ZnPg%3D%3D" alt="MNA + Newton-Raphson Solver" />
  <img src="https://img.shields.io/badge/RF_Analysis-S--Params_%26_Smith_Chart-2563EB?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI5Ii8%2BPGNpcmNsZSBjeD0iMTUiIGN5PSIxMiIgcj0iNS41Ii8%2BPHBhdGggZD0iTTMgMTJoMTgiLz48L3N2Zz4%3D" alt="Qucs S-Parameters & Smith Chart" />
  <img src="https://img.shields.io/badge/Runtime-100%25_Browser--Native-16A34A?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI5Ii8%2BPHBhdGggZD0iTTMgMTJoMThNMTIgM2ExMyAxMyAwIDAgMSAwIDE4TTEyIDNhMTMgMTMgMCAwIDAgMCAxOCIvPjwvc3ZnPg%3D%3D" alt="100% Browser Native" />
</p>

</div>

---

## Interface & Capabilities Preview

### Schematic Capture & Live DC Bias Overlay

<p align="center">
  <img src="./docs/schematic-workspace.png" alt="AgentSPICE HF Push-Pull RF Power Amplifier Schematic with Live DC Voltage and Branch Current Bias Overlay" width="100%" />
</p>

### Workspaces & Analysis Views

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/plots-analysis.png" alt="XY Plot Builder, Transient Analysis, Bode Gain and Phase, Operating Point and Trace Statistics" width="100%" />
      <p align="center"><strong>Multi-Pane Plots, Bode &amp; XY Builder</strong><br/><sub>Transient waveforms, Bode gain/phase, operating point table, dual Y-axis traces, markers &amp; RMS/peak statistics.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/solver-console.png" alt="ngspice and AgentSPICE MNA Newton-Raphson Solver Console" width="100%" />
      <p align="center"><strong>Solver Diagnostic Console</strong><br/><sub>Direct LU matrix dimension logging, node/branch initial transient solution, and multi-dialect SPICE parser diagnostics.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/models-curve-tracer.png" alt="SPICE Model Editor and MNA Semiconductor Curve Tracer" width="100%" />
      <p align="center"><strong>SPICE Models &amp; MNA Curve Tracer</strong><br/><sub>Built-in <code>.model</code> / <code>.subckt</code> library editor with live MNA I-V curve tracing for diodes, BJTs, MOSFETs, and op-amps.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/quickstart-examples.png" alt="Reference Analog, RF and Audio Quick-Start Circuits" width="100%" />
      <p align="center"><strong>Reference Analog, RF &amp; Audio Presets</strong><br/><sub>Ready-to-simulate reference designs: 50W HF Push-Pull PA, 50W/8&Omega; Audio Amp, 145 MHz LNA, 30 MHz Chebyshev Filter &amp; 12 MHz Colpitts VCO.</sub></p>
    </td>
  </tr>
</table>

---

## Project Structure

```text
AgentSPICE/
├── docs/                                # Documentation & README preview screenshots
│   ├── schematic-workspace.png          # Full-width schematic & DC bias screenshot
│   ├── plots-analysis.png               # Multi-pane plots & XY builder screenshot
│   ├── models-curve-tracer.png          # Models & MNA curve tracer screenshot
│   ├── solver-console.png               # MNA/Newton-Raphson solver console screenshot
│   └── quickstart-examples.png          # Reference circuit presets modal screenshot
├── public/
│   └── assets/                          # Static public assets
├── src/
│   ├── components/
│   │   ├── ConsoleWorkspace.tsx         # Solver stdout log, LU matrix telemetry & convergence console
│   │   ├── ModelsWorkspace.tsx          # .model / .subckt editor & live MNA I-V curve tracer
│   │   ├── PlotsWorkspace.tsx           # Interactive XY/Bode/Smith plots, markers, statistics & CSV/PNG export
│   │   ├── SchematicSymbolSvg.tsx       # Parametric SVG symbol renderer (passives, semis, RF ports, transformers)
│   │   └── SchematicWorkspace.tsx       # Hierarchical schematic canvas, orthogonal wiring, DC bias tags & netlist bar
│   ├── data/
│   │   ├── examples.ts                  # 5 reference Analog/RF/Audio circuits with full schematics & displays
│   │   └── partsLibrary.ts              # Built-in component library & SPICE .model / .subckt definitions
│   ├── engine/
│   │   ├── netlistGenerator.ts          # Schematic graph-to-SPICE netlist compiler (union-find net extraction)
│   │   ├── netlistParser.ts             # Multi-dialect SPICE parser (LTspice / PSpice / ngspice directives & expressions)
│   │   ├── solver.ts                    # Pure-TS MNA, Newton-Raphson, Transient, AC, S-Param, FFT & RF sweep solver
│   │   └── units.ts                     # Engineering SI prefix formatting & parser (f, p, n, u, m, k, Meg, G, T)
│   ├── types/
│   │   └── spice.ts                     # Core domain types (Schematic, Netlist, SimulationResult, Plots, Models)
│   ├── App.tsx                          # Top-level workbench shell, responsive navigation, file I/O & ZIP bundle export
│   ├── index.css                        # Tailwind CSS v4 entry & custom workstation styling
│   └── main.tsx                         # React DOM root mount
├── .env.example                         # Environment template
├── .gitignore                           # Git exclusions (includes local prompt assets)
├── index.html                           # HTML entry point & OpenGraph metadata
├── metadata.json                        # App metadata & runtime capabilities
├── package.json                         # Dependencies & build scripts
├── tsconfig.json                        # TypeScript compiler configuration
└── vite.config.ts                       # Vite bundler & Tailwind v4 plugin configuration
```

---

## Apps System Architecture

AgentSPICE executes the full EDA workflow inside the browser without requiring server round-trips for circuit math. Each simulation pass moves deterministically from visual topology through netlist compilation into a pure-TypeScript linear and nonlinear numerical solver.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                         1. Schematic Capture & I/O                           │
│  SchematicWorkspace.tsx · SchematicSymbolSvg.tsx · partsLibrary.ts           │
│  • Hierarchical sheets, orthogonal wire routing, drag/rotate/mirror, zoom    │
│  • Import/Export: .agentspice.json, raw .cir/.sp/.net, .lib/.mod, .zip       │
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       │ Net connectivity (Union-Find)
                                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                   2. Netlist Compiler & Multi-Dialect Parser                 │
│  netlistGenerator.ts · netlistParser.ts · units.ts                           │
│  • Extracts electrical nodes & port bindings across sheets                   │
│  • Compatibility modes: LTspice, PSpice, ngspice, Unified ("all")            │
│  • Flattens .subckt calls, resolves .param / .func & {expressions}           │
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       │ Flattened circuit AST & directives
                                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                 3. Pure-TS MNA & RF/Analog Numerical Solver                  │
│  solver.ts                                                                   │
│  • DC Operating Point (.OP): Dense partial-pivoted LU + Newton-Raphson       │
│    with pnjlim voltage limiting, GMIN stepping & source stepping             │
│  • Transient (.TRAN): Backward Euler / Trapezoidal + Bergeron TLINE model    │
│  • Small-Signal AC & RF (.AC / .SP): Complex LU matrix, 2-port S-parameters, │
│    Rollett K-factor stability & complex reflection coefficient (Γ)           │
│  • RF/Analog Sweeps: Radix-2 Cooley-Tukey FFT (Hann/Hamming/Blackman/Rect),  │
│    warm-started Temperature sweeps, 1-tone AM-AM/AM-PM/PAE & VCO f(Vtune)   │
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       │ Node voltages, branch currents, S-ij
                                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                   4. Visualization, Verification & Export                    │
│  Schematic DC Overlay · PlotsWorkspace.tsx · ModelsWorkspace.tsx · Console   │
│  • Back-annotates DC V/I bias tags directly onto schematic pins & nets       │
│  • Multi-pane XY/Bode/Smith plots, dual cursors, markers & waveform math     │
│  • Live MNA curve tracer in Models tab + PNG / CSV / raw netlist export      │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Core Architectural Highlights

- **Deterministic Analog & RF Electronics Math (`src/engine/solver.ts`)**: All operating points, waveforms, spectra, and 2-port RF metrics are computed from modified nodal equations—never randomized or mocked.
- **Physical Device Models**: Includes Shockley + junction-capacitance + breakdown diodes (`D`), Gummel-Poon BJTs (`NPN`/`PNP`) with Early voltage and transit time, Shichman-Hodges Level-1 MOSFETs (`NMOS`/`PMOS`) with `Cgs`/`Cgd`/`Cds` and body diode, coupled transformers (`K`), lossless Bergeron transmission lines (`T`), and behavioral `B`/`E`/`G` sources.
- **Multi-Pane Persistent Plots (`src/components/PlotsWorkspace.tsx`)**: Configurable grid layouts (`1x1`, `2x1`, `2x2`), drag-and-drop cell swapping, custom trace expressions (`dB()`, `phase()`, `mag()`, `S11`, `S21`, `rmsrange()`, etc.), Smith chart rendering, and CSV/PNG export.

---

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **UI Framework** | React 19 + TypeScript 7 | Component architecture, strict state typing, and workspace views |
| **Build Tool** | Vite 8 (`@vitejs/plugin-react`) | Fast local dev server, HMR, and optimized production bundling |
| **Styling** | Tailwind CSS v4 (`@tailwindcss/vite`) | Responsive layout across desktop, tablet, and mobile viewports |
| **Motion & Icons** | `motion` + `lucide-react` | Modal transitions, toolbar controls, and crisp vector iconography |
| **Numerical Engine** | Custom TypeScript MNA Solver | Real/complex LU factorization, Newton-Raphson, FFT, and S-parameters |
| **Project Packaging** | `jszip` | Client-side `.zip` bundle export (schematics, netlists, models, CSVs) |

---

## How to Build

### Prerequisites

- **Node.js** `>= 20.x`
- **npm** `>= 10.x` (or `bun`)

### Local Development & Production Build

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Start the development server** (runs on `http://localhost:3000`)

   ```bash
   npm run dev
   ```

3. **Type-check the codebase**

   ```bash
   npm run lint
   ```

4. **Create an optimized production bundle** (outputs to `dist/`)

   ```bash
   npm run build
   ```

5. **Preview the production build locally**

   ```bash
   npm run preview
   ```

6. **Clean build artifacts**

   ```bash
   npm run clean
   ```

---

## How to Deploy

Because AgentSPICE performs all schematic editing, netlist compilation, MNA solving, and plot rendering entirely in the browser, `npm run build` outputs a standalone static bundle in `dist/` with no runtime backend requirement.

### Option 1: Static Hosting (Vercel / Netlify / Cloudflare Pages)

- **Build command**: `npm run build`
- **Output directory**: `dist`
- **Node version**: `20`

Or deploy directly via CLI:

```bash
# Build first
npm run build

# Vercel
npx vercel --prod

# Netlify
npx netlify-cli deploy --prod --dir=dist
```

### Option 2: Nginx / Docker Static Serving

Serve the compiled `dist/` directory with SPA fallback enabled:

```nginx
server {
    listen 80;
    server_name _;

    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
```

### Option 3: GitHub Pages

1. Set `base` in `vite.config.ts` if deploying under a repository subpath (e.g. `base: '/AgentSPICE/'`).
2. Run `npm run build` and publish `dist/` via `gh-pages` or a GitHub Actions workflow (`actions/upload-pages-artifact` + `actions/deploy-pages`).

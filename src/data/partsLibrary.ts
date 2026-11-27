import { PartDefinition, SpiceModelDef } from '../types/spice';

export const GENERIC_PARTS: PartDefinition[] = [
  // Passives (matching Screenshot 2 & 4)
  {
    type: 'resistor',
    name: 'Resistor',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'R',
    defaultValue: '1k',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Linear resistor (IEEE zigzag symbol)',
  },
  {
    type: 'resistor_iec',
    name: 'Resistor (IEC box)',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'R',
    defaultValue: '1k',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Linear resistor (IEC rectangular symbol)',
  },
  {
    type: 'var_resistor',
    name: 'Variable resistor',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'R',
    defaultValue: '10k',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Adjustable rheostat resistor',
  },
  {
    type: 'potentiometer',
    name: 'Potentiometer',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'RV',
    defaultValue: '10k',
    defaultParams: { WIPER: '0.5' },
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
      { id: 'w', name: 'W', dx: 0, dy: -40 },
    ],
    description: '3-terminal potentiometer divider',
  },
  {
    type: 'thermistor_ntc',
    name: 'Thermistor NTC (tc1)',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'RT',
    defaultValue: '10k TC1=-0.035',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Negative temperature coefficient thermistor',
  },
  {
    type: 'thermistor_ptc',
    name: 'Thermistor PTC (tc1)',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'RT',
    defaultValue: '100 TC1=0.004',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Positive temperature coefficient thermistor',
  },
  {
    type: 'capacitor',
    name: 'Capacitor',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'C',
    defaultValue: '100n',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Ideal non-polarised capacitor',
  },
  {
    type: 'capacitor_pol',
    name: 'Capacitor, polarised',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'C',
    defaultValue: '22u',
    pins: [
      { id: '1', name: '+', dx: -40, dy: 0 },
      { id: '2', name: '-', dx: 40, dy: 0 },
    ],
    description: 'Polarised electrolytic / tantalum capacitor',
  },
  {
    type: 'var_capacitor',
    name: 'Variable capacitor',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'C',
    defaultValue: '47p',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Trimmer / variable RF tuning capacitor',
  },
  {
    type: 'capacitor_esr',
    name: 'Capacitor with ESR/ESL',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'C',
    defaultValue: '10u Rser=0.05',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Capacitor with series ESR model',
  },
  {
    type: 'inductor',
    name: 'Inductor',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'L',
    defaultValue: '100n',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Ideal linear inductor',
  },
  {
    type: 'var_inductor',
    name: 'Variable inductor',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'L',
    defaultValue: '220n',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Slug-tuned RF variable inductor',
  },
  {
    type: 'inductor_dcr',
    name: 'Inductor with DCR/Cp',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'L',
    defaultValue: '10u',
    defaultParams: { RSER: '0.12' },
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Inductor with DC winding resistance',
  },
  {
    type: 'ferrite_bead',
    name: 'Ferrite bead',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'L',
    defaultValue: '1u',
    defaultParams: { RSER: '2.5' },
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'EMI / VHF parasitic suppression ferrite bead',
  },
  {
    type: 'crystal',
    name: 'Quartz crystal',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'Y',
    defaultValue: '10Meg',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'BVD motional quartz crystal resonator',
  },
  {
    type: 'fuse',
    name: 'Fuse (resistive)',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'F',
    defaultValue: '0.02',
    pins: [
      { id: '1', name: '1', dx: -40, dy: 0 },
      { id: '2', name: '2', dx: 40, dy: 0 },
    ],
    description: 'Low-resistance series fuse link',
  },

  // Voltage sources
  {
    type: 'vsource_dc',
    name: 'DC Voltage Source',
    category: 'Voltage sources',
    librarySection: 'Generic parts',
    prefix: 'V',
    defaultValue: 'DC 12',
    pins: [
      { id: '+', name: '+', dx: 0, dy: -40 },
      { id: '-', name: '-', dx: 0, dy: 40 },
    ],
    description: 'Independent DC voltage supply',
  },
  {
    type: 'vsource_ac',
    name: 'AC Voltage Source',
    category: 'Voltage sources',
    librarySection: 'Generic parts',
    prefix: 'V',
    defaultValue: 'DC 0 AC 1',
    pins: [
      { id: '+', name: '+', dx: 0, dy: -40 },
      { id: '-', name: '-', dx: 0, dy: 40 },
    ],
    description: 'AC small-signal sweep voltage source',
  },
  {
    type: 'vsource_sin',
    name: 'Sine Voltage Source',
    category: 'Voltage sources',
    librarySection: 'Generic parts',
    prefix: 'V',
    defaultValue: 'DC 0 AC 1 SIN(0 1 1k)',
    pins: [
      { id: '+', name: '+', dx: 0, dy: -40 },
      { id: '-', name: '-', dx: 0, dy: 40 },
    ],
    description: 'Transient sinusoidal + AC voltage source',
  },
  {
    type: 'vsource_pulse',
    name: 'Pulse Voltage Source',
    category: 'Voltage sources',
    librarySection: 'Generic parts',
    prefix: 'V',
    defaultValue: 'PULSE(0 5 0 1n 1n 500n 1u)',
    pins: [
      { id: '+', name: '+', dx: 0, dy: -40 },
      { id: '-', name: '-', dx: 0, dy: 40 },
    ],
    description: 'Square / pulse / clock voltage generator',
  },

  // Current sources
  {
    type: 'isource_dc',
    name: 'DC Current Source',
    category: 'Current sources',
    librarySection: 'Generic parts',
    prefix: 'I',
    defaultValue: 'DC 1m',
    pins: [
      { id: '+', name: '+', dx: 0, dy: -40 },
      { id: '-', name: '-', dx: 0, dy: 40 },
    ],
    description: 'Independent DC current source',
  },
  {
    type: 'isource_sin',
    name: 'RF Sine Current Source',
    category: 'Current sources',
    librarySection: 'Generic parts',
    prefix: 'I',
    defaultValue: 'SIN(0 0.08 14.1Meg)',
    pins: [
      { id: '+', name: '+', dx: 0, dy: -40 },
      { id: '-', name: '-', dx: 0, dy: 40 },
    ],
    description: 'RF Norton current excitation source',
  },
  {
    type: 'isource_pulse',
    name: 'Pulse Current Source',
    category: 'Current sources',
    librarySection: 'Generic parts',
    prefix: 'I',
    defaultValue: 'PULSE(0 10m 0 1n 1n 500n 1u)',
    pins: [
      { id: '+', name: '+', dx: 0, dy: -40 },
      { id: '-', name: '-', dx: 0, dy: 40 },
    ],
    description: 'Pulsed current excitation source',
  },

  // Controlled & behavioural
  {
    type: 'vcvs',
    name: 'VCVS (E)',
    category: 'Controlled & behavioural',
    librarySection: 'Generic parts',
    prefix: 'E',
    defaultValue: '10',
    pins: [
      { id: 'op', name: '+', dx: 40, dy: -20 },
      { id: 'on', name: '-', dx: 40, dy: 20 },
      { id: 'cp', name: 'c+', dx: -40, dy: -20 },
      { id: 'cn', name: 'c-', dx: -40, dy: 20 },
    ],
    description: 'Voltage-controlled voltage source',
  },
  {
    type: 'vccs',
    name: 'VCCS (G)',
    category: 'Controlled & behavioural',
    librarySection: 'Generic parts',
    prefix: 'G',
    defaultValue: '0.01',
    pins: [
      { id: 'op', name: '+', dx: 40, dy: -20 },
      { id: 'on', name: '-', dx: 40, dy: 20 },
      { id: 'cp', name: 'c+', dx: -40, dy: -20 },
      { id: 'cn', name: 'c-', dx: -40, dy: 20 },
    ],
    description: 'Voltage-controlled current source',
  },
  {
    type: 'behavioral_v',
    name: 'Behavioral Voltage (B)',
    category: 'Controlled & behavioural',
    librarySection: 'Generic parts',
    prefix: 'B',
    defaultValue: 'V(in)*2',
    pins: [
      { id: '+', name: '+', dx: 0, dy: -40 },
      { id: '-', name: '-', dx: 0, dy: 40 },
    ],
    description: 'Arbitrary expression voltage source V=...',
  },
  {
    type: 'behavioral_i',
    name: 'Behavioral Current (B)',
    category: 'Controlled & behavioural',
    librarySection: 'Generic parts',
    prefix: 'B',
    defaultValue: 'V(in)*1m',
    pins: [
      { id: '+', name: '+', dx: 0, dy: -40 },
      { id: '-', name: '-', dx: 0, dy: 40 },
    ],
    description: 'Arbitrary expression current source I=...',
  },

  // Diodes
  {
    type: 'diode',
    name: 'Diode (PN)',
    category: 'Diodes',
    librarySection: 'Generic parts',
    prefix: 'D',
    defaultValue: '1N4148',
    defaultModel: '1N4148',
    pins: [
      { id: 'a', name: 'A', dx: -40, dy: 0 },
      { id: 'k', name: 'K', dx: 40, dy: 0 },
    ],
    description: 'General-purpose switching / rectifier diode',
  },
  {
    type: 'schottky',
    name: 'Schottky Diode',
    category: 'Diodes',
    librarySection: 'Generic parts',
    prefix: 'D',
    defaultValue: 'BAT54',
    defaultModel: 'BAT54',
    pins: [
      { id: 'a', name: 'A', dx: -40, dy: 0 },
      { id: 'k', name: 'K', dx: 40, dy: 0 },
    ],
    description: 'Low-Vf RF Schottky barrier diode',
  },
  {
    type: 'zener',
    name: 'Zener Diode',
    category: 'Diodes',
    librarySection: 'Generic parts',
    prefix: 'DZ',
    defaultValue: 'BZX79C5V6',
    defaultModel: 'BZX79C5V6',
    pins: [
      { id: 'a', name: 'A', dx: -40, dy: 0 },
      { id: 'k', name: 'K', dx: 40, dy: 0 },
    ],
    description: 'Voltage reference Zener diode',
  },
  {
    type: 'varactor',
    name: 'Varactor Diode',
    category: 'Diodes',
    librarySection: 'Generic parts',
    prefix: 'DV',
    defaultValue: 'BBY52',
    defaultModel: 'BBY52',
    pins: [
      { id: 'a', name: 'A', dx: -40, dy: 0 },
      { id: 'k', name: 'K', dx: 40, dy: 0 },
    ],
    description: 'Voltage-variable tuning capacitance diode',
  },

  // Transistors
  {
    type: 'npn',
    name: 'NPN Bipolar Transistor',
    category: 'Transistors',
    librarySection: 'Generic parts',
    prefix: 'Q',
    defaultValue: '2N3904',
    defaultModel: '2N3904',
    pins: [
      { id: 'c', name: 'C', dx: 20, dy: -40 },
      { id: 'b', name: 'B', dx: -40, dy: 0 },
      { id: 'e', name: 'E', dx: 20, dy: 40 },
    ],
    description: 'NPN Gummel-Poon bipolar junction transistor',
  },
  {
    type: 'pnp',
    name: 'PNP Bipolar Transistor',
    category: 'Transistors',
    librarySection: 'Generic parts',
    prefix: 'Q',
    defaultValue: 'Q2N5401',
    defaultModel: 'Q2N5401',
    pins: [
      { id: 'c', name: 'C', dx: 20, dy: 40 },
      { id: 'b', name: 'B', dx: -40, dy: 0 },
      { id: 'e', name: 'E', dx: 20, dy: -40 },
    ],
    description: 'PNP Gummel-Poon bipolar junction transistor',
  },
  {
    type: 'nmos',
    name: 'NMOSFET',
    category: 'Transistors',
    librarySection: 'Generic parts',
    prefix: 'M',
    defaultValue: 'IRF510',
    defaultModel: 'IRF510',
    pins: [
      { id: 'd', name: 'D', dx: 20, dy: -40 },
      { id: 'g', name: 'G', dx: -40, dy: 0 },
      { id: 's', name: 'S', dx: 20, dy: 40 },
    ],
    description: 'N-channel enhancement MOSFET',
  },
  {
    type: 'pmos',
    name: 'PMOSFET',
    category: 'Transistors',
    librarySection: 'Generic parts',
    prefix: 'M',
    defaultValue: 'PMOS_STD',
    defaultModel: 'PMOS_STD',
    pins: [
      { id: 'd', name: 'D', dx: 20, dy: 40 },
      { id: 'g', name: 'G', dx: -40, dy: 0 },
      { id: 's', name: 'S', dx: 20, dy: -40 },
    ],
    description: 'P-channel enhancement MOSFET',
  },
  {
    type: 'ldmos',
    name: 'RF Power LDMOS',
    category: 'Transistors',
    librarySection: 'Generic parts',
    prefix: 'XQ',
    defaultValue: 'MRF1K50_SIM',
    defaultModel: 'MRF1K50_SIM',
    pins: [
      { id: 'd', name: 'D', dx: 20, dy: -40 },
      { id: 'g', name: 'G', dx: -40, dy: 0 },
      { id: 's', name: 'S', dx: 20, dy: 40 },
    ],
    description: '50V RF power LDMOS transistor',
  },
  {
    type: 'njfet',
    name: 'N-JFET',
    category: 'Transistors',
    librarySection: 'Generic parts',
    prefix: 'J',
    defaultValue: '2N3819',
    defaultModel: '2N3819',
    pins: [
      { id: 'd', name: 'D', dx: 20, dy: -40 },
      { id: 'g', name: 'G', dx: -40, dy: 0 },
      { id: 's', name: 'S', dx: 20, dy: 40 },
    ],
    description: 'N-channel junction FET',
  },

  // Op-Amps & ICs
  {
    type: 'opamp',
    name: 'Op-Amp (5-pin)',
    category: 'Op-Amps & ICs',
    librarySection: 'Generic parts',
    prefix: 'XU',
    defaultValue: 'TL071',
    defaultModel: 'TL071',
    pins: [
      { id: 'inp', name: '+', dx: -40, dy: -20 },
      { id: 'inn', name: '-', dx: -40, dy: 20 },
      { id: 'out', name: 'OUT', dx: 40, dy: 0 },
      { id: 'vp', name: 'V+', dx: 0, dy: -40 },
      { id: 'vn', name: 'V-', dx: 0, dy: 40 },
    ],
    description: 'Low-noise JFET/BJT operational amplifier',
  },

  // RF & S-Parameter
  {
    type: 'rf_port',
    name: 'RF Port (50 Ω)',
    category: 'RF & S-Parameter',
    librarySection: 'Generic parts',
    prefix: 'RP',
    defaultValue: '50',
    defaultParams: { PORT: '1', Z0: '50' },
    pins: [
      { id: 'p', name: '+', dx: 40, dy: 0 },
      { id: 'n', name: '-', dx: 0, dy: 40 },
    ],
    description: 'Qucs-style 50Ω RF S-parameter port',
  },
  {
    type: 'transformer_ct',
    name: 'RF Balun / CT Transformer',
    category: 'RF & S-Parameter',
    librarySection: 'Generic parts',
    prefix: 'T',
    defaultValue: 'LP=81u LS=25u K=0.998',
    defaultParams: { LP: '81u', LS: '25u', K: '0.998', RP: '0.05', RS: '0.02' },
    pins: [
      { id: 'p1', name: 'P1', dx: -40, dy: -40 },
      { id: 'p2', name: 'P2', dx: -40, dy: 40 },
      { id: 's1', name: 'S1', dx: 40, dy: -40 },
      { id: 'ct', name: 'CT', dx: 40, dy: 0 },
      { id: 's2', name: 'S2', dx: 40, dy: 40 },
    ],
    description: 'Center-tapped RF push-pull transformer',
  },
  {
    type: 'transformer_2w',
    name: '2-Winding Transformer',
    category: 'RF & S-Parameter',
    librarySection: 'Generic parts',
    prefix: 'TR',
    defaultValue: 'LP=10u LS=10u K=0.995',
    defaultParams: { LP: '10u', LS: '10u', K: '0.995' },
    pins: [
      { id: 'p1', name: 'P1', dx: -40, dy: -20 },
      { id: 'p2', name: 'P2', dx: -40, dy: 20 },
      { id: 's1', name: 'S1', dx: 40, dy: -20 },
      { id: 's2', name: 'S2', dx: 40, dy: 20 },
    ],
    description: 'Ideal coupled 2-winding transformer',
  },
  {
    type: 'tline',
    name: 'Transmission Line (TLine)',
    category: 'RF & S-Parameter',
    librarySection: 'Generic parts',
    prefix: 'T',
    defaultValue: '50',
    defaultParams: { Z0: '50', TD: '5n' },
    pins: [
      { id: '1p', name: '1+', dx: -40, dy: -20 },
      { id: '1n', name: '1-', dx: -40, dy: 20 },
      { id: '2p', name: '2+', dx: 40, dy: -20 },
      { id: '2n', name: '2-', dx: 40, dy: 20 },
    ],
    description: 'Lossless microstrip / coaxial transmission line',
  },
  {
    type: 'ground',
    name: 'Ground (0)',
    category: 'Passives',
    librarySection: 'Generic parts',
    prefix: 'GND',
    defaultValue: '0',
    pins: [{ id: 'g', name: '0', dx: 0, dy: -20 }],
    description: 'SPICE Reference Node 0',
  },
];

export const PART_MAP: Record<string, PartDefinition> = Object.fromEntries(
  GENERIC_PARTS.map((p) => [p.type, p])
);

export const DEFAULT_SPICE_MODELS: SpiceModelDef[] = [
  // Diodes
  {
    id: 'm_1n4148',
    name: '1N4148',
    kind: 'D',
    category: 'Diodes',
    description: 'High-speed switching diode (75V, 300mA)',
    params: { IS: 2.52e-9, RS: 0.568, N: 1.752, BV: 100, IBV: 1e-4, CJO: 4e-12, VJ: 0.7, M: 0.4, TT: 6e-9 },
    rawText: `.model 1N4148 D(IS=2.52e-9 RS=0.568 N=1.752 BV=100 IBV=1e-4 CJO=4e-12 VJ=0.7 M=0.4 TT=6e-9)`,
  },
  {
    id: 'm_bat54',
    name: 'BAT54',
    kind: 'D',
    category: 'Diodes',
    description: 'RF Schottky barrier diode (30V, 200mA)',
    params: { IS: 1e-7, RS: 2.2, N: 1.06, BV: 30, IBV: 1e-4, CJO: 7e-12, VJ: 0.35, M: 0.4 },
    rawText: `.model BAT54 D(IS=1e-7 RS=2.2 N=1.06 BV=30 IBV=1e-4 CJO=7e-12 VJ=0.35 M=0.4)`,
  },
  {
    id: 'm_bzx79c5v6',
    name: 'BZX79C5V6',
    kind: 'D',
    category: 'Diodes',
    description: '5.6 V 500 mW Zener voltage reference diode',
    params: { IS: 1e-14, N: 1, RS: 0.3, CJO: 1.804e-10, M: 0.33, VJ: 0.75, TT: 5e-8, BV: 5.598, IBV: 0.005 },
    rawText: `.model BZX79C5V6 D(IS=1e-14 N=1 RS=0.3 CJO=1.804e-10 M=0.33 VJ=0.75 TT=5e-8 BV=5.598 IBV=0.005)`,
  },
  {
    id: 'm_bzx79c15',
    name: 'BZX79C15',
    kind: 'D',
    category: 'Diodes',
    description: '15 V 500 mW Zener voltage regulator diode',
    params: { IS: 1e-14, N: 1, RS: 0.5, CJO: 8e-11, M: 0.33, VJ: 0.75, BV: 15.0, IBV: 0.005 },
    rawText: `.model BZX79C15 D(IS=1e-14 N=1 RS=0.5 CJO=8e-11 M=0.33 VJ=0.75 BV=15.0 IBV=0.005)`,
  },
  {
    id: 'm_bby52',
    name: 'BBY52',
    kind: 'D',
    category: 'Diodes',
    description: 'VHF/UHF hyperabrupt varactor tuning diode',
    params: { IS: 1e-14, N: 1.02, RS: 0.9, CJO: 6.5e-12, VJ: 0.7, M: 0.75, BV: 12 },
    rawText: `.model BBY52 D(IS=1e-14 N=1.02 RS=0.9 CJO=6.5e-12 VJ=0.7 M=0.75 BV=12)`,
  },

  // Transistors (BJT, RF, Power, LDMOS)
  {
    id: 'm_2n3904',
    name: '2N3904',
    kind: 'NPN',
    category: 'Transistors',
    description: 'General-purpose NPN small-signal BJT (fT=300MHz)',
    params: { IS: 6.734e-15, BF: 250, BR: 1.5, VAF: 74, IKF: 0.066, RB: 10, RC: 1, RE: 0.2, CJE: 4.5e-12, CJC: 3.6e-12, TF: 3.01e-10 },
    rawText: `.model 2N3904 NPN(IS=6.734e-15 BF=250 BR=1.5 VAF=74 IKF=0.066 RB=10 RC=1 RE=0.2 CJE=4.5e-12 CJC=3.6e-12 TF=3.01e-10)`,
  },
  {
    id: 'm_q2n5401',
    name: 'Q2N5401',
    kind: 'PNP',
    category: 'Transistors',
    description: 'High-voltage PNP differential input transistor (150V)',
    params: { IS: 3.6e-14, BF: 133, NF: 1, VAF: 100, IKF: 0.24, ISE: 1.44e-13, NE: 1.5, BR: 4, RB: 10, RE: 2.25, RC: 9, CJE: 2.367e-11, CJC: 1.445e-11, TF: 1.33e-9 },
    rawText: `.model Q2N5401 PNP(IS=3.6e-14 BF=133 NF=1 VAF=100 IKF=0.24 ISE=1.44e-13 NE=1.5 BR=4 RB=10 RE=2.25 RC=9 CJE=2.367e-11 CJC=1.445e-11 TF=1.33e-9)`,
  },
  {
    id: 'm_mje340',
    name: 'MJE340',
    kind: 'NPN',
    category: 'Transistors',
    description: '300V medium-power NPN VAS transistor',
    params: { IS: 3e-14, BF: 126.2, NF: 1, VAF: 80, IKF: 0.2, BR: 2, RB: 2, RE: 0.4725, RC: 1.89, CJE: 4.734e-11, CJC: 2.408e-11, TF: 1.582e-8 },
    rawText: `.model MJE340 NPN(IS=3e-14 BF=126.2 NF=1 VAF=80 IKF=0.2 BR=2 RB=2 RE=0.4725 RC=1.89 CJE=4.734e-11 CJC=2.408e-11 TF=1.582e-8)`,
  },
  {
    id: 'm_mje350',
    name: 'MJE350',
    kind: 'PNP',
    category: 'Transistors',
    description: '300V medium-power PNP current-source transistor',
    params: { IS: 3e-14, BF: 120, NF: 1, VAF: 80, IKF: 0.2, BR: 2, RB: 2, RE: 0.47, RC: 1.8, CJE: 4.7e-11, CJC: 2.4e-11, TF: 1.6e-8 },
    rawText: `.model MJE350 PNP(IS=3e-14 BF=120 NF=1 VAF=80 IKF=0.2 BR=2 RB=2 RE=0.47 RC=1.8 CJE=4.7e-11 CJC=2.4e-11 TF=1.6e-8)`,
  },
  {
    id: 'm_bd139',
    name: 'BD139',
    kind: 'NPN',
    category: 'Transistors',
    description: '80V 1.5A NPN audio driver / Vbe-multiplier transistor',
    params: { IS: 1e-13, BF: 160, VAF: 100, IKF: 1.2, RB: 1.5, RC: 0.3, RE: 0.1, CJE: 3e-11, CJC: 1.5e-11, TF: 1.2e-9 },
    rawText: `.model BD139 NPN(IS=1e-13 BF=160 VAF=100 IKF=1.2 RB=1.5 RC=0.3 RE=0.1 CJE=3e-11 CJC=1.5e-11 TF=1.2e-9)`,
  },
  {
    id: 'm_bd140',
    name: 'BD140',
    kind: 'PNP',
    category: 'Transistors',
    description: '80V 1.5A PNP complementary audio driver transistor',
    params: { IS: 1e-13, BF: 150, VAF: 95, IKF: 1.2, RB: 1.5, RC: 0.3, RE: 0.1, CJE: 3.2e-11, CJC: 1.6e-11, TF: 1.3e-9 },
    rawText: `.model BD140 PNP(IS=1e-13 BF=150 VAF=95 IKF=1.2 RB=1.5 RC=0.3 RE=0.1 CJE=3.2e-11 CJC=1.6e-11 TF=1.3e-9)`,
  },
  {
    id: 'm_2n3055',
    name: '2N3055',
    kind: 'NPN',
    category: 'Transistors',
    description: '15A 60V NPN complementary power output transistor',
    params: { IS: 9.74e-12, BF: 75, VAF: 50, IKF: 4.5, RB: 0.5, RC: 0.05, RE: 0.02, CJE: 3e-10, CJC: 1.8e-10, TF: 4e-8 },
    rawText: `.model 2N3055 NPN(IS=9.74e-12 BF=75 VAF=50 IKF=4.5 RB=0.5 RC=0.05 RE=0.02 CJE=3e-10 CJC=1.8e-10 TF=4e-8)`,
  },
  {
    id: 'm_mj2955',
    name: 'MJ2955',
    kind: 'PNP',
    category: 'Transistors',
    description: '15A 60V PNP complementary power output transistor',
    params: { IS: 9.74e-12, BF: 70, VAF: 50, IKF: 4.5, RB: 0.5, RC: 0.05, RE: 0.02, CJE: 3.2e-10, CJC: 1.9e-10, TF: 4.2e-8 },
    rawText: `.model MJ2955 PNP(IS=9.74e-12 BF=70 VAF=50 IKF=4.5 RB=0.5 RC=0.05 RE=0.02 CJE=3.2e-10 CJC=1.9e-10 TF=4.2e-8)`,
  },
  {
    id: 'm_bfu725f',
    name: 'BFU725F',
    kind: 'NPN',
    category: 'Transistors',
    description: 'Ultra-low-noise wideband RF SiGe:C NPN (fT=110 GHz)',
    params: { IS: 1.2e-15, BF: 180, VAF: 40, IKF: 0.08, RB: 3.5, RC: 2.0, RE: 0.4, CJE: 1.8e-13, CJC: 1.1e-13, TF: 3.5e-12 },
    rawText: `.model BFU725F NPN(IS=1.2e-15 BF=180 VAF=40 IKF=0.08 RB=3.5 RC=2.0 RE=0.4 CJE=1.8e-13 CJC=1.1e-13 TF=3.5e-12)`,
  },
  {
    id: 'm_irf510',
    name: 'IRF510',
    kind: 'NMOS',
    category: 'Transistors',
    description: '100V 5.6A Power MOSFET (popular QRP HF PA)',
    params: { VTO: 3.2, KP: 2.2, LAMBDA: 0.015, RD: 0.3, RS: 0.1, RG: 2.5, CGS: 135e-12, CGD: 45e-12, CDS: 65e-12, IS: 1e-12 },
    rawText: `.model IRF510 NMOS(VTO=3.2 KP=2.2 LAMBDA=0.015 RD=0.3 RS=0.1 RG=2.5 CGS=135e-12 CGD=45e-12 CDS=65e-12 IS=1e-12)`,
  },
  {
    id: 'm_mrf1k50',
    name: 'MRF1K50_SIM',
    kind: 'SUBCKT',
    category: 'Transistors',
    description: '50V RF Power LDMOS nonlinear macro-model (500W+ push-pull pair)',
    params: { VTO: 2.379, KP: 8.0, LAMBDA: 0.008, CGS: 240e-12, CGD: 1e-12, CDS: 120e-12 },
    rawText: `.subckt MRF1K50_SIM d g s
Rg g gi 1.2
Rgs gi si 200k
Rd d di 0.05
Rs s si 0.02
Mcore di gi si si MRF_CORE
Cgs gi si 240p
Cgd gi di 1.0p
Cds di si 120p
Dbody si di MRF_BODY
.model MRF_CORE NMOS(VTO=2.379 KP=8.0 LAMBDA=0.008)
.model MRF_BODY D(IS=2e-11 N=1.2 RS=0.05 CJO=110p VJ=0.7 M=0.45)
.ends MRF1K50_SIM`,
  },

  // ICs / Op-Amps
  {
    id: 'm_tl071',
    name: 'TL071',
    kind: 'SUBCKT',
    category: 'ICs',
    description: 'TL071 Low-Noise JFET Op-Amp (Aol 106 dB, GBW 3 MHz, SR 13 V/us)',
    params: { AOL: 200000, GBW: 3e6, VOS: 0.003 },
      rawText: `.subckt TL071 inp inn out vp vn
* TL071: Aol 106 dB, GBW 3 MHz, SR 13 V/us, Vos 3 mV, Ib 0.03 nA, Iq 1.4 mA
Vos inp x 0.003
Bmid mid 0 V=(V(vp)+V(vn))/2
Ib1 x mid 3e-11
Ib2 inn mid 3e-11
Rin x inn 10Meg
B1 mid n1 I=0.013*tanh(1.45*V(x,inn))
C1 n1 mid 1e-09
R1 n1 mid 1.059e+07
E2 n2 mid n1 mid 1
R2 n2 n3 1k
C2 n3 mid 1.768e-11
B3 o1 0 V=V(mid)+max(0.05,(V(vp)-V(vn))*0.45)*tanh((V(n3)-V(mid))/max(0.05,(V(vp)-V(vn))*0.45))
Ro o1 out 50
Iq vp vn 0.0014
* clamp the integrator node near the rails so overload recovery is realistic
Ehi hi 0 vp 0 1
Elo lo 0 vn 0 1
Dh n1 hi DCLMP
Dl lo n1 DCLMP
.model DCLMP D(IS=1e-15 N=1)
.ends TL071`,
  },
  {
    id: 'm_ne5532',
    name: 'NE5532',
    kind: 'SUBCKT',
    category: 'ICs',
    description: 'NE5532 Ultra-Low-Noise Audio Op-Amp (GBW 10 MHz, SR 9 V/us)',
    params: { AOL: 100000, GBW: 10e6, VOS: 0.0005 },
    rawText: `.subckt NE5532 inp inn out vp vn
Vos inp x 0.0005
Bmid mid 0 V=(V(vp)+V(vn))/2
Rin x inn 300k
B1 mid n1 I=0.009*tanh(6.978*V(x,inn))
C1 n1 mid 1e-09
R1 n1 mid 1.59e+06
B3 o1 0 V=V(mid)+max(0.05,(V(vp)-V(vn))*0.44)*tanh((V(n1)-V(mid))/max(0.05,(V(vp)-V(vn))*0.44))
Ro o1 out 25
Iq vp vn 0.004
.ends NE5532`,
  },
];

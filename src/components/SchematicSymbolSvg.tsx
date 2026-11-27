import React from 'react';
import { PartKind } from '../types/spice';

interface SymbolProps {
  type: PartKind;
  disabled?: boolean;
  thru?: boolean;
  selected?: boolean;
  label?: string;
  portNum?: string;
}

export const SchematicSymbolGroup: React.FC<SymbolProps> = ({
  type,
  disabled,
  thru,
  selected,
  portNum,
}) => {
  const stroke = selected ? '#2563eb' : disabled ? '#94a3b8' : '#1e293b';
  const fill = selected ? '#eff6ff' : '#ffffff';

  const renderCore = () => {
    switch (type) {
      case 'resistor':
      case 'var_resistor':
      case 'thermistor_ntc':
      case 'thermistor_ptc':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <line x1={-40} y1={0} x2={-20} y2={0} />
            <polyline points="-20,0 -16,-7 -10,7 -4,-7 2,7 8,-7 14,7 18,-7 20,0" />
            <line x1={20} y1={0} x2={40} y2={0} />
            {type === 'var_resistor' && <line x1={-12} y1={12} x2={12} y2={-12} />}
            {(type === 'thermistor_ntc' || type === 'thermistor_ptc') && (
              <polyline points="-14,12 -8,12 10,-12" />
            )}
          </g>
        );

      case 'resistor_iec':
      case 'fuse':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none">
            <line x1={-40} y1={0} x2={-18} y2={0} />
            <rect x={-18} y={-7} width={36} height={14} fill={fill} />
            <line x1={18} y1={0} x2={40} y2={0} />
            {type === 'fuse' && <line x1={-18} y1={0} x2={18} y2={0} strokeWidth={1.1} />}
          </g>
        );

      case 'potentiometer':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <line x1={-40} y1={0} x2={-20} y2={0} />
            <polyline points="-20,0 -16,-7 -10,7 -4,-7 2,7 8,-7 14,7 18,-7 20,0" />
            <line x1={20} y1={0} x2={40} y2={0} />
            <line x1={0} y1={-40} x2={0} y2={-10} />
            <polyline points="-4,-15 0,-9 4,-15" />
          </g>
        );

      case 'capacitor':
      case 'var_capacitor':
      case 'capacitor_esr':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinecap="round">
            <line x1={-40} y1={0} x2={-4} y2={0} />
            <line x1={-4} y1={-13} x2={-4} y2={13} strokeWidth={2} />
            <line x1={4} y1={-13} x2={4} y2={13} strokeWidth={2} />
            <line x1={4} y1={0} x2={40} y2={0} />
            {type === 'var_capacitor' && <line x1={-12} y1={13} x2={12} y2={-13} strokeWidth={1.3} />}
          </g>
        );

      case 'capacitor_pol':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinecap="round">
            <line x1={-40} y1={0} x2={-4} y2={0} />
            <line x1={-4} y1={-13} x2={-4} y2={13} strokeWidth={2} />
            <path d="M 6,-13 Q 1,-0 6,13" strokeWidth={2} />
            <line x1={4} y1={0} x2={40} y2={0} />
            <text x={-16} y={-8} fontSize={10} fill={stroke} stroke="none" fontFamily="monospace">+</text>
          </g>
        );

      case 'inductor':
      case 'var_inductor':
      case 'inductor_dcr':
      case 'ferrite_bead':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinecap="round">
            <line x1={-40} y1={0} x2={-20} y2={0} />
            <path d="M -20,0 A 5,6 0 0,1 -10,0 A 5,6 0 0,1 0,0 A 5,6 0 0,1 10,0 A 5,6 0 0,1 20,0" />
            <line x1={20} y1={0} x2={40} y2={0} />
            {type === 'ferrite_bead' && <line x1={-18} y1={-10} x2={18} y2={-10} strokeWidth={2.2} />}
            {type === 'inductor_dcr' && <line x1={-18} y1={-10} x2={18} y2={-10} strokeDasharray="3 2" strokeWidth={1.1} />}
            {type === 'var_inductor' && <line x1={-12} y1={12} x2={12} y2={-12} strokeWidth={1.3} />}
          </g>
        );

      case 'crystal':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none">
            <line x1={-40} y1={0} x2={-10} y2={0} />
            <line x1={-10} y1={-12} x2={-10} y2={12} />
            <rect x={-5} y={-10} width={10} height={20} fill={fill} />
            <line x1={10} y1={-12} x2={10} y2={12} />
            <line x1={10} y1={0} x2={40} y2={0} />
          </g>
        );

      case 'vsource_dc':
      case 'vsource_ac':
      case 'vsource_sin':
      case 'vsource_pulse':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none">
            <line x1={0} y1={-40} x2={0} y2={-18} />
            <circle cx={0} cy={0} r={18} fill={fill} />
            <line x1={0} y1={18} x2={0} y2={40} />
            <text x={-3.5} y={-6} fontSize={12} fill={stroke} stroke="none" fontFamily="monospace">+</text>
            <text x={-3.5} y={13} fontSize={12} fill={stroke} stroke="none" fontFamily="monospace">−</text>
            {(type === 'vsource_sin' || type === 'vsource_ac') && (
              <path d="M -8,0 Q -4,-6 0,0 T 8,0" strokeWidth={1.3} />
            )}
            {type === 'vsource_pulse' && (
              <polyline points="-9,3 -4,3 -4,-4 4,-4 4,3 9,3" strokeWidth={1.3} />
            )}
          </g>
        );

      case 'isource_dc':
      case 'isource_sin':
      case 'isource_pulse':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none">
            <line x1={0} y1={-40} x2={0} y2={-18} />
            <circle cx={0} cy={0} r={18} fill={fill} />
            <line x1={0} y1={18} x2={0} y2={40} />
            <line x1={0} y1={10} x2={0} y2={-10} strokeWidth={1.4} />
            <polyline points="-4,-5 0,-11 4,-5" strokeWidth={1.4} />
            {type === 'isource_sin' && (
              <path d="M -9,13 Q -4.5,9 0,13 T 9,13" strokeWidth={1.1} />
            )}
          </g>
        );

      case 'vcvs':
      case 'vccs':
      case 'cccs':
      case 'ccvs':
      case 'behavioral_v':
      case 'behavioral_i':
        return (
          <g stroke={stroke} strokeWidth={1.5} fill="none">
            <polygon points="0,-20 20,0 0,20 -20,0" fill={fill} />
            {type === 'behavioral_v' || type === 'behavioral_i' ? (
              <>
                <line x1={0} y1={-40} x2={0} y2={-20} />
                <line x1={0} y1={20} x2={0} y2={40} />
                <text x={-4} y={4} fontSize={11} fill={stroke} stroke="none" fontFamily="monospace">B</text>
              </>
            ) : (
              <>
                <line x1={-40} y1={-20} x2={-10} y2={-20} />
                <line x1={-40} y1={20} x2={-10} y2={20} />
                <line x1={10} y1={-20} x2={40} y2={-20} />
                <line x1={10} y1={20} x2={40} y2={20} />
                <text x={-4} y={4} fontSize={10} fill={stroke} stroke="none" fontFamily="monospace">
                  {type.toUpperCase().slice(0, 1)}
                </text>
              </>
            )}
          </g>
        );

      case 'diode':
      case 'schottky':
      case 'zener':
      case 'varactor':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinejoin="round">
            <line x1={-40} y1={0} x2={-10} y2={0} />
            <polygon points="-10,-11 10,0 -10,11" fill={fill} />
            <line x1={10} y1={-11} x2={10} y2={11} strokeWidth={2} />
            {type === 'zener' && (
              <>
                <polyline points="10,-11 15,-14" />
                <polyline points="10,11 5,14" />
              </>
            )}
            {type === 'schottky' && (
              <>
                <polyline points="10,-11 14,-11 14,-7" />
                <polyline points="10,11 6,11 6,7" />
              </>
            )}
            {type === 'varactor' && <line x1={14} y1={-11} x2={14} y2={11} strokeWidth={1.8} />}
            <line x1={10} y1={0} x2={40} y2={0} />
          </g>
        );

      case 'npn':
      case 'pnp': {
        const isPnp = type === 'pnp';
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <circle cx={6} cy={0} r={22} fill={fill} strokeWidth={1.3} />
            {/* Base */}
            <line x1={-40} y1={0} x2={-4} y2={0} />
            <line x1={-4} y1={-14} x2={-4} y2={14} strokeWidth={2.5} />
            {/* Top leg (C for NPN, E for PNP) */}
            <line x1={-4} y1={-7} x2={20} y2={-22} />
            <line x1={20} y1={-22} x2={20} y2={-40} />
            {/* Bottom leg (E for NPN, C for PNP) */}
            <line x1={-4} y1={7} x2={20} y2={22} />
            <line x1={20} y1={22} x2={20} y2={40} />
            {/* Emitter arrow */}
            {!isPnp ? (
              <polygon points="15,19 9,19 12,13" fill={stroke} />
            ) : (
              <polygon points="1,-10 7,-11 4,-16" fill={stroke} />
            )}
          </g>
        );
      }

      case 'nmos':
      case 'pmos':
      case 'ldmos': {
        const isPmos = type === 'pmos';
        return (
          <g stroke={stroke} strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <circle cx={8} cy={0} r={22} fill={fill} strokeWidth={1.2} />
            {/* Gate */}
            <line x1={-40} y1={0} x2={-6} y2={0} />
            <line x1={-6} y1={-14} x2={-6} y2={14} strokeWidth={2} />
            {/* Channel segments */}
            <line x1={0} y1={-15} x2={0} y2={-7} strokeWidth={2} />
            <line x1={0} y1={-4} x2={0} y2={4} strokeWidth={2} />
            <line x1={0} y1={7} x2={0} y2={15} strokeWidth={2} />
            {/* Drain / Source */}
            <line x1={0} y1={-11} x2={20} y2={-11} />
            <line x1={20} y1={-11} x2={20} y2={-40} />
            <line x1={0} y1={11} x2={20} y2={11} />
            <line x1={20} y1={11} x2={20} y2={40} />
            <line x1={0} y1={0} x2={20} y2={0} />
            <line x1={20} y1={0} x2={20} y2={11} />
            {/* Body arrow */}
            {!isPmos ? (
              <polygon points="2,0 8,-3 8,3" fill={stroke} />
            ) : (
              <polygon points="12,0 6,-3 6,3" fill={stroke} />
            )}
          </g>
        );
      }

      case 'njfet':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinecap="round">
            <circle cx={6} cy={0} r={21} fill={fill} strokeWidth={1.2} />
            <line x1={-40} y1={0} x2={-4} y2={0} />
            <polygon points="-4,0 -11,-3 -11,3" fill={stroke} />
            <line x1={-4} y1={-14} x2={-4} y2={14} strokeWidth={2.2} />
            <line x1={-4} y1={-10} x2={20} y2={-10} />
            <line x1={20} y1={-10} x2={20} y2={-40} />
            <line x1={-4} y1={10} x2={20} y2={10} />
            <line x1={20} y1={10} x2={20} y2={40} />
          </g>
        );

      case 'opamp':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinejoin="round">
            <polygon points="-24,-32 28,0 -24,32" fill={fill} />
            <line x1={-40} y1={-20} x2={-24} y2={-20} />
            <line x1={-40} y1={20} x2={-24} y2={20} />
            <line x1={28} y1={0} x2={40} y2={0} />
            <line x1={0} y1={-40} x2={0} y2={-17} />
            <line x1={0} y1={40} x2={0} y2={17} />
            <text x={-19} y={-16} fontSize={12} fill={stroke} stroke="none" fontFamily="monospace">+</text>
            <text x={-19} y={24} fontSize={12} fill={stroke} stroke="none" fontFamily="monospace">−</text>
          </g>
        );

      case 'rf_port':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none">
            <rect x={-26} y={-16} width={44} height={32} rx={3} fill={fill} />
            <line x1={18} y1={0} x2={40} y2={0} />
            <line x1={0} y1={16} x2={0} y2={40} />
            <text x={-14} y={5} fontSize={12} fontWeight={600} fill={stroke} stroke="none" fontFamily="monospace">
              P{portNum || '1'}
            </text>
          </g>
        );

      case 'transformer_ct':
        return (
          <g stroke={stroke} strokeWidth={1.5} fill="none" strokeLinecap="round">
            {/* Primary left */}
            <line x1={-40} y1={-40} x2={-16} y2={-40} />
            <line x1={-16} y1={-40} x2={-16} y2={-28} />
            <path d="M -16,-28 A 7,7 0 0,1 -16,-14 A 7,7 0 0,1 -16,0 A 7,7 0 0,1 -16,14 A 7,7 0 0,1 -16,28" />
            <line x1={-16} y1={28} x2={-16} y2={40} />
            <line x1={-16} y1={40} x2={-40} y2={40} />
            {/* Core bars */}
            <line x1={-2} y1={-32} x2={-2} y2={32} strokeWidth={1.8} />
            <line x1={3} y1={-32} x2={3} y2={32} strokeWidth={1.8} />
            {/* Secondary right with CT */}
            <line x1={40} y1={-40} x2={16} y2={-40} />
            <line x1={16} y1={-40} x2={16} y2={-28} />
            <path d="M 16,-28 A 7,7 0 0,0 16,-14 A 7,7 0 0,0 16,0 A 7,7 0 0,0 16,14 A 7,7 0 0,0 16,28" />
            <line x1={16} y1={28} x2={16} y2={40} />
            <line x1={16} y1={40} x2={40} y2={40} />
            <line x1={16} y1={0} x2={40} y2={0} />
            {/* Polarity dots */}
            <circle cx={-11} cy={-26} r={2} fill={stroke} />
            <circle cx={11} cy={-26} r={2} fill={stroke} />
          </g>
        );

      case 'transformer_2w':
        return (
          <g stroke={stroke} strokeWidth={1.5} fill="none" strokeLinecap="round">
            <line x1={-40} y1={-20} x2={-14} y2={-20} />
            <path d="M -14,-20 A 6,5 0 0,1 -14,-10 A 6,5 0 0,1 -14,0 A 6,5 0 0,1 -14,10 A 6,5 0 0,1 -14,20" />
            <line x1={-14} y1={20} x2={-40} y2={20} />
            <line x1={-2} y1={-20} x2={-2} y2={20} strokeWidth={1.8} />
            <line x1={2} y1={-20} x2={2} y2={20} strokeWidth={1.8} />
            <line x1={40} y1={-20} x2={14} y2={-20} />
            <path d="M 14,-20 A 6,5 0 0,0 14,-10 A 6,5 0 0,0 14,0 A 6,5 0 0,0 14,10 A 6,5 0 0,0 14,20" />
            <line x1={14} y1={20} x2={40} y2={20} />
          </g>
        );

      case 'tline':
        return (
          <g stroke={stroke} strokeWidth={1.5} fill="none">
            <line x1={-40} y1={-20} x2={-20} y2={-20} />
            <line x1={-40} y1={20} x2={-20} y2={20} />
            <rect x={-20} y={-24} width={40} height={48} rx={4} fill={fill} />
            <line x1={-20} y1={0} x2={20} y2={0} strokeDasharray="3 2" strokeWidth={1} />
            <line x1={20} y1={-20} x2={40} y2={-20} />
            <line x1={20} y1={20} x2={40} y2={20} />
            <text x={-12} y={-7} fontSize={9} fill={stroke} stroke="none" fontFamily="monospace">TLINE</text>
          </g>
        );

      case 'ground':
        return (
          <g stroke={stroke} strokeWidth={1.6} fill="none" strokeLinecap="round">
            <line x1={0} y1={-20} x2={0} y2={0} />
            <line x1={-13} y1={0} x2={13} y2={0} />
            <line x1={-8} y1={5} x2={8} y2={5} />
            <line x1={-3.5} y1={10} x2={3.5} y2={10} />
          </g>
        );

      default:
        return (
          <g stroke={stroke} strokeWidth={1.5} fill={fill}>
            <rect x={-20} y={-12} width={40} height={24} />
          </g>
        );
    }
  };

  return (
    <g>
      {renderCore()}
      {disabled && (
        <g stroke="#ef4444" strokeWidth={2.5} strokeLinecap="round">
          <line x1={-22} y1={-22} x2={22} y2={22} />
          <line x1={22} y1={-22} x2={-22} y2={22} />
        </g>
      )}
      {thru && (
        <g stroke="#2563eb" strokeWidth={2} strokeDasharray="4 2">
          <line x1={-36} y1={0} x2={36} y2={0} />
        </g>
      )}
    </g>
  );
};

export const PartThumbnailSvg: React.FC<{ type: PartKind }> = ({ type }) => {
  return (
    <svg viewBox="-46 -26 92 52" className="w-7 h-4 shrink-0 overflow-visible">
      <SchematicSymbolGroup type={type} />
    </svg>
  );
};

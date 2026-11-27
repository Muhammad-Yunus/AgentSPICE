import React from 'react';

interface ConsoleWorkspaceProps {
  consoleLog: string;
  onClear: () => void;
}

export const ConsoleWorkspace: React.FC<ConsoleWorkspaceProps> = ({ consoleLog, onClear }) => {
  return (
    <div className="flex-1 flex flex-col min-h-0 p-2 bg-slate-50 overflow-hidden">
      <div className="flex-1 flex flex-col min-h-0 bg-white border border-slate-200 rounded overflow-hidden">
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-200 bg-white shrink-0">
          <span className="text-xs font-semibold text-slate-800">ngspice / AgentSPICE console</span>
          <button
            onClick={onClear}
            className="px-2.5 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
          >
            Clear
          </button>
        </div>
        <div className="flex-1 min-h-0 bg-[#090d16] text-slate-100 p-3.5 overflow-auto">
          <pre className="font-mono text-[11.5px] leading-relaxed whitespace-pre text-slate-200">
            {consoleLog || 'Ready. Click Run to execute SPICE analysis.'}
          </pre>
        </div>
      </div>
    </div>
  );
};

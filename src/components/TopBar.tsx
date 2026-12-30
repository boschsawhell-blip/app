import { Download } from 'lucide-react';
import type { WorkspaceView } from '../lib/types';

interface TopBarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  onOpenExport: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceView; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'word', label: 'Word Snip' },
  { id: 'manual', label: 'Manual Draw' },
  { id: 'animate', label: 'Animate' },
];

export function TopBar({ activeView, onSelectView, onOpenExport }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#eaede8] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1760px] items-center justify-between gap-8 px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onSelectView('word')}
          className="font-display shrink-0 whitespace-nowrap text-xl font-extrabold tracking-[-0.04em] text-[#141816] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#166534]"
        >
          Forme
        </button>

        <nav
          aria-label="Workspace views"
          className="hidden items-center gap-8 md:flex"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectView(item.id)}
                className={`relative shrink-0 whitespace-nowrap py-4 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#166534] ${
                  active
                    ? 'text-[#141816]'
                    : 'text-[#6c756f] hover:text-[#141816]'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#166534]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#166534] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#14532d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534]"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Export</span>
        </button>
      </div>

      {/* Mobile view switcher */}
      <nav
        aria-label="Workspace views mobile"
        className="flex items-center gap-1 overflow-x-auto border-t border-[#eceee9] px-3 py-1.5 md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectView(item.id)}
              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-md px-3 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#141816] text-white'
                  : 'text-[#525b56] hover:bg-[#eff1ed] hover:text-[#141816]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}

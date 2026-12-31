import { ChevronRight, PanelRightOpen } from 'lucide-react';
import type { InspectorTab } from './NavRail';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  children: React.ReactNode;
}

const TAB_TITLES: Record<InspectorTab, { title: string; subtitle: string }> = {
  inspect: {
    title: 'Block Inspector',
    subtitle: 'Coordinates, facing & NBT properties',
  },
  slice: {
    title: 'Slice & View',
    subtitle: 'Cutaway bounds, X-Ray & textures',
  },
  materials: {
    title: 'Materials & Filters',
    subtitle: 'Block counts, stacks & visibility',
  },
};

export function InspectorPanel({
  activeTab,
  collapsed,
  onToggleCollapsed,
  children,
}: InspectorPanelProps) {
  if (collapsed) {
    return (
      <div
        className="h-full py-3 px-2 flex flex-col items-center shrink-0"
        style={{
          background: 'var(--bg-surface)',
          borderLeft: '1px solid var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={onToggleCollapsed}
          title="Expand inspector panel"
          className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const meta = TAB_TITLES[activeTab];

  return (
    <aside
      className="h-full flex flex-col shrink-0"
      style={{
        width: 360,
        background: 'var(--bg-surface)',
        borderLeft: '1px solid var(--border-subtle)',
      }}
    >
      <div
        className="px-4 py-3.5 flex items-center justify-between shrink-0"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div>
          <h2 className="text-sm font-semibold m-0 tracking-tight">{meta.title}</h2>
          <p className="text-[11px] m-0 mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {meta.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleCollapsed}
          title="Collapse panel"
          className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5">{children}</div>
    </aside>
  );
}

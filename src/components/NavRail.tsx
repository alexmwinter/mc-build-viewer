import {
  Box,
  ClipboardList,
  Image as ImageIcon,
  Layers,
  Moon,
  Package,
  SlidersHorizontal,
  Sun,
  Upload,
} from 'lucide-react';

export type WorkspaceView = '3d' | 'blueprint';
export type InspectorTab = 'inspect' | 'slice' | 'materials';

interface NavRailProps {
  workspaceView: WorkspaceView;
  onSelectWorkspaceView: (view: WorkspaceView) => void;
  activeTab: InspectorTab;
  onSelectTab: (tab: InspectorTab) => void;
  onTriggerUploadSchem: () => void;
  onTriggerUploadPack: () => void;
  hasResourcePack: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  completedLayersCount: number;
  totalLayersCount: number;
}

export function NavRail({
  workspaceView,
  onSelectWorkspaceView,
  activeTab,
  onSelectTab,
  onTriggerUploadSchem,
  onTriggerUploadPack,
  hasResourcePack,
  theme,
  onToggleTheme,
  completedLayersCount,
  totalLayersCount,
}: NavRailProps) {
  const inspectorSubTabs: Array<{
    id: InspectorTab;
    label: string;
    icon: typeof Box;
  }> = [
    { id: 'inspect', label: 'Block Inspector', icon: Box },
    { id: 'slice', label: 'Slice & View', icon: SlidersHorizontal },
    { id: 'materials', label: 'Materials & Filter', icon: Layers },
  ];

  return (
    <aside
      className="flex flex-col items-center justify-between py-3 px-2 shrink-0 select-none"
      style={{
        width: 68,
        background: 'var(--bg-surface)',
        borderRight: '1px solid var(--border-subtle)',
      }}
    >
      <div className="flex flex-col items-center gap-3 w-full">
        {/* Brand Emblem */}
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center font-bold tracking-tight text-sm"
          style={{
            background: 'var(--accent-primary)',
            color: '#fff',
            boxShadow: '0 4px 14px rgba(200, 109, 81, 0.35)',
          }}
          title="SchemGrid — 3D Schematic Viewer & Build Guide"
        >
          <Package className="w-5 h-5" />
        </div>

        {/* Upload .schem */}
        <button
          type="button"
          onClick={onTriggerUploadSchem}
          title="Upload .schem or .schematic file"
          className="w-11 h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
          style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <Upload className="w-4 h-4" />
        </button>

        <div className="w-7 h-px my-0.5" style={{ background: 'var(--border-subtle)' }} />

        {/* Primary Workspace Switcher: 3D Viewer vs Blueprint Draw-Up */}
        <div className="flex flex-col items-center gap-1.5 w-full">
          <button
            type="button"
            onClick={() => onSelectWorkspaceView('3d')}
            title="3D Interactive Viewer"
            className="w-11 py-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer"
            style={{
              background:
                workspaceView === '3d' ? 'var(--accent-primary)' : 'var(--bg-elevated)',
              color: workspaceView === '3d' ? '#fff' : 'var(--text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <Box className="w-4 h-4" />
            <span className="text-[9px] font-semibold uppercase tracking-wide">3D</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectWorkspaceView('blueprint')}
            title="Blueprint & Layer-by-Layer Build Guide"
            className="relative w-11 py-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer"
            style={{
              background:
                workspaceView === 'blueprint' ? 'var(--accent-primary)' : 'var(--bg-elevated)',
              color: workspaceView === 'blueprint' ? '#fff' : 'var(--text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <ClipboardList className="w-4 h-4" />
            <span className="text-[9px] font-semibold uppercase tracking-wide">Guide</span>
            {completedLayersCount > 0 && (
              <span
                className="absolute -top-1 -right-1 px-1 rounded-full text-[9px] font-mono-tech font-bold"
                style={{ background: 'var(--accent-emerald)', color: '#fff' }}
              >
                {completedLayersCount}/{totalLayersCount}
              </span>
            )}
          </button>
        </div>

        {/* 3D Inspector Contextual Sub-Panels */}
        {workspaceView === '3d' && (
          <>
            <div className="w-7 h-px my-0.5" style={{ background: 'var(--border-subtle)' }} />
            <nav className="flex flex-col items-center gap-1.5 w-full">
              {inspectorSubTabs.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    title={item.label}
                    className="w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer"
                    style={{
                      background: active ? 'var(--accent-slate-soft)' : 'transparent',
                      color: active ? 'var(--accent-slate)' : 'var(--text-secondary)',
                      border: active
                        ? '1px solid rgba(113, 138, 182, 0.38)'
                        : '1px solid transparent',
                    }}
                  >
                    <Icon className="w-[17px] h-[17px]" />
                  </button>
                );
              })}
            </nav>
          </>
        )}
      </div>

      {/* Bottom utilities */}
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onTriggerUploadPack}
          title={
            hasResourcePack
              ? 'Custom Resource Pack active — click to replace (.zip)'
              : 'Load Custom Minecraft Resource Pack (.zip)'
          }
          className="relative w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
          style={{
            background: hasResourcePack ? 'var(--accent-slate-soft)' : 'transparent',
            color: hasResourcePack ? 'var(--accent-slate)' : 'var(--text-secondary)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <ImageIcon className="w-4 h-4" />
          {hasResourcePack && (
            <span
              className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full"
              style={{ background: 'var(--accent-emerald)' }}
            />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={`Switch to ${theme === 'dark' ? 'Light Studio' : 'Dark Command Center'} theme`}
          className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
          style={{
            background: 'var(--bg-elevated)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </aside>
  );
}

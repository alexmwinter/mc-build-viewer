import { ArrowUpRight, Eye, Image as ImageIcon, RotateCcw, Trash2 } from 'lucide-react';
import type { SchematicData } from '../core/schematic/types';
import { fullSliceBounds, type SliceBounds } from '../core/viewer/raycastDDA';

interface SliceControlsCardProps {
  schematic: SchematicData;
  bounds: SliceBounds;
  onChangeBounds: (next: SliceBounds) => void;
  xrayMode: boolean;
  onToggleXray: () => void;
  showDirectionArrows: boolean;
  onToggleArrows: () => void;
  resourcePackInfo: { name: string; matched: number; total: number } | null;
  onTriggerUploadPack: () => void;
  onClearResourcePack: () => void;
}

export function SliceControlsCard({
  schematic,
  bounds,
  onChangeBounds,
  xrayMode,
  onToggleXray,
  showDirectionArrows,
  onToggleArrows,
  resourcePackInfo,
  onTriggerUploadPack,
  onClearResourcePack,
}: SliceControlsCardProps) {
  const maxX = Math.max(0, schematic.width - 1);
  const maxY = Math.max(0, schematic.height - 1);
  const maxZ = Math.max(0, schematic.length - 1);

  const resetSlice = () => onChangeBounds(fullSliceBounds(schematic));

  const applyPreset = (preset: 'half-x' | 'half-z' | 'bottom-half' | 'core') => {
    const full = fullSliceBounds(schematic);
    if (preset === 'half-x') {
      onChangeBounds({ ...full, maxX: Math.floor(maxX / 2) });
    } else if (preset === 'half-z') {
      onChangeBounds({ ...full, maxZ: Math.floor(maxZ / 2) });
    } else if (preset === 'bottom-half') {
      onChangeBounds({ ...full, maxY: Math.floor(maxY / 2) });
    } else if (preset === 'core') {
      onChangeBounds({
        minX: Math.min(1, maxX),
        maxX: Math.max(0, maxX - 1),
        minY: 0,
        maxY,
        minZ: Math.min(1, maxZ),
        maxZ: Math.max(0, maxZ - 1),
      });
    }
  };

  const axes: Array<{
    label: string;
    hint: string;
    minKey: keyof SliceBounds;
    maxKey: keyof SliceBounds;
    limit: number;
  }> = [
    { label: 'Y Axis (Elevation)', hint: 'Bottom → Top', minKey: 'minY', maxKey: 'maxY', limit: maxY },
    { label: 'X Axis (West → East)', hint: 'Width', minKey: 'minX', maxKey: 'maxX', limit: maxX },
    { label: 'Z Axis (North → South)', hint: 'Length', minKey: 'minZ', maxKey: 'maxZ', limit: maxZ },
  ];

  return (
    <div className="flex flex-col gap-3">
      {/* Axis Range Slicers */}
      <div className="haulix-elevated p-3.5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">3D Volume Cutaway</span>
          <button
            type="button"
            onClick={resetSlice}
            className="text-[11px] flex items-center gap-1 cursor-pointer"
            style={{ color: 'var(--accent-primary)' }}
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        {/* Quick Presets */}
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ['half-x', 'Cutaway X-Half'],
              ['half-z', 'Cutaway Z-Half'],
              ['bottom-half', 'Lower Half Y'],
              ['core', 'Strip Outer Shell'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => applyPreset(id)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors text-left"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Sliders per axis */}
        {axes.map((ax) => {
          const curMin = bounds[ax.minKey];
          const curMax = bounds[ax.maxKey];
          return (
            <div
              key={ax.label}
              className="rounded-lg p-2.5 flex flex-col gap-2"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium">{ax.label}</span>
                <span className="font-mono-tech" style={{ color: 'var(--accent-primary)' }}>
                  {curMin}..{curMax}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 items-center">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Min ({curMin})
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={ax.limit}
                    value={curMin}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onChangeBounds({
                        ...bounds,
                        [ax.minKey]: val,
                        [ax.maxKey]: Math.max(val, curMax),
                      });
                    }}
                    className="haulix-range w-full"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Max ({curMax})
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={ax.limit}
                    value={curMax}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onChangeBounds({
                        ...bounds,
                        [ax.maxKey]: val,
                        [ax.minKey]: Math.min(val, curMin),
                      });
                    }}
                    className="haulix-range w-full"
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      {/* Technical View Toggles */}
      <div className="haulix-elevated p-3.5 flex flex-col gap-2.5">
        <div className="text-xs font-semibold">Inspection Overlays</div>

        <button
          type="button"
          onClick={onToggleXray}
          className="flex items-center justify-between p-2.5 rounded-lg cursor-pointer"
          style={{
            background: xrayMode ? 'var(--accent-primary-soft)' : 'var(--bg-surface)',
            border: xrayMode
              ? '1px solid rgba(200, 109, 81, 0.4)'
              : '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2.5 text-left">
            <Eye className="w-4 h-4" style={{ color: xrayMode ? 'var(--accent-primary)' : 'var(--text-secondary)' }} />
            <div>
              <div className="text-xs font-medium">Redstone & Storage X-Ray</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Ghost structural walls to inspect wiring & hoppers
              </div>
            </div>
          </div>
          <span
            className="text-[10px] font-mono-tech font-semibold uppercase px-1.5 py-0.5 rounded"
            style={{
              background: xrayMode ? 'var(--accent-primary)' : 'var(--bg-elevated)',
              color: xrayMode ? '#fff' : 'var(--text-muted)',
            }}
          >
            {xrayMode ? 'ON' : 'OFF'}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleArrows}
          className="flex items-center justify-between p-2.5 rounded-lg cursor-pointer"
          style={{
            background: showDirectionArrows ? 'var(--accent-slate-soft)' : 'var(--bg-surface)',
            border: showDirectionArrows
              ? '1px solid rgba(113, 138, 182, 0.4)'
              : '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2.5 text-left">
            <ArrowUpRight
              className="w-4 h-4"
              style={{ color: showDirectionArrows ? 'var(--accent-slate)' : 'var(--text-secondary)' }}
            />
            <div>
              <div className="text-xs font-medium">Directional Vectors</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Show facing arrows on observers, pistons & hoppers
              </div>
            </div>
          </div>
          <span
            className="text-[10px] font-mono-tech font-semibold uppercase px-1.5 py-0.5 rounded"
            style={{
              background: showDirectionArrows ? 'var(--accent-slate)' : 'var(--bg-elevated)',
              color: showDirectionArrows ? '#fff' : 'var(--text-muted)',
            }}
          >
            {showDirectionArrows ? 'ON' : 'OFF'}
          </span>
        </button>
      </div>

      {/* Resource Pack Override */}
      <div className="haulix-elevated p-3.5 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5" style={{ color: 'var(--accent-slate)' }} />
            Vanilla Resource Pack
          </span>
          {resourcePackInfo && (
            <button
              type="button"
              onClick={onClearResourcePack}
              className="text-[11px] flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--accent-rose)' }}
            >
              <Trash2 className="w-3 h-3" />
              Revert
            </button>
          )}
        </div>

        {resourcePackInfo ? (
          <div
            className="rounded-lg p-2.5 text-xs"
            style={{ background: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
          >
            <div className="font-medium truncate">{resourcePackInfo.name}</div>
            <div className="text-[11px] opacity-85 mt-0.5">
              Loaded {resourcePackInfo.total} block PNGs ({resourcePackInfo.matched} matched active tiles)
            </div>
          </div>
        ) : (
          <p className="text-[11px] m-0 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Using authentic Vanilla 1.21 block textures (with instant offline fallback). Drop any
            custom resource pack `.zip` to override textures locally.
          </p>
        )}

        <button
          type="button"
          onClick={onTriggerUploadPack}
          className="w-full py-2 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          {resourcePackInfo ? 'Switch Resource Pack (.zip)' : 'Upload Resource Pack (.zip)'}
        </button>
      </div>
    </div>
  );
}

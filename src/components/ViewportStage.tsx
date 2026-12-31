import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BoxSelect,
  Check,
  ClipboardList,
  Compass,
  Copy,
  Crosshair,
  Download,
  Eye,
  Minus,
  MousePointerClick,
  Plus,
  RotateCcw,
  Target,
  X,
} from 'lucide-react';
import type { BlockTextureAtlas } from '../core/blocks/textureAtlas';
import { SAMPLE_SCHEMATICS } from '../core/schematic/samples';
import {
  countNonAirBlocks,
  getBlockAt,
  type BoxRegion,
  type SchematicData,
  type Vec3,
} from '../core/schematic/types';
import {
  VoxelViewportEngine,
  type CameraPreset,
  type ViewportToolMode,
} from '../core/viewer/VoxelViewportEngine';
import type { SliceBounds, VoxelHit } from '../core/viewer/raycastDDA';

export type YSliceMode = 'all' | 'upto' | 'single';

interface ViewportStageProps {
  schematic: SchematicData;
  atlas: BlockTextureAtlas;
  activeSampleId: string | null;
  onLoadSample: (sampleId: string) => void;
  onExportSchem: () => void;
  onSwitchToBlueprint: () => void;
  onCopyQuickContext: () => void;
  copiedContext: boolean;
  theme: 'dark' | 'light';
  bounds: SliceBounds;
  ySliceMode: YSliceMode;
  activeY: number;
  onChangeYSlice: (mode: YSliceMode, y: number) => void;
  hiddenBlockIds: Set<string>;
  xrayMode: boolean;
  onToggleXray: () => void;
  showDirectionArrows: boolean;
  onToggleArrows: () => void;
  highlightedBlockId: string | null;
  toolMode: ViewportToolMode;
  onChangeToolMode: (mode: ViewportToolMode) => void;
  selectedPos: Vec3 | null;
  onSelectPos: (pos: Vec3 | null) => void;
  pivotPos: Vec3 | null;
  onPivotChanged: (pos: Vec3) => void;
  region: BoxRegion | null;
  regionAnchor: Vec3 | null;
  onRegionPickPoint: (pos: Vec3) => void;
  onClearRegion: () => void;
  engineRef: React.MutableRefObject<VoxelViewportEngine | null>;
}

export function ViewportStage({
  schematic,
  atlas,
  activeSampleId,
  onLoadSample,
  onExportSchem,
  onSwitchToBlueprint,
  onCopyQuickContext,
  copiedContext,
  theme,
  bounds,
  ySliceMode,
  activeY,
  onChangeYSlice,
  hiddenBlockIds,
  xrayMode,
  onToggleXray,
  showDirectionArrows,
  onToggleArrows,
  highlightedBlockId,
  toolMode,
  onChangeToolMode,
  selectedPos,
  onSelectPos,
  pivotPos,
  onPivotChanged,
  region,
  regionAnchor,
  onRegionPickPoint,
  onClearRegion,
  engineRef,
}: ViewportStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredHit, setHoveredHit] = useState<VoxelHit | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const callbacksRef = useRef({
    onSelectPos,
    onRegionPickPoint,
    onPivotChanged,
  });
  callbacksRef.current = { onSelectPos, onRegionPickPoint, onPivotChanged };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let engine: VoxelViewportEngine | null = null;
    try {
      engine = new VoxelViewportEngine(el, atlas, {
        onHoverVoxel: (hit) => setHoveredHit(hit),
        onSelectVoxel: (hit) =>
          callbacksRef.current.onSelectPos(hit ? { x: hit.x, y: hit.y, z: hit.z } : null),
        onRegionPickPoint: (pos) => callbacksRef.current.onRegionPickPoint(pos),
        onPivotChanged: (pos) => callbacksRef.current.onPivotChanged(pos),
      });
      setWebglError(null);
      engineRef.current = engine;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'WebGL is unavailable in this browser or device.';
      setWebglError(msg);
      engineRef.current = null;
    }
    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, [atlas, engineRef]);

  useEffect(() => {
    engineRef.current?.setTheme(theme);
  }, [theme, engineRef]);

  const prevSchemIdentityRef = useRef<string>('');
  useEffect(() => {
    const identity = `${schematic.name}|${schematic.width}x${schematic.height}x${schematic.length}`;
    const shouldResetCamera = identity !== prevSchemIdentityRef.current;
    prevSchemIdentityRef.current = identity;
    engineRef.current?.setSchematic(schematic, shouldResetCamera);
  }, [schematic, engineRef]);

  useEffect(() => {
    engineRef.current?.updateRenderOptions({
      bounds,
      hiddenBlockIds,
      xrayMode,
      showDirectionArrows,
      highlightedBlockId,
    });
  }, [bounds, hiddenBlockIds, xrayMode, showDirectionArrows, highlightedBlockId, engineRef]);

  useEffect(() => {
    engineRef.current?.setToolMode(toolMode);
  }, [toolMode, engineRef]);

  useEffect(() => {
    engineRef.current?.setSelectedVoxel(selectedPos);
  }, [selectedPos, engineRef]);

  useEffect(() => {
    engineRef.current?.setRegionBox(region);
  }, [region, engineRef]);

  const hoveredBlock = hoveredHit
    ? getBlockAt(schematic, hoveredHit.x, hoveredHit.y, hoveredHit.z)
    : null;

  const nonAirCount = countNonAirBlocks(schematic);
  const maxY = Math.max(0, schematic.height - 1);

  const applyCamera = (preset: CameraPreset) => {
    engineRef.current?.applyCameraPreset(preset);
  };

  return (
    <main
      className="relative flex-1 min-w-0 h-full p-3 flex flex-col"
      style={{ background: 'var(--bg-shell)' }}
    >
      {/* Framed 3D Spatial Viewport Container */}
      <div
        className="relative flex-1 rounded-2xl overflow-hidden"
        style={{
          background: 'var(--viewport-bg)',
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div
          ref={containerRef}
          className="w-full h-full"
          style={{
            cursor:
              toolMode === 'region' || toolMode === 'pivot' ? 'crosshair' : 'grab',
          }}
        />

        {/* TOP FLOATING HUD BAR */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2 z-10">
          {/* Left: Build Identity & Sample Switcher */}
          <div className="pointer-events-auto haulix-glass rounded-xl px-3 py-2 flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: 'var(--accent-emerald)' }}
              />
              <span className="font-semibold text-xs tracking-tight truncate max-w-[180px]">
                {schematic.name}
              </span>
              <span
                className="font-mono-tech text-[10px] px-1.5 py-0.5 rounded-md uppercase"
                style={{
                  background: 'var(--accent-slate-soft)',
                  color: 'var(--accent-slate)',
                }}
              >
                {schematic.format}
              </span>
            </div>

            <div className="h-4 w-px" style={{ background: 'var(--border-subtle)' }} />

            <div
              className="flex items-center gap-2 text-[11px] font-mono-tech"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>
                {schematic.width}×{schematic.height}×{schematic.length}
              </span>
              <span>•</span>
              <span>{nonAirCount.toLocaleString()} blk</span>
            </div>

            <div className="h-4 w-px hidden sm:block" style={{ background: 'var(--border-subtle)' }} />

            <select
              value={activeSampleId ?? '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  onLoadSample(e.target.value);
                }
              }}
              aria-label="Switch sample schematic"
              className="hidden sm:block text-[11px] font-medium rounded-lg px-2 py-1 outline-none cursor-pointer"
              style={{
                background: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {!activeSampleId && <option value="__custom__">Uploaded File</option>}
              {SAMPLE_SCHEMATICS.map((s) => (
                <option key={s.id} value={s.id}>
                  Sample: {s.label}
                </option>
              ))}
            </select>
          </div>

          {/* Right: Camera Presets + Visual Aids + Quiet Utilities */}
          <div className="pointer-events-auto haulix-glass rounded-xl p-1.5 flex items-center gap-1">
            {(
              [
                ['iso', 'Iso'],
                ['top', 'Top'],
                ['north', 'Front'],
                ['east', 'Side'],
              ] as Array<[CameraPreset, string]>
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyCamera(preset)}
                className="px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer hover:opacity-90"
                style={{ color: 'var(--text-secondary)' }}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => engineRef.current?.centerPivotOnBuild()}
              title="Center orbit pivot on build (R)"
              className="p-1.5 rounded-lg transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Target className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => applyCamera('reset')}
              title="Reset camera view"
              className="p-1.5 rounded-lg transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <div className="h-4 w-px mx-0.5" style={{ background: 'var(--border-subtle)' }} />

            <button
              type="button"
              onClick={onToggleXray}
              title="Redstone & Storage X-Ray (X)"
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              style={{
                background: xrayMode ? 'var(--accent-primary-soft)' : 'transparent',
                color: xrayMode ? 'var(--accent-primary)' : 'var(--text-secondary)',
                border: xrayMode
                  ? '1px solid rgba(200, 109, 81, 0.35)'
                  : '1px solid transparent',
              }}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>X-Ray</span>
            </button>

            <button
              type="button"
              onClick={onToggleArrows}
              title="Toggle facing direction arrows on technical blocks"
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              style={{
                background: showDirectionArrows ? 'var(--accent-slate-soft)' : 'transparent',
                color: showDirectionArrows ? 'var(--accent-slate)' : 'var(--text-secondary)',
                border: showDirectionArrows
                  ? '1px solid rgba(113, 138, 182, 0.35)'
                  : '1px solid transparent',
              }}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Arrows</span>
            </button>

            <div className="h-4 w-px mx-0.5" style={{ background: 'var(--border-subtle)' }} />

            {/* Quiet 1-click Copy Context for occasional local LLM use */}
            <button
              type="button"
              onClick={onCopyQuickContext}
              title="Copy concise schematic/region summary to clipboard"
              className="p-1.5 rounded-lg transition-colors cursor-pointer"
              style={{
                background: copiedContext ? 'var(--accent-emerald-soft)' : 'transparent',
                color: copiedContext ? 'var(--accent-emerald)' : 'var(--text-secondary)',
              }}
            >
              {copiedContext ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onExportSchem}
              title="Download as Sponge v2 .schem"
              className="p-1.5 rounded-lg transition-colors cursor-pointer"
              style={{
                background: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* RIGHT-EDGE FLOATING Y-LAYER SCRUBBER */}
        <div className="haulix-glass absolute right-3.5 top-1/2 -translate-y-1/2 rounded-xl p-2 flex flex-col items-center gap-2 z-10 select-none">
          <span
            className="text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Y-Cut
          </span>

          <div className="flex flex-col gap-1 w-full">
            {(
              [
                ['all', 'All'],
                ['upto', '≤ Y'],
                ['single', '= Y'],
              ] as Array<[YSliceMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeYSlice(mode, activeY)}
                className="px-1.5 py-1 rounded-md text-[10px] font-mono-tech font-medium cursor-pointer transition-colors"
                style={{
                  background: ySliceMode === mode ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                  color: ySliceMode === mode ? '#fff' : 'var(--text-secondary)',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              onChangeYSlice(ySliceMode === 'all' ? 'upto' : ySliceMode, Math.min(maxY, activeY + 1))
            }
            disabled={activeY >= maxY}
            className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer disabled:opacity-35"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            title="Layer up"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <div className="h-28 flex items-center justify-center">
            <input
              type="range"
              min={0}
              max={maxY}
              value={activeY}
              onChange={(e) =>
                onChangeYSlice(
                  ySliceMode === 'all' ? 'upto' : ySliceMode,
                  Number(e.target.value)
                )
              }
              className="haulix-range"
              style={{
                width: 104,
                transform: 'rotate(-90deg)',
              }}
              aria-label="Y-layer slice elevation"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              onChangeYSlice(ySliceMode === 'all' ? 'upto' : ySliceMode, Math.max(0, activeY - 1))
            }
            disabled={activeY <= 0}
            className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer disabled:opacity-35"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            title="Layer down"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <span
            className="font-mono-tech text-[11px] font-semibold px-1.5 py-0.5 rounded"
            style={{
              background: 'var(--bg-elevated)',
              color: ySliceMode === 'all' ? 'var(--text-muted)' : 'var(--accent-primary)',
            }}
          >
            {ySliceMode === 'all' ? `0–${maxY}` : `Y${activeY}`}
          </span>
        </div>

        {/* BOTTOM FLOATING TOOL DOCK + LIVE TELEMETRY & PIVOT READOUT */}
        <div className="pointer-events-none absolute bottom-3.5 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2 z-10">
          {/* Tool Mode Dock */}
          <div className="pointer-events-auto haulix-glass rounded-xl p-1 flex items-center gap-1">
            {(
              [
                ['inspect', 'Inspect', MousePointerClick],
                ['pivot', 'Set Pivot', Crosshair],
                ['region', 'Region Box', BoxSelect],
              ] as Array<[ViewportToolMode, string, typeof MousePointerClick]>
            ).map(([mode, label, Icon]) => {
              const active = toolMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeToolMode(mode)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
                  style={{
                    background: active ? 'var(--accent-primary)' : 'transparent',
                    color: active ? '#fff' : 'var(--text-secondary)',
                  }}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}

            {pivotPos && (
              <span
                className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg font-mono-tech text-[10px]"
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                title="Current 3D orbit pivot coordinate (Double-click or Middle-click any block to move)"
              >
                Pivot ({pivotPos.x},{pivotPos.y},{pivotPos.z})
              </span>
            )}

            {region && (
              <button
                type="button"
                onClick={onClearRegion}
                title="Clear selected 3D region box"
                className="ml-0.5 px-2 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                style={{
                  background: 'var(--accent-primary-soft)',
                  color: 'var(--accent-primary)',
                }}
              >
                <X className="w-3 h-3" />
                <span>Clear Box</span>
              </button>
            )}
          </div>

          {/* Live Hover Telemetry & Controls Guide */}
          <div className="pointer-events-auto haulix-glass rounded-xl px-3 py-1.5 flex items-center gap-2.5 text-xs">
            {toolMode === 'pivot' ? (
              <span style={{ color: 'var(--accent-primary)' }} className="font-medium">
                Click any block to set it as your 3D orbit pivot
              </span>
            ) : toolMode === 'region' && regionAnchor ? (
              <span style={{ color: 'var(--accent-primary)' }} className="font-medium">
                Click second corner to finish region box (Corner 1: {regionAnchor.x},{regionAnchor.y},
                {regionAnchor.z})
              </span>
            ) : hoveredHit && hoveredBlock ? (
              <>
                <span
                  className="font-mono-tech font-semibold px-1.5 py-0.5 rounded"
                  style={{
                    background: 'var(--accent-slate-soft)',
                    color: 'var(--accent-slate)',
                  }}
                >
                  ({hoveredHit.x}, {hoveredHit.y}, {hoveredHit.z})
                </span>
                <span className="font-mono-tech text-[11px] truncate max-w-[260px]">
                  {hoveredBlock.raw}
                </span>
              </>
            ) : (
              <span className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Orbit: Left-drag • Pan: Right/Shift-drag • Zoom: Scroll • Pivot: Double/Mid-click • Move: WASD+Q/E
                </span>
              </span>
            )}
          </div>
        </div>

        {/* WEBGL UNAVAILABLE FALLBACK */}
        {webglError && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center p-6"
            style={{ background: 'var(--viewport-bg)' }}
          >
            <div className="haulix-card max-w-md p-6 text-center flex flex-col items-center gap-3">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center"
                style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
              >
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold m-0">3D WebGL Viewport Unavailable</h3>
              <p className="text-xs leading-relaxed m-0" style={{ color: 'var(--text-secondary)' }}>
                Your browser could not initialize a WebGL context ({webglError}). You can still
                inspect layers, block counts, and build guides using the 2D Canvas Blueprint view.
              </p>
              <button
                type="button"
                onClick={onSwitchToBlueprint}
                className="mt-1 px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer"
                style={{ background: 'var(--accent-primary)', color: '#fff' }}
              >
                <ClipboardList className="w-4 h-4" />
                <span>Open 2D Blueprint Guide</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

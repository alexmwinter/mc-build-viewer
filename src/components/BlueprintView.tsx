import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Box,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Ghost,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import { resolveBlockVisual } from '../core/blocks/blockCatalog';
import type { BlockTextureAtlas } from '../core/blocks/textureAtlas';
import {
  computeMaterialsList,
  countLayerBlocks,
  formatMinecraftStacks,
} from '../core/schematic/materials';
import {
  blockIndex,
  getBlockAt,
  posKey,
  type SchematicData,
  type Vec3,
} from '../core/schematic/types';

interface BlueprintViewProps {
  schematic: SchematicData;
  atlas: BlockTextureAtlas;
  atlasVersion: number;
  theme: 'dark' | 'light';
  activeLayerY: number;
  onChangeLayerY: (y: number) => void;
  completedLayers: Set<number>;
  onToggleLayerComplete: (y: number) => void;
  checkedMaterials: Set<string>;
  onToggleMaterialChecked: (blockId: string) => void;
  onInspectIn3D: (pos: Vec3) => void;
}

const MARGIN_LEFT = 42;
const MARGIN_TOP = 38;
const MARGIN_RIGHT = 28;
const MARGIN_BOTTOM = 28;

function drawDirectionArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  facing: string
): void {
  let angle: number | null = null;
  if (facing === 'north') angle = -Math.PI / 2;
  else if (facing === 'south') angle = Math.PI / 2;
  else if (facing === 'east') angle = 0;
  else if (facing === 'west') angle = Math.PI;

  ctx.save();
  ctx.translate(cx, cy);

  if (angle === null) {
    // Up / Down symbol
    const r = Math.max(4, size * 0.22);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 15, 20, 0.72)';
    ctx.fill();
    ctx.strokeStyle = '#f3a488';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.max(8, Math.round(size * 0.28))}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(facing === 'up' ? '▲' : '▼', 0, 0.5);
    ctx.restore();
    return;
  }

  ctx.rotate(angle);
  const len = size * 0.28;
  const head = size * 0.16;

  // Dark halo for high legibility over any Minecraft texture
  ctx.strokeStyle = 'rgba(10, 12, 16, 0.85)';
  ctx.lineWidth = Math.max(3.5, size * 0.11);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-len * 0.7, 0);
  ctx.lineTo(len, 0);
  ctx.moveTo(len - head, -head * 0.85);
  ctx.lineTo(len, 0);
  ctx.lineTo(len - head, head * 0.85);
  ctx.stroke();

  // Terracotta bright arrow
  ctx.strokeStyle = '#ff9a76';
  ctx.lineWidth = Math.max(1.8, size * 0.06);
  ctx.stroke();

  ctx.restore();
}

export function BlueprintView({
  schematic,
  atlas,
  atlasVersion,
  theme,
  activeLayerY,
  onChangeLayerY,
  completedLayers,
  onToggleLayerComplete,
  checkedMaterials,
  onToggleMaterialChecked,
  onInspectIn3D,
}: BlueprintViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);

  const [cellSize, setCellSize] = useState(40);
  const [showGhostBelow, setShowGhostBelow] = useState(true);
  const [showArrows, setShowArrows] = useState(true);
  const [bomScope, setBomScope] = useState<'layer' | 'all'>('layer');
  const [bomQuery, setBomQuery] = useState('');
  const [highlightedBlockId, setHighlightedBlockId] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ x: number; z: number } | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ x: number; z: number } | null>(null);

  const maxY = Math.max(0, schematic.height - 1);
  const clampedY = Math.max(0, Math.min(maxY, activeLayerY));

  // Auto-fit cell size when loading a new schematic
  useEffect(() => {
    const wrap = scrollWrapRef.current;
    if (!wrap) return;
    const availW = Math.max(260, wrap.clientWidth - MARGIN_LEFT - MARGIN_RIGHT - 40);
    const availH = Math.max(260, wrap.clientHeight - MARGIN_TOP - MARGIN_BOTTOM - 40);
    const ideal = Math.floor(Math.min(availW / schematic.width, availH / schematic.length));
    setCellSize(Math.max(18, Math.min(56, ideal)));
    setSelectedCell(null);
    setHoveredCell(null);
  }, [schematic.name, schematic.width, schematic.length]);

  // Keyboard Up/Down layer stepping
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        onChangeLayerY(Math.min(maxY, clampedY + 1));
      } else if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        onChangeLayerY(Math.max(0, clampedY - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clampedY, maxY, onChangeLayerY]);

  const bomData = useMemo(
    () => computeMaterialsList(schematic, bomScope === 'layer' ? clampedY : null),
    [schematic, bomScope, clampedY]
  );

  const filteredBom = useMemo(() => {
    const q = bomQuery.trim().toLowerCase();
    if (!q) return bomData.entries;
    return bomData.entries.filter(
      (e) => e.displayName.toLowerCase().includes(q) || e.shortId.toLowerCase().includes(q)
    );
  }, [bomData.entries, bomQuery]);

  const layerBlockCount = useMemo(() => countLayerBlocks(schematic, clampedY), [schematic, clampedY]);
  const layerCounts = useMemo(
    () => Array.from({ length: schematic.height }, (_, y) => countLayerBlocks(schematic, y)),
    [schematic]
  );

  const checkedCount = useMemo(
    () => bomData.entries.filter((e) => checkedMaterials.has(e.id)).length,
    [bomData.entries, checkedMaterials]
  );

  // Paint the 2D Architectural Layer Blueprint Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const gridW = schematic.width * cellSize;
    const gridH = schematic.length * cellSize;
    const totalW = MARGIN_LEFT + gridW + MARGIN_RIGHT;
    const totalH = MARGIN_TOP + gridH + MARGIN_BOTTOM;

    canvas.width = Math.round(totalW * dpr);
    canvas.height = Math.round(totalH * dpr);
    canvas.style.width = `${totalW}px`;
    canvas.style.height = `${totalH}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    const isDark = theme === 'dark';
    const bgColor = isDark ? '#0e1218' : '#f2f0ec';
    const cellEmptyA = isDark ? '#141921' : '#eae7e1';
    const cellEmptyB = isDark ? '#11161d' : '#e4e0d9';
    const gridLine = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,18,22,0.1)';
    const textMuted = isDark ? '#7d8594' : '#656c78';
    const textAccent = isDark ? '#d87c60' : '#b95a3e';

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, totalW, totalH);

    // Compass headers
    ctx.font = '600 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textAccent;
    ctx.fillText('NORTH (-Z)', MARGIN_LEFT + gridW / 2, 12);
    ctx.fillStyle = textMuted;
    ctx.fillText('SOUTH (+Z)', MARGIN_LEFT + gridW / 2, MARGIN_TOP + gridH + 15);

    // X-axis column numbers
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = textMuted;
    const labelStep = cellSize < 24 ? 2 : 1;
    for (let x = 0; x < schematic.width; x++) {
      if (x % labelStep === 0) {
        ctx.fillText(String(x), MARGIN_LEFT + x * cellSize + cellSize / 2, MARGIN_TOP - 10);
      }
    }

    // Z-axis row numbers
    ctx.textAlign = 'right';
    for (let z = 0; z < schematic.length; z++) {
      if (z % labelStep === 0) {
        ctx.fillText(String(z), MARGIN_LEFT - 8, MARGIN_TOP + z * cellSize + cellSize / 2);
      }
    }

    // Draw cells
    for (let z = 0; z < schematic.length; z++) {
      for (let x = 0; x < schematic.width; x++) {
        const px = MARGIN_LEFT + x * cellSize;
        const py = MARGIN_TOP + z * cellSize;

        // Subtle checkerboard floor
        ctx.fillStyle = (x + z) % 2 === 0 ? cellEmptyA : cellEmptyB;
        ctx.fillRect(px, py, cellSize, cellSize);

        // Optional ghosted layer below (Y - 1)
        if (showGhostBelow && clampedY > 0) {
          const belowIdx = schematic.blocks[blockIndex(x, clampedY - 1, z, schematic.width, schematic.length)];
          const belowSt = schematic.palette[belowIdx];
          if (belowSt && !belowSt.isAir) {
            const belowVis = resolveBlockVisual(belowSt);
            ctx.save();
            ctx.globalAlpha = 0.22;
            atlas.drawTileToContext(belowVis.faceKeys.top, ctx, px + 1, py + 1, cellSize - 2);
            ctx.restore();
          }
        }

        // Current layer block
        const pIdx = schematic.blocks[blockIndex(x, clampedY, z, schematic.width, schematic.length)];
        const st = schematic.palette[pIdx];
        if (st && !st.isAir) {
          const vis = resolveBlockVisual(st);
          const isHighlighted = highlightedBlockId !== null && st.id === highlightedBlockId;
          const isDimmed = highlightedBlockId !== null && st.id !== highlightedBlockId;

          ctx.save();
          if (isDimmed) ctx.globalAlpha = 0.25;

          const topKey =
            st.shortId === 'chest' ? 'chest_front' : vis.faceKeys.top;
          atlas.drawTileToContext(topKey, ctx, px + 1, py + 1, cellSize - 2);

          // Apply redstone power tint on redstone wire
          if (vis.tintColor && st.shortId === 'redstone_wire') {
            ctx.fillStyle = `rgba(${Math.round(vis.tintColor[0] * 255)}, ${Math.round(vis.tintColor[1] * 255)}, ${Math.round(vis.tintColor[2] * 255)}, 0.45)`;
            ctx.fillRect(px + 1, py + 1, cellSize - 2, cellSize - 2);
          }

          if (showArrows && vis.directionalFacing && cellSize >= 20) {
            drawDirectionArrow(
              ctx,
              px + cellSize / 2,
              py + cellSize / 2,
              cellSize,
              vis.directionalFacing
            );
          }

          if (isHighlighted) {
            ctx.strokeStyle = '#ff9a76';
            ctx.lineWidth = 2.5;
            ctx.strokeRect(px + 1.5, py + 1.5, cellSize - 3, cellSize - 3);
          }

          ctx.restore();
        }

        // Crisp cell border
        ctx.strokeStyle = gridLine;
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, cellSize, cellSize);
      }
    }

    // Outer blueprint border
    ctx.strokeStyle = isDark ? 'rgba(113,138,182,0.5)' : 'rgba(86,114,160,0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MARGIN_LEFT, MARGIN_TOP, gridW, gridH);

    // Hovered cell outline
    if (hoveredCell) {
      ctx.strokeStyle = '#718ab6';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        MARGIN_LEFT + hoveredCell.x * cellSize + 1,
        MARGIN_TOP + hoveredCell.z * cellSize + 1,
        cellSize - 2,
        cellSize - 2
      );
    }

    // Selected cell outline
    if (selectedCell) {
      ctx.strokeStyle = '#c86d51';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(
        MARGIN_LEFT + selectedCell.x * cellSize + 1,
        MARGIN_TOP + selectedCell.z * cellSize + 1,
        cellSize - 2,
        cellSize - 2
      );
    }
  }, [
    schematic,
    atlas,
    atlasVersion,
    theme,
    clampedY,
    cellSize,
    showGhostBelow,
    showArrows,
    highlightedBlockId,
    hoveredCell,
    selectedCell,
  ]);

  const cellFromMouse = (e: React.MouseEvent<HTMLCanvasElement>): { x: number; z: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left - MARGIN_LEFT;
    const mz = e.clientY - rect.top - MARGIN_TOP;
    const x = Math.floor(mx / cellSize);
    const z = Math.floor(mz / cellSize);
    if (x < 0 || x >= schematic.width || z < 0 || z >= schematic.length) return null;
    return { x, z };
  };

  const activeCell = hoveredCell ?? selectedCell;
  const activeBlock = activeCell ? getBlockAt(schematic, activeCell.x, clampedY, activeCell.z) : null;
  const activeBlockEntity = activeCell
    ? schematic.blockEntities.get(posKey(activeCell.x, clampedY, activeCell.z))
    : undefined;

  const handleExportLayerPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${schematic.name}_layer_Y${clampedY}.png`;
    a.click();
  };

  const completedPct =
    schematic.height > 0 ? Math.round((completedLayers.size / schematic.height) * 100) : 0;

  return (
    <div
      className="flex-1 min-w-0 h-full p-3 flex gap-3 overflow-hidden"
      style={{ background: 'var(--bg-shell)' }}
    >
      {/* LEFT / CENTER: Interactive 2D Layer-by-Layer Schematic Draw-Up */}
      <section className="haulix-card flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top Control Bar */}
        <div
          className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold m-0 tracking-tight">
                  Schematic Draw-Up — {schematic.name}
                </h2>
                <span
                  className="font-mono-tech text-[10px] px-2 py-0.5 rounded-full"
                  style={{
                    background: 'var(--accent-primary-soft)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  Layer Y = {clampedY} of {maxY}
                </span>
              </div>
              <p className="text-[11px] m-0 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {layerBlockCount} blocks on this layer • Build progress: {completedLayers.size}/
                {schematic.height} layers ({completedPct}%)
              </p>
            </div>
          </div>

          {/* Layer Stepper + Draw-Up Options */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeLayerY(Math.max(0, clampedY - 1))}
              disabled={clampedY <= 0}
              className="px-2 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-35"
              style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
              title="Previous layer (Down arrow)"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Y-1</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeLayerY(Math.min(maxY, clampedY + 1))}
              disabled={clampedY >= maxY}
              className="px-2 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-35"
              style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
              title="Next layer (Up arrow)"
            >
              <span>Y+1</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onToggleLayerComplete(clampedY)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              style={{
                background: completedLayers.has(clampedY)
                  ? 'var(--accent-emerald)'
                  : 'var(--bg-elevated)',
                color: completedLayers.has(clampedY) ? '#fff' : 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{completedLayers.has(clampedY) ? 'Layer Built' : 'Mark Built'}</span>
            </button>

            <div className="h-5 w-px mx-0.5" style={{ background: 'var(--border-subtle)' }} />

            <button
              type="button"
              onClick={() => setShowGhostBelow((v) => !v)}
              title="Show faint preview of layer below (Y-1) for alignment"
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
              style={{
                background: showGhostBelow ? 'var(--accent-slate-soft)' : 'var(--bg-elevated)',
                color: showGhostBelow ? 'var(--accent-slate)' : 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Ghost className="w-3.5 h-3.5" />
              <span>Ghost Y-1</span>
            </button>

            <button
              type="button"
              onClick={() => setShowArrows((v) => !v)}
              title="Show block facing direction arrows"
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
              style={{
                background: showArrows ? 'var(--accent-primary-soft)' : 'var(--bg-elevated)',
                color: showArrows ? 'var(--accent-primary)' : 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Arrows</span>
            </button>

            {/* Zoom Controls */}
            <div
              className="flex items-center rounded-lg overflow-hidden"
              style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <button
                type="button"
                onClick={() => setCellSize((s) => Math.max(16, s - 6))}
                className="p-1.5 cursor-pointer"
                title="Zoom out"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono-tech text-[10px] px-1.5" style={{ color: 'var(--text-muted)' }}>
                {cellSize}px
              </span>
              <button
                type="button"
                onClick={() => setCellSize((s) => Math.min(72, s + 6))}
                className="p-1.5 cursor-pointer"
                title="Zoom in"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportLayerPng}
              title="Download this layer blueprint as PNG"
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <Download className="w-3.5 h-3.5" />
              <span>PNG</span>
            </button>
          </div>
        </div>

        {/* Scrollable Centered Blueprint Canvas */}
        <div
          ref={scrollWrapRef}
          className="flex-1 overflow-auto flex items-center justify-center p-5"
          style={{ background: 'var(--viewport-bg)' }}
        >
          <canvas
            ref={canvasRef}
            className="rounded-xl shadow-lg cursor-crosshair"
            onMouseMove={(e) => setHoveredCell(cellFromMouse(e))}
            onMouseLeave={() => setHoveredCell(null)}
            onClick={(e) => {
              const cell = cellFromMouse(e);
              setSelectedCell(cell);
            }}
          />
        </div>

        {/* Bottom Inspection Bar + Layer Pills Strip */}
        <div
          className="px-4 py-2.5 flex flex-col gap-2 shrink-0"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          {/* Hovered/Selected Cell Telemetry */}
          <div className="flex flex-wrap items-center justify-between gap-2 min-h-[28px]">
            {activeCell && activeBlock ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className="font-mono-tech font-semibold px-2 py-0.5 rounded"
                  style={{ background: 'var(--accent-slate-soft)', color: 'var(--accent-slate)' }}
                >
                  X:{activeCell.x} Y:{clampedY} Z:{activeCell.z}
                </span>
                <span className="font-mono-tech text-[11px]">{activeBlock.raw}</span>
                {activeBlockEntity && (
                  <span
                    className="font-mono-tech text-[10px] px-1.5 py-0.5 rounded"
                    style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
                  >
                    NBT: {activeBlockEntity.id.replace('minecraft:', '')}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Hover any grid cell to read exact coordinates & block states • Click a cell to jump to it in 3D
              </span>
            )}

            {selectedCell && (
              <button
                type="button"
                onClick={() => onInspectIn3D({ x: selectedCell.x, y: clampedY, z: selectedCell.z })}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                style={{ background: 'var(--accent-primary)', color: '#fff' }}
              >
                <Box className="w-3.5 h-3.5" />
                <span>Inspect ({selectedCell.x},{clampedY},{selectedCell.z}) in 3D</span>
              </button>
            )}
          </div>

          {/* Clickable Layer Ribbon */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {layerCounts.map((cnt, y) => {
              const active = y === clampedY;
              const done = completedLayers.has(y);
              return (
                <button
                  key={y}
                  type="button"
                  onClick={() => onChangeLayerY(y)}
                  className="px-2 py-1 rounded-lg text-[11px] font-mono-tech font-medium flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                  style={{
                    background: active
                      ? 'var(--accent-primary)'
                      : done
                        ? 'var(--accent-emerald-soft)'
                        : 'var(--bg-elevated)',
                    color: active
                      ? '#fff'
                      : done
                        ? 'var(--accent-emerald)'
                        : 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                  title={`Layer Y=${y} (${cnt} blocks)`}
                >
                  {done && <Check className="w-3 h-3" />}
                  <span>Y{y}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* RIGHT COLUMN: Blocks Needed ("Bill of Materials" & Survival Checklist) */}
      <aside className="haulix-card w-[360px] shrink-0 flex flex-col overflow-hidden">
        <div
          className="px-4 py-3.5 shrink-0 flex flex-col gap-2.5"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold m-0 flex items-center gap-1.5">
                <Layers className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                Blocks Needed
              </h3>
              <p className="text-[11px] m-0 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {bomData.totalBlocks.toLocaleString()} total blocks • {bomData.entries.length} types
              </p>
            </div>
            {highlightedBlockId && (
              <button
                type="button"
                onClick={() => setHighlightedBlockId(null)}
                className="text-[11px] flex items-center gap-1 cursor-pointer"
                style={{ color: 'var(--accent-primary)' }}
              >
                <RotateCcw className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>

          {/* Scope Toggle: Current Layer vs Entire Build */}
          <div
            className="grid grid-cols-2 p-1 rounded-xl"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setBomScope('layer')}
              className="py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
              style={{
                background: bomScope === 'layer' ? 'var(--accent-primary)' : 'transparent',
                color: bomScope === 'layer' ? '#fff' : 'var(--text-secondary)',
              }}
            >
              Layer Y={clampedY}
            </button>
            <button
              type="button"
              onClick={() => setBomScope('all')}
              className="py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
              style={{
                background: bomScope === 'all' ? 'var(--accent-primary)' : 'transparent',
                color: bomScope === 'all' ? '#fff' : 'var(--text-secondary)',
              }}
            >
              Full Build
            </button>
          </div>

          {/* Search */}
          <div
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
          >
            <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={bomQuery}
              onChange={(e) => setBomQuery(e.target.value)}
              placeholder="Filter blocks needed..."
              className="w-full text-xs bg-transparent outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

          {/* Gathered Progress */}
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: 'var(--text-muted)' }}>Checklist Progress</span>
            <span className="font-mono-tech font-semibold" style={{ color: 'var(--accent-emerald)' }}>
              {checkedCount} / {bomData.entries.length}
            </span>
          </div>
          <div
            className="h-1.5 rounded-full overflow-hidden"
            style={{ background: 'var(--bg-elevated)' }}
          >
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${bomData.entries.length > 0 ? Math.round((checkedCount / bomData.entries.length) * 100) : 0}%`,
                background: 'var(--accent-emerald)',
              }}
            />
          </div>
        </div>

        {/* Scrollable Bill of Materials List */}
        <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-1">
          {filteredBom.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No blocks on this layer.
            </div>
          ) : (
            filteredBom.map((entry) => {
              const checked = checkedMaterials.has(entry.id);
              const isHighlighted = highlightedBlockId === entry.id;
              const iconUrl = atlas.getTileDataUrl(entry.iconKey);

              return (
                <div
                  key={entry.id}
                  className="rounded-xl px-2.5 py-2 flex items-center gap-2.5 transition-colors"
                  style={{
                    background: isHighlighted
                      ? 'var(--accent-primary-soft)'
                      : 'var(--bg-elevated)',
                    border: isHighlighted
                      ? '1px solid rgba(200, 109, 81, 0.45)'
                      : '1px solid var(--border-subtle)',
                    opacity: checked ? 0.52 : 1,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleMaterialChecked(entry.id)}
                    aria-label={`Mark ${entry.displayName} gathered`}
                    className="accent-[#4ea57a] w-3.5 h-3.5 cursor-pointer shrink-0"
                  />

                  <img
                    src={iconUrl}
                    alt={entry.displayName}
                    className="w-7 h-7 rounded-md shrink-0 border"
                    style={{
                      imageRendering: 'pixelated',
                      borderColor: 'var(--border-strong)',
                      background: entry.swatch,
                    }}
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setHighlightedBlockId(isHighlighted ? null : entry.id)
                    }
                    className="flex-1 min-w-0 text-left cursor-pointer"
                    title="Click to highlight this block on the 2D blueprint"
                  >
                    <div
                      className={`text-xs font-medium truncate ${checked ? 'line-through' : ''}`}
                    >
                      {entry.displayName}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span
                        className="font-mono-tech text-[10px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {formatMinecraftStacks(entry.count)}
                      </span>
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        • {entry.category}
                      </span>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-tech text-xs font-bold">
                      ×{entry.count}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setHighlightedBlockId(isHighlighted ? null : entry.id)
                      }
                      title="Highlight on layer"
                      className="p-1 rounded cursor-pointer"
                      style={{
                        color: isHighlighted ? 'var(--accent-primary)' : 'var(--text-muted)',
                      }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}

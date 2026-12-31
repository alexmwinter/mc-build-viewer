import { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Check,
  ClipboardList,
  Copy,
  Crosshair,
  Database,
} from 'lucide-react';
import { getBlockCategory, getBlockSwatch, resolveBlockVisual } from '../core/blocks/blockCatalog';
import type { BlockTextureAtlas } from '../core/blocks/textureAtlas';
import {
  getBlockAt,
  posKey,
  type SchematicData,
  type Vec3,
} from '../core/schematic/types';

interface BlockInspectorCardProps {
  schematic: SchematicData;
  atlas: BlockTextureAtlas;
  atlasVersion: number;
  selectedPos: Vec3 | null;
  onSelectPos: (pos: Vec3) => void;
  onSetPivotPos: (pos: Vec3) => void;
  onOpenLayerInBlueprint: (y: number) => void;
}

const NEIGHBORS: Array<{
  label: string;
  axis: string;
  dx: number;
  dy: number;
  dz: number;
}> = [
  { label: 'Above', axis: '+Y', dx: 0, dy: 1, dz: 0 },
  { label: 'Below', axis: '-Y', dx: 0, dy: -1, dz: 0 },
  { label: 'North', axis: '-Z', dx: 0, dy: 0, dz: -1 },
  { label: 'South', axis: '+Z', dx: 0, dy: 0, dz: 1 },
  { label: 'East', axis: '+X', dx: 1, dy: 0, dz: 0 },
  { label: 'West', axis: '-X', dx: -1, dy: 0, dz: 0 },
];

export function BlockInspectorCard({
  schematic,
  atlas,
  atlasVersion,
  selectedPos,
  onSelectPos,
  onSetPivotPos,
  onOpenLayerInBlueprint,
}: BlockInspectorCardProps) {
  const [copied, setCopied] = useState(false);

  if (!selectedPos) {
    return (
      <div className="haulix-elevated p-5 flex flex-col items-center text-center gap-2.5">
        <div
          className="w-11 h-11 rounded-xl flex items-center justify-center"
          style={{ background: 'var(--accent-slate-soft)', color: 'var(--accent-slate)' }}
        >
          <Box className="w-5 h-5" />
        </div>
        <div className="text-sm font-semibold">Select a Block to Inspect</div>
        <p className="text-xs leading-relaxed m-0" style={{ color: 'var(--text-secondary)' }}>
          Click any block in the 3D viewport to inspect coordinates, facing direction, block
          states, and NBT data. Double-click or middle-click any block to set it as your orbit pivot.
        </p>
      </div>
    );
  }

  // atlasVersion ensures icon refreshes after async Vanilla texture hydration
  void atlasVersion;

  const block = getBlockAt(schematic, selectedPos.x, selectedPos.y, selectedPos.z);
  const blockEntity = schematic.blockEntities.get(
    posKey(selectedPos.x, selectedPos.y, selectedPos.z)
  );
  const swatch = block ? getBlockSwatch(block.shortId) : '#555';
  const category = block ? getBlockCategory(block.shortId) : 'structural';
  const props = block ? Object.entries(block.properties) : [];

  const iconUrl = block
    ? atlas.getTileDataUrl(
        block.shortId === 'chest'
          ? 'chest_front'
          : block.shortId === 'observer'
            ? 'observer_front'
            : resolveBlockVisual(block).faceKeys.top
      )
    : null;

  const worldX = selectedPos.x + schematic.offset[0];
  const worldY = selectedPos.y + schematic.offset[1];
  const worldZ = selectedPos.z + schematic.offset[2];

  const handleCopyBlock = async () => {
    const text = `(${selectedPos.x}, ${selectedPos.y}, ${selectedPos.z}) ${block?.raw ?? 'minecraft:air'}${
      blockEntity ? ` NBT=${JSON.stringify(blockEntity.plain)}` : ''
    }`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Header Identity Card */}
      <div className="haulix-elevated p-3.5 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {iconUrl ? (
              <img
                src={iconUrl}
                alt={block?.shortId ?? 'block'}
                className="w-10 h-10 rounded-lg shrink-0 border"
                style={{
                  imageRendering: 'pixelated',
                  background: swatch,
                  borderColor: 'var(--border-strong)',
                }}
              />
            ) : (
              <div
                className="w-10 h-10 rounded-lg shrink-0 border"
                style={{ background: swatch, borderColor: 'var(--border-strong)' }}
              />
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate capitalize">
                {block ? block.shortId.replace(/_/g, ' ') : 'Air'}
              </div>
              <div
                className="font-mono-tech text-[11px] truncate"
                style={{ color: 'var(--text-muted)' }}
                title={block?.raw}
              >
                {block?.id ?? 'minecraft:air'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span
              className="text-[10px] font-medium uppercase px-2 py-0.5 rounded-full"
              style={{
                background:
                  category === 'redstone'
                    ? 'var(--accent-primary-soft)'
                    : 'var(--accent-slate-soft)',
                color:
                  category === 'redstone'
                    ? 'var(--accent-primary)'
                    : 'var(--accent-slate)',
              }}
            >
              {category}
            </span>
            <button
              type="button"
              onClick={handleCopyBlock}
              title="Copy block coordinates & state"
              className="p-1.5 rounded-lg cursor-pointer"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                color: copied ? 'var(--accent-emerald)' : 'var(--text-secondary)',
              }}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Coordinates Grid */}
        <div className="grid grid-cols-2 gap-2">
          <div
            className="rounded-lg px-2.5 py-2"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
          >
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Local Coords
            </div>
            <div className="font-mono-tech text-xs font-semibold mt-0.5">
              X:{selectedPos.x} Y:{selectedPos.y} Z:{selectedPos.z}
            </div>
          </div>
          <div
            className="rounded-lg px-2.5 py-2"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
          >
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              With Offset
            </div>
            <div className="font-mono-tech text-xs font-semibold mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {worldX}, {worldY}, {worldZ}
            </div>
          </div>
        </div>

        {/* Quick Actions: Set Pivot + Open Layer in Blueprint */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSetPivotPos(selectedPos)}
            className="py-2 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              background: 'var(--accent-primary)',
              color: '#fff',
            }}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Set Orbit Pivot</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenLayerInBlueprint(selectedPos.y)}
            className="py-2 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Layer Y={selectedPos.y} Guide</span>
          </button>
        </div>

        {/* Block Properties */}
        {props.length > 0 && (
          <div>
            <div className="text-[10px] uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-muted)' }}>
              Block State Properties
            </div>
            <div className="flex flex-wrap gap-1.5">
              {props.map(([k, v]) => (
                <span
                  key={k}
                  className="font-mono-tech text-[11px] px-2 py-0.5 rounded-md"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <span style={{ color: 'var(--text-muted)' }}>{k}=</span>
                  <span style={{ color: 'var(--accent-primary)' }}>{v}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 6-Neighbor Tracing Grid */}
      <div className="haulix-elevated p-3 flex flex-col gap-2">
        <div className="text-[11px] font-semibold">Adjacent Neighbors (Click to Step)</div>
        <div className="grid grid-cols-2 gap-1.5">
          {NEIGHBORS.map((n) => {
            const nx = selectedPos.x + n.dx;
            const ny = selectedPos.y + n.dy;
            const nz = selectedPos.z + n.dz;
            const nb = getBlockAt(schematic, nx, ny, nz);
            const clickable = nb !== null && !nb.isAir;
            const DirIcon =
              n.dy > 0 ? ArrowUp : n.dy < 0 ? ArrowDown : n.dx > 0 || n.dz > 0 ? ArrowRight : ArrowLeft;
            return (
              <button
                key={n.axis}
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onSelectPos({ x: nx, y: ny, z: nz })}
                className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-default"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-mono-tech" style={{ color: 'var(--text-muted)' }}>
                    {n.axis} {n.label}
                  </div>
                  <div className="text-[11px] font-medium truncate">
                    {nb ? (nb.isAir ? 'air' : nb.shortId) : 'out of bounds'}
                  </div>
                </div>
                <DirIcon className="w-3 h-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
              </button>
            );
          })}
        </div>
      </div>

      {/* BlockEntity NBT Card */}
      {blockEntity && (
        <div className="haulix-elevated p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" style={{ color: 'var(--accent-slate)' }} />
              BlockEntity NBT
            </span>
            <span className="font-mono-tech text-[10px]" style={{ color: 'var(--accent-slate)' }}>
              {blockEntity.id}
            </span>
          </div>
          <pre
            className="font-mono-tech text-[11px] rounded-lg p-2.5 overflow-x-auto max-h-44 m-0"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            {JSON.stringify(blockEntity.plain, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

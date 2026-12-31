import { useMemo, useState } from 'react';
import { Eye, EyeOff, RotateCcw, Search, Sparkles } from 'lucide-react';
import type { BlockCategory } from '../core/blocks/blockCatalog';
import type { BlockTextureAtlas } from '../core/blocks/textureAtlas';
import {
  computeMaterialsList,
  formatMinecraftStacks,
} from '../core/schematic/materials';
import type { SchematicData } from '../core/schematic/types';

interface MaterialsCardProps {
  schematic: SchematicData;
  atlas: BlockTextureAtlas;
  atlasVersion: number;
  hiddenBlockIds: Set<string>;
  onToggleHideBlock: (blockId: string) => void;
  onShowAllBlocks: () => void;
  highlightedBlockId: string | null;
  onSelectHighlight: (blockId: string | null) => void;
}

const CATEGORY_FILTERS: Array<{ id: 'all' | BlockCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'redstone', label: 'Redstone' },
  { id: 'storage', label: 'Storage' },
  { id: 'fluid', label: 'Fluids' },
  { id: 'transparent', label: 'Glass' },
  { id: 'structural', label: 'Blocks' },
];

export function MaterialsCard({
  schematic,
  atlas,
  atlasVersion,
  hiddenBlockIds,
  onToggleHideBlock,
  onShowAllBlocks,
  highlightedBlockId,
  onSelectHighlight,
}: MaterialsCardProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | BlockCategory>('all');

  void atlasVersion;

  const { entries: rows, totalBlocks: totalNonAir } = useMemo(
    () => computeMaterialsList(schematic, null),
    [schematic]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (
        q &&
        !r.displayName.toLowerCase().includes(q) &&
        !r.shortId.toLowerCase().includes(q) &&
        !r.id.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [rows, query, categoryFilter]);

  return (
    <div className="flex flex-col gap-3">
      {/* Search + Category Pills */}
      <div className="haulix-elevated p-3 flex flex-col gap-2.5">
        <div
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg"
          style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search blocks (e.g. hopper, piston)..."
            className="w-full text-xs bg-transparent outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {CATEGORY_FILTERS.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className="px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors"
                style={{
                  background: active ? 'var(--accent-primary)' : 'var(--bg-surface)',
                  color: active ? '#fff' : 'var(--text-secondary)',
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {(hiddenBlockIds.size > 0 || highlightedBlockId) && (
          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {hiddenBlockIds.size > 0 ? `${hiddenBlockIds.size} hidden` : ''}
              {hiddenBlockIds.size > 0 && highlightedBlockId ? ' • ' : ''}
              {highlightedBlockId ? '1 highlighted' : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                onShowAllBlocks();
                onSelectHighlight(null);
              }}
              className="text-[11px] flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--accent-primary)' }}
            >
              <RotateCcw className="w-3 h-3" />
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Block Palette List */}
      <div className="haulix-elevated p-2 flex flex-col gap-1">
        <div
          className="flex items-center justify-between px-2 py-1 text-[10px] uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>Material ({filtered.length} types)</span>
          <span>Qty / Stacks</span>
        </div>

        {filtered.length === 0 ? (
          <div className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            No matching blocks in this schematic.
          </div>
        ) : (
          filtered.map((row) => {
            const isHidden = hiddenBlockIds.has(row.id);
            const isHighlighted = highlightedBlockId === row.id;
            const pct = totalNonAir > 0 ? Math.max(3, Math.round((row.count / totalNonAir) * 100)) : 0;
            const iconUrl = atlas.getTileDataUrl(row.iconKey);

            return (
              <div
                key={row.id}
                className="rounded-lg px-2 py-1.5 flex items-center gap-2 transition-colors"
                style={{
                  background: isHighlighted ? 'var(--accent-primary-soft)' : 'transparent',
                  opacity: isHidden ? 0.45 : 1,
                }}
              >
                <img
                  src={iconUrl}
                  alt={row.displayName}
                  className="w-6 h-6 rounded-md shrink-0 border"
                  style={{
                    imageRendering: 'pixelated',
                    background: row.swatch,
                    borderColor: 'var(--border-strong)',
                  }}
                />

                <button
                  type="button"
                  onClick={() => onSelectHighlight(isHighlighted ? null : row.id)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                  title="Click to highlight this block type in 3D"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium truncate">{row.displayName}</span>
                    <span className="font-mono-tech text-[11px] shrink-0" style={{ color: 'var(--text-secondary)' }}>
                      {row.count}
                      {row.count >= 64 ? ` (${formatMinecraftStacks(row.count)})` : ''}
                    </span>
                  </div>
                  <div
                    className="h-1 rounded-full mt-1 overflow-hidden"
                    style={{ background: 'var(--bg-surface)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        background: isHighlighted ? 'var(--accent-primary)' : 'var(--accent-slate)',
                      }}
                    />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectHighlight(isHighlighted ? null : row.id)}
                  title="Highlight in 3D"
                  className="p-1 rounded-md cursor-pointer"
                  style={{
                    color: isHighlighted ? 'var(--accent-primary)' : 'var(--text-muted)',
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onToggleHideBlock(row.id)}
                  title={isHidden ? 'Show block type' : 'Hide block type'}
                  className="p-1 rounded-md cursor-pointer"
                  style={{
                    color: isHidden ? 'var(--accent-rose)' : 'var(--text-secondary)',
                  }}
                >
                  {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

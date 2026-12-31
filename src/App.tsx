import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { BlockInspectorCard } from './components/BlockInspectorCard';
import { BlueprintView } from './components/BlueprintView';
import { InspectorPanel } from './components/InspectorPanel';
import { MaterialsCard } from './components/MaterialsCard';
import {
  NavRail,
  type InspectorTab,
  type WorkspaceView,
} from './components/NavRail';
import { SliceControlsCard } from './components/SliceControlsCard';
import { ViewportStage, type YSliceMode } from './components/ViewportStage';
import { BlockTextureAtlas } from './core/blocks/textureAtlas';
import { buildLlmPrompt } from './core/llm/promptBuilder';
import { exportSpongeV2 } from './core/schematic/exporter';
import { loadSchematicFromFile } from './core/schematic/loader';
import { SAMPLE_SCHEMATICS } from './core/schematic/samples';
import {
  normalizeBox,
  type BoxRegion,
  type SchematicData,
  type Vec3,
} from './core/schematic/types';
import type {
  VoxelViewportEngine,
  ViewportToolMode,
} from './core/viewer/VoxelViewportEngine';
import { fullSliceBounds, type SliceBounds } from './core/viewer/raycastDDA';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('3d');
  const [activeSampleId, setActiveSampleId] = useState<string | null>(SAMPLE_SCHEMATICS[0].id);
  const [schematic, setSchematic] = useState<SchematicData>(() => SAMPLE_SCHEMATICS[0].create());

  const [activeTab, setActiveTab] = useState<InspectorTab>('inspect');
  const [panelCollapsed, setPanelCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 960
  );
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const dragDepthRef = useRef(0);

  // Shared texture atlas (powers 3D viewport, 2D Blueprint Canvas, and Materials icons)
  const atlas = useMemo(() => new BlockTextureAtlas(), []);
  const [atlasVersion, setAtlasVersion] = useState(0);

  useEffect(() => {
    const unsub = atlas.subscribe(() => setAtlasVersion((v) => v + 1));
    return () => {
      unsub();
      atlas.dispose();
    };
  }, [atlas]);

  // 3D Slicing & visibility state
  const [bounds, setBounds] = useState<SliceBounds>(() => fullSliceBounds(schematic));
  const [ySliceMode, setYSliceMode] = useState<YSliceMode>('all');
  const [activeY, setActiveY] = useState<number>(() => Math.max(0, schematic.height - 1));
  const [hiddenBlockIds, setHiddenBlockIds] = useState<Set<string>>(() => new Set());
  const [xrayMode, setXrayMode] = useState(false);
  const [showDirectionArrows, setShowDirectionArrows] = useState(true);
  const [highlightedBlockId, setHighlightedBlockId] = useState<string | null>(null);

  // 3D Interaction & Pivot state
  const [toolMode, setToolMode] = useState<ViewportToolMode>('inspect');
  const [selectedPos, setSelectedPos] = useState<Vec3 | null>(null);
  const [pivotPos, setPivotPos] = useState<Vec3 | null>(() => ({
    x: Math.floor(schematic.width / 2),
    y: Math.floor(schematic.height / 2),
    z: Math.floor(schematic.length / 2),
  }));
  const [regionAnchor, setRegionAnchor] = useState<Vec3 | null>(null);
  const [region, setRegion] = useState<BoxRegion | null>(null);

  // Blueprint Build Guide state
  const [blueprintLayerY, setBlueprintLayerY] = useState(0);
  const [completedLayers, setCompletedLayers] = useState<Set<number>>(() => new Set());
  const [checkedMaterials, setCheckedMaterials] = useState<Set<string>>(() => new Set());

  // Quiet copy-context feedback
  const [copiedContext, setCopiedContext] = useState(false);

  // Resource Pack state
  const [resourcePackInfo, setResourcePackInfo] = useState<{
    name: string;
    matched: number;
    total: number;
  } | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const engineRef = useRef<VoxelViewportEngine | null>(null);
  const schemInputRef = useRef<HTMLInputElement | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((cur) => (cur && cur.id === id ? null : cur));
    }, 3200);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const activateNewSchematic = useCallback((next: SchematicData, sampleId: string | null) => {
    setSchematic(next);
    setActiveSampleId(sampleId);
    setBounds(fullSliceBounds(next));
    setYSliceMode('all');
    setActiveY(Math.max(0, next.height - 1));
    setHiddenBlockIds(new Set());
    setHighlightedBlockId(null);
    setSelectedPos(null);
    setPivotPos({
      x: Math.floor(next.width / 2),
      y: Math.floor(next.height / 2),
      z: Math.floor(next.length / 2),
    });
    setRegion(null);
    setRegionAnchor(null);
    setBlueprintLayerY(0);
    setCompletedLayers(new Set());
    setCheckedMaterials(new Set());
  }, []);

  // Global keyboard shortcuts (3D view)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (workspaceView !== '3d') return;

      if (e.key === 'f' || e.key === 'F') {
        if (selectedPos) engineRef.current?.focusOnVoxel(selectedPos);
      } else if (e.key === 'p' || e.key === 'P') {
        setToolMode((m) => (m === 'pivot' ? 'inspect' : 'pivot'));
      } else if (e.key === 'r' || e.key === 'R') {
        engineRef.current?.centerPivotOnBuild();
      } else if (e.key === 'x' || e.key === 'X') {
        setXrayMode((v) => !v);
      } else if (e.key === 'Escape') {
        setToolMode('inspect');
        setRegionAnchor(null);
        setHighlightedBlockId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPos, workspaceView]);

  const handleLoadSample = (sampleId: string) => {
    const found = SAMPLE_SCHEMATICS.find((s) => s.id === sampleId);
    if (!found) return;
    activateNewSchematic(found.create(), found.id);
    showToast(`Loaded sample: ${found.label}`, 'success');
  };

  const handleSchematicFile = async (file: File) => {
    try {
      const parsed = await loadSchematicFromFile(file);
      activateNewSchematic(parsed, null);
      showToast(
        `Loaded ${file.name} (${parsed.width}×${parsed.height}×${parsed.length}, ${parsed.format})`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse schematic file.';
      showToast(msg, 'error');
    }
  };

  const handleResourcePackFile = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const res = await atlas.loadResourcePackZip(bytes);
      setResourcePackInfo({
        name: file.name,
        matched: res.matchedActiveTiles,
        total: res.totalBlockTextures,
      });
      showToast(
        `Resource pack applied (${res.matchedActiveTiles} active block textures matched)`,
        'success'
      );
    } catch {
      showToast('Failed to read resource pack .zip archive.', 'error');
    }
  };

  const handleDropFiles = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.zip')) {
      await handleResourcePackFile(file);
    } else if (lower.endsWith('.schem') || lower.endsWith('.schematic')) {
      await handleSchematicFile(file);
    } else {
      showToast('Unsupported file type. Drop a .schem, .schematic, or resource pack .zip.', 'error');
    }
  };

  const handleChangeYSlice = (mode: YSliceMode, y: number) => {
    const maxY = Math.max(0, schematic.height - 1);
    const clampedY = Math.max(0, Math.min(maxY, y));
    setYSliceMode(mode);
    setActiveY(clampedY);
    setBounds((prev) => {
      if (mode === 'all') return { ...prev, minY: 0, maxY };
      if (mode === 'upto') return { ...prev, minY: 0, maxY: clampedY };
      return { ...prev, minY: clampedY, maxY: clampedY };
    });
  };

  const handleChangeFullBounds = (next: SliceBounds) => {
    setBounds(next);
    const maxY = Math.max(0, schematic.height - 1);
    if (next.minY === 0 && next.maxY === maxY) {
      setYSliceMode('all');
    } else if (next.minY === next.maxY) {
      setYSliceMode('single');
      setActiveY(next.maxY);
    } else {
      setYSliceMode('upto');
      setActiveY(next.maxY);
    }
  };

  const handleSelectVoxel = (pos: Vec3 | null) => {
    setSelectedPos(pos);
    if (pos) {
      setPanelCollapsed(false);
    }
  };

  const handleRegionPickPoint = (pos: Vec3) => {
    if (!regionAnchor) {
      setRegionAnchor(pos);
      setRegion({ min: pos, max: pos });
      showToast(`Corner 1 set at (${pos.x}, ${pos.y}, ${pos.z}). Click opposite corner.`, 'info');
    } else {
      const box = normalizeBox(regionAnchor, pos);
      setRegion(box);
      setRegionAnchor(null);
      setToolMode('inspect');
      showToast(
        `Region selected: (${box.min.x},${box.min.y},${box.min.z}) → (${box.max.x},${box.max.y},${box.max.z})`,
        'success'
      );
    }
  };

  const handleCopyQuickContext = async () => {
    const prompt = buildLlmPrompt({
      schematic,
      goal: '',
      region,
      sliceBounds: bounds,
      pins: [],
      detailLevel: 'compact',
      includePatchSchema: false,
    });
    try {
      await navigator.clipboard.writeText(prompt.markdown);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = prompt.markdown;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedContext(true);
    showToast(
      `Copied ${region ? 'selected region' : 'active view'} summary (~${prompt.approxTokens} tokens)`,
      'success'
    );
    setTimeout(() => setCopiedContext(false), 1800);
  };

  const handleExportSchem = () => {
    try {
      const bytes = exportSpongeV2(schematic);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${schematic.name}.schem`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${a.download} (Sponge v2 .schem)`, 'success');
    } catch {
      showToast('Failed to export schematic file.', 'error');
    }
  };

  const handleInspectFromBlueprint = (pos: Vec3) => {
    setSelectedPos(pos);
    setWorkspaceView('3d');
    setActiveTab('inspect');
    setPanelCollapsed(false);
    // Wait one frame for 3D viewport to mount/resume before smoothly focusing pivot
    requestAnimationFrame(() => {
      engineRef.current?.focusOnVoxel(pos);
    });
  };

  return (
    <div
      className="relative h-screen w-screen flex overflow-hidden"
      onDragEnter={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDraggingFile(true);
      }}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDraggingFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsDraggingFile(false);
        if (e.dataTransfer.files?.length) {
          void handleDropFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden native file inputs */}
      <input
        ref={schemInputRef}
        type="file"
        accept=".schem,.schematic"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleSchematicFile(file);
          e.target.value = '';
        }}
      />
      <input
        ref={packInputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleResourcePackFile(file);
          e.target.value = '';
        }}
      />

      {/* Left Haulix Navigation Rail */}
      <NavRail
        workspaceView={workspaceView}
        onSelectWorkspaceView={setWorkspaceView}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setWorkspaceView('3d');
          setActiveTab(tab);
          setPanelCollapsed(false);
        }}
        onTriggerUploadSchem={() => schemInputRef.current?.click()}
        onTriggerUploadPack={() => packInputRef.current?.click()}
        hasResourcePack={resourcePackInfo !== null}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        completedLayersCount={completedLayers.size}
        totalLayersCount={schematic.height}
      />

      {/* PRIMARY WORKSPACE: 3D Interactive Viewer OR Blueprint & Build Guide */}
      {workspaceView === '3d' ? (
        <>
          <ViewportStage
            schematic={schematic}
            atlas={atlas}
            activeSampleId={activeSampleId}
            onLoadSample={handleLoadSample}
            onExportSchem={handleExportSchem}
            onSwitchToBlueprint={() => setWorkspaceView('blueprint')}
            onCopyQuickContext={() => void handleCopyQuickContext()}
            copiedContext={copiedContext}
            theme={theme}
            bounds={bounds}
            ySliceMode={ySliceMode}
            activeY={activeY}
            onChangeYSlice={handleChangeYSlice}
            hiddenBlockIds={hiddenBlockIds}
            xrayMode={xrayMode}
            onToggleXray={() => setXrayMode((v) => !v)}
            showDirectionArrows={showDirectionArrows}
            onToggleArrows={() => setShowDirectionArrows((v) => !v)}
            highlightedBlockId={highlightedBlockId}
            toolMode={toolMode}
            onChangeToolMode={(mode) => {
              setToolMode(mode);
              if (mode !== 'region') setRegionAnchor(null);
            }}
            selectedPos={selectedPos}
            onSelectPos={handleSelectVoxel}
            pivotPos={pivotPos}
            onPivotChanged={(pos) => {
              setPivotPos(pos);
              if (toolMode === 'pivot') {
                setToolMode('inspect');
                showToast(`Orbit pivot set to (${pos.x}, ${pos.y}, ${pos.z})`, 'info');
              }
            }}
            region={region}
            regionAnchor={regionAnchor}
            onRegionPickPoint={handleRegionPickPoint}
            onClearRegion={() => {
              setRegion(null);
              setRegionAnchor(null);
            }}
            engineRef={engineRef}
          />

          <InspectorPanel
            activeTab={activeTab}
            collapsed={panelCollapsed}
            onToggleCollapsed={() => setPanelCollapsed((c) => !c)}
          >
            {activeTab === 'inspect' && (
              <BlockInspectorCard
                schematic={schematic}
                atlas={atlas}
                atlasVersion={atlasVersion}
                selectedPos={selectedPos}
                onSelectPos={setSelectedPos}
                onSetPivotPos={(pos) => {
                  engineRef.current?.setPivotToVoxel(pos, false);
                  showToast(`Orbit pivot set to (${pos.x}, ${pos.y}, ${pos.z})`, 'info');
                }}
                onOpenLayerInBlueprint={(y) => {
                  setBlueprintLayerY(y);
                  setWorkspaceView('blueprint');
                }}
              />
            )}

            {activeTab === 'slice' && (
              <SliceControlsCard
                schematic={schematic}
                bounds={bounds}
                onChangeBounds={handleChangeFullBounds}
                xrayMode={xrayMode}
                onToggleXray={() => setXrayMode((v) => !v)}
                showDirectionArrows={showDirectionArrows}
                onToggleArrows={() => setShowDirectionArrows((v) => !v)}
                resourcePackInfo={resourcePackInfo}
                onTriggerUploadPack={() => packInputRef.current?.click()}
                onClearResourcePack={() => {
                  atlas.clearResourcePack();
                  setResourcePackInfo(null);
                  showToast('Reverted to Vanilla 1.21 textures', 'info');
                }}
              />
            )}

            {activeTab === 'materials' && (
              <MaterialsCard
                schematic={schematic}
                atlas={atlas}
                atlasVersion={atlasVersion}
                hiddenBlockIds={hiddenBlockIds}
                onToggleHideBlock={(id) =>
                  setHiddenBlockIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  })
                }
                onShowAllBlocks={() => setHiddenBlockIds(new Set())}
                highlightedBlockId={highlightedBlockId}
                onSelectHighlight={setHighlightedBlockId}
              />
            )}
          </InspectorPanel>
        </>
      ) : (
        <BlueprintView
          schematic={schematic}
          atlas={atlas}
          atlasVersion={atlasVersion}
          theme={theme}
          activeLayerY={blueprintLayerY}
          onChangeLayerY={setBlueprintLayerY}
          completedLayers={completedLayers}
          onToggleLayerComplete={(y) =>
            setCompletedLayers((prev) => {
              const next = new Set(prev);
              if (next.has(y)) next.delete(y);
              else next.add(y);
              return next;
            })
          }
          checkedMaterials={checkedMaterials}
          onToggleMaterialChecked={(id) =>
            setCheckedMaterials((prev) => {
              const next = new Set(prev);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
          onInspectIn3D={handleInspectFromBlueprint}
        />
      )}

      {/* Global Drag & Drop Overlay (works in both 3D and Blueprint views) */}
      {isDraggingFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6 pointer-events-none"
          style={{
            background: 'rgba(12, 15, 20, 0.82)',
            backdropFilter: 'blur(6px)',
          }}
        >
          <div
            className="w-full h-full rounded-2xl flex items-center justify-center"
            style={{ border: '2px dashed var(--accent-primary)' }}
          >
            <div className="text-center flex flex-col items-center gap-2">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center"
                style={{ background: 'var(--accent-primary-soft)', color: 'var(--accent-primary)' }}
              >
                <Upload className="w-7 h-7" />
              </div>
              <p className="text-base font-semibold m-0">Drop Schematic or Resource Pack</p>
              <p className="text-xs m-0" style={{ color: 'var(--text-secondary)' }}>
                Supports Sponge `.schem` (v2/v3), legacy `.schematic`, or Minecraft texture `.zip`
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toast && (
        <div
          className="fixed bottom-5 left-20 z-50 px-3.5 py-2 rounded-xl text-xs font-medium shadow-lg transition-all"
          style={{
            background: 'var(--bg-glass-strong)',
            border:
              toast.tone === 'error'
                ? '1px solid var(--accent-rose)'
                : toast.tone === 'success'
                  ? '1px solid var(--accent-emerald)'
                  : '1px solid var(--border-strong)',
            color:
              toast.tone === 'error'
                ? 'var(--accent-rose)'
                : toast.tone === 'success'
                  ? 'var(--accent-emerald)'
                  : 'var(--text-primary)',
          }}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

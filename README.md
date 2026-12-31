# SchemGrid (`mc-build-viewer`)

A fast, 100% client-side **3D Minecraft Schematic Viewer & Layer-by-Layer Build Guide** that runs directly in your browser. Inspect Sponge `.schem` (v2/v3) and legacy MCEdit `.schematic` builds with zero uploads to any server.

**[Launch Live Demo →](https://alexmwinter.github.io/mc-build-viewer/)**

## Features

- **100% Client-Side Privacy** — All NBT parsing, 3D meshing, texture loading, and `.schem` export happen locally in your browser.
- **Broad Format Support** — Load Sponge `.schem` (v2 & v3) and legacy MCEdit `.schematic` files via drag-and-drop or the file picker, and export back to Sponge v2 `.schem`.
- **Interactive 3D Voxel Viewport** — Orbit, pan, zoom-to-cursor, WASD + Q/E camera glide, double/middle-click orbit pivot targeting, X/Y/Z volume cutaway slicers, and **Redstone & Storage X-Ray** mode.
- **Block & NBT Inspector** — Click any voxel to inspect local/offset coordinates, block state properties, 6-neighbor stepping, facing arrows, and BlockEntity NBT data (chest/hopper contents, etc.).
- **2D Blueprint & Build Guide** — Step layer-by-layer (`Y-1` / `Y+1` or arrow keys) with ghosted layer-below alignment, facing indicators, progress tracking, PNG layer export, and click-to-inspect in 3D.
- **Bill of Materials** — Full-build and per-layer block counts formatted into Minecraft stacks (`64`) and shulker boxes (`1,728`) with checklist tracking and block highlighting/filtering.
- **Vanilla 1.21 Textures + Custom Resource Packs** — Lazily hydrates authentic Vanilla 1.21 textures (with instant offline procedural fallback) and supports dropping any Minecraft resource pack `.zip` to override block textures locally.
- **Quick Context Copy** — Copy a compact Markdown + ASCII layer summary of the active slice or selected 3D region box to your clipboard.
- **Dark & Light Studio Themes** — Switch between dark and light workspaces at any time.

## Controls & Shortcuts

| Action | Control |
| --- | --- |
| Orbit | Left-drag |
| Pan | Right-drag or `Shift` + Left-drag |
| Zoom | Mouse wheel (zooms to cursor) |
| Set orbit pivot | Double-click or Middle-click any block (or press `P`) |
| Glide camera | `W` `A` `S` `D` + `Q` / `E` |
| Focus selected block | `F` |
| Center pivot on build | `R` |
| Toggle Redstone & Storage X-Ray | `X` |
| Clear tool / highlight | `Esc` |
| Step Blueprint layer | `↑` / `↓` or `PageUp` / `PageDown` |

## Built-in Samples

Try the viewer right away with two included technical builds:
- **Auto Sugarcane Farm** (`9×7×7`) — Observer-triggered piston farm with hopper collection and chest NBT.
- **3-Slice Item Sorter** (`7×6×8`) — Classic ImpulseSV overflow-protected redstone item sorter with filter hopper NBT.

## Local Development

Requires **Node.js 20+** (Node 22 recommended).

```bash
# Install dependencies
npm install

# Start dev server
npm run dev

# Run typecheck & unit tests
npm run typecheck
npm test

# Build for production (outputs to ./dist)
npm run build
npm run preview
```

## Tech Stack & Credits

- Built with [React 19](https://react.dev/), [Three.js](https://threejs.org/), [Tailwind CSS v4](https://tailwindcss.com/), [Vite](https://vite.dev/), [fflate](https://github.com/101arrowz/fflate), and [Lucide Icons](https://lucide.dev/).
- Vanilla 1.21 block textures are fetched client-side from [misode/mcmeta](https://github.com/misode/mcmeta) with procedural offline fallbacks.

## License

MIT — see [LICENSE](./LICENSE) for details.

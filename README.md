# Sparkly

LED controller for [Twinkly](https://www.twinkly.com/) smart LED devices. Control effects, brightness, and colors through a web interface served from a single executable.

## Download & Run

1. Download [sparkly-dev.zip](../../releases/download/dev-latest/sparkly-dev.zip) for Windows.
2. Extract the ZIP and open `sparkly.exe`.
3. Sparkly opens in your browser at <http://localhost:3001>. Go to **Devices** to add your lights.

The executable includes the web interface and everything needed to run it.

If an older installation reports it is already up to date after this release change, run `update.cmd -Force` once to install the new updater.

![Screenshot of sample UI.](docs/images/sample_ui.png)

## Table of Contents

- [Download & Run](#download--run)
- [Using Sparkly](#using-sparkly)
  - [Adding Devices](#adding-devices)
  - [Controlling Devices](#controlling-devices)
  - [LED Preview](#led-preview)
  - [Debug Page](#debug-page)
- [Troubleshooting](#troubleshooting)
- [Requirements](#requirements)
- [Current State](#current-state)
- [Background](#background)
- [Developer Guide](#developer-guide)
- [Acknowledgment](#acknowledgment)

## Background

This is a pet project I have created during free time to play with my LED lights at home.
From the original [Twinkly mobile app](https://apps.apple.com/us/app/twinkly/id1132187056), I was missing:

1. Selection of effects in general.
2. 1D effects for LED strips which work on the level of individual LEDs.
3. Long effects which might not fit on the device memory.
4. Freedom to choose colors randomly.
5. Ability to adjust for 100+100 strips so it looks natural (reverse one branch) without using 2D mapping.

Most [3rd party tools](https://xled-docs.readthedocs.io/en/latest/readme.html#client-implementations) seemed to be for switching the power, operating modes, brightness but not for rendering their own effects.

In 2020 I implemented an earlier proof-of-concept Twinkly LED controller in Java using Swing UI. However, its internal architecture was quite limited so I decided to restart the project from scratch.

## Current State

> **Beta** — Mostly stable but may have bugs. Future versions may break compatibility.

### Features

#### Standalone App

- **Web-based UI** — runs in background; access from the same device, another computer, or phone
- **Persistent settings** — saved to disk once per minute and on exit

#### Device Management

- **Auto-discovery** or manual add by IP address
- **Multiple devices** handled in parallel
- Should support all Twinkly devices (tested with 4 device types; RGB+W uses RGB only)

#### Effects

- **Real-time** (app must run) or **uploaded as a looping movie** to device hardware
- **Auto-rotate** effects with a custom interval (real-time mode only)
- **Rename, clone, reset, or delete** effects (built-in effects cannot be deleted)
- **Live LED preview** in the browser

#### Per-Device Settings

- Brightness, saturation, gamma correction, color temperature, RGB gain
- Mirror LEDs, adjust FPS

#### Per-Effect Settings

- **Speed** multiplier (separate from FPS)
- **Geometry** — mirror, 1D→2D mapping mode, 2D rotation, LEDs per pixel
- **Color correction** — gamma, invert
- **Movie config** — loop cycle count (some effects)

#### Palette & Color Options (many effects)

- **Color space** — Static (1 color), Multiple (n colors), Rainbow, Any
- **Order** — Round robin or random
- **Easing** — instant or smooth transitions between colors

## Using Sparkly

### Adding Devices

On the **Devices** page, select an LED count and choose **Create virtual device**. The default is 150 LEDs. You can explore 1D and 2D effects in the live browser preview without connecting any lights. Use **Layout** in the preview to change the aspect ratio, wiring path, rotation, and flip. To change the LED count, remove the virtual device and create it again.

You can add Twinkly devices in two ways:

- **Auto-discover** — Click the discover button to scan your network for Twinkly devices
- **Manual add** — Enter the device's IP address directly

Devices are remembered between sessions automatically.

### Controlling Devices

Each device card on the Devices page lets you:

- **Device mode** — Switch the physical lights between off, color, real-time, and other modes
- **Sparkly playback** — Pause this instance's live output to one device or resume the selected effect. The pause survives restarts and effect changes.
- **Adjust brightness** — Slide to set brightness (0–100%)
- **Choose an effect** — Pick from the built-in effect library
- **Tune parameters** — Customize effect colors, speed, and other settings
- **Send movie** — Render an effect and upload it directly to the device hardware
- **Saved effects** — List the effects stored on the device, play and delete them

### LED Preview

The web interface can mirror your device's LED state in real time. Two viewing modes are available:

- **Sequential** — LEDs shown in order, ideal for LED strips
- **2D mapped** — LEDs positioned using the device's 2D coordinate mapping

### Debug Page

The **Debug** page provides detailed device information and effect metadata — useful for troubleshooting connection issues.

## Troubleshooting

| Problem                                  | Solution                                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| **Windows SmartScreen warning**          | Click **More info**, then click **Run anyway**                                              |
| **"Unknown Publisher" security warning** | Click **Run** to proceed                                                                    |
| **Can't find devices**                   | Make sure Twinkly devices are powered on and connected to the same network as your computer |
| **Port 3001 in use**                     | Close any other application using port 3001, then restart Sparkly                           |
| **Frontend won't load**                  | Try re-downloading the latest release                                                       |

## Requirements

- Windows (the executable is self-contained, no runtime needed)

- Twinkly LED devices on the same local network for physical output

---

# Developer Guide

For contributors working on the Sparkly source code.

- [Development Mode](#development-mode)
- [Architecture](#architecture)
- [Scripts](#scripts)
- [Building the Executable](#building-the-executable)
- [API Reference](#api-reference)
- [Further Documentation](#further-documentation)

## Architecture

### Colors

Effects internally work with **floating-point RGB** (`RgbFloat` — channels 0.0–1.0) for better precision during color math, blending, and correction. The final conversion to 8-bit (`Rgb24` — 0–255) only happens at the output stage, after gamma, gain, and temperature corrections are applied.

In the **UI**, users choose colors in **HSL** (hue, saturation, lightness) or **RGB**, depending on the parameter type. A `ColorValue` discriminated union (`{ mode: HSL, hsl }` or `{ mode: RGB, rgb }`) preserves the user's chosen color model through serialization, while the backend wraps it in a polymorphic `Color` object that effects can call `.asRgb()` on regardless of the underlying mode.

| Type         | Location                                                    | Role                                                               |
| ------------ | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| `RgbFloat`   | [ColorFloat.ts](packages/backend/src/color/ColorFloat.ts)   | Internal working color space (0.0–1.0 floats)                      |
| `Rgb24`      | [Color8bit.ts](packages/backend/src/color/Color8bit.ts)     | Output format sent to LED hardware (0–255)                         |
| `Hsl`        | [ParameterTypes.ts](packages/backend/src/ParameterTypes.ts) | HSL representation (hue/saturation/lightness, all 0.0–1.0)         |
| `Color`      | [Color.ts](packages/backend/src/color/Color.ts)             | Polymorphic wrapper — `HslColor` or `RgbColor`, converts on demand |
| `ColorValue` | [ParameterTypes.ts](packages/backend/src/ParameterTypes.ts) | Serializable union for persistence and UI (HSL or RGB mode)        |

The output pipeline applies corrections per-pixel in order: invert → channel gain → gamma → color temperature → float-to-8-bit.

### Parameters (Backend-Driven UI)

Effect UIs are **entirely driven by the backend** through a parameter abstraction. Effects declare their parameters in code, and the frontend renders matching UI controls automatically — no frontend changes needed for new effects.

Each parameter has a **type** that maps to a UI control:

| Parameter Type | UI Control                               | Value                             |
| -------------- | ---------------------------------------- | --------------------------------- |
| `RANGE`        | Slider                                   | `number` (with min/max/step)      |
| `BOOLEAN`      | Toggle                                   | `boolean`                         |
| `OPTION`       | Tag list (single-select)                 | `string` (from a list of options) |
| `HSL`          | HSL color picker                         | `Hsl`                             |
| `RGB`          | RGB color picker                         | `RgbFloat`                        |
| `COLOR`        | Color picker with HSL/RGB mode switch    | `ColorValue`                      |
| `MULTI_HSL`    | Multiple HSL swatches                    | `Hsl[]`                           |
| `MULTI_COLOR`  | Multiple color swatches with mode switch | `ColorValue[]`                    |

Effects create an `EffectParameterStorage`, register parameters on it, and expose it as a `parameters` property. The frontend calls `GET /api/info` to discover all parameters and renders the appropriate controls. When a user changes a value, `POST /api/parameters` validates and updates it on the backend.

**Composable parameter groups** let effects reuse common UI sections:

- **PaletteParameters** — color space + order selection (adds a "Palette" section)

- **FullEasingParameters** — easing function + direction (adds an "Easing" section)

These are combined with the effect's own parameters via `MultiParameterStorageView`, which namespaces each group (e.g. `custom.`, `palette.`, `easing.`) into a single flat parameter list for the API.

### Effects Abstraction

Effects are the core creative unit — each one describes how LEDs should look at any given moment. The system separates **what** an effect looks like from **how** it's rendered and delivered to a device.

Effects render one color per virtual pixel. The render context exposes the virtual pixel count as `ctx.pixelCount`. With **LEDs per pixel**, consecutive physical LEDs share one virtual pixel, so the renderer sends the same color to every LED in that group.

#### Key Concepts

| Concept               | File(s)                                                                  | Role                                                                               |
| --------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| **Effect**            | [Effect.ts](packages/backend/src/effects/Effect.ts)                      | Interface defining an effect's metadata, parameters, and a `createLogic()` factory |
| **EffectLogic**       | [Effect.ts](packages/backend/src/effects/Effect.ts)                      | The rendering workhorse — implements `renderGlobal(ctx, points): RgbFloat[]`       |
| **EffectWrapper**     | [EffectWrapper.ts](packages/backend/src/EffectWrapper.ts)                | Wraps any effect with orthogonal settings (speed, gamma, mirror, mapping)          |
| **EffectLibrary**     | [EffectLibrary.ts](packages/backend/src/effects/EffectLibrary.ts)        | Registry — `register(EffectClass)` to add effects, manages clone/delete/reset      |
| **EffectParameters**  | [EffectParameters.ts](packages/backend/src/EffectParameters.ts)          | Storage + validation for runtime-adjustable parameters with change tracking        |
| **Renderer**          | [Renderer.ts](packages/backend/src/render/Renderer.ts)                   | Drives the render loop (live real-time or batch for movie upload)                  |
| **FrameOutputStream** | [FrameOutputStream.ts](packages/backend/src/render/FrameOutputStream.ts) | Composable output chain (send to device, buffer for UI preview, record movie)      |

#### Animation Modes

Every effect declares one of three animation modes which determines what context it receives:

- **Static** — no time input; re-renders each frame to pick up parameter changes

- **Loop** — receives `phase` (0.0–1.0); must define `getLoopDurationSeconds()`

- **Sequence** — receives `time_ms` and `delta_time_ms` for open-ended animations

#### Point Types

Effects are generic over spatial input:

- **1D** — each point has `index`, its slot in the returned frame, and `distance`, its normalized position from 0.0 to 1.0.

- **2D** — each point has `index` and normalized `x` and `y` coordinates from the device's 2D mapping. Create the mapping using the official Twinkly app. Sparkly reads the saved coordinates from the device. [Twinkly app](https://apps.apple.com/us/app/twinkly/id1132187056)

1D effects can run on 2D-mapped devices via the wrapper's mapping mode (sequence, horizontal, vertical).

**1D addressing styles:** A 1D effect can work in two ways depending on what spatial property it uses:

- **Discrete** — use `point.index` to address virtual pixels by integer index, for example in random dots or stars.

- **Continuous (normalized distance)** — use `point.distance` (0.0–1.0) to treat the strip as a smooth space. Better for gradients, waves, and sweeps where the result should scale naturally across any LED count.

#### Base Classes

Located in [BaseEffects.ts](packages/backend/src/effects/BaseEffects.ts) — reduce boilerplate for common patterns:

| Base Class            | Use When                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `PerPixelEffect`      | Each LED is rendered independently (stateless). Override `renderPixel(ctx, point): RgbFloat` |
| `BaseSameColorEffect` | All LEDs show the same color. Override `renderColor(ctx): RgbFloat`                          |
| `StatelessEffect`     | The effect IS its own logic (no separate state)                                              |

For **stateful** effects that need memory between frames (particle systems, etc.), implement `Effect` directly and return a separate `EffectLogic` class from `createLogic()`.

#### Composable Parameter Groups

Effects can compose reusable parameter groups into their parameter view:

- **PaletteParameters** ([Palette.ts](packages/backend/src/effects/util/Palette.ts)) — color space (static, multiple, rainbow, any) + order (round robin, random)

- **FullEasingParameters** ([EasingMode.ts](packages/backend/src/effects/util/EasingMode.ts)) — easing function + direction for smooth transitions

These are combined with the effect's own parameters via `MultiParameterStorageView`.

#### Utilities (`effects/util/`)

| Utility                                                                  | Purpose                                                 |
| ------------------------------------------------------------------------ | ------------------------------------------------------- |
| [Palette.ts](packages/backend/src/effects/util/Palette.ts)               | Color palette implementations and parameter group       |
| [Easing.ts](packages/backend/src/effects/util/Easing.ts)                 | Easing functions (linear, quadratic, cubic, sine, etc.) |
| [NoiseUtils.ts](packages/backend/src/effects/util/NoiseUtils.ts)         | Simplex noise wrapper with seamless loop support        |
| [PhaseUtils.ts](packages/backend/src/effects/util/PhaseUtis.ts)          | Phase transformations (reverse, back-and-forth)         |
| [FlashAnimation.ts](packages/backend/src/effects/util/FlashAnimation.ts) | Reusable on/off flash helper                            |
| [ArrayUtils.ts](packages/backend/src/effects/util/ArrayUtils.ts)         | Buffer creation, shuffling                              |

#### Creating a New Effect

1. Create a file in [effects/library/](packages/backend/src/effects/library/)

2. For a simple per-pixel effect, extend `PerPixelEffect`:

   ```typescript
   export class MyEffect extends PerPixelEffect<AnimationMode.Loop, PixelPoint1D> implements EffectLoop<PixelPoint1D> {
     animationMode = AnimationMode.Loop;
     effectClassId = 'my-effect';
     pointType = '1D' as const;
     isStateful = false;
     effectId = 'my-effect';
     effectName = 'My Effect';

     getLoopDurationSeconds = () => 2;

     renderPixel(ctx: EffectContextLoop, point: PixelPoint1D): RgbFloat {
       const brightness = (Math.sin(point.index * Math.PI + ctx.phase * Math.PI * 2) + 1) / 2;
       return { red: brightness, green: 0, blue: brightness };
     }
   }
   ```

3. Register in [EffectLibrary.ts](packages/backend/src/effects/EffectLibrary.ts):

   ```typescript
   register(MyEffect);
   ```

For effects with multiple presets, implement `getPresets()` instead of `effectId`/`effectName` — each preset becomes a separate entry in the library with its own default parameter values.

#### Rendering Pipeline

```
EffectLauncher
  ├── startEffect()        → live real-time rendering
  │     EffectRenderer.renderLive()
  │       └── loop: createLogic() → renderGlobal() → floatTo8bit → FrameOutputStream
  │             └── MultipleFrameOutputStream
  │                   ├── ApiClientFrameOutputStream  (sends to device via UDP)
  │                   └── BufferReplacingFrameOutputStream  (UI preview)
  │
  └── sendEffectAsMovie()  → batch render + upload
        EffectRenderer.renderAsap()
          └── all frames → MovieBufferOutputStream → postMovieFull()
```

#### Movie Rendering

When sending an effect as a movie to the device, the renderer needs to produce a finite loop. How this works depends on the animation mode:

- **Loop (phase-based)** — the effect defines a fixed loop duration. The renderer records one full cycle (phase 0.0→1.0). Increasing the **loop cycles** parameter renders multiple consecutive cycles into the movie, which gives palette-based effects more room to show additional colors since each cycle may pick different colors.

- **Sequence (self-terminating)** — the effect runs open-ended and signals when it has completed a natural cycle (via `cycleJustCompleted`). This gives better results for effects with randomness, since the effect itself decides when it has covered enough ground to close the loop.

The resulting movie seamlessness varies:

- Some effects loop **perfectly** (e.g. smooth gradients, waves)

- Some may have a **visible jump** at the loop point (e.g. effects with random state)

- For some it **depends on the palette** — a 2-color palette may loop cleanly while a 5-color one may need more cycles to look seamless. Random palettes (Rainbow, Any color) are especially likely to produce a visible jump since the start and end colors won't match

### Modules

Sparkly is a TypeScript monorepo (npm workspaces) with three packages:

| Package             | Description                                               |
| ------------------- | --------------------------------------------------------- |
| `@sparkly/common`   | Shared API contract and types (Zod + ts-rest)             |
| `@sparkly/backend`  | Express backend — device communication, effects, REST API |
| `@sparkly/frontend` | SvelteKit frontend — web UI                               |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module boundaries and design decisions.

```
packages/
├── common/          # Shared API contract and types
├── backend/         # Express backend server
│   └── src/
│       ├── server.ts          # Development server
│       ├── server-node.ts     # Production server (Node.js)
│       ├── server-bun.ts      # Production server (Bun executable)
│       ├── ApiController.ts   # Route handlers
│       ├── deviceClient/      # Twinkly device protocol
│       ├── effects/           # LED effect library
│       └── render/            # Frame rendering
└── frontend/        # SvelteKit web interface
    └── src/
        ├── routes/            # Pages (devices, debug)
        ├── components/        # Svelte components
        └── FrontendApiClient.ts
scripts/             # Build & distribution scripts
docs/                # Developer documentation
```

## Development Mode

Install Node.js 24 LTS with npm. Node.js 22.12 or later in the 22.x series also works.

On Windows, run `startDev.cmd` from the checkout. It stops previous dev servers from that checkout, installs dependencies, builds the shared types, and opens separate consoles for both servers. The frontend at <http://localhost:5173> waits for the dev backend on port 3002 before opening. The packaged app can run alongside it on port 3001.

To continue on a phone on the same network, run `startDevLan.cmd` and open **Continue on your phone** in the Sparkly toolbar. The script starts both dev servers and binds the frontend to `0.0.0.0`.

Both dev servers watch shared API source changes. The backend restarts, and the frontend retries reads briefly if they arrive during the restart.

To run the same steps manually:

```bash
# Install dependencies and build the shared package
npm install --include=dev --engine-strict
npm run build:common

# Start backend (http://localhost:3002)
npm run dev:backend

# In another terminal — start frontend (http://localhost:5173)
npm run dev:frontend
```

## Scripts

| Script                         | Description                                            |
| ------------------------------ | ------------------------------------------------------ |
| `npm run dev:backend`          | Backend with hot reload (port 3002)                    |
| `npm run dev:frontend`         | Frontend with hot reload (port 5173)                   |
| `npm run build`                | Build all packages                                     |
| `npm run build:common`         | Build shared types                                     |
| `npm run build:backend`        | Build backend                                          |
| `npm run build:frontend`       | Build frontend                                         |
| `npm run build:executable`     | Build self-contained Windows executable (requires Bun) |
| `npm run package:distribution` | Build + create distribution zip                        |
| `npm run start:backend`        | Run backend from source without hot reload             |
| `npm run start:frontend`       | Preview built frontend                                 |

## Building the Executable

```bash
npm run package:distribution
```

Creates a ready-to-distribute package at `dist/sparkly-package/` containing the executable, frontend assets, and documentation. See [docs/BUILD_EXECUTABLE.md](docs/BUILD_EXECUTABLE.md) for details.

## API Reference

The backend REST API runs on port 3001.

**Device Management:**

- `GET /api/info` — Devices and effects list
- `POST /api/playback` — Enable or pause Sparkly output for a device
- `GET /api/system-info` — Build date, version, device modes
- `GET /api/device/discover` — Discover Twinkly devices on the network
- `POST /api/device/add` — Add a device by IP
- `POST /api/device/remove` — Remove a device
- `POST /api/device/reconnect` — Reconnect a device

**Device Control:**

- `POST /api/mode` — Set device mode
- `POST /api/brightness` — Set brightness (0–100)
- `POST /api/effect` — Choose effect
- `POST /api/parameters` — Set effect parameters
- `POST /api/sendMovie` — Render and upload movie to device
- `GET /api/sendMovie/status` — Movie upload progress
- `GET /api/buffer` — Current LED buffer (browser LED mirroring)
- `GET /api/ledMapping` — LED 2D coordinates (browser LED mirroring)

**Effect Management:**

- `POST /api/effect/clone` — Clone an effect
- `POST /api/effect/delete` — Delete an effect
- `POST /api/effect/rename` — Rename an effect
- `POST /api/effect/reset` — Reset effect state

**Debug:**

- `GET /api/hello` — Health check
- `GET /api/debug/device` — Device details
- `GET /api/debug/effects` — All effects with metadata

## Further Documentation

- [Architecture](docs/ARCHITECTURE.md) — Module structure and boundaries
- [Build Executable](docs/BUILD_EXECUTABLE.md) — Building the self-contained executable
- [Logging](docs/LOGGING.md) — Logger configuration and usage
- [Twinkly movie firmware](docs/TWINKLY_MOVIE_FIRMWARE.md) — Firmware milestones, controller behavior, and open questions

## Acknowledgment

- I would like to remember my late father, who didn't live to see this completed, but who inspired me with his own work of building a physical programmable lighting system and also a "color organ" decades ago.
- Thanks to Ledworks S.R.L. for developing the [Twinkly devices](https://twinkly.com/).
- Thanks to Pavol Babinčák for [reverse engineering the Twinkly protocol](https://xled-docs.readthedocs.io/en/latest/).
- Thanks to Google Gemini AI for initial ideas for designing the system.
- Thanks to Anthropic Claude Opus AI for helping me with the design and implementation.
- Thanks to my family for the support.

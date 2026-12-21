# Upstream Diff Ledger (`UPSTREAM_DIFF.md`)

> Upstream repository: `https://github.com/deepseek-ai/deepseek-harness`  
> Base tag: `dsh-v0.3.0-rc.4` (`22a53e17f6b4c38096bfa655da76c46f2f9887b3`)  
> Policy: Minimal Core Diff — keep business logic and UX under `packages/picoco/*` and record every change to upstream files below.

## Modified Upstream Files

### Workspace & Build Integration
- `package.json` — Added `build:picoco-clients` script and chained it into `build:lib:client` so `@picoco/dsh-account` and `@picoco/dsh-studio` browser bundles stay up to date.
- `pnpm-lock.yaml` — Linked the 5 `packages/picoco/*` workspace packages and their dependencies (`jpeg-js`, `pngjs`, `@types/pngjs`, `esbuild`).
- `tsconfig.host.json` — Added project references for `./packages/picoco/{account,llm,web-tools,studio,profile}`.
- `scripts/release/families.ts` — Excluded `packages/picoco/` inside `ReleaseFamily.members()` so upstream `@deepseek-ai/*` prefix and `0.3.0-rc.4` lockstep validation stays untouched.
- `packages/computer-use/app-cast/native/build.mjs` — Added `/D_SILENCE_EXPERIMENTAL_COROUTINE_DEPRECATION_WARNINGS` so the Windows helper compiles on Visual Studio 2026 (MSVC 14.51).

### Slim Runtime Support (`PICOCO_RUNTIME_VARIANT=slim`)
- `scripts/primary-runtime/prepare.ts` — Added `slim` option to `PreparePrimaryRuntimeOptions` (skips Python and Office Python wheels while keeping Node + pnpm; updates `primaryRuntimePayloadDigest` and `smokePrimaryRuntime` to handle slim payloads).
- `apps/desktop/scripts/prepare-primary-runtime.ts` — Defaults `PICOCO_RUNTIME_VARIANT` to `slim` and allows empty `pythonPackages` in `smokePrimaryRuntime` when `dependencies/python` is absent.
- `apps/desktop-host/src/index.ts` — Sets `DSH_PRIMARY_RUNTIME` to `''` when bundled `dependencies/python` is absent so `workspace-dependencies` stays disabled while bundled Node + pnpm remain active.
- `apps/desktop/scripts/smoke-runtime.ts` — Runs Office Python conversion checks only when bundled Python exists, and verifies `/picoco/api/account/state` and `/piccc/api/state` return HTTP 200 JSON.

### Desktop Package Closure & Unsigned Windows Local Packaging
- `apps/desktop-host/package.json` — Added `"@picoco/dsh-profile": "workspace:*"` to `dependencies` so `prepare-package-set.ts` pulls the full `@picoco/*` closure into the offline desktop runtime.
- `apps/desktop/src/project-manager.ts` — Added `@picoco/dsh-profile` to `DESKTOP_BUNDLES` and ensured `createPluginProfile()` retains/appends it in existing profiles.
- `apps/desktop/scripts/pack-local-packages.ts` — Packs all 5 `packages/picoco/*` packages into `packedDsh` alongside the `dsh` family tarballs.
- `apps/desktop/scripts/desktop-package-environment.mjs` — Defaulted `DSH_DESKTOP_APP_ID` to `cn.picccai.picoco-harness` in `localUnsignedPackageEnvironment()`, forwarded `PICOCO_RUNTIME_VARIANT`, `PICOCO_PRODUCT_VERSION`, and `DSH_DESKTOP_NPM_REGISTRY`, and skipped mandatory update policy validation for unsigned builds on all platforms.
- `apps/desktop/scripts/package-target.ts` — Uses `localUnsignedPackageEnvironment()` whenever `--unsigned` is passed on Windows as well as macOS/Linux.
- `apps/desktop/scripts/electron-builder-config.mjs` — Skips mandatory update policy when `unsigned` is true; sets `productName: 'Picoco Harness'`, `protocols: ['picoco', 'dsh']`, `picocoVersion` extra metadata (`0.1.0` dual-track alongside internal DSH `0.3.0-rc.4`), and `artifactName: PicocoHarness-Setup-${picocoVersion}-${os}-${arch}${output.suffix}.${ext}`. Kept `nsis.allowToChangeInstallationDirectory: false` because `installer.nsh` provides the custom welcome directory selector.
- `apps/desktop/scripts/desktop-build-paths.mjs` — Updated `unpackedDesktopPaths()` executable/app names to `Picoco Harness.exe`, `Picoco Harness.app`, and `picoco-harness`.

### Desktop Shell Isolation, Deep Link, Welcome Bypass & Branding
- `apps/desktop/src/single-instance.ts` — Forwarded `argv` from Electron's `second-instance` event to `focusOwner(argv)` for Windows/Linux `picoco://` deep links.
- `apps/desktop/src/main.ts` — Isolates `PICOCO_HOME`/`DSH_HOME` to `~/.picoco-harness` before `app.getPath('userData')`, enables `PICOCO_DEEP_LINK_ENABLED=1`, sets `app.setName('Picoco Harness')` and Windows AppUserModelID `cn.picccai.picoco-harness`, registers and forwards `picoco://auth/callback` (cold start, `second-instance`, `open-url`) to `POST /picoco/auth/deep-link`, bypasses DeepSeek's welcome login popup and sign-out hijack, and displays dual-track version + attribution in About panel.
- `apps/desktop/src/locale.ts` — Updated `en` and `zh` product branding strings to `Picoco Harness` and dual-track `aboutVersion` with attribution (`Built on DeepSeek Harness, compatible with DSH plugins.` / `基于 DeepSeek Harness 构建，兼容 DSH 插件。`).
- `apps/desktop/installer/locales/{de_DE,en_US,es_ES,fr_FR,ja_JP,pt_BR,ru_RU,zh_CN}.json` — Replaced `DeepSeek Harness` with `Picoco Harness` (verified with `node apps/desktop/scripts/installer-locales.mjs`).
- `apps/desktop/resources/{icon-windows,icon-macos,icon}.{png,svg}` and `tray-windows.ico` — Replaced official DeepSeek whale artwork with Piccc/Picoco brand assets.
- `apps/desktop/installer/assets/{brand,brand-2x,brand-dark,brand-dark-2x,uninstaller-sidebar}.png` — Rendered Picoco Harness NSIS wizard artwork.

## Picoco Owned Directories

- `docs/PICOCO_ARCHITECTURE.md` — Architecture & Phase 1-3 blueprint
- `docs/UPSTREAM_DIFF.md` — This ledger
- `packages/picoco/account` — `@picoco/dsh-account` (PKCE deep-link + loopback + Device Auth fallback, `dsh-credentials` integration, CN/Global site switch, MCP auto-registration, Picoco sidebar brand & account UI)
- `packages/picoco/llm` — `@picoco/dsh-llm` (`picoco-deepseek` `/anthropic/v1/messages` 8折 route + `piAiProviders` OpenAI/Responses/Anthropic dynamic routing)
- `packages/picoco/web-tools` — `@picoco/dsh-web-tools` (`picoco-search`, `picoco-fetch`, `picoco_ocr`, `picoco_asr`, `picoco_tts`)
- `packages/picoco/studio` — `@picoco/dsh-studio` (migrated from `PicccAI-CC/apps/dsh-piccc`, wired to `picocoAccount` & `PICOCO_HOME`, 9 `piccc_*` tools + `piccc-product-image` skill)
- `packages/picoco/profile` — `@picoco/dsh-profile` (top-level composition patch mounting `@picoco/*`, defaulting to `picoco-deepseek / deepseek-v4.1-flash` and `picoco-search / picoco-fetch`, disabling all 4 upstream telemetry/remote-config rows and official DeepSeek login/brand UI)

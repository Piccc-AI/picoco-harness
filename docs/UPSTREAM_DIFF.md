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
- `apps/desktop-host/src/cli.ts` — Maps `PICOCO_HOME` to `DSH_HOME` when invoked via the standalone `picoco` CLI launcher.
- `apps/desktop/src/project-manager.ts` — Added `@picoco/dsh-profile` to `DESKTOP_BUNDLES` and ensured `createPluginProfile()` retains/appends it in existing profiles.
- `apps/desktop/scripts/pack-local-packages.ts` — Packs all 5 `packages/picoco/*` packages into `packedDsh` alongside the `dsh` family tarballs.
- `apps/desktop/scripts/desktop-package-environment.mjs` — Defaulted `DSH_DESKTOP_APP_ID` to `cn.picccai.picoco-harness` in `localUnsignedPackageEnvironment()`, forwarded `PICOCO_RUNTIME_VARIANT`, `PICOCO_PRODUCT_VERSION`, and `DSH_DESKTOP_NPM_REGISTRY`, and skipped mandatory update policy validation for unsigned builds on all platforms.
- `apps/desktop/scripts/package-target.ts`, `package-macos.ts`, `desktop-upload-plan.ts`, `desktop-build-version-discovery.ts`, `retain-desktop-ci.ts`, `verify-retained-desktop.ts` — Uses `localUnsignedPackageEnvironment()` whenever `--unsigned` is passed on Windows as well as macOS/Linux; renamed packaged app/artifact helpers from `DeepSeek Harness.app` / `deepseek-harness-*` to `Picoco Harness.app` / `picoco-harness-*`.
- `apps/desktop/scripts/electron-builder-config.mjs` & `apps/desktop/electron-builder.config.d.mts` — Skips mandatory update policy when `unsigned` is true; sets `productName: 'Picoco Harness'`, `extraMetadata.name: 'picoco-harness'` (isolates `updaterCacheDirName` to `picoco-harness-updater`), `protocols: [{ name: 'Picoco Harness', schemes: ['picoco'] }]` (removed `dsh` scheme), `mac.extendInfo.NSMicrophoneUsageDescription`, `linux.executableName: 'picoco-harness'`, `picocoVersion` extra metadata (`0.1.0` dual-track alongside internal DSH `0.3.0-rc.4`), and `artifactName: PicocoHarness-Setup-${picocoVersion}-${os}-${arch}${output.suffix}.${ext}`. Kept `nsis.allowToChangeInstallationDirectory: false` because `installer.nsh` provides the custom welcome directory selector.
- `apps/desktop/scripts/desktop-build-paths.mjs` — Updated `unpackedDesktopPaths()` executable/app names to `Picoco Harness.exe`, `Picoco Harness.app`, and `picoco-harness`.

### Side-by-Side Coexistence Isolation (Filesystem, OS, CLI, Installer & Uninstaller)
- `packages/api/workspace-controller/src/{default-directory.ts,default-workspace.ts}` & `tests/default-directory.host.spec.ts` — Changed default workspace directory from `<Documents>/deepseek-harness/default-workspace` to `<Documents>/picoco-harness/default-workspace`.
- `packages/util/home-paths/src/index.ts` & `tests/home-paths.spec.ts` — Changed `DSH_HOME_DIR_NAME` to `.picoco-harness`, exported `PICOCO_HOME_ENV`, and resolved `PICOCO_HOME` before `DSH_HOME`.
- `apps/desktop/src/single-instance.ts` — Forwarded `argv` from Electron's `second-instance` event to `focusOwner(argv)` for Windows/Linux `picoco://` deep links.
- `apps/desktop/src/main.ts` — Strictly ignores ambient `DSH_HOME` and isolates `PICOCO_HOME` to `~/.picoco-harness`, explicitly sets Electron `userData` to `<appData>/Picoco Harness` before locale cache/logs/single-instance lock, enables `PICOCO_DEEP_LINK_ENABLED=1`, sets `app.setName('Picoco Harness')` and Windows AppUserModelID `cn.picccai.picoco-harness`, registers and handles ONLY `picoco://` (removed `dsh://`), removes the legacy `deepseek-account` watch loop and unused `WELCOME_IPC`/`openedAttempt`/`returnedAttempt`, bypasses DeepSeek's welcome login popup, and updates the About panel to clean Picoco Harness branding.
- `apps/desktop/src/welcome-backend.ts` — Tolerates disabled `deepseek-account` in `read()` so locale/theme preferences still load cleanly.
- `apps/desktop/installer/uninstall.nsh` — Uses `$TEMP\Picoco-Harness-uninstall-$0.txt`, reads `PICOCO_HOME`, deletes the `!ifdef APP_PACKAGE_NAME` block so `%APPDATA%\@deepseek-ai\dsh-desktop` can never be touched, and switches registry keys to `Software\PicocoHarness\Command` and `Software\Classes\picoco`.
- `apps/desktop/installer/uninstall-data.h` — Defaults protected home to `~/.picoco-harness` and unconditionally protects `~/.dsh` from removal.
- `apps/desktop/installer/{extract-report.h,restart-banner.h,restart-status.h,uninstall-report.h}` — Replaced `DeepSeek Harness` / `DSH_HOME` strings with `Picoco Harness` / `PICOCO_HOME`.
- `apps/desktop/cli/{picoco,picoco.cmd}` (new), `apps/desktop/scripts/{prepare-cli.ts,command-path.ps1,uninstall-registration.ps1}`, `apps/desktop/src/{command-manager-entry.ts,command-installation.ts,command-management.ts}` — Isolated Desktop CLI command management to `picoco`/`picoco.cmd`, `.picoco-desktop-command.json`, `.picoco-command-backup-*`, `Software\PicocoHarness\Command`, `Global\PicocoHarness.Command.<sid>`, and `Picoco Harness.exe`.
- `apps/desktop/scripts/{development-app.ts,development-state.ts}` — Isolated dev bundle id/name/URL scheme to `cn.picccai.picoco-harness.dev.*` / `Picoco Harness Dev` / `picoco://` and preferred `PICOCO_HOME`.

### Complete Product Rebranding (Desktop, Web, Client UI, CLI & HTTP Headers)
- `scripts/client-build-environment.ts` — Set official `DSH_CLIENT_TITLE` to `'Picoco Harness'`.
- `apps/web/{index.html,vite.config.ts,public/manifest.webmanifest}` — Rebranded page title, Apple web app title, and PWA manifest to `Picoco Harness`.
- `apps/web/public/{favicon.svg,favicon-dark.svg,apple-touch-icon.png,icon-192.png,icon-512.png,icon-maskable-512.png}` — Replaced DeepSeek whale icons with Picoco branding assets.
- `apps/desktop/src/locale.ts` — Rebranded all 8 locales (`en`, `zh`, `ja`, `es`, `fr`, `de`, `ru`, `pt`) to `Picoco Harness`, `picoco` CLI command, and clean `v{picocoVersion}` About text.
- `packages/client/locale/src/locales/{en,zh,ja,es,fr,de,ru,pt}.ts` — Set `brand.localBuild` to `'Picoco Harness'`.
- `packages/client/{remote-connection,ui-action-cards,ui-agent-preset,ui-conversation,ui-creation-recommendations,ui-entry-customization,ui-model-selection,ui-plugin-manager,ui-plugin-market,ui-plugin-recommendations,ui-settings-models,ui-settings-web-search,ui-sidebar-browser,ui-sidebar-documentpreview}/src/client/**/locales.ts` — Replaced user-visible `DeepSeek Harness` / `DSH` / `dsh web` strings and DeepSeek guide URLs with `Picoco Harness` / `picoco web` / `https://picccai.cn` across all 8 locales.
- `apps/cli/src/{args.ts,plugin.ts}` — Rebranded CLI description and error copy to `Picoco Harness` / `picoco`.
- `packages/web/web-fetch-http/src/index.ts` & `packages/llm/llm/src/attribution.ts` (+ `tests/attribution.spec.ts`) — Changed default HTTP User-Agent and attribution identity to `picoco-harness` / `https://picccai.cn`.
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

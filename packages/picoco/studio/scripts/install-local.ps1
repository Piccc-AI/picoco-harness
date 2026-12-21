param(
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$')]
    [string]$Profile = 'piccc-test',
    [string]$Package,
    [string]$DesktopExe
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$inspector = Join-Path $PSScriptRoot 'inspect-local-runtime.cjs'

function Format-ProcessArguments([string[]]$Arguments) {
    $quoted = foreach ($arg in $Arguments) {
        if ($arg -eq '') { '""' }
        elseif ($arg -notmatch '[\s"]') { $arg }
        else { '"' + ($arg -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"' }
    }
    return ($quoted -join ' ')
}

function Invoke-DshProcess([string]$Executable, [string[]]$Arguments) {
    $psi = [Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = $Executable
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
    $psi.Arguments = Format-ProcessArguments $Arguments
    $p = [Diagnostics.Process]::new()
    $p.StartInfo = $psi
    try {
        if (-not $p.Start()) { throw 'Failed to start DSH process.' }
        $outTask = $p.StandardOutput.ReadToEndAsync()
        $errTask = $p.StandardError.ReadToEndAsync()
        $p.WaitForExit()
        $outText = $outTask.GetAwaiter().GetResult()
        $errText = $errTask.GetAwaiter().GetResult()
        if ($outText) { Write-Host $outText.TrimEnd() }
        if ($errText) { Write-Host $errText.TrimEnd() }
        return $p.ExitCode
    } finally {
        $p.Dispose()
    }
}

$runtime = (& node $inspector) | ConvertFrom-Json
if (-not $Package) {
    $latest = Get-ChildItem -LiteralPath $projectRoot -File -Filter '*.tgz' | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
    if (-not $latest) { throw 'No .tgz package found. Run npm pack first.' }
    $Package = $latest.FullName
}
$packagePath = (Resolve-Path -LiteralPath $Package).Path
$harnessRoot = [IO.Path]::GetFullPath([string]$runtime.harnessHome)
$profilePath = Join-Path (Join-Path $harnessRoot 'profiles') $Profile

$env:ELECTRON_RUN_AS_NODE = '1'
$env:DSH_HOME = $harnessRoot
$env:DSH_TELEMETRY_DISABLED = '1'

if ($Profile -notin @('desktop', 'web') -and -not (Test-Path -LiteralPath (Join-Path $profilePath 'package.json'))) {
    $env:PICCC_DSH_BOOT_PATH = Join-Path ([string]$runtime.moduleRoot) 'dsh-app-boot\lib\index.js'
    $env:PICCC_DSH_BUNDLES_PATH = Join-Path ([string]$runtime.moduleRoot) 'dsh-official-bundles\lib\index.js'
    $env:PICCC_DSH_PROFILE_PATH = $profilePath
    $initCode = 'const { pathToFileURL } = require("node:url"); Promise.all([import(pathToFileURL(process.env.PICCC_DSH_BOOT_PATH).href), import(pathToFileURL(process.env.PICCC_DSH_BUNDLES_PATH).href).catch(()=>({}))]).then(([boot, ob])=>{ const bundles = ob?.PROFILE_TEMPLATES?.web?.bundles ?? ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"]; return boot.initProfile(process.env.PICCC_DSH_PROFILE_PATH, bundles); }).catch(e=>{console.error(e);process.exitCode=1})'
    $ec = Invoke-DshProcess ([string]$runtime.executable) @('-e', $initCode)
    if ($ec -ne 0) { throw "initProfile failed ($ec)" }
}

$cliArgs = @([string]$runtime.cliPath, 'plugin', '--profile', $Profile, 'add', $packagePath)
$desktopResources = Join-Path (Split-Path -Parent ([string]$runtime.executable)) 'resources'
$bundledPnpm = Join-Path $desktopResources 'runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs'
if ($Profile -eq 'desktop' -or (-not (Get-Command pnpm -ErrorAction SilentlyContinue) -and (Test-Path -LiteralPath $bundledPnpm))) {
    $env:PICCC_DSH_CLI_PATH = [string]$runtime.cliPath
    $env:PICCC_DSH_PNPM_ENTRY = $bundledPnpm
    $env:PICCC_DSH_RUNTIME_BIN = Join-Path $desktopResources 'runtime\bin'
    $env:PICCC_DSH_PROFILE = $Profile
    $env:PICCC_DSH_PKG = $packagePath
    $manageFlag = if ($Profile -eq 'desktop') { 'true' } else { 'false' }
    $entry = "process.argv.splice(1,0,process.env.PICCC_DSH_CLI_PATH); import(require('node:url').pathToFileURL(process.env.PICCC_DSH_CLI_PATH).href).then(m=>m.runCli({manageDesktopProfile:$manageFlag,packageManager:{command:process.execPath,args:['--expose-internals',process.env.PICCC_DSH_PNPM_ENTRY],env:{ELECTRON_RUN_AS_NODE:'1',DSH_DESKTOP_NODE_EXECUTABLE:process.execPath,PATH:process.env.PICCC_DSH_RUNTIME_BIN+require('node:path').delimiter+process.env.PATH}}})).catch(e=>{console.error(e);process.exitCode=1})"
    $cliArgs = @('-e', $entry, '--', 'plugin', '--profile', $Profile, 'add', $packagePath)
}
$installExit = Invoke-DshProcess ([string]$runtime.executable) $cliArgs
if ($installExit -ne 0) { throw "dsh plugin add failed ($installExit)" }
Write-Host "Installed dsh-piccc into profile '$Profile' from $packagePath"

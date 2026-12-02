param(
    [string]$Chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    [string]$Node,
    [switch]$NoChromeSandbox,
    [switch]$I18nOnly,
    [switch]$AudioOnly,
    [ValidateSet('office', 'server')][string]$Map,
    [ValidateSet('classic', 'energy')][string]$Mode,
    [ValidateSet('desktop', 'portrait', 'landscape')][string]$View
)

$ErrorActionPreference = 'Stop'
if (-not $Node) {
    $command = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($command) { $Node = $command.Source }
    else {
        $Node = Get-Process node -ErrorAction SilentlyContinue |
            Where-Object Path | Select-Object -First 1 -ExpandProperty Path
    }
}
if (-not $Node) { throw 'Provide an existing Node executable with -Node.' }
if (-not (Test-Path -LiteralPath $Chrome -PathType Leaf)) { throw 'Chrome executable not found.' }

$testTempPath = Join-Path (Split-Path $PSScriptRoot -Parent) '_codex\tmp'
New-Item -Path $testTempPath -ItemType Directory -Force | Out-Null
$env:TEMP = $testTempPath
$env:TMP = $testTempPath
$browserArgs = @(
    if ($NoChromeSandbox) { '--no-sandbox' }
    if ($I18nOnly) { '--i18n-only' }
    if ($AudioOnly) { '--audio-only' }
    if ($Map) { "--map=$Map" }
    if ($Mode) { "--mode=$Mode" }
    if ($View) { "--view=$View" }
)
& $Node (Join-Path $PSScriptRoot 'headless-check.cjs') $Chrome @browserArgs
exit $LASTEXITCODE

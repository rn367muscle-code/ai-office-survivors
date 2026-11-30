param(
    [string]$Chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    [string]$Node,
    [switch]$NoChromeSandbox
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

$browserArgs = @(if ($NoChromeSandbox) { '--no-sandbox' })
& $Node (Join-Path $PSScriptRoot 'headless-check.cjs') $Chrome @browserArgs
exit $LASTEXITCODE

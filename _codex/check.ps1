param([string]$Tag="check")
$P="D:\GAME\survivors-web"; Set-Location $P
$n="C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe"
$env:TEMP="$P\_codex\tmp"; $env:TMP=$env:TEMP
& powershell -NoProfile -ExecutionPolicy Bypass -File tools\headless-check.ps1 -Node $n -NoChromeSandbox *> "$P\_codex\$Tag.log"
"EXIT=$LASTEXITCODE" | Out-File "$P\_codex\$Tag.log" -Append -Encoding utf8
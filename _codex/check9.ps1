Set-Location 'D:\GAME\survivors-web-run9'
$n='C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe'
$env:TEMP='D:\GAME\survivors-web-run9\_codex\tmp'; $env:TMP=$env:TEMP
$bad=0; foreach($f in (Get-ChildItem js\*.js)+(Get-ChildItem tools\*.cjs)){ & $n --check $f.FullName 2>&1 | Out-Null; if($LASTEXITCODE){$bad++} }
"syntax_bad=$bad" | Out-File 'D:\GAME\survivors-web-run9\_codex\check9.log' -Encoding ascii
& powershell -NoProfile -ExecutionPolicy Bypass -File tools\headless-check.ps1 -Node $n -NoChromeSandbox 2>&1 | Out-File 'D:\GAME\survivors-web-run9\_codex\check9.log' -Append -Encoding utf8
"EXIT=$LASTEXITCODE" | Out-File 'D:\GAME\survivors-web-run9\_codex\check9.log' -Append -Encoding ascii
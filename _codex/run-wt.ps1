param([string]$Run="run2",[string]$Prompt="brief.md")
$P="D:\GAME\survivors-web-work"
$cx="C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\resources\codex.exe"
$env:TEMP="$P\_codex\tmp"; $env:TMP=$env:TEMP
$env:PATH="C:\Users\User\Documents\音樂\tools\node;"+$env:PATH
$t0=Get-Date; "$Run START $($t0.ToString('s'))" | Out-File "$P\_codex\time.txt" -Append -Encoding utf8
$OutputEncoding=[Text.UTF8Encoding]::new($false); [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
"Read the file _codex/$Prompt in the current directory (UTF-8, contains Traditional Chinese) and carry out the task it describes completely." | & $cx exec -C $P -s workspace-write --skip-git-repo-check -m gpt-6.2-sol -c model_reasoning_effort="xhigh" --enable multi_agent_v2 -o "$P\_codex\$Run.out" - *> "$P\_codex\$Run.log"
$t1=Get-Date; "$Run END $($t1.ToString('s')) exit=$LASTEXITCODE minutes=$([math]::Round(($t1-$t0).TotalMinutes,1))" | Out-File "$P\_codex\time.txt" -Append -Encoding utf8
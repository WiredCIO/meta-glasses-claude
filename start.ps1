<#
  Start RayBan Claude: Claude Code with the channel + dashboard in the browser.
  Normally just double-click start.cmd.

  Claude picks up where you left off last time (claude --continue),
  so it still knows what you talked about through the glasses. -New starts fresh.

  -Project <path> runs Claude Code in that folder. Without it, Claude Code runs in this folder.
  -Port <number> sets the channel port for this run (default: RAYBANCLAUDE_PORT, else 18790).
#>
param(
    [Alias('Neu')][switch]$New,
    [string]$Project,
    [ValidateRange(1024, 65535)][int]$Port
)
# Resolve -Project before leaving the caller's folder
$WorkDir = $PSScriptRoot
if ($Project) {
    if (-not (Test-Path -LiteralPath $Project -PathType Container)) {
        Write-Host "Project folder not found: $Project" -ForegroundColor Red
        Read-Host "Press Enter to exit"
        exit 1
    }
    $WorkDir = (Resolve-Path -LiteralPath $Project).ProviderPath
    if ($WorkDir.Length -gt 3) { $WorkDir = $WorkDir.TrimEnd('\') }   # keep the slash of a drive root
}
Set-Location -LiteralPath $WorkDir
# Find freshly installed tools even if Windows has not reloaded the PATH yet
$env:Path = "$env:USERPROFILE\.bun\bin;$env:USERPROFILE\.local\bin;$env:Path"
if ($Port) { $env:RAYBANCLAUDE_PORT = "$Port" }
$Port = if ($env:RAYBANCLAUDE_PORT) { [int]$env:RAYBANCLAUDE_PORT } else { 18790 }

# Another program on the port would answer the phone in place of the channel
$busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($busy) {
    $owner = (Get-Process -Id $busy.OwningProcess -ErrorAction SilentlyContinue).ProcessName
    Write-Host "Port $Port is in use by $owner (process $($busy.OwningProcess)). Start with -Port <number> and run firewall.ps1 with the same -Port." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

if (-not (Get-Command claude -ErrorAction SilentlyContinue)) {
    Write-Host "Claude Code is missing. Run setup.cmd first." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'channel\node_modules'))) {
    Write-Host "Dependencies are missing. Run setup.cmd first." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

# Open the dashboard as soon as the channel is running (Claude Code starts it a few seconds after launch)
Start-Job -ArgumentList $Port -ScriptBlock {
    param($Port)
    for ($i = 0; $i -lt 90; $i++) {
        try {
            # /api/local exists only on the channel server, so another program on the port is not mistaken for it
            $local = Invoke-RestMethod -Uri "http://localhost:$Port/api/local" -TimeoutSec 2
            if ($null -ne $local.port) {
                Start-Process "http://localhost:$Port"
                return
            }
            Start-Sleep -Seconds 1
        } catch { Start-Sleep -Seconds 1 }
    }
} | Out-Null

Write-Host "RayBan Claude is starting. The dashboard opens in your browser shortly." -ForegroundColor DarkYellow
Write-Host "  Replies, photo requests, and forgetting are pre-approved. You approve other tools, including phone actions and remembering, on your phone." -ForegroundColor Gray

# Earlier session in this folder? Then continue there (Claude Code stores it under ~/.claude/projects)
$sessionDir = Join-Path $env:USERPROFILE (".claude\projects\" + ($WorkDir -replace '[^A-Za-z0-9]', '-'))
$resume = @()
if (-not $New -and (Test-Path (Join-Path $sessionDir '*.jsonl'))) {
    $resume = @('--continue')
    Write-Host "  Resuming the last conversation (new conversation: start.cmd -New)." -ForegroundColor Gray
}

# Another project folder has no .mcp.json for the channel, so hand Claude Code one with absolute paths
$mcpArgs = @()
$mcpFile = $null
if ($Project) {
    $mcpFile = Join-Path $env:TEMP "raybanclaude-mcp-$PID.json"
    $config = @{ mcpServers = @{ raybanclaude = @{
        command = 'bun'
        args = @('run', '--cwd', (Join-Path $PSScriptRoot 'channel'), '--silent', 'start')
    } } }
    # UTF-8 without BOM: Windows PowerShell 5.1 would add one with Set-Content
    [IO.File]::WriteAllText($mcpFile, ($config | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding($false)))
    $mcpArgs = @('--mcp-config', $mcpFile)
}

# Only these RayBan Claude tools are pre-approved. Everything else still asks
# (on request, right on the phone via permission relay).
try {
    claude @resume @mcpArgs --permission-mode default --dangerously-load-development-channels server:raybanclaude `
        --allowedTools "mcp__raybanclaude__reply" "mcp__raybanclaude__edit_message" "mcp__raybanclaude__request_photo" `
        "mcp__raybanclaude__forget"
} finally {
    if ($mcpFile) { Remove-Item -LiteralPath $mcpFile -ErrorAction SilentlyContinue }
}

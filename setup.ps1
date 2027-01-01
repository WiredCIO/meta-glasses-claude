<#
  RayBan Claude: setup on Windows
  Run:       double-click setup.cmd
  or:        powershell -ExecutionPolicy Bypass -File .\setup.ps1

  Checks the required tools and installs the channel dependencies. It downloads no installers.
#>
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

function Write-Step($text) { Write-Host "`n$text" -ForegroundColor DarkYellow }
function Write-Ok($text)   { Write-Host "  OK: $text" -ForegroundColor Green }
function Write-Warn($text) { Write-Host "  Missing: $text" -ForegroundColor Yellow }
function Test-Command($name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }

# Find freshly installed tools even if Windows has not reloaded the PATH yet
$env:Path = "$env:USERPROFILE\.bun\bin;$env:USERPROFILE\.local\bin;$env:Path"

try {
    Write-Step "Checking required tools"
    $missing = $false
    if (Test-Command 'bun') {
        Write-Ok "Bun $(bun --version)"
    } else {
        Write-Warn "Bun. Install it from https://bun.sh"
        $missing = $true
    }
    if (Test-Command 'claude') {
        Write-Ok "Claude Code $(claude --version)"
    } else {
        Write-Warn "Claude Code. Install it from https://claude.com/claude-code"
        $missing = $true
    }
    if ($missing) {
        Write-Host "`n  Install the missing tools, then run setup.cmd again." -ForegroundColor Yellow
        exit 1
    }

    Write-Step "Installing channel dependencies"
    Push-Location channel
    bun install --frozen-lockfile
    if ($LASTEXITCODE -ne 0) { throw "bun install failed. Check your internet connection." }
    bun audit
    Pop-Location
    Write-Ok "Channel ready"

    Write-Step "Windows firewall"
    Write-Host "  Run this once in an administrator PowerShell so your iPhone can reach this PC over the VPN:"
    Write-Host "  powershell -ExecutionPolicy Bypass -File `"$PSScriptRoot\firewall.ps1`"" -ForegroundColor Cyan

    Write-Step "Next Steps"
    Write-Host "  1. Start start.cmd. The first time, sign in to Claude and confirm the prompts."
    Write-Host "  2. Open the dashboard: http://localhost:18790"
    Write-Host "  3. Install the iPhone app: docs\IPHONE-WITHOUT-MAC.md"
    Write-Host "  4. Connect the PC and iPhone to your VPN, then scan the QR code with the iPhone camera."
} catch {
    Write-Host "`n  Setup stopped: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

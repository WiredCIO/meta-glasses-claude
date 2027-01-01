<#
  RayBan Claude: Windows firewall rules (needs an administrator PowerShell)

  Default: one inbound TCP rule for the port, only on the VPN adapter and only from the VPN address range.
  -Lan     also allows the local subnet on private networks. The channel server then needs
           RAYBANCLAUDE_ALLOW_FROM=lan.
  -Program <path> limits the rules to that executable (for example bun.exe). A rule that names
           the program also keeps Windows from asking about it when it starts listening.
  -Remove  deletes the rules, including the ones earlier versions created.
#>
param(
    [switch]$Remove,
    [ValidateRange(1, 65535)][int]$Port = 18790,
    [string]$InterfaceAlias = 'CloudflareWARP',
    [string[]]$RemoteAddress = @('100.96.0.0/12'),
    [switch]$Lan,
    [string]$Program
)
$ErrorActionPreference = 'Stop'
$VpnRule = 'RayBan Claude (VPN)'
$LanRule = 'RayBan Claude (LAN)'
$LegacyRules = @('RayBan Claude', 'RayBan Claude (Tailscale)')

function Remove-Rule($name) {
    Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
}

$principal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host "Not elevated. Open PowerShell with 'Run as administrator' and run this script again." -ForegroundColor Red
    exit 1
}

try {
    if ($Remove) {
        foreach ($name in @($VpnRule, $LanRule) + $LegacyRules) { Remove-Rule $name }
        Write-Host "RayBan Claude firewall rules removed." -ForegroundColor Green
        exit 0
    }
    if (-not (Get-NetAdapter -Name $InterfaceAlias -ErrorAction SilentlyContinue)) {
        Write-Host "Network adapter '$InterfaceAlias' not found. Connect the VPN, or pass -InterfaceAlias with a name from Get-NetAdapter." -ForegroundColor Red
        exit 1
    }
    $scope = @{}
    if ($Program) {
        if (-not (Test-Path -LiteralPath $Program -PathType Leaf)) {
            Write-Host "Program not found: $Program" -ForegroundColor Red
            exit 1
        }
        $scope.Program = (Resolve-Path -LiteralPath $Program).ProviderPath
    }
    # Replace the rule so that changed parameters take effect
    Remove-Rule $VpnRule
    New-NetFirewallRule -DisplayName $VpnRule -Direction Inbound -Protocol TCP -LocalPort $Port `
        -InterfaceAlias $InterfaceAlias -RemoteAddress $RemoteAddress -Profile Any -Action Allow @scope | Out-Null
    Write-Host "Port $Port open on '$InterfaceAlias' for $($RemoteAddress -join ', ')." -ForegroundColor Green
    if ($Lan) {
        Remove-Rule $LanRule
        New-NetFirewallRule -DisplayName $LanRule -Direction Inbound -Protocol TCP -LocalPort $Port `
            -RemoteAddress LocalSubnet -Profile Private -Action Allow @scope | Out-Null
        Write-Host "Port $Port open for the local subnet on private networks." -ForegroundColor Green
    }
    if (Get-NetFirewallRule -DisplayName $LegacyRules -ErrorAction SilentlyContinue) {
        Write-Host "Rules from an earlier version still exist. Run with -Remove, then run this script again." -ForegroundColor Yellow
    }
} catch {
    Write-Host "Could not set up the firewall: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

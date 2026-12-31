param(
  [string]$PluginRoot = "$env:USERPROFILE\.gemini\config\plugins\onesignal"
)

$ErrorActionPreference = "Stop"
$SourceRoot = Resolve-Path "$PSScriptRoot\.."

Write-Host "Installing OneSignal Studio MCP Plugin to $PluginRoot ..."
New-Item -ItemType Directory -Force -Path $PluginRoot | Out-Null
New-Item -ItemType Directory -Force -Path "$PluginRoot\assets" | Out-Null
New-Item -ItemType Directory -Force -Path "$PluginRoot\skills" | Out-Null
New-Item -ItemType Directory -Force -Path "$PluginRoot\dist" | Out-Null

Copy-Item "$SourceRoot\plugin.json" "$PluginRoot\plugin.json" -Force
Copy-Item "$SourceRoot\mcp_config.json" "$PluginRoot\mcp_config.json" -Force
Copy-Item "$SourceRoot\package.json" "$PluginRoot\package.json" -Force
Copy-Item "$SourceRoot\assets\*" "$PluginRoot\assets\" -Recurse -Force
Copy-Item "$SourceRoot\skills\*" "$PluginRoot\skills\" -Recurse -Force
Copy-Item "$SourceRoot\dist\*" "$PluginRoot\dist\" -Recurse -Force

if (Test-Path "$SourceRoot\node_modules") {
  $TargetNodeModules = "$PluginRoot\node_modules"
  if (Test-Path $TargetNodeModules) {
    Remove-Item $TargetNodeModules -Recurse -Force
  }
  New-Item -ItemType Junction -Path $TargetNodeModules -Target "$SourceRoot\node_modules" | Out-Null
}

Write-Host "OneSignal Studio plugin installed successfully."

# PowerShell equivalent of the Makefile, for Windows without `make`.
# Usage (from the project folder):
#   .\make.ps1 install | build | typecheck | dev | start | clean | docker-build | docker-run
# Environment variables are read from .env (needs Node 20.6+ for --env-file).

param(
    [Parameter(Position = 0)]
    [ValidateSet("help", "install", "build", "typecheck", "dev", "start", "clean", "docker-build", "docker-run")]
    [string]$Target = "help",
    [string]$EnvFile = ".env",
    [string]$Image = "azure-search-mcp",
    [int]$Port = 3001
)

$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

function Invoke-Step([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "'$Command $($Arguments -join ' ')' failed with exit code $LASTEXITCODE" }
}

function Invoke-Install { Invoke-Step npm @("ci") }

switch ($Target) {
    "help"         { Write-Host "Targets: install build typecheck dev start clean docker-build docker-run" }
    "install"      { Invoke-Install }
    "build"        { Invoke-Install; Invoke-Step npm @("run", "build") }
    "typecheck"    { Invoke-Step npx @("tsc", "--noEmit") }
    "dev"          { Invoke-Step npx @("tsx", "watch", "--env-file=$EnvFile", "src/server.ts") }
    "start"        { & $PSCommandPath build -EnvFile $EnvFile; Invoke-Step node @("--env-file=$EnvFile", "dist/server.js") }
    "clean"        { if (Test-Path dist) { Remove-Item -Recurse -Force dist }; Write-Host "Removed dist/" }
    "docker-build" { Invoke-Step docker @("build", "-t", $Image, ".") }
    "docker-run"   { & $PSCommandPath docker-build -Image $Image; Invoke-Step docker @("run", "--rm", "-p", "${Port}:3001", "--env-file", $EnvFile, $Image) }
}

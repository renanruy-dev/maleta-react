$ErrorActionPreference = "Stop"

$LauncherDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $LauncherDir
$LogsDir = Join-Path $ProjectRoot "logs"
$ErrorLog = Join-Path $LogsDir "error.log"
$Url = "http://localhost:5177"
$HealthUrl = "$Url/api/health"

if (-not (Test-Path $LogsDir)) {
  New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
}

function Write-ErrorLog([string]$Source, [string]$Message) {
  $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  $line = "[$ts] [ERROR] [$Source] $Message"
  Add-Content -Path $ErrorLog -Value $line -Encoding UTF8
  $daily = Join-Path $LogsDir ("server-" + (Get-Date -Format "yyyy-MM-dd") + ".log")
  Add-Content -Path $daily -Value $line -Encoding UTF8
}

function Test-VaultHealthy {
  try {
    $resp = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 2
    return ($resp.StatusCode -eq 200)
  } catch {
    return $false
  }
}

try {
  if (Test-VaultHealthy) {
    Start-Process $Url
    exit 0
  }

  $DailyLog = Join-Path $LogsDir ("server-" + (Get-Date -Format "yyyy-MM-dd") + ".log")
  $StdErrTemp = Join-Path $LogsDir "boot-stderr.log"

  $proc = Start-Process -FilePath "cmd.exe" `
    -ArgumentList "/c npm run dev" `
    -WorkingDirectory $ProjectRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput $DailyLog `
    -RedirectStandardError $StdErrTemp `
    -PassThru

  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-VaultHealthy) {
      $ready = $true
      break
    }
    if ($proc.HasExited) {
      break
    }
  }

  if ($ready) {
    Start-Process $Url
    exit 0
  }

  $errDetails = ""
  if (Test-Path $StdErrTemp) {
    $errDetails = Get-Content $StdErrTemp -Raw -ErrorAction SilentlyContinue
  }
  Write-ErrorLog "LAUNCHER:boot" ("Servidor nao respondeu em 15s na porta 5177. Detalhes: " + $errDetails)

  Add-Type -AssemblyName PresentationFramework -ErrorAction SilentlyContinue
  [System.Windows.MessageBox]::Show(
    "Falha ao iniciar o React Component Vault. Verifique os detalhes com data e hora em:`n$ErrorLog",
    "React Component Vault - Erro de Inicializacao",
    "OK",
    "Error"
  ) | Out-Null
  exit 1
} catch {
  Write-ErrorLog "LAUNCHER:exception" $_.Exception.ToString()
  exit 1
}

$LauncherDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $LauncherDir
$VbsPath = Join-Path $LauncherDir "start-hidden.vbs"
$Desktop = [Environment]::GetFolderPath("Desktop")
$ShortcutPath = Join-Path $Desktop "React Component Vault.lnk"

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = "$env:SystemRoot\System32\wscript.exe"
$Shortcut.Arguments = """$VbsPath"""
$Shortcut.WorkingDirectory = $ProjectRoot
$Shortcut.Description = "Abrir React Component Vault localmente com terminal oculto"
$Shortcut.Save()

Write-Output "Atalho criado em: $ShortcutPath"

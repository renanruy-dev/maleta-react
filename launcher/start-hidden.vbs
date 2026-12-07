Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")
ScriptDir = FSO.GetParentFolderName(WScript.ScriptFullName)
LaunchPs1 = FSO.BuildPath(ScriptDir, "launch.ps1")

Cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & LaunchPs1 & """"
WshShell.Run Cmd, 0, False

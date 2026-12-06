' Jalankan ea-sync.mjs tanpa jendela (dipanggil Task Scheduler "Zaa EA Sync" tiap 5 menit)
Set sh = CreateObject("WScript.Shell")
dir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
sh.Run "node """ & dir & "\ea-sync.mjs""", 0, True

; Build with packaging_tools/desktop.py on Windows. User-level install.
[Setup]
AppId={{09BB5776-D43D-46EE-963D-EE9E4EDFFD8D}
AppName=Waypoint GNS Trainer
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\Waypoint GNS Trainer
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
SetupIconFile=..\build\desktop\Waypoint.ico
UninstallDisplayIcon={app}\Waypoint GNS Trainer.exe

[Files]
Source: "..\build\desktop\bundle\Waypoint GNS Trainer\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Waypoint GNS Trainer"; Filename: "{app}\Waypoint GNS Trainer.exe"

[Run]
Filename: "{app}\Waypoint GNS Trainer.exe"; Description: "Open Waypoint GNS Trainer"; Flags: postinstall nowait skipifsilent

Unicode true
RequestExecutionLevel user
Name "Campus"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Campus Desktop"
SetCompressor /SOLID lzma
ShowInstDetails nevershow
ShowUninstDetails nevershow
VIProductVersion "${NUMERIC}"
VIAddVersionKey ProductName "Campus"
VIAddVersionKey FileDescription "Campus Installer"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "Copyright 2026 Fernando Silva da Luz"

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\CampusDesktop"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEPAGE_TEXT "Explore your coding sessions in four worlds. Campus runs on this computer and opens in a browser window.$\r$\n$\r$\nSetup installs Campus for your account. Your projects and AI tools stay where they are."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Campus.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Var Isolated

Function .onInit
  !ifdef ARM
    ${IfNot} ${IsNativeARM64}
      MessageBox MB_ICONSTOP "This package requires Windows on ARM64." /SD IDOK
      SetErrorLevel 2
      Abort
    ${EndIf}
  !else
    ${IfNot} ${RunningX64}
      MessageBox MB_ICONSTOP "This package requires 64-bit Windows." /SD IDOK
      SetErrorLevel 2
      Abort
    ${EndIf}
  !endif
  ; The isolated test install must produce no start menu or registry entries.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/ISOLATED" $1
  ${IfNot} ${Errors}
    StrCpy $Isolated 1
  ${EndIf}
FunctionEnd

Section "Campus"
  ; Never overlay a previous installation or a user's files.
  IfFileExists "$INSTDIR\*.*" 0 empty
    FindFirst $0 $1 "$INSTDIR\*.*"
    loop:
    StrCmp $1 "" done
    StrCmp $1 "." next
    StrCmp $1 ".." next
      FindClose $0
      MessageBox MB_ICONSTOP "Remove the previous Campus installation in Settings, or move your files out of $INSTDIR before installing." /SD IDOK
      SetErrorLevel 3
      Abort
    next:
    FindNext $0 $1
    Goto loop
    done:
    FindClose $0
  empty:
  ClearErrors
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ${If} ${Errors}
    Goto failed
  ${EndIf}
  nsExec::ExecToStack /TIMEOUT=30000 '"$INSTDIR\runtime\node.exe" "$INSTDIR\app\desktop\start.mjs" --self-test'
  Pop $0
  Pop $1
  StrCmp $0 "0" +2
    Goto failed
  ClearErrors
  FileOpen $0 "$INSTDIR\.campus-install" w
  ${If} $Isolated == 1
    FileWrite $0 "Campus isolated"
  ${Else}
    FileWrite $0 "Campus desktop"
  ${EndIf}
  FileClose $0
  ${If} ${Errors}
    Goto failed
  ${EndIf}
  ${If} $Isolated != 1
    SetShellVarContext current
    CreateDirectory "$SMPROGRAMS\Campus Desktop"
    CreateShortCut "$SMPROGRAMS\Campus Desktop\Campus.lnk" "$INSTDIR\Campus.exe"
    CreateShortCut "$SMPROGRAMS\Campus Desktop\Uninstall Campus.lnk" "$INSTDIR\Uninstall.exe"
    WriteRegStr HKCU "${KEY}" "DisplayName" "Campus"
    WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${KEY}" "Publisher" "Fernando Silva da Luz"
    WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Campus.exe"
    WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
    WriteRegDWORD HKCU "${KEY}" "NoModify" 1
    WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
    WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${SIZE}
  ${EndIf}
  Goto installed
  failed:
    SetOutPath "$TEMP"
    !include "${REMOVE}"
    Delete "$INSTDIR\.campus-install"
    Delete "$INSTDIR\Uninstall.exe"
    RMDir "$INSTDIR"
    MessageBox MB_ICONSTOP "Campus could not verify the installation. Check available space and try again." /SD IDOK
    SetErrorLevel 4
    Abort
  installed:
SectionEnd

Section "Uninstall"
  ClearErrors
  FileOpen $0 "$INSTDIR\.campus-install" r
  FileRead $0 $1
  FileClose $0
  ${If} $1 != "Campus desktop"
  ${AndIf} $1 != "Campus isolated"
    SetErrorLevel 5
    Abort
  ${EndIf}
  ; If the running app holds the runtime open, keep all registration and
  ; application files in place so the user can close it and try again.
  Delete "$INSTDIR\runtime\node.exe"
  IfFileExists "$INSTDIR\runtime\node.exe" 0 +4
    MessageBox MB_ICONSTOP "Close Campus, wait for the local server to stop and try again." /SD IDOK
    SetErrorLevel 6
    Abort
  ${If} $1 == "Campus desktop"
    SetShellVarContext current
    ReadRegStr $2 HKCU "${KEY}" "InstallLocation"
    ${If} $2 == "$INSTDIR"
      Delete "$SMPROGRAMS\Campus Desktop\Campus.lnk"
      Delete "$SMPROGRAMS\Campus Desktop\Uninstall Campus.lnk"
      RMDir "$SMPROGRAMS\Campus Desktop"
      DeleteRegKey HKCU "${KEY}"
    ${EndIf}
  ${EndIf}
  SetOutPath "$TEMP"
  !include "${REMOVE}"
  Delete "$INSTDIR\.campus-install"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd

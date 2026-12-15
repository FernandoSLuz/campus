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
    ${IfNot} ${IsNativeAMD64}
      MessageBox MB_ICONSTOP "Choose Windows x64 for Intel or AMD, or the ARM64 download for Windows on ARM." /SD IDOK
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
  ; Never execute a previously installed binary or overwrite a foreign tree.
  InitPluginsDir
  ClearErrors
  SetOutPath "$PLUGINSDIR"
  File "upgrade.cjs"
  SetOutPath "$PLUGINSDIR\payload"
  File /r "${STAGE}\*.*"
  WriteUninstaller "$PLUGINSDIR\payload\Uninstall.exe"
  ${If} ${Errors}
    Goto failed
  ${EndIf}
  StrCpy $2 "isolated"
  StrCpy $3 ""
  ${If} $Isolated != 1
    StrCpy $2 "desktop"
    ReadRegStr $3 HKCU "${KEY}" "InstallLocation"
  ${EndIf}
  ; The helper verifies ownership before checking for a busy runtime.
  ; Allow enough time for slow drives and rollback without killing it.
  nsExec::ExecToStack '"$PLUGINSDIR\payload\runtime\node.exe" "$PLUGINSDIR\upgrade.cjs" "$PLUGINSDIR\payload" "$INSTDIR" "$2" "$3"'
  Pop $0
  Pop $1
  SetOutPath "$TEMP"
  StrCmp $0 "3" foreign
  StrCmp $0 "6" busy
  StrCmp $0 "7" recover
  StrCmp $0 "8" +3
  StrCmp $0 "0" +2
    Goto failed
  ClearErrors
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
    ${If} ${Errors}
      MessageBox MB_ICONSTOP "Campus passed its startup check but Windows registration failed. Run this same installer again to finish setup." /SD IDOK
      SetErrorLevel 9
      Abort
    ${EndIf}
  ${EndIf}
  ${If} $0 == "8"
    MessageBox MB_ICONINFORMATION "Campus was installed. A locked temporary .campus-update- folder remains beside it. See the recovery notes in the install guide." /SD IDOK
  ${EndIf}
  Goto installed
  foreign:
    MessageBox MB_ICONSTOP "Setup found unfamiliar or changed files. Move your own files out of the Campus program folder or remove the earlier installation in Settings, then try again." /SD IDOK
    SetErrorLevel 3
    Abort
  busy:
    MessageBox MB_ICONSTOP "Close Campus and other apps using the program folder. Wait for the local server to stop, check write access and try again." /SD IDOK
    SetErrorLevel 6
    Abort
  recover:
    MessageBox MB_ICONSTOP "Setup could not finish recovery. Keep the .campus-update- folder next to $INSTDIR and contact support." /SD IDOK
    SetErrorLevel 7
    Abort
  failed:
    SetOutPath "$TEMP"
    MessageBox MB_ICONSTOP "Campus could not verify the installation. Check available space and try again." /SD IDOK
    SetErrorLevel 4
    Abort
  installed:
SectionEnd

; Only remove through ordinary directories. Missing directories are safe
; on a retry. Refuse a junction, symlink, non-directory or access failure.
!macro CheckDirectory Path
  System::Call 'kernel32::GetFileAttributesW(w "${Path}") i.r7 ?e'
  Pop $8
  ${If} $7 = -1
    ${If} $8 <> 2
    ${AndIf} $8 <> 3
      Goto unsafeDirectory
    ${EndIf}
  ${Else}
    ; IntOp returns decimal text. LogicLib <> compares the numeric bits.
    IntOp $7 $7 & 0x410
    ${If} $7 <> 0x10
      Goto unsafeDirectory
    ${EndIf}
  ${EndIf}
!macroend

Section "Uninstall"
  !insertmacro CheckDirectory "$INSTDIR"
  !include "${GUARD}"
  ClearErrors
  FileOpen $0 "$INSTDIR\.campus-install" r
  FileRead $0 $1
  FileClose $0
  ${If} $1 != "Campus desktop"
  ${AndIf} $1 != "Campus isolated"
    MessageBox MB_ICONSTOP "Campus could not verify this program folder. No files were removed. See the recovery notes in the install guide." /SD IDOK
    SetErrorLevel 5
    Abort
  ${EndIf}
  ${If} $1 == "Campus desktop"
    SetShellVarContext current
    !insertmacro CheckDirectory "$SMPROGRAMS\Campus Desktop"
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
  Goto removed
  unsafeDirectory:
    MessageBox MB_ICONSTOP "A Campus folder is redirected or inaccessible. No files were removed. Restore the original folders and try again." /SD IDOK
    SetErrorLevel 5
    Abort
  removed:
SectionEnd

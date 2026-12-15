Unicode true
RequestExecutionLevel user
Name "Campus"
OutFile "${OUTPUT}"
Icon "${ICON}"
SilentInstall silent
AutoCloseWindow true
VIProductVersion "${NUMERIC}"
VIAddVersionKey ProductName "Campus"
VIAddVersionKey FileDescription "Campus"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "Copyright 2026 Fernando Silva da Luz"

!include "FileFunc.nsh"
!include "LogicLib.nsh"
Section
  SetOutPath "$EXEDIR"
  ${GetParameters} $0
  ${If} $0 == "--self-test"
    nsExec::ExecToStack /TIMEOUT=30000 '"$EXEDIR\runtime\node.exe" "$EXEDIR\app\desktop\start.mjs" --self-test'
    Pop $1
    Pop $2
    ${If} $1 != "0"
      SetErrorLevel 1
    ${EndIf}
  ${Else}
    ClearErrors
    ExecShell "open" "$EXEDIR\runtime\node.exe" '"$EXEDIR\app\desktop\start.mjs"' SW_HIDE
    ${If} ${Errors}
      MessageBox MB_ICONSTOP "Campus could not start. Reinstall Campus and try again."
      SetErrorLevel 1
    ${EndIf}
  ${EndIf}
SectionEnd

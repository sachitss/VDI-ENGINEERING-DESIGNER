; Setup for one user, without administrator rights. Built with makensis on any system:
; makensis -DVERSION=0.13.0 -DSOURCE=<unpacked program> -DSEP=/ -DOUT=<setup file> build/setup.nsi
Unicode true
!include MUI2.nsh
!include FileFunc.nsh
!define NAME "VDI 3805 BIM Engineering Designer"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\VDI3805Designer"
Name "${NAME} ${VERSION}"
OutFile "${OUT}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\VDI 3805 BIM Engineering Designer"
InstallDirRegKey HKCU "${KEY}" "InstallLocation"
SetCompressor /SOLID lzma
SetCompressorDictSize 64
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey FileDescription "${NAME} Setup"
VIAddVersionKey CompanyName "BIMDAS"
VIAddVersionKey LegalCopyright "BIMDAS"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey ProductVersion "${VERSION}"
!define MUI_ICON icon.ico
!define MUI_UNICON icon.ico
!define MUI_FINISHPAGE_RUN "$INSTDIR\${NAME}.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "German"
LangString RUNNING ${LANG_ENGLISH} "Please close ${NAME} first, then choose Retry."
LangString RUNNING ${LANG_GERMAN} "Bitte zuerst ${NAME} schließen, dann Wiederholen wählen."

Function .onInit
  !insertmacro MUI_LANGDLL_DISPLAY
FunctionEnd

; A running program keeps its file locked.
!macro Free un
Function ${un}WaitForClose
  retry:
    IfFileExists "$INSTDIR\${NAME}.exe" 0 done
    ClearErrors
    FileOpen $0 "$INSTDIR\${NAME}.exe" a
    IfErrors 0 free
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(RUNNING)" /SD IDCANCEL IDRETRY retry
    Abort
  free:
    FileClose $0
  done:
FunctionEnd
!macroend
!insertmacro Free ""
!insertmacro Free "un."

Section
  Call WaitForClose
  SetOutPath "$INSTDIR"
  File /r "${SOURCE}${SEP}*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\${NAME}.exe"
  CreateShortCut "$DESKTOP\${NAME}.lnk" "$INSTDIR\${NAME}.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "BIMDAS"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\${NAME}.exe"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" "$0"
SectionEnd

; Projects and backups of the user stay: they lie in the profile, not in this folder. Only files of the setup are deleted.
Section Uninstall
  Call un.WaitForClose
  !include "${LIST}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  DeleteRegKey HKCU "${KEY}"
SectionEnd

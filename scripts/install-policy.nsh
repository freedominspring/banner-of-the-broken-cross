; Banner-only shared policy, combined and pinned Tauri 2.12.1 currentUser setup.
; /S /MODE=upgrade|separate|uninstall|cancel /INSTANCE=id /SOURCE=1 /D=path
; NSIS parses /D; it must be LAST. /UPDATE retains its upgrade meaning.
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include WordFunc.nsh
!include Sections.nsh
!include x64.nsh
!include nsDialogs.nsh
!define /ifndef PRODUCT_NAME "Banner of the Broken Cross"
!define /ifndef PUBLISHER "Barbelo Horde"
!define /ifndef COMPONENT_KEY "Software\${PUBLISHER}\${PRODUCT_NAME}"
!define /ifndef DESKTOP_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCT_NAME}"
!define /ifndef COMPONENT_UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCT_NAME} Components"
!define /ifndef DESKTOP_DEFAULT_ROOT "$LOCALAPPDATA\${PRODUCT_NAME}"
!define /ifndef DESKTOP_SHORTCUT_DIR "$DESKTOP"
; Pinned Tauri's default desktop shortcut is directly under Programs. Combined
; browser shortcuts keep their original product folder. Explicit fixture/menu
; overrides apply to both unless DESKTOP_STARTMENU_DIR is separately supplied.
!ifdef STARTMENU_DIR
  !define /ifndef DESKTOP_STARTMENU_DIR "${STARTMENU_DIR}"
!else
  !define /ifndef DESKTOP_STARTMENU_DIR "$SMPROGRAMS"
!endif
!define /ifndef STARTMENU_DIR "$SMPROGRAMS\${PRODUCT_NAME}"
!define /ifndef MAIN_BINARY "barbelo-horde.exe"
!define SEC_DESKTOP 1
!define SEC_BROWSER 2
!ifndef OWNERSHIP_SCRIPT
  !error "OWNERSHIP_SCRIPT is required"
!endif
!ifndef DESKTOP_MANIFEST
  !error "DESKTOP_MANIFEST is required"
!endif
!ifdef SOURCE_DIR
  !ifndef SOURCE_MANIFEST
    !error "SOURCE_DIR requires SOURCE_MANIFEST"
  !endif
  !system '"${OWNERSHIP_SCRIPT}" -Mode package -Root "${SOURCE_DIR}" -Manifest "${SOURCE_MANIFEST}" -Component source -Version "${APP_VERSION}"' = 0
!endif
!if "${INSTALL_KIND}" == "combined"
  !system '"${OWNERSHIP_SCRIPT}" -Mode package -Root "${WEB_DIR}" -Manifest "${WEB_MANIFEST}" -Component browser -Version "${APP_VERSION}"' = 0
!endif
Name "${PRODUCT_NAME} ${APP_VERSION}"
OutFile "${OUTFILE}"
InstallDir "${INSTALL_ROOT}"
RequestExecutionLevel user
; Runtime media and source archives already have their own compression. Normal
; zlib keeps repeated qualification builds practical without changing bytes.
SetCompressor /SOLID zlib
!ifdef SOURCE_EXTERNAL_LAYOUT
  !if "${SOURCE_EXTERNAL_LAYOUT}" != "Source Code Data"
    !error "Source companion must use the bounded Source Code Data layout"
  !endif
  !ifndef SOURCE_ARCHIVE_NAME
    !error "Source companion requires SOURCE_ARCHIVE_NAME"
  !endif
  !if "${SOURCE_ARCHIVE_NAME}" != "Banner-of-the-Broken-Cross-Windows-Source-v${APP_VERSION}.zip"
    !error "Source archive must match this Windows release"
  !endif
!endif
SetDateSave on
ShowInstDetails show
ShowUninstDetails show
BrandingText "${PRODUCT_NAME}"
VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey "ProductName" "${PRODUCT_NAME}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "FileDescription" "${PRODUCT_NAME} ${INSTALL_KIND} installer"
Var Mode
Var InstanceId
Var RequestedInstance
Var SecondaryId
Var RequestedDir
Var DirectoryProvided
Var StateKey
Var DesktopKey
Var UninstallKey
Var ExistingRoot
Var DesktopRoot
Var ExistingDesktop
Var ExistingBrowser
Var DesktopVersion
Var BrowserVersion
Var InstalledInstallerVersion
Var SourceSelected
Var BrowserPort
Var ShortcutSuffix
Var UpgradeChoice
Var SeparateChoice
Var UninstallChoice
Var SourceChoice
Var ChildResult
!define MUI_ABORTWARNING
!ifdef ICON_FILE
  !define MUI_ICON "${ICON_FILE}"
  !define MUI_UNICON "${ICON_FILE}"
!endif
Page custom BannerMaintenance BannerMaintenanceLeave
!ifdef LICENSE_FILE
  !insertmacro MUI_PAGE_LICENSE "${LICENSE_FILE}"
!endif
Page custom BannerSource BannerSourceLeave
!if "${INSTALL_KIND}" == "combined"
  PageEx components
    PageCallbacks BannerComponentsPre
  PageExEnd
!endif
!define MUI_PAGE_CUSTOMFUNCTION_PRE BannerDirectoryPre
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Compiled ownership helper; parameters only, no shell or policy changes.
!macro BannerHelper ARGS
  nsExec::ExecToStack '"$PLUGINSDIR\install-ownership.exe" ${ARGS}'
  Pop $0
  Pop $1
  ${If} $1 != ""
    DetailPrint "$1"
  ${EndIf}
  !ifdef SAFETY_LOG
    FileOpen $9 "${SAFETY_LOG}" a
    FileWrite $9 "helper exit=$0 $1$\r$\n"
    FileClose $9
  !endif
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "$1" /SD IDOK
    SetErrorLevel 5
    Abort
  ${EndIf}
!macroend
!macro BannerOwn MODE ROOT COMPONENT
  !define BannerLegacyArgs ""
  !if "${COMPONENT}" == "desktop"
    !ifdef LEGACY_DESKTOP_MANIFEST
      !undef BannerLegacyArgs
      !define BannerLegacyArgs '-LegacyManifest "$PLUGINSDIR\legacy-desktop.json" -LegacyVersion "$DesktopVersion"'
    !endif
  !else if "${COMPONENT}" == "browser"
    !ifdef LEGACY_WEB_MANIFEST
      !undef BannerLegacyArgs
      !define BannerLegacyArgs '-LegacyManifest "$PLUGINSDIR\legacy-browser.json" -LegacyVersion "$BrowserVersion"'
    !endif
  !else if "${COMPONENT}" == "combined"
    !ifdef LEGACY_WEB_MANIFEST
      !undef BannerLegacyArgs
      !define BannerLegacyArgs '-LegacyManifest "$PLUGINSDIR\legacy-browser.json" -LegacyVersion "$InstalledInstallerVersion"'
    !endif
  !endif
  !insertmacro BannerHelper '-Mode ${MODE} -Root "${ROOT}" -Manifest "$PLUGINSDIR\${COMPONENT}.json" -Component ${COMPONENT} -InstanceId "$InstanceId" -Version "${APP_VERSION}" -LegacyMain "${MAIN_BINARY}" ${BannerLegacyArgs}'
  !undef BannerLegacyArgs
!macroend
!macro BannerExtractControl
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=install-ownership.exe "${OWNERSHIP_SCRIPT}"
  File /oname=desktop.json "${DESKTOP_MANIFEST}"
  !ifdef LEGACY_DESKTOP_MANIFEST
    File /oname=legacy-desktop.json "${LEGACY_DESKTOP_MANIFEST}"
  !endif
  !ifdef LEGACY_WEB_MANIFEST
    File /oname=legacy-browser.json "${LEGACY_WEB_MANIFEST}"
  !endif
  !if "${INSTALL_KIND}" == "combined"
    File /oname=browser.json "${WEB_MANIFEST}"
  !endif
  !ifdef SOURCE_DIR
    File /oname=source.json "${SOURCE_MANIFEST}"
  !endif
  FileOpen $0 "$PLUGINSDIR\combined.json" w
  FileWrite $0 '{"format":1,"files":[]}'
  FileClose $0
!macroend
!macro BannerShortcuts ACTION COMPONENT ROOT
  !if "${COMPONENT}" == "browser"
    !define BannerTarget "${ROOT}\start-browser.cmd"
    !define BannerLabel "${PRODUCT_NAME}$ShortcutSuffix (Browser)"
    !define BannerMenu "${STARTMENU_DIR}$ShortcutSuffix"
  !else
    !define BannerTarget "${ROOT}\${MAIN_BINARY}"
    !define BannerLabel "${PRODUCT_NAME}$ShortcutSuffix"
    !define BannerMenu "${DESKTOP_STARTMENU_DIR}"
  !endif
  !insertmacro BannerHelper '-Mode shortcut -Action ${ACTION} -Shortcut "${DESKTOP_SHORTCUT_DIR}\${BannerLabel}.lnk" -Target "${BannerTarget}"'
  !insertmacro BannerHelper '-Mode shortcut -Action ${ACTION} -Shortcut "${BannerMenu}\${BannerLabel}.lnk" -Target "${BannerTarget}"'
  !undef BannerTarget
  !undef BannerLabel
  !undef BannerMenu
!macroend
Section -Preflight
  ${If} $Mode == "uninstall"
    Call BannerRemove
    SetErrorLevel 0
    Quit
  ${EndIf}
  Call BannerValidateVersions
  !if "${INSTALL_KIND}" == "desktop"
    StrCpy $DesktopRoot $INSTDIR
  !else
    ${If} $ExistingDesktop == 0
    ${AndIf} $InstanceId != "primary"
      StrCpy $DesktopRoot "$INSTDIR\Desktop Version"
    ${EndIf}
  !endif
  ${If} $Mode == "upgrade"
  ${AndIf} $ExistingDesktop == 0
  ${AndIf} $ExistingBrowser == 0
    !insertmacro BannerHelper '-Mode root -Root "$INSTDIR" -Action fresh -InstanceId "$InstanceId"'
  ${Else}
    !insertmacro BannerHelper '-Mode root -Root "$INSTDIR" -Action "$Mode" -InstanceId "$InstanceId"'
  ${EndIf}
  ${If} $Mode == "separate"
    ReadRegStr $2 HKCU "${DESKTOP_KEY}" "InstallLocation"
    Call BannerStripQuotes
    ${If} $2 != ""
      !insertmacro BannerHelper '-Mode root -Root "$INSTDIR" -OtherRoot "$2" -Action separate -InstanceId "$InstanceId"'
    ${EndIf}
  ${EndIf}
  !if "${INSTALL_KIND}" == "combined"
    !insertmacro BannerOwn preflight "$INSTDIR" combined
    ${If} $Mode == "separate"
      ReadRegStr $2 HKCU "${COMPONENT_KEY}" "InstallDir"
      ${If} $2 != ""
        !insertmacro BannerHelper '-Mode root -Root "$INSTDIR" -OtherRoot "$2" -Action separate -InstanceId "$InstanceId"'
      ${EndIf}
      ReadRegStr $2 HKCU "${DESKTOP_KEY}" "InstallLocation"
      Call BannerStripQuotes
      ${If} $2 != ""
        !insertmacro BannerHelper '-Mode root -Root "$INSTDIR" -OtherRoot "$2" -Action separate -InstanceId "$InstanceId"'
      ${EndIf}
    ${EndIf}
    SectionGetFlags ${SEC_BROWSER} $2
    IntOp $2 $2 & ${SF_SELECTED}
    ${If} $2 != 0
      !insertmacro BannerOwn preflight "$INSTDIR\Browser Version" browser
      !insertmacro BannerShortcuts audit browser "$INSTDIR\Browser Version"
    ${EndIf}
    SectionGetFlags ${SEC_DESKTOP} $2
    IntOp $2 $2 & ${SF_SELECTED}
    ${If} $2 != 0
      !insertmacro BannerOwn preflight "$DesktopRoot" desktop
      !insertmacro BannerShortcuts audit desktop "$DesktopRoot"
    ${EndIf}
  !else
    !insertmacro BannerOwn preflight "$INSTDIR" desktop
    !insertmacro BannerShortcuts audit desktop "$INSTDIR"
  !endif
  ${If} $SourceSelected == 1
    !ifdef SOURCE_DIR
      !ifdef SOURCE_EXTERNAL_LAYOUT
        ; Validate the complete companion before any game, source or registry
        ; writes. The helper rejects missing, modified and linked inputs.
        !insertmacro BannerHelper '-Mode package -Root "$EXEDIR\${SOURCE_EXTERNAL_LAYOUT}" -Manifest "$PLUGINSDIR\source.json" -Component source -InstanceId "$InstanceId" -Version "${APP_VERSION}"'
      !endif
      !insertmacro BannerOwn preflight "$INSTDIR\Source Code" source
    !else
      SetErrorLevel 5
      Abort "This setup does not include the optional source payload."
    !endif
  ${EndIf}
  !if "${INSTALL_KIND}" == "combined"
    !insertmacro BannerOwn preserve-legacy-control "$INSTDIR" combined
  !else
    !insertmacro BannerOwn preserve-legacy-control "$INSTDIR" desktop
  !endif
SectionEnd
Section "Desktop version"
  !if "${INSTALL_KIND}" == "combined"
    SetOutPath "$PLUGINSDIR"
    File /oname=desktop-setup.exe "${DESKTOP_INSTALLER}"
    ClearErrors
    ; /D deliberately LAST. Child is the reviewed new setup, never a legacy
    ; destructive uninstaller. Identity and registry are scoped to the instance.
    ExecWait '"$PLUGINSDIR\desktop-setup.exe" /S /MODE=$Mode /INSTANCE=$InstanceId /D=$DesktopRoot' $ChildResult
    ${If} ${Errors}
      StrCpy $ChildResult 5
    ${EndIf}
    ${If} $ChildResult != 0
    ${AndIf} $ChildResult != 3010
      SetErrorLevel $ChildResult
      Abort "Desktop setup failed. Browser payload was not copied."
    ${EndIf}
  !else
    !ifmacrodef BannerDesktopPrerequisites
      !insertmacro BannerDesktopPrerequisites
    !endif
    SetOutPath "$INSTDIR"
    ClearErrors
    !insertmacro BannerExtractDesktop
    ${If} ${Errors}
      SetErrorLevel 5
      Abort "Desktop extraction failed. Close the game and retry."
    ${EndIf}
    Call BannerWriteInstance
    WriteUninstaller "$INSTDIR\uninstall.exe"
    !insertmacro BannerOwn record "$INSTDIR" desktop
    WriteRegStr HKCU "$DesktopKey" "DisplayName" "${PRODUCT_NAME}$ShortcutSuffix"
    WriteRegStr HKCU "$DesktopKey" "Publisher" "${PUBLISHER}"
    WriteRegStr HKCU "$DesktopKey" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "$DesktopKey" "DisplayVersion" "${APP_VERSION}"
    WriteRegStr HKCU "$DesktopKey" "InstanceId" "$InstanceId"
    WriteRegStr HKCU "$DesktopKey" "MainBinaryName" "${MAIN_BINARY}"
    WriteRegStr HKCU "$DesktopKey" "UninstallString" '"$INSTDIR\uninstall.exe"'
    !insertmacro BannerShortcuts upgrade desktop "$INSTDIR"
  !endif
  WriteRegStr HKCU "$StateKey" "DesktopDir" "$DesktopRoot"
  WriteRegStr HKCU "$StateKey" "DesktopVersion" "${APP_VERSION}"
SectionEnd
!if "${INSTALL_KIND}" == "combined"
Section "Browser version"
  SetOutPath "$INSTDIR\Browser Version"
  SetOverwrite ifdiff
  ClearErrors
  File /r "${WEB_DIR}\*"
  SetOverwrite on
  ${If} ${Errors}
    SetErrorLevel 5
    Abort "Browser extraction failed. Close the game and retry."
  ${EndIf}
  !insertmacro BannerHelper '-Mode port -Root "$INSTDIR\Browser Version" -InstanceId "$InstanceId" -RegistryBase "${COMPONENT_KEY}" -ResultFile "$PLUGINSDIR\port.txt"'
  FileOpen $0 "$PLUGINSDIR\port.txt" r
  FileRead $0 $BrowserPort
  FileClose $0
  !insertmacro BannerOwn record "$INSTDIR\Browser Version" browser
  !insertmacro BannerShortcuts upgrade browser "$INSTDIR\Browser Version"
  WriteRegStr HKCU "$StateKey" "BrowserVersion" "${APP_VERSION}"
  WriteRegStr HKCU "$StateKey" "BrowserPort" "$BrowserPort"
SectionEnd
!endif
Section -Source
  ${If} $SourceSelected == 1
    !ifdef SOURCE_DIR
      SetOutPath "$INSTDIR\Source Code"
      ClearErrors
      !ifdef SOURCE_EXTERNAL_LAYOUT
        ; Copy only the three validated source-manifest files. Never recurse
        ; through unexpected companion folders or follow unlisted input files.
        CopyFiles /SILENT "$EXEDIR\${SOURCE_EXTERNAL_LAYOUT}\${SOURCE_ARCHIVE_NAME}" "$INSTDIR\Source Code\${SOURCE_ARCHIVE_NAME}"
        CopyFiles /SILENT "$EXEDIR\${SOURCE_EXTERNAL_LAYOUT}\SOURCE-RELEASE.json" "$INSTDIR\Source Code\SOURCE-RELEASE.json"
        CopyFiles /SILENT "$EXEDIR\${SOURCE_EXTERNAL_LAYOUT}\SOURCE-CONTENTS.md" "$INSTDIR\Source Code\SOURCE-CONTENTS.md"
      !else
        File /r "${SOURCE_DIR}\*"
      !endif
      ${If} ${Errors}
        SetErrorLevel 5
        Abort "Source extraction failed."
      ${EndIf}
      !insertmacro BannerOwn record "$INSTDIR\Source Code" source
      WriteRegStr HKCU "$StateKey" "SourceDir" "$INSTDIR\Source Code"
    !endif
  ${EndIf}
SectionEnd
Section -Finish
  !if "${INSTALL_KIND}" == "combined"
    SetOutPath "$INSTDIR"
    Call BannerWriteInstance
    WriteUninstaller "$INSTDIR\uninstall.exe"
    !insertmacro BannerOwn record "$INSTDIR" combined
    WriteRegStr HKCU "$UninstallKey" "DisplayName" "${PRODUCT_NAME}$ShortcutSuffix Components"
    WriteRegStr HKCU "$UninstallKey" "DisplayVersion" "${APP_VERSION}"
    WriteRegStr HKCU "$UninstallKey" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "$UninstallKey" "UninstallString" '"$INSTDIR\uninstall.exe"'
  !endif
  WriteRegStr HKCU "$StateKey" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "$StateKey" "InstallerVersion" "${APP_VERSION}"
  WriteRegStr HKCU "$StateKey" "InstanceId" "$InstanceId"
SectionEnd
Function BannerWriteInstance
  FileOpen $0 "$INSTDIR\install-instance.json" w
  ${If} ${Errors}
    SetErrorLevel 5
    Abort "Cannot write installation identity."
  ${EndIf}
  FileWrite $0 '{"instanceId":"$InstanceId"}'
  FileClose $0
FunctionEnd
Function BannerStripQuotes
  StrCpy $3 $2 1
  ${If} $3 == '"'
    StrLen $3 $2
    IntOp $3 $3 - 2
    StrCpy $2 $2 $3 1
  ${EndIf}
FunctionEnd
!macro BannerKeys PREFIX
Function ${PREFIX}BannerKeys
  StrCpy $StateKey "${COMPONENT_KEY}"
  StrCpy $DesktopKey "${DESKTOP_KEY}"
  StrCpy $UninstallKey "${COMPONENT_UNINSTALL_KEY}"
  StrCpy $ShortcutSuffix ""
  ${If} $InstanceId != "primary"
    StrCpy $StateKey "${COMPONENT_KEY}\Instances\$InstanceId"
    StrCpy $DesktopKey "${DESKTOP_KEY} ($InstanceId)"
    StrCpy $UninstallKey "${COMPONENT_UNINSTALL_KEY} ($InstanceId)"
    StrCpy $ShortcutSuffix " ($InstanceId)"
  ${EndIf}
  !if "${INSTALL_KIND}" == "desktop"
    StrCpy $StateKey $DesktopKey
  !endif
FunctionEnd
!macroend
!insertmacro BannerKeys ""
!insertmacro BannerKeys "un."
Function BannerSelect
  ${If} $Mode == "separate"
    ${If} $SecondaryId == ""
      !insertmacro BannerHelper '-Mode instance -InstanceId auto -ResultFile "$PLUGINSDIR\instance.txt"'
      FileOpen $0 "$PLUGINSDIR\instance.txt" r
      FileRead $0 $SecondaryId
      FileClose $0
    ${EndIf}
    StrCpy $InstanceId $SecondaryId
  ${Else}
    StrCpy $InstanceId $RequestedInstance
  ${EndIf}
  Call BannerKeys
  ReadRegStr $ExistingRoot HKCU "$StateKey" "InstallDir"
  ReadRegStr $DesktopVersion HKCU "$DesktopKey" "DisplayVersion"
  ReadRegStr $BrowserVersion HKCU "$StateKey" "BrowserVersion"
  ReadRegStr $InstalledInstallerVersion HKCU "$StateKey" "InstallerVersion"
  StrCpy $ExistingDesktop 0
  StrCpy $ExistingBrowser 0
  ${If} $DesktopVersion != ""
    StrCpy $ExistingDesktop 1
  ${EndIf}
  ${If} $BrowserVersion != ""
    StrCpy $ExistingBrowser 1
  ${ElseIf} $ExistingRoot != ""
  ${AndIf} ${FileExists} "$ExistingRoot\Browser Version\start-browser.cmd"
    StrCpy $ExistingBrowser 1
  ${EndIf}
  ${If} $Mode == "separate"
    ${If} $ExistingRoot != ""
    ${OrIf} $ExistingDesktop == 1
      SetErrorLevel 5
      Abort "That instance ID is already installed. Choose a new ID."
    ${EndIf}
    ${If} $DirectoryProvided == 0
      StrCpy $INSTDIR "${INSTALL_ROOT} ($InstanceId)"
    ${Else}
      StrCpy $INSTDIR $RequestedDir
    ${EndIf}
  ${ElseIf} $ExistingRoot != ""
    StrCpy $INSTDIR $ExistingRoot
  ${Else}
    StrCpy $INSTDIR $RequestedDir
  ${EndIf}
  ReadRegStr $2 HKCU "$DesktopKey" "InstallLocation"
  Call BannerStripQuotes
  ${If} $ExistingDesktop == 1
  ${AndIf} $2 != ""
    StrCpy $DesktopRoot $2
  ${Else}
    !if "${INSTALL_KIND}" == "combined"
      ${If} $InstanceId == "primary"
        StrCpy $DesktopRoot "${DESKTOP_DEFAULT_ROOT}"
      ${Else}
        StrCpy $DesktopRoot "$INSTDIR\Desktop Version"
      ${EndIf}
    !else
      StrCpy $DesktopRoot $INSTDIR
    !endif
  ${EndIf}
  !if "${INSTALL_KIND}" == "desktop"
    ${If} $ExistingDesktop == 1
      StrCpy $INSTDIR $DesktopRoot
    ${EndIf}
  !else
    ${If} $Mode == "upgrade"
      ${If} $ExistingDesktop == 1
      ${OrIf} $ExistingBrowser == 1
        SectionSetFlags ${SEC_DESKTOP} $ExistingDesktop
        SectionSetFlags ${SEC_BROWSER} $ExistingBrowser
      ${Else}
        SectionSetFlags ${SEC_DESKTOP} 1
        SectionSetFlags ${SEC_BROWSER} 1
      ${EndIf}
    ${Else}
      SectionSetFlags ${SEC_DESKTOP} 1
      SectionSetFlags ${SEC_BROWSER} 1
    ${EndIf}
  !endif
FunctionEnd
Function BannerValidateVersions
  ${If} $Mode != "upgrade"
    Return
  ${EndIf}
  ${If} $DesktopVersion != ""
    !insertmacro BannerHelper '-Mode version -Version "$DesktopVersion"'
    ${VersionCompare} "${APP_VERSION}" "$DesktopVersion" $0
    ${If} $0 == 2
      SetErrorLevel 3
      Abort "A newer desktop is installed. Choose a separate copy or an equal/newer upgrade."
    ${EndIf}
  ${EndIf}
  ${If} $BrowserVersion != ""
    !insertmacro BannerHelper '-Mode version -Version "$BrowserVersion"'
    ${VersionCompare} "${APP_VERSION}" "$BrowserVersion" $0
    ${If} $0 == 2
      SetErrorLevel 3
      Abort "A newer browser is installed. Choose a separate copy or an equal/newer upgrade."
    ${EndIf}
  ${EndIf}
FunctionEnd
Function .onInit
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}
  !insertmacro BannerExtractControl
  StrCpy $RequestedDir $INSTDIR
  StrCpy $Mode "upgrade"
  StrCpy $RequestedInstance "primary"
  StrCpy $SourceSelected 0
  ${GetParameters} $R0
  StrCpy $DirectoryProvided 0
  ; NSIS removes /D from $CMDLINE after applying it. Read the original Windows
  ; command line to distinguish an explicit /D equal to the default directory.
  System::Call 'kernel32::GetCommandLineW() w .r8'
  ClearErrors
  ${GetOptions} $8 "/D=" $2
  ${IfNot} ${Errors}
    StrCpy $DirectoryProvided 1
  ${EndIf}
  ClearErrors
  ${GetOptions} $R0 "/MODE=" $Mode
  ${If} ${Errors}
    StrCpy $Mode "upgrade"
  ${EndIf}
  ${If} $Mode == "cancel"
    SetErrorLevel 0
    Quit
  ${EndIf}
  ${If} $Mode != "upgrade"
  ${AndIf} $Mode != "separate"
  ${AndIf} $Mode != "uninstall"
    SetErrorLevel 5
    Quit
  ${EndIf}
  ClearErrors
  ${GetOptions} $R0 "/INSTANCE=" $RequestedInstance
  ${If} ${Errors}
    StrCpy $RequestedInstance "primary"
  ${EndIf}
  !insertmacro BannerHelper '-Mode instance -InstanceId "$RequestedInstance"'
  ${If} $Mode == "separate"
  ${AndIf} $RequestedInstance != "primary"
    StrCpy $SecondaryId $RequestedInstance
  ${EndIf}
  ClearErrors
  ${GetOptions} $R0 "/SOURCE=" $SourceSelected
  ${If} ${Errors}
    StrCpy $SourceSelected 0
  ${EndIf}
  Call BannerSelect
FunctionEnd
Function BannerMaintenance
  ${If} $Mode == "separate"
  ${OrIf} $Mode == "uninstall"
    Abort
  ${EndIf}
  ${If} $ExistingDesktop == 0
  ${AndIf} $ExistingBrowser == 0
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Installed copy detected" "Choose what to do with this installation."
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == "error"
    MessageBox MB_OK|MB_ICONSTOP "Setup could not display the installation choices. No game files were changed. Close setup and try again."
    SetErrorLevel 12
    Quit
  ${EndIf}
  StrCpy $R0 $DesktopVersion
  StrCpy $R1 $BrowserVersion
  ${If} $R0 == ""
    StrCpy $R0 "not installed"
  ${EndIf}
  ${If} $R1 == ""
    StrCpy $R1 "not installed / legacy version not recorded"
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 36u "Installer: v${APP_VERSION}$\r$\nDesktop installed: $R0$\r$\nBrowser installed: $R1"
  Pop $0
  ${NSD_CreateRadioButton} 0 46u 100% 18u "Upgrade"
  Pop $UpgradeChoice
  ${NSD_CreateRadioButton} 0 70u 100% 18u "Install a separate second copy"
  Pop $SeparateChoice
  ${NSD_CreateRadioButton} 0 94u 100% 18u "Uninstall"
  Pop $UninstallChoice
  ${NSD_Check} $UpgradeChoice
  nsDialogs::Show
FunctionEnd
Function BannerMaintenanceLeave
  ${NSD_GetState} $SeparateChoice $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $Mode "separate"
  ${Else}
    ${NSD_GetState} $UninstallChoice $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $Mode "uninstall"
    ${Else}
      StrCpy $Mode "upgrade"
    ${EndIf}
  ${EndIf}
  Call BannerSelect
FunctionEnd
Function BannerSource
  ${If} $Mode == "uninstall"
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Optional source code" "Install the packaged current source and playable assets."
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == "error"
    MessageBox MB_OK|MB_ICONSTOP "Setup could not display the optional-source choice. No game files were changed. Close setup and try again."
    SetErrorLevel 12
    Quit
  ${EndIf}
  ${NSD_CreateCheckbox} 0 20u 100% 20u "Install source code in Source Code (retained on uninstall)"
  Pop $SourceChoice
  !ifndef SOURCE_DIR
    EnableWindow $SourceChoice 0
  !endif
  ${If} $SourceSelected == 1
    ${NSD_Check} $SourceChoice
  ${EndIf}
  !ifdef SOURCE_EXTERNAL_LAYOUT
    ${NSD_CreateLabel} 0 55u 100% 65u "Keep Source Code Data beside setup after extracting the complete delivery ZIP. This option installs its verified complete Windows source ZIP and original assets into Source Code. Extract all of that archive to use it; source is retained on uninstall."
  !else
    !ifdef SOURCE_DIR
      ${NSD_CreateLabel} 0 55u 100% 65u "This option installs the packaged source and assets. Read SOURCE-CONTENTS.md for included files and rebuilding the exact release. Source is retained on uninstall."
    !else
      ${NSD_CreateLabel} 0 55u 100% 65u "Source selection is available through the combined setup in the complete delivery ZIP. This component-only installer does not include a source payload."
    !endif
  !endif
  Pop $0
  nsDialogs::Show
FunctionEnd
Function BannerSourceLeave
  ${NSD_GetState} $SourceChoice $SourceSelected
FunctionEnd
Function BannerComponentsPre
  ${If} $Mode == "uninstall"
    Abort
  ${EndIf}
  ${If} $Mode == "upgrade"
    ${If} $ExistingDesktop == 1
    ${OrIf} $ExistingBrowser == 1
      Abort
    ${EndIf}
  ${EndIf}
FunctionEnd
Function BannerDirectoryPre
  ${If} $Mode == "uninstall"
    Abort
  ${EndIf}
  ${If} $Mode == "upgrade"
    ${If} $ExistingRoot != ""
    ${OrIf} $ExistingDesktop == 1
      Abort
    ${EndIf}
  ${EndIf}
FunctionEnd
!macro BannerRemove PREFIX
Function ${PREFIX}BannerRemove
  ReadRegStr $2 HKCU "$StateKey" "InstallDir"
  !if "${INSTALL_KIND}" == "desktop"
    ReadRegStr $2 HKCU "$DesktopKey" "InstallLocation"
    StrCpy $3 $2 1
    ${If} $3 == '"'
      StrLen $3 $2
      IntOp $3 $3 - 2
      StrCpy $2 $2 $3 1
    ${EndIf}
  !endif
  ${If} $2 != $INSTDIR
    SetErrorLevel 5
    Abort "This folder does not match the registered installation. Nothing was uninstalled."
  ${EndIf}
  !if "${INSTALL_KIND}" == "combined"
    !insertmacro BannerOwn audit "$INSTDIR" combined
    ${If} $ExistingBrowser == 1
      !insertmacro BannerOwn audit "$INSTDIR\Browser Version" browser
    ${EndIf}
    ${If} $ExistingDesktop == 1
      !insertmacro BannerOwn audit "$DesktopRoot" desktop
    ${EndIf}
    ${If} $ExistingBrowser == 1
      !insertmacro BannerOwn uninstall "$INSTDIR\Browser Version" browser
      !insertmacro BannerShortcuts uninstall browser "$INSTDIR\Browser Version"
    ${EndIf}
    ${If} $ExistingDesktop == 1
      !insertmacro BannerOwn uninstall "$DesktopRoot" desktop
      !insertmacro BannerShortcuts uninstall desktop "$DesktopRoot"
      DeleteRegKey HKCU "$DesktopKey"
    ${EndIf}
    !insertmacro BannerOwn uninstall "$INSTDIR" combined
    DeleteRegKey HKCU "$UninstallKey"
  !else
    !insertmacro BannerOwn uninstall "$INSTDIR" desktop
    !insertmacro BannerShortcuts uninstall desktop "$INSTDIR"
    DeleteRegKey HKCU "$DesktopKey"
  !endif
  ; Preserve secondary keys and any unknown values. Never recursively delete
  ; Browser Version, Source Code, app data, or the installation folder.
  DeleteRegValue HKCU "$StateKey" "InstallDir"
  DeleteRegValue HKCU "$StateKey" "InstallerVersion"
  DeleteRegValue HKCU "$StateKey" "InstanceId"
  DeleteRegValue HKCU "$StateKey" "DesktopDir"
  DeleteRegValue HKCU "$StateKey" "DesktopVersion"
  DeleteRegValue HKCU "$StateKey" "BrowserVersion"
  DeleteRegValue HKCU "$StateKey" "BrowserPort"
  DeleteRegValue HKCU "$StateKey" "SourceDir"
  DeleteRegKey /ifempty HKCU "$StateKey"
FunctionEnd
!macroend
!insertmacro BannerRemove ""
!insertmacro BannerRemove "un."
Function un.onInit
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}
  !insertmacro BannerExtractControl
  !insertmacro BannerHelper '-Mode instance -Root "$INSTDIR" -ResultFile "$PLUGINSDIR\instance.txt"'
  FileOpen $0 "$PLUGINSDIR\instance.txt" r
  FileRead $0 $InstanceId
  FileClose $0
  Call un.BannerKeys
  ReadRegStr $DesktopRoot HKCU "$StateKey" "DesktopDir"
  ReadRegStr $BrowserVersion HKCU "$StateKey" "BrowserVersion"
  ReadRegStr $InstalledInstallerVersion HKCU "$StateKey" "InstallerVersion"
  ReadRegStr $DesktopVersion HKCU "$DesktopKey" "DisplayVersion"
  StrCpy $ExistingBrowser 0
  StrCpy $ExistingDesktop 0
  ${If} $BrowserVersion != ""
    StrCpy $ExistingBrowser 1
  ${EndIf}
  ${If} $DesktopVersion != ""
    StrCpy $ExistingDesktop 1
  ${EndIf}
FunctionEnd
Section Uninstall
  Call un.BannerRemove
SectionEnd

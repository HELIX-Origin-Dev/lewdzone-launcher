; LewdZone Launcher — Custom NSIS Installer Hooks (HELIX-Origin-Dev)
; Ensures clean per-user installation under %LOCALAPPDATA%\Programs\LewdZone Launcher,
; registers Publisher + Docs URL metadata, and detects existing installations to
; offer Update, Repair / Reinstall, or Uninstall options.

!macro preInit
  ; Only seed default InstallLocation when none is registered yet so custom user paths stay intact.
  SetRegView 64
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $0 == ""
    WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\Programs\LewdZone Launcher"
  ${EndIf}
  SetRegView 32
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $0 == ""
    WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\Programs\LewdZone Launcher"
  ${EndIf}
!macroend

!ifndef BUILD_UNINSTALLER
  Var hasExistingInstall
  Var existingInstallDir
  Var existingUninstallCmd
  Var existingUninstallerExe
  Var existingVersion

  Var MaintDialog
  Var MaintRadioUpdate
  Var MaintRadioRepair
  Var MaintRadioUninstall

  !macro customInit
    StrCpy $hasExistingInstall "0"
    StrCpy $existingInstallDir ""
    StrCpy $existingUninstallCmd ""
    StrCpy $existingUninstallerExe ""
    StrCpy $existingVersion ""

    ReadRegStr $existingUninstallCmd SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
    ${If} $existingUninstallCmd != ""
      ReadRegStr $existingVersion SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
      ReadRegStr $existingInstallDir SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" "InstallLocation"
      ${If} $existingInstallDir == ""
        StrCpy $existingInstallDir "$INSTDIR"
      ${EndIf}

      StrCpy $existingUninstallerExe "$existingInstallDir\${UNINSTALL_FILENAME}"
      ${If} ${FileExists} "$existingInstallDir\${APP_EXECUTABLE_FILENAME}"
      ${OrIf} ${FileExists} "$existingUninstallerExe"
        StrCpy $hasExistingInstall "1"
        StrCpy $INSTDIR "$existingInstallDir"
      ${EndIf}
    ${EndIf}
  !macroend

  !macro customWelcomePage
    PageEx custom
      PageCallbacks ExistingInstallPageCreate ExistingInstallPageLeave
      Caption " "
    PageExEnd

    Function ExistingInstallPageCreate
      ${If} ${Silent}
      ${OrIf} ${isUpdated}
      ${OrIf} $hasExistingInstall != "1"
        Abort
      ${EndIf}

      ${If} $existingVersion == ""
        StrCpy $existingVersion "existing"
      ${EndIf}

      !insertmacro MUI_HEADER_TEXT "Existing Installation Detected" "${PRODUCT_NAME} ($existingVersion) is already installed on this computer."

      nsDialogs::Create 1018
      Pop $MaintDialog
      ${If} $MaintDialog == error
        Abort
      ${EndIf}

      ${NSD_CreateLabel} 0u 0u 300u 28u "Detected ${PRODUCT_NAME} $existingVersion at:$\r$\n$existingInstallDir"
      Pop $0

      ${NSD_CreateRadioButton} 8u 34u 290u 16u "&Update existing installation to ${PRODUCT_NAME} v${VERSION} (keeps data & settings)"
      Pop $MaintRadioUpdate

      ${NSD_CreateRadioButton} 8u 56u 290u 16u "&Repair / Reinstall ${PRODUCT_NAME} v${VERSION} (refresh files & shortcuts)"
      Pop $MaintRadioRepair

      ${NSD_CreateRadioButton} 8u 78u 290u 16u "&Uninstall ${PRODUCT_NAME} $existingVersion (keeps saved user data)"
      Pop $MaintRadioUninstall

      ${If} $existingVersion == "${VERSION}"
        SendMessage $MaintRadioRepair ${BM_SETCHECK} ${BST_CHECKED} 0
      ${Else}
        SendMessage $MaintRadioUpdate ${BM_SETCHECK} ${BST_CHECKED} 0
      ${EndIf}

      ${NSD_CreateLabel} 0u 106u 300u 28u "Your library metadata, configuration, and saved data in AppData are preserved during Update, Repair, and Uninstall."
      Pop $0

      nsDialogs::Show
    FunctionEnd

    Function ExistingInstallPageLeave
      SendMessage $MaintRadioUninstall ${BM_GETCHECK} 0 0 $0
      ${If} $0 = ${BST_CHECKED}
        MessageBox MB_YESNO|MB_ICONQUESTION "Uninstall ${PRODUCT_NAME} $existingVersion from $existingInstallDir?$\r$\n$\r$\nYour saved configuration and library data will be kept." IDYES proceed_uninstall
        Abort

        proceed_uninstall:
        ${If} ${FileExists} "$existingUninstallerExe"
          InitPluginsDir
          StrCpy $1 "$PLUGINSDIR\maintenance-uninstall.exe"
          ClearErrors
          CopyFiles /SILENT "$existingUninstallerExe" "$1"

          ShowWindow $HWNDPARENT ${SW_HIDE}
          ${If} ${Errors}
            ExecWait '"$existingUninstallerExe" /S /currentuser --updated _?=$existingInstallDir' $2
          ${Else}
            ExecWait '"$1" /S /currentuser --updated _?=$existingInstallDir' $2
          ${EndIf}

          ${If} $2 == 0
            MessageBox MB_OK|MB_ICONINFORMATION "${PRODUCT_NAME} has been uninstalled."
            SetErrorLevel 0
            Quit
          ${Else}
            ShowWindow $HWNDPARENT ${SW_SHOW}
            BringToFront
            MessageBox MB_OK|MB_ICONEXCLAMATION "Uninstaller returned code $2. Close any running instance of ${PRODUCT_NAME} and try again."
            Abort
          ${EndIf}
        ${Else}
          MessageBox MB_OK|MB_ICONEXCLAMATION "Could not locate uninstaller at $existingUninstallerExe."
          Abort
        ${EndIf}
      ${EndIf}

      StrCpy $INSTDIR "$existingInstallDir"
      SendMessage $MaintRadioRepair ${BM_GETCHECK} 0 0 $0
      ${If} $0 = ${BST_CHECKED}
        WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" KeepShortcuts "false"
      ${Else}
        WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" KeepShortcuts "true"
      ${EndIf}
    FunctionEnd
  !macroend
!endif

!macro customInstall
  WriteRegStr SHCTX "${UNINSTALL_REGISTRY_KEY}" "Publisher" "HELIX Origin"
  WriteRegStr SHCTX "${UNINSTALL_REGISTRY_KEY}" "URLInfoAbout" "https://lewdzone-launcher.helix-origin.club/"
  WriteRegStr SHCTX "${UNINSTALL_REGISTRY_KEY}" "HelpLink" "https://github.com/HELIX-Origin-Dev/lewdzone-launcher/issues"
!macroend

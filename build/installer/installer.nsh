; LewdZone Launcher — Custom NSIS Installer Hooks (HELIX-Origin-Dev)
; Ensures clean per-user installation under %LOCALAPPDATA%\Programs\LewdZone Launcher
; and registers Publisher + Docs URL metadata in Windows Add/Remove Programs.

!macro preInit
  SetRegView 64
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\Programs\LewdZone Launcher"
  SetRegView 32
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\Programs\LewdZone Launcher"
!macroend

!macro customInstall
  WriteRegStr SHCTX "${UNINSTALL_REGISTRY_KEY}" "Publisher" "HELIX Origin"
  WriteRegStr SHCTX "${UNINSTALL_REGISTRY_KEY}" "URLInfoAbout" "https://lewdzone-launcher.helix-origin.club/"
  WriteRegStr SHCTX "${UNINSTALL_REGISTRY_KEY}" "HelpLink" "https://github.com/HELIX-Origin-Dev/lewdzone-launcher/issues"
!macroend

; Real NSIS fixture shares the actual desktop installation policy. Only tiny
; test payloads and explicitly supplied unique test registry/shortcut paths.
Unicode true
!define INSTALL_KIND "desktop"
!macro BannerExtractDesktop
  !ifdef FAIL_EXIT
    SetErrorLevel ${FAIL_EXIT}
    Quit
  !endif
  File /oname=barbelo-horde.exe "${DESKTOP_PAYLOAD}"
!macroend
!include "${OWNERSHIP_INCLUDE}"

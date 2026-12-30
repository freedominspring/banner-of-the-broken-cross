Unicode true
; Banner combined setup. Shared Oct 14 ownership and instance policy.
!define INSTALL_KIND "combined"
!define /ifndef INSTALL_ROOT "$LOCALAPPDATA\Banner of the Broken Cross Components"
!ifndef WEB_MANIFEST
  !error "WEB_MANIFEST is required (format:1 relative path/size/SHA-256 files)"
!endif
!ifndef OWNERSHIP_INCLUDE
  !error "OWNERSHIP_INCLUDE is required (absolute path to install-policy.nsh)"
!endif
!include "${OWNERSHIP_INCLUDE}"

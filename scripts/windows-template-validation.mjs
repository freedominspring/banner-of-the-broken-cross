// Validate Tauri's real Handlebars output, not a regex approximation of it.
// A single backslash before {{ escapes the field in Rust Handlebars. NSIS
// overrides in tiny fixtures previously hid malformed default paths/keys.
export function validateRenderedDesktopTemplate(text, version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) throw Error('Invalid expected template version');
  if (/\{\{|\}\}/.test(text)) throw Error('Unexpanded Handlebars field in actual desktop installer');
  const required = [
    `!define APP_VERSION "${version}"`,
    '!define PRODUCT_NAME "Banner of the Broken Cross"',
    '!define BUNDLEID "com.barbelo.horde"',
    '!define /ifndef INSTALL_ROOT "$LOCALAPPDATA\\${PRODUCT_NAME}"',
    '!define /ifndef COMPONENT_KEY "Software\\${PUBLISHER}\\${PRODUCT_NAME}\\DesktopSetup"',
    '!define /ifndef DESKTOP_KEY "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PRODUCT_NAME}"',
    '!include "${OWNERSHIP_INCLUDE}"',
  ];
  for (const line of required) if (!text.split(/\r?\n/).includes(line)) throw Error('Unexpected actual desktop template field: ' + line);
  const directories = text.match(/^\s*CreateDirectory "\$INSTDIR\\[^"\r\n]+"\s*$/gm) ?? [];
  if (!directories.length) throw Error('Actual desktop runtime directory mapping is absent');
  return {passed:true,version,resourceDirectoryCount:directories.length,unexpandedFields:0};
}

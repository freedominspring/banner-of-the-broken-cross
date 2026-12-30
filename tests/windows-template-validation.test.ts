import {describe,it,expect} from 'vitest';
import {validateRenderedDesktopTemplate} from '../scripts/windows-template-validation.mjs';
const {readFileSync}=await import('node:'+'fs') as {readFileSync(path:URL,encoding:string):string};
const good = (version='0.26.2') => [
  `!define APP_VERSION "${version}"`,
  '!define PRODUCT_NAME "Banner of the Broken Cross"',
  '!define BUNDLEID "com.barbelo.horde"',
  '!define /ifndef INSTALL_ROOT "$LOCALAPPDATA\\${PRODUCT_NAME}"',
  '!define /ifndef COMPONENT_KEY "Software\\${PUBLISHER}\\${PRODUCT_NAME}\\DesktopSetup"',
  '!define /ifndef DESKTOP_KEY "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PRODUCT_NAME}"',
  '!include "${OWNERSHIP_INCLUDE}"',
  'CreateDirectory "$INSTDIR\\native-runtime"',
].join('\n');
describe('actual Tauri desktop template output',()=>{
  it('accepts correctly rendered roots, keys, version and nested runtime directories',()=>{
    expect(validateRenderedDesktopTemplate(good(),'0.26.2')).toEqual({passed:true,version:'0.26.2',resourceDirectoryCount:1,unexpandedFields:0});
    expect(validateRenderedDesktopTemplate(good().replaceAll('\n','\r\n'),'0.26.2').passed).toBe(true);
  });
  it.each([
    '!define /ifndef INSTALL_ROOT "$LOCALAPPDATA{{product_name}}"',
    '!define /ifndef DESKTOP_KEY "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall{{product_name}}"',
    'CreateDirectory "$INSTDIR{{this}}"',
    'File /a "/oname={{this.[1]}}" "source"',
  ])('refuses actual v0.26.1 literal-field failure: %s',line=>{
    expect(()=>validateRenderedDesktopTemplate(good()+'\n'+line,'0.26.2')).toThrow('Unexpanded Handlebars');
  });
  it('refuses stale versions, changed identity/default keys and missing resource mapping',()=>{
    expect(()=>validateRenderedDesktopTemplate(good('0.26.1'),'0.26.2')).toThrow('Unexpected actual');
    expect(()=>validateRenderedDesktopTemplate(good().replace('com.barbelo.horde','other.game'),'0.26.2')).toThrow('Unexpected actual');
    expect(()=>validateRenderedDesktopTemplate(good().replace('Uninstall\\${PRODUCT_NAME}','UninstallWrong'),'0.26.2')).toThrow('Unexpected actual');
    expect(()=>validateRenderedDesktopTemplate(good().replace('CreateDirectory "$INSTDIR\\native-runtime"',''),'0.26.2')).toThrow('directory mapping');
    expect(()=>validateRenderedDesktopTemplate(good(),'0.26')).toThrow('Invalid expected');
  });
  it('keeps path separators from escaping source-template fields',()=>{
    const source=readFileSync(new URL('../src-tauri/windows/installer.nsi.hbs',import.meta.url),'utf8');
    expect(source).not.toMatch(/(?<!\\)\\\{\{/);
    expect(source).toContain('CreateDirectory "$INSTDIR\\\\{{this}}"');
    expect(source).toContain('INSTALL_ROOT "$LOCALAPPDATA\\${PRODUCT_NAME}"');
  });
});

// Compiled Windows ownership helper. No PowerShell host or execution-policy change.
// Preserve the manifest, instance, reparse, modified-file and source-retention
// contract of install-ownership.ps1, which remains as historical source.
using System;
using System.IO;
using System.Linq;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

public static class BannerOwnership {
    const string Product = "Banner of the Broken Cross", ReceiptName = ".banner-ownership.json";
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 128 };
    static readonly Dictionary<string,string> Args = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
    static string Mode, Root, Component, Instance, Release;
    static string A(string key, string fallback = "") { string value; return Args.TryGetValue(key, out value) ? value : fallback; }
    static bool Equal(string a, string b) { return string.Equals(a,b,StringComparison.OrdinalIgnoreCase); }
    static bool Exists(string p) { return File.Exists(p) || Directory.Exists(p); }
    static void Need(bool valid, string message) { if (!valid) throw new InvalidOperationException(message); }
    static bool StrictVersion(string version) { Version parsed; return Regex.IsMatch(version ?? "", @"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$") && Version.TryParse(version,out parsed); }
    static string S(Dictionary<string,object> d, string k) { object value; return d.TryGetValue(k,out value) ? value as string : null; }
    static Dictionary<string,object> Object(object value) { var d=value as Dictionary<string,object>; Need(d!=null,"Expected JSON object."); return d; }
    static Dictionary<string,object> Read(string path) { NoReparse(path); return Object(Json.DeserializeObject(File.ReadAllText(path,Encoding.UTF8))); }
    static void Write(string path, object data) { NoReparse(path); File.WriteAllText(path,Json.Serialize(data),new UTF8Encoding(false)); }
    static void Result(string value) { if(A("ResultFile")!="") { NoReparse(A("ResultFile")); File.WriteAllText(A("ResultFile"),value,new UTF8Encoding(false)); } }
    static void InstanceCheck() { Need(Regex.IsMatch(Instance,@"^[a-z0-9][a-z0-9-]{0,63}$"),"Invalid installation instance ID."); }
    [StructLayout(LayoutKind.Sequential)] struct AttributeTag { public uint Attributes, Tag; }
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern SafeFileHandle CreateFile(string name,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool GetFileInformationByHandleEx(SafeFileHandle handle,int infoClass,out AttributeTag info,uint size);
    public static bool IsCloudTag(uint tag) { return (tag & 0xFFFF0FFFU)==0x9000001AU && (tag & 0x20000000U)==0; }
    static bool Cloud(string path) {
        using(var handle=CreateFile(path,0x80,7,IntPtr.Zero,3,0x02200000,IntPtr.Zero)) {
            if(handle.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
            AttributeTag info;
            if(!GetFileInformationByHandleEx(handle,9,out info,8)) throw new Win32Exception(Marshal.GetLastWin32Error());
            return (info.Attributes & 0x400U)!=0 && IsCloudTag(info.Tag);
        }
    }
    public static void NoReparse(string path) {
        Need(!string.IsNullOrEmpty(path),"A filesystem path is required.");
        for(var p=Path.GetFullPath(path);!string.IsNullOrEmpty(p);p=Path.GetDirectoryName(p)) {
            FileAttributes attributes;
            try { attributes=File.GetAttributes(p); } catch(FileNotFoundException) { continue; } catch(DirectoryNotFoundException) { continue; }
            Need((attributes & FileAttributes.ReparsePoint)==0 || Cloud(p),"Reparse point / symlink rejected: "+p);
        }
    }
    static string SafeRoot(string path, bool identity=true) {
        Need(Regex.IsMatch(path ?? "",@"^[A-Za-z]:[\\/]") && !Regex.IsMatch(path,@"[""*?<>|]") && !path.Substring(2).Contains(":"),"An absolute local installation folder is required.");
        Need(!Regex.IsMatch(path,@"(^|[\\/])\.\.?([\\/]|$)"),"Relative traversal in installation folder.");
        string full=Path.GetFullPath(path).TrimEnd('\\','/');
        var blocked=new List<string>{Path.GetPathRoot(full).TrimEnd('\\'), Environment.GetEnvironmentVariable("USERPROFILE"),Path.GetDirectoryName(Environment.GetEnvironmentVariable("USERPROFILE")),Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),Environment.GetFolderPath(Environment.SpecialFolder.Desktop),Environment.GetFolderPath(Environment.SpecialFolder.StartMenu)};
        foreach(string key in new[]{"PUBLIC","WINDIR","ProgramFiles","ProgramFiles(x86)","ProgramData","APPDATA","LOCALAPPDATA","TEMP","OneDrive"}) blocked.Add(Environment.GetEnvironmentVariable(key));
        Need(!blocked.Any(x=>!string.IsNullOrEmpty(x)&&Equal(full,x.TrimEnd('\\','/'))),"Broad/protected folder rejected: "+full);
        string windows=Environment.GetEnvironmentVariable("WINDIR");
        Need(string.IsNullOrEmpty(windows)||!full.StartsWith(windows.TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase),"Windows folder rejected.");
        NoReparse(full);
        for(string p=full;!string.IsNullOrEmpty(p);p=Path.GetDirectoryName(p)) {
            Need(Mode=="package" || !Exists(Path.Combine(p,".git")),"Development tree rejected.");
            string marker=Path.Combine(p,"install-instance.json");
            if(identity && Mode!="instance" && Exists(marker)) Need(S(Read(marker),"instanceId")==Instance,"Installation folder overlaps another instance.");
        }
        bool sourceReceipt=Component=="source"&&Exists(Path.Combine(full,ReceiptName));
        bool sourceRecord=Component=="source"&&(Mode=="record"||Mode=="package");
        Need(!Exists(Path.Combine(full,".git"))&&(!Exists(Path.Combine(full,"AGENTS.md"))||sourceReceipt||sourceRecord),"Development folder rejected.");
        return full;
    }
    static string SafeFile(string relative) {
        Need(!string.IsNullOrEmpty(relative)&&relative.Length<=240&&!relative.StartsWith("/")&&!Regex.IsMatch(relative,@"[\\:""*?<>|\x00-\x1f]"),"Unsafe owned path: "+relative);
        foreach(string part in relative.Split('/')) {
            Need(part!=""&&part!="."&&part!=".."&&!Regex.IsMatch(part,@"[ .]$")&&!Regex.IsMatch(part,@"^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)",RegexOptions.IgnoreCase),"Unsafe owned path: "+relative);
            Need(!Equal(part,".git")&&(Component=="source"||!Regex.IsMatch(part,@"^(saves?|profiles?|userdata|appdata|source code|project)$",RegexOptions.IgnoreCase)),"User/development path rejected: "+relative);
        }
        string full=Path.GetFullPath(Path.Combine(Root,relative.Replace('/','\\')));
        Need(full.StartsWith(Root+"\\",StringComparison.OrdinalIgnoreCase),"Owned path escapes installation root.");
        NoReparse(full); Need(!Directory.Exists(full),"Owned file is a folder: "+relative); return full;
    }
    static string Hash(string path) { using(var input=File.OpenRead(path)) using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant(); }
    static List<Dictionary<string,object>> Files(Dictionary<string,object> data) {
        object value; Need(data.TryGetValue("files",out value)&&value is object[],"Invalid ownership manifest files.");
        return ((object[])value).Select(Object).ToList();
    }
    static long Size(Dictionary<string,object> entry) {
        object raw; Need(entry.TryGetValue("size",out raw)&&(raw is int||raw is long||raw is decimal||raw is double),"Invalid owned file size.");
        decimal n=Convert.ToDecimal(raw,CultureInfo.InvariantCulture); Need(n>=0&&n<=long.MaxValue&&n==decimal.Floor(n),"Invalid owned file size."); return (long)n;
    }
    static Dictionary<string,object> Check(Dictionary<string,object> data,bool installed) {
        object format; Need(data.TryGetValue("format",out format)&&format is int&&(int)format==1,"Invalid ownership manifest format.");
        if(installed) Need(S(data,"product")==Product&&S(data,"component")==Component&&S(data,"instanceId")==Instance&&Equal(S(data,"root"),Root)&&StrictVersion(S(data,"version")),"Ownership belongs to another installation or has invalid metadata.");
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(var file in Files(data)) {
            string name=S(file,"path"),sha=S(file,"sha256");
            Need(name!=null&&Regex.IsMatch(sha??"",@"^[a-f0-9]{64}$")&&seen.Add(name),"Invalid or duplicate owned file/hash.");
            Size(file); Need(!Equal(name,ReceiptName),"Manifest cannot own itself."); SafeFile(name);
        }
        return data;
    }
    static Dictionary<string,object> Legacy() {
        if(A("LegacyManifest")==""||A("LegacyVersion")=="") return null;
        var d=Read(A("LegacyManifest")); if(S(d,"version")!=A("LegacyVersion")) return null;
        Need(S(d,"product")==null||S(d,"product")==Product,"Unexpected reviewed legacy product.");
        Need(S(d,"component")==null||S(d,"component")== (Component=="combined"?"browser":Component),"Unexpected reviewed legacy component.");
        object files;
        if(Component=="combined") { if(!d.TryGetValue("installerFiles",out files)) files=new object[0]; foreach(object f in (object[])files) Need(S(Object(f),"path")=="uninstall.exe","Legacy root ownership permits only the reviewed combined uninstaller."); }
        else Need(d.TryGetValue("files",out files),"Missing reviewed legacy files.");
        return Check(new Dictionary<string,object>{{"format",d["format"]},{"version",S(d,"version")},{"product",Product},{"component",Component},{"root",Root},{"instanceId",Instance},{"files",files}},true);
    }
    static bool Matches(Dictionary<string,object> file) { string p=SafeFile(S(file,"path")); return File.Exists(p)&&new FileInfo(p).Length==Size(file)&&Hash(p)==S(file,"sha256"); }
    static void VerifyExisting(List<Dictionary<string,object>> files,string message) { foreach(var f in files) { string p=SafeFile(S(f,"path")); Need(!File.Exists(p)||Hash(p)==S(f,"sha256"),message+S(f,"path")); } }
    static void Shortcuts() {
        string path=A("Shortcut"); NoReparse(path); object shell=null,link=null;
        try {
            shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            if(File.Exists(path)||A("Action")!="uninstall"&&A("Action")!="audit") {
                link=shell.GetType().InvokeMember("CreateShortcut",System.Reflection.BindingFlags.InvokeMethod,null,shell,new object[]{path});
                if(File.Exists(path)) {
                    string target=(string)link.GetType().InvokeMember("TargetPath",System.Reflection.BindingFlags.GetProperty,null,link,null);
                    string arguments=(string)link.GetType().InvokeMember("Arguments",System.Reflection.BindingFlags.GetProperty,null,link,null);
                    if(!Equal(target,A("Target"))||arguments!=A("Arguments")) { if(A("Action")=="uninstall") return; throw new InvalidOperationException("Shortcut belongs to another target: "+path); }
                    if(A("Action")=="uninstall") File.Delete(path);
                } else {
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    link.GetType().InvokeMember("TargetPath",System.Reflection.BindingFlags.SetProperty,null,link,new object[]{A("Target")});
                    link.GetType().InvokeMember("Arguments",System.Reflection.BindingFlags.SetProperty,null,link,new object[]{A("Arguments")});
                    link.GetType().InvokeMember("Save",System.Reflection.BindingFlags.InvokeMethod,null,link,null);
                }
            }
        } finally { if(link!=null) Marshal.FinalReleaseComObject(link); if(shell!=null) Marshal.FinalReleaseComObject(shell); }
    }
    static void Port() {
        int port=4173; string marker=Path.Combine(Root,"browser-instance.json"); NoReparse(marker);
        if(Instance!="primary") {
            if(File.Exists(marker)) { var saved=Read(marker); port=Convert.ToInt32(saved["port"]); Need(S(saved,"instanceId")==Instance&&port>=49152&&port<=65535,"Invalid secondary browser port marker."); }
            else {
                var used=new HashSet<int>();
                if(A("RegistryBase")!="") using(var baseKey=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64)) using(var keys=baseKey.OpenSubKey(A("RegistryBase")+"\\Instances")) if(keys!=null) foreach(string name in keys.GetSubKeyNames()) using(var key=keys.OpenSubKey(name)) { int n; if(int.TryParse(Convert.ToString(key.GetValue("BrowserPort")),out n)) used.Add(n); }
                bool allocated=false;
                for(int attempt=0;attempt<100;attempt++) { var listener=new TcpListener(IPAddress.Loopback,0); try { listener.Start(); port=((IPEndPoint)listener.LocalEndpoint).Port; } finally { listener.Stop(); } if(port>=49152&&!used.Contains(port)) { allocated=true; break; } }
                Need(allocated,"Unable to allocate a distinct secondary browser port.");
            }
        }
        Write(marker,new Dictionary<string,object>{{"instanceId",Instance},{"port",port}}); Result(port.ToString(CultureInfo.InvariantCulture));
    }
    static void Run() {
        Mode=A("Mode");Root=A("Root");Component=A("Component");Instance=A("InstanceId","primary");Release=A("Version");
        Need(new[]{"preflight","record","audit","snapshot","package","adopt-reviewed-legacy","preserve-legacy-control","uninstall","root","instance","version","shortcut","port"}.Contains(Mode),"Invalid ownership mode.");
        if(Mode=="version") { Need(StrictVersion(Release),"Invalid registered release version."); return; }
        if(Mode=="instance"&&Instance=="auto") { Result(Guid.NewGuid().ToString("N")); return; }
        InstanceCheck();
        if(Mode=="instance") { if(Root!="") { Root=SafeRoot(Root); string marker=SafeFile("install-instance.json"); if(File.Exists(marker)) { Instance=S(Read(marker),"instanceId"); InstanceCheck(); } Result(Instance); } return; }
        if(Mode=="shortcut") { Shortcuts(); return; }
        Root=SafeRoot(Root);
        if(Mode=="root") {
            if(A("OtherRoot")!="") { string other=SafeRoot(A("OtherRoot"),false); Need(!Equal(Root,other)&&!Root.StartsWith(other+"\\",StringComparison.OrdinalIgnoreCase)&&!other.StartsWith(Root+"\\",StringComparison.OrdinalIgnoreCase),"Installation folder overlaps another instance."); }
            if(A("Action")=="separate"||A("Action")=="fresh") Need(!Directory.Exists(Root)||!Directory.EnumerateFileSystemEntries(Root).Any(),"New installation requires an empty folder; choose a different folder."); return;
        }
        if(Mode=="port") { Port(); return; }
        Need(new[]{"browser","desktop","source","combined"}.Contains(Component),"Invalid ownership component.");
        string receipt=Path.Combine(Root,ReceiptName); NoReparse(receipt);
        var incoming=Mode=="adopt-reviewed-legacy"?new Dictionary<string,object>{{"format",1},{"files",new object[0]}}:Check(Read(A("Manifest")),false);
        if(Release==""&&Mode=="adopt-reviewed-legacy") Release=A("LegacyVersion");
        Need(Mode=="package"||Mode=="snapshot"||StrictVersion(Release),"Installer version is required.");
        var old=File.Exists(receipt)?Check(Read(receipt),true):null; bool fromLegacy=false;
        if(old==null&&Mode!="package"&&Mode!="snapshot") { old=Legacy(); fromLegacy=old!=null; }
        var oldFiles=old==null?new List<Dictionary<string,object>>():Files(old);
        var oldIndex=oldFiles.ToDictionary(x=>S(x,"path"),x=>x,StringComparer.OrdinalIgnoreCase);
        if(Mode=="adopt-reviewed-legacy") {
            Need(fromLegacy,"No matching reviewed legacy ownership for this registered version."); VerifyExisting(oldFiles,"Locally modified legacy file preserved: ");
            string control=SafeFile("uninstall.exe"); if(!oldIndex.ContainsKey("uninstall.exe")&&File.Exists(control)) old["legacyControlPending"]=new Dictionary<string,object>{{"version",S(old,"version")},{"sha256",Hash(control)}};
            Write(receipt,old); return;
        }
        object pendingObject; var pending=old!=null&&old.TryGetValue("legacyControlPending",out pendingObject)?Object(pendingObject):null;
        if(Mode=="preserve-legacy-control") {
            if(!fromLegacy&&pending==null||oldIndex.ContainsKey("uninstall.exe")) return;
            VerifyExisting(oldFiles,"Locally modified legacy file preserved: "); string control=SafeFile("uninstall.exe");
            if(File.Exists(control)) {
                string sha=Hash(control); Need(pending==null||S(pending,"version")==S(old,"version")&&S(pending,"sha256")==sha,"Pending legacy control changed; upgrade refused.");
                string backup=SafeFile("Preserved Files/legacy-uninstall-v"+S(old,"version")+"-"+sha+".exe"); Directory.CreateDirectory(Path.GetDirectoryName(backup));
                if(File.Exists(backup)) Need(Hash(backup)==sha,"Legacy control backup collision."); else File.Copy(control,backup,false);
                Need(Hash(backup)==sha,"Legacy control backup verification failed."); Console.WriteLine("Preserved unknown legacy uninstaller without adopting it: "+backup);
            }
        } else if(Mode=="package") {
            var expected=Files(incoming).ToDictionary(x=>S(x,"path"),x=>x,StringComparer.OrdinalIgnoreCase); int count=0; var folders=new Stack<string>(); folders.Push(Root);
            while(folders.Count>0) foreach(string p in Directory.EnumerateFileSystemEntries(folders.Pop())) {
                NoReparse(p); if(Directory.Exists(p)) { folders.Push(p); continue; }
                string relative=p.Substring(Root.Length+1).Replace('\\','/'); SafeFile(relative);
                Need(expected.ContainsKey(relative)&&Matches(expected[relative]),"Unmanifested or mismatched package file: "+relative); count++;
            }
            Need(count==expected.Count,"Missing package files.");
        } else if(Mode=="snapshot") {
            var matching=new List<object>(); var modified=new List<string>(); var missing=new List<string>();
            foreach(var f in Files(incoming)) { string p=SafeFile(S(f,"path")); if(!File.Exists(p)) missing.Add(S(f,"path")); else if(Hash(p)==S(f,"sha256")) matching.Add(f); else modified.Add(S(f,"path")); }
            Write(A("ResultFile"),new Dictionary<string,object>{{"format",1},{"files",matching},{"modified",modified},{"missing",missing}});
        } else if(Mode=="preflight") {
            Need(old==null||new Version(S(old,"version"))<=new Version(Release),"Newer owned payload installed; downgrade refused."); VerifyExisting(oldFiles,"Locally modified file preserved; upgrade refused: ");
            foreach(var f in Files(incoming)) { string p=SafeFile(S(f,"path")); Need(!File.Exists(p)||oldIndex.ContainsKey(S(f,"path"))||Hash(p)==S(f,"sha256"),"Unowned/legacy file preserved; upgrade refused: "+S(f,"path")); }
            foreach(string name in Component=="desktop"||Component=="combined"?new[]{"install-instance.json","uninstall.exe"}:Component=="browser"?new[]{"browser-instance.json"}:new string[0]) {
                string p=SafeFile(name); if(!File.Exists(p)||oldIndex.ContainsKey(name)) continue;
                if(name=="uninstall.exe"&&(fromLegacy||pending!=null&&S(pending,"sha256")==Hash(p))) continue;
                throw new InvalidOperationException("Unowned installer metadata preserved: "+name);
            }
        } else if(Mode=="record") {
            var entries=Files(incoming); foreach(var f in entries) Need(Matches(f),"Extracted payload hash/size mismatch: "+S(f,"path"));
            foreach(string name in Component=="desktop"||Component=="combined"?new[]{"install-instance.json","uninstall.exe"}:Component=="browser"?new[]{"browser-instance.json"}:new string[0]) {
                string p=SafeFile(name); Need(File.Exists(p),"Missing installer metadata: "+name); entries.RemoveAll(x=>S(x,"path")==name);
                entries.Add(new Dictionary<string,object>{{"path",name},{"size",new FileInfo(p).Length},{"sha256",Hash(p)}});
            }
            var names=new HashSet<string>(entries.Select(x=>S(x,"path")),StringComparer.OrdinalIgnoreCase); entries.AddRange(oldFiles.Where(x=>!names.Contains(S(x,"path"))));
            Directory.CreateDirectory(Root); Write(receipt,new Dictionary<string,object>{{"format",1},{"product",Product},{"component",Component},{"version",Release},{"root",Root},{"instanceId",Instance},{"files",entries}});
        } else if(Mode=="uninstall") {
            if(Component=="source") return;
            var allowed=Component=="desktop"?new[]{A("LegacyMain","barbelo-horde.exe")}:Component=="browser"?new[]{"index.html","start-browser.cmd","version.json"}:new string[0];
            var entries=old!=null?oldFiles:Files(incoming).Where(x=>allowed.Contains(S(x,"path"))).ToList(); var deletions=new List<string>();
            if(old==null) Console.WriteLine("Legacy ownership is unavailable. Only unchanged reviewed entry points are removed; unproven files are retained.");
            foreach(var f in entries) { string p=SafeFile(S(f,"path")); if(File.Exists(p)) { if(Hash(p)==S(f,"sha256")) deletions.Add(p); else Console.WriteLine("Retained modified file: "+S(f,"path")); } }
            foreach(string p in deletions) File.Delete(p);
            if(old!=null&&!entries.Any(x=>Exists(SafeFile(S(x,"path"))))) File.Delete(receipt);
        }
    }
    [STAThread] public static int Main(string[] args) {
        try {
            Need(args.Length%2==0,"Named parameter/value pairs required.");
            var names=new HashSet<string>(new[]{"Mode","Root","Manifest","Component","InstanceId","Version","Action","ResultFile","Shortcut","Target","Arguments","LegacyMain","RegistryBase","OtherRoot","LegacyManifest","LegacyVersion"},StringComparer.OrdinalIgnoreCase);
            for(int i=0;i<args.Length;i+=2) { string name=args[i].TrimStart('-'); Need(args[i].StartsWith("-")&&names.Contains(name)&&!Args.ContainsKey(name),"Unknown or repeated ownership argument."); Args.Add(name,args[i+1]); }
            Run(); return 0;
        } catch(Exception error) { string message=error.GetBaseException().Message; try { Result(message); } catch { } Console.Error.WriteLine(message); return 5; }
    }
}

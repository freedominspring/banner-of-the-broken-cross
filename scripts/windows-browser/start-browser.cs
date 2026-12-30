// Loopback-only static game server and normal default-browser launcher.
// Independent compiled implementation; no PowerShell policy changes or Python dependency.
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Diagnostics;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

public static class BannerBrowser {
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
    static string Root,Instance,Release,Token; static int Port;
    static string Hash(string s) { using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(s))).Replace("-","").ToLowerInvariant(); }
    static Dictionary<string,object> Read(string path) { BannerOwnership.NoReparse(path); return (Dictionary<string,object>)Json.DeserializeObject(File.ReadAllText(path)); }
    static void Load(string folder) {
        Root=Path.GetFullPath(folder).TrimEnd('\\'); BannerOwnership.NoReparse(Root);
        var identity=Read(Path.Combine(Root,"browser-instance.json")); var version=Read(Path.Combine(Root,"version.json"));
        Instance=(string)identity["instanceId"]; Port=Convert.ToInt32(identity["port"]); Release=(string)version["version"];
        if(!System.Text.RegularExpressions.Regex.IsMatch(Instance,@"^[a-z0-9][a-z0-9-]{0,63}$")||
           Instance=="primary"&&Port!=4173||Instance!="primary"&&(Port<49152||Port>65535)||(string)version["product"]!="Banner of the Broken Cross") throw new Exception("Invalid browser installation identity or port.");
        Token=Hash(Root.ToLowerInvariant()+"\n"+Instance+"\n"+Release);
    }
    static bool OurServer() {
        try { var request=(HttpWebRequest)WebRequest.Create("http://127.0.0.1:"+Port+"/version.json"); request.Proxy=null; request.Timeout=1500;
            using(var response=(HttpWebResponse)request.GetResponse()) using(var reader=new StreamReader(response.GetResponseStream())) {
                var data=(Dictionary<string,object>)Json.DeserializeObject(reader.ReadToEnd());
                return response.Headers["X-Banner-Root"]==Token&&(string)data["product"]=="Banner of the Broken Cross"&&(string)data["version"]==Release;
            }
        } catch { return false; }
    }
    static string Mime(string p) {
        switch(Path.GetExtension(p).ToLowerInvariant()) {
            case ".html":return "text/html; charset=utf-8"; case ".js":case ".mjs":return "text/javascript; charset=utf-8"; case ".css":return "text/css; charset=utf-8";
            case ".json":case ".map":return "application/json"; case ".png":return "image/png";case ".webp":return "image/webp";case ".jpg":case ".jpeg":return "image/jpeg";
            case ".svg":return "image/svg+xml";case ".ico":return "image/x-icon";case ".ogg":return "audio/ogg";case ".mp3":return "audio/mpeg";case ".wav":return "audio/wav";
            case ".wasm":return "application/wasm";case ".woff2":return "font/woff2";default:return "application/octet-stream";
        }
    }
    static void Reply(NetworkStream stream,int code,string message) { byte[] body=Encoding.UTF8.GetBytes(message); byte[] head=Encoding.ASCII.GetBytes("HTTP/1.1 "+code+" "+message+"\r\nConnection: close\r\nContent-Length: "+body.Length+"\r\n\r\n");stream.Write(head,0,head.Length);stream.Write(body,0,body.Length); }
    static void ServeClient(TcpClient client) {
        using(client) try { client.ReceiveTimeout=5000;client.SendTimeout=10000;
            using(var stream=client.GetStream()) {
                var header=new List<byte>();int value;
                while(header.Count<16384&&(value=stream.ReadByte())>=0) { header.Add((byte)value);int n=header.Count;if(n>=4&&header[n-4]==13&&header[n-3]==10&&header[n-2]==13&&header[n-1]==10)break; }
                string[] request=Encoding.ASCII.GetString(header.ToArray()).Split(new[]{"\r\n"},StringSplitOptions.None)[0].Split(' ');
                if(request.Length!=3||(request[0]!="GET"&&request[0]!="HEAD")||!request[1].StartsWith("/")) { Reply(stream,400,"Bad Request");return; }
                string path=Uri.UnescapeDataString(request[1].Split('?')[0]);
                if(path=="/")path="/index.html";
                if(path.Contains("\\")||path.Contains(":")||path.Contains("\0")) {Reply(stream,403,"Forbidden");return;}
                string file=Path.GetFullPath(Path.Combine(Root,path.Substring(1).Replace('/','\\')));
                if(!file.StartsWith(Root+"\\",StringComparison.OrdinalIgnoreCase)) {Reply(stream,403,"Forbidden");return;}
                BannerOwnership.NoReparse(file);
                if(!File.Exists(file)) {Reply(stream,404,"Not Found");return;}
                using(var input=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read)) {
                    byte[] head=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: "+input.Length+"\r\nContent-Type: "+Mime(file)+"\r\nX-Content-Type-Options: nosniff\r\nX-Banner-Root: "+Token+"\r\nCache-Control: no-cache\r\n\r\n");stream.Write(head,0,head.Length);if(request[0]=="GET")input.CopyTo(stream,65536);
                }
            }
        } catch(IOException) { } catch(SocketException) { } catch(Exception error) { Console.Error.WriteLine(error.Message); }
    }
    static void Serve() {
        var listener=new TcpListener(IPAddress.Loopback,Port);listener.Start();
        var slots=new SemaphoreSlim(16);
        // An owned test can request normal shutdown via redirected stdin. Normal
        // installed launch has no redirected input and keeps serving its copy.
        bool test=Environment.GetEnvironmentVariable("BANNER_BROWSER_TEST")=="1";
        if(test) Task.Run(()=>{Console.ReadLine();listener.Stop();});
        try { while(true) { var client=listener.AcceptTcpClient();slots.Wait();Task.Run(()=>{try {ServeClient(client);}finally{slots.Release();}}); } } catch(SocketException) { if(!test)throw; } finally {listener.Stop();}
    }
    [STAThread] public static int Main(string[] args) {
        try {
            bool serve=args.Length==2&&args[0]=="--serve"; Load(serve?args[1]:AppDomain.CurrentDomain.BaseDirectory);
            if(serve) { Serve();return 0; }
            if(args.Length!=0)throw new Exception("Unexpected browser launcher arguments.");
            if(!OurServer()) {
                var probe=new TcpListener(IPAddress.Loopback,Port);
                try {probe.Start();}catch(SocketException){throw new Exception("Port "+Port+" belongs to another or outdated server. Close that server before starting this game copy; no other program was stopped.");}finally{probe.Stop();}
                Process.Start(new ProcessStartInfo {FileName=System.Reflection.Assembly.GetExecutingAssembly().Location,Arguments="--serve \""+Root+"\"",UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden});
                bool ready=false;for(int n=0;n<15;n++) {if(OurServer()){ready=true;break;}Thread.Sleep(200);}if(!ready)throw new Exception("The game server did not start at its registered address.");
            }
            Process.Start(new ProcessStartInfo("http://127.0.0.1:"+Port+"/"){UseShellExecute=true});return 0;
        }catch(Exception error){Console.Error.WriteLine(error.GetBaseException().Message);return 1;}
    }
}

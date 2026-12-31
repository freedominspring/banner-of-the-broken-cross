package com.barbelo.horde.android;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ActivityManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.hardware.input.InputManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import android.util.SparseArray;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;

/** Offline shared game, native controller backend and landscape presentation.
 * No network permission, remote pages, file-URL privileges or remote JS bridge. */
public class MainActivity extends Activity implements InputManager.InputDeviceListener {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private WebView web;
    private static final int EXPORT_PROFILE = 82, IMPORT_PROFILE = 83;
    private final java.util.concurrent.atomic.AtomicReference<String> exporting = new java.util.concurrent.atomic.AtomicReference<>();
    private android.webkit.ValueCallback<Uri[]> importing;
    private GameStorage storage;
    private long lastStorageWarning;
    private boolean ready, motionQueued;
    private InputManager inputs;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final SparseArray<Controller> controllers = new SparseArray<>();
    private static final class Controller {
        final int deviceId, index; final String name;
        final float[] buttons = new float[17], digital = new float[17], axes = new float[4];
        Controller(int deviceId, int index, String name) { this.deviceId=deviceId; this.index=index; this.name=name; }
    }
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        storage=new GameStorage(getSharedPreferences("banner_profile_storage_v1",MODE_PRIVATE));
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setPreferMinimalPostProcessing(true);
        web = new WebView(this); web.setBackgroundColor(Color.BLACK);
        WebSettings settings=web.getSettings(); settings.setJavaScriptEnabled(true); settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false); settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false); settings.setSupportZoom(false);
        settings.setTextZoom(100); settings.setDatabaseEnabled(true);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        final WebViewAssetLoader assets=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClientCompat() {
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Android may reclaim a renderer on a low-memory phone. Never
                // reuse its invalid WebView or clear saved profile storage.
                ready=false; clearControllerState(); ui.removeCallbacksAndMessages(null); motionQueued=false;
                if(view.getParent() instanceof ViewGroup)((ViewGroup)view.getParent()).removeView(view);
                if(web==view)web=null; view.destroy();
                if(!isFinishing()&&!isDestroyed())new AlertDialog.Builder(MainActivity.this)
                    .setTitle(detail.didCrash()?"Game renderer stopped":"Not enough memory")
                    .setMessage("Your last saved profiles and campaign checkpoint are kept. The current match has ended. Close other heavy apps before restarting.")
                    .setCancelable(false).setNegativeButton("Exit",(dialog,which)->finish())
                    .setPositiveButton("Restart",(dialog,which)->recreate()).show();
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url=request.getUrl();
                if ("https".equals(url.getScheme()) && "appassets.androidplatform.net".equals(url.getHost())) {
                    WebResourceResponse response=assets.shouldInterceptRequest(url); if(response!=null)return response;
                }
                return new WebResourceResponse("text/plain","utf-8",404,"Not Found",java.util.Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url=request.getUrl();
                if ("https".equals(url.getScheme()) && "appassets.androidplatform.net".equals(url.getHost()) && url.getPath()!=null && url.getPath().startsWith("/assets/")) return false;
                if(request.hasGesture() && ("https".equals(url.getScheme()) || "http".equals(url.getScheme()))) try { startActivity(new Intent(Intent.ACTION_VIEW,url)); } catch(Exception ignored) {}
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage message) { if(BuildConfig.DEBUG)Log.d("BrokenCrossWeb",message.message());return true; }
            @Override public boolean onShowFileChooser(WebView view, android.webkit.ValueCallback<Uri[]> result, FileChooserParams params) {
                if(importing!=null || params.getMode()!=FileChooserParams.MODE_OPEN || view.getUrl()==null || !view.getUrl().startsWith(ORIGIN+"/assets/"))return false;
                importing=result;
                Intent open=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain");
                try { startActivityForResult(open,IMPORT_PROFILE); }
                catch(Exception unavailable){ importing=null;result.onReceiveValue(null); }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
        });
        web.addJavascriptInterface(new Bridge(),"BrokenCrossAndroid"); setContentView(web); immersive();
        // Android 13+ system Back is dispatched through this callback, not
        // reliably as KEYCODE_BACK to a focused WebView. Keep one shared route.
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,()->event("back",false));
        web.setOnApplyWindowInsetsListener((view,insets)->{sendInsets(insets);return insets;});
        inputs=(InputManager)getSystemService(Context.INPUT_SERVICE); inputs.registerInputDeviceListener(this,ui);
        for(int id:InputDevice.getDeviceIds()) onInputDeviceAdded(id);
        // Only an isolated debug APK accepts test scene URLs, never a release build.
        String query=BuildConfig.DEBUG?getIntent().getStringExtra("test_query"):null;
        if(query!=null && !query.matches("[A-Za-z0-9%&=+._,-]{0,250}"))query=null;
        web.loadUrl(ORIGIN+"/assets/index.html"+(query==null?"":"?"+query));
    }
    private void exportResult(String status) {
        exporting.set(null);
        try { send(new JSONObject().put("type","profileExport").put("status",status)); } catch(Exception ignored){}
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        Uri uri=data==null?null:data.getData();
        boolean selected=result==RESULT_OK && uri!=null && "content".equals(uri.getScheme());
        if(request==IMPORT_PROFILE && importing!=null) {
            android.webkit.ValueCallback<Uri[]> callback=importing; importing=null;
            callback.onReceiveValue(selected?new Uri[]{uri}:null);
        } else if(request==EXPORT_PROFILE) {
            String code=exporting.get();
            if(code==null || !selected){exportResult(result==RESULT_CANCELED?"cancelled":"failed");return;}
            // Only write to the document just chosen by the player. No storage permission.
            new Thread(()->{
                try(java.io.OutputStream stream=getContentResolver().openOutputStream(uri,"wt")){
                    if(stream==null)throw new java.io.IOException();
                    stream.write(code.getBytes(StandardCharsets.US_ASCII));
                } catch(Exception failure){ui.post(()->exportResult("failed"));return;}
                ui.post(()->exportResult("saved"));
            },"BannerProfileExport").start();
        }
    }
    private void immersive() {
        if(Build.VERSION.SDK_INT>=30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c=getWindow().getInsetsController();
            if(c!=null){c.hide(WindowInsets.Type.systemBars());c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);}
        } else web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    private void send(JSONObject message) {
        if(!ready || web==null)return;
        web.evaluateJavascript("window.__BARBELO_ANDROID_EVENT__&&window.__BARBELO_ANDROID_EVENT__("+message+")",null);
    }
    private void event(String type, boolean paused) {
        try { JSONObject message=new JSONObject().put("type",type); if("lifecycle".equals(type))message.put("paused",paused);send(message); }catch(Exception ignored){}
    }
    private void sendInsets(WindowInsets insets) {
        if(insets==null)return;
        int top=insets.getSystemWindowInsetTop(),right=insets.getSystemWindowInsetRight(),bottom=insets.getSystemWindowInsetBottom(),left=insets.getSystemWindowInsetLeft();
        if(Build.VERSION.SDK_INT>=30){android.graphics.Insets i=insets.getInsets(WindowInsets.Type.displayCutout());top=i.top;right=i.right;bottom=i.bottom;left=i.left;}
        float density=getResources().getDisplayMetrics().density;
        try {send(new JSONObject().put("type","insets").put("insets",new JSONArray(new float[]{top/density,right/density,bottom/density,left/density})));}catch(Exception ignored){}
    }
    private boolean isController(InputDevice device) { if(device==null)return false;int source=device.getSources();return (source&InputDevice.SOURCE_GAMEPAD)==InputDevice.SOURCE_GAMEPAD || (source&InputDevice.SOURCE_JOYSTICK)==InputDevice.SOURCE_JOYSTICK; }
    private Controller controller(int id, String testName) {
        Controller existing=controllers.get(id);if(existing!=null)return existing;
        InputDevice device=InputDevice.getDevice(id);if(testName==null&&!isController(device))return null;
        boolean[] used=new boolean[4];for(int i=0;i<controllers.size();i++)used[controllers.valueAt(i).index]=true;
        int slot=0;while(slot<4&&used[slot])slot++;if(slot==4)return null;
        String name=testName!=null?testName:device.getName()+" ("+String.format(java.util.Locale.ROOT,"%04x:%04x",device.getVendorId()&0xffff,device.getProductId()&0xffff)+")";
        Controller created=new Controller(id,slot,name);controllers.put(id,created);return created;
    }
    private void refreshControllers() {
        // Input callbacks can be missed while backgrounded. Retain stable slots
        // for surviving devices, remove disconnected ones before assigning new.
        for(int i=controllers.size()-1;i>=0;i--){int id=controllers.keyAt(i);if(id<0&&BuildConfig.DEBUG)continue;if(!isController(InputDevice.getDevice(id)))controllers.removeAt(i);}
        for(int id:InputDevice.getDeviceIds())if(isController(InputDevice.getDevice(id)))controller(id,null);
    }
    private void sendPads() {
        motionQueued=false;
        try { JSONArray pads=new JSONArray();for(int i=0;i<controllers.size();i++){
            Controller c=controllers.valueAt(i);pads.put(new JSONObject().put("index",c.index).put("id",c.name).put("connected",true).put("buttons",new JSONArray(c.buttons)).put("axes",new JSONArray(c.axes)));
        }send(new JSONObject().put("type","pads").put("pads",pads));}catch(Exception ignored){}
    }
    private void motionPads() { if(!motionQueued){motionQueued=true;ui.postDelayed(this::sendPads,16);} }
    @Override public void onInputDeviceAdded(int id) { if(controller(id,null)!=null)sendPads(); }
    @Override public void onInputDeviceChanged(int id) { onInputDeviceAdded(id); }
    @Override public void onInputDeviceRemoved(int id) { controllers.remove(id);sendPads(); }
    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        Controller c=controller(event.getDeviceId(),null);
        if(c!=null){int index=ControllerMapping.button(event.getKeyCode());if(index>=0){float value=event.getAction()==KeyEvent.ACTION_UP?0:1;c.digital[index]=value;c.buttons[index]=value;sendPads();return true;}}
        if(event.getKeyCode()==KeyEvent.KEYCODE_BACK){if(event.getAction()==KeyEvent.ACTION_UP)event("back",false);return true;}
        return super.dispatchKeyEvent(event);
    }
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed(){event("back",false);}
    private float axis(MotionEvent event,InputDevice device,int axis) {
        InputDevice.MotionRange range=device.getMotionRange(axis,event.getSource());return range==null?0:ControllerMapping.axis(event.getAxisValue(axis),range.getFlat());
    }
    private float trigger(MotionEvent event,InputDevice device,int preferred,int fallback) {
        InputDevice.MotionRange r=device.getMotionRange(preferred,event.getSource());int code=preferred;
        if(r==null){r=device.getMotionRange(fallback,event.getSource());code=fallback;}
        return r==null?0:ControllerMapping.trigger(event.getAxisValue(code),r.getMin(),r.getMax());
    }
    @Override public boolean dispatchGenericMotionEvent(MotionEvent event) {
        InputDevice device=event.getDevice();if(isController(device)&&event.getAction()==MotionEvent.ACTION_MOVE){Controller c=controller(device.getId(),null);if(c==null)return true;
            c.axes[0]=axis(event,device,MotionEvent.AXIS_X);c.axes[1]=axis(event,device,MotionEvent.AXIS_Y);
            c.axes[2]=axis(event,device,device.getMotionRange(MotionEvent.AXIS_Z,event.getSource())!=null?MotionEvent.AXIS_Z:MotionEvent.AXIS_RX);
            c.axes[3]=axis(event,device,device.getMotionRange(MotionEvent.AXIS_RZ,event.getSource())!=null?MotionEvent.AXIS_RZ:MotionEvent.AXIS_RY);
            c.buttons[6]=Math.max(c.digital[6],trigger(event,device,MotionEvent.AXIS_LTRIGGER,MotionEvent.AXIS_BRAKE));c.buttons[7]=Math.max(c.digital[7],trigger(event,device,MotionEvent.AXIS_RTRIGGER,MotionEvent.AXIS_GAS));
            float hx=axis(event,device,MotionEvent.AXIS_HAT_X),hy=axis(event,device,MotionEvent.AXIS_HAT_Y);
            c.buttons[12]=Math.max(c.digital[12],hy<-.5?1:0);c.buttons[13]=Math.max(c.digital[13],hy>.5?1:0);c.buttons[14]=Math.max(c.digital[14],hx<-.5?1:0);c.buttons[15]=Math.max(c.digital[15],hx>.5?1:0);
            motionPads();return true;
        }return super.dispatchGenericMotionEvent(event);
    }
    private void clearControllerState(){for(int i=0;i<controllers.size();i++){java.util.Arrays.fill(controllers.valueAt(i).buttons,0);java.util.Arrays.fill(controllers.valueAt(i).digital,0);java.util.Arrays.fill(controllers.valueAt(i).axes,0);}}
    @Override public void onWindowFocusChanged(boolean focused){super.onWindowFocusChanged(focused);if(web!=null){clearControllerState();if(focused)immersive();event("lifecycle",!focused);sendPads();}}
    @Override protected void onPause(){event("lifecycle",true);clearControllerState();sendPads();if(web!=null)web.onPause();super.onPause();}
    @Override protected void onResume(){super.onResume();if(web!=null){web.onResume();immersive();refreshControllers();clearControllerState();sendPads();event("lifecycle",false);}}
    @Override protected void onDestroy(){ready=false;if(inputs!=null)inputs.unregisterInputDeviceListener(this);ui.removeCallbacksAndMessages(null);if(web!=null){web.removeJavascriptInterface("BrokenCrossAndroid");web.destroy();web=null;}super.onDestroy();}
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);if(!BuildConfig.DEBUG)return;String test=intent.getStringExtra("test_controller");if(test==null)return;applyDebugController(test);}
    private void applyDebugController(String test){if(!BuildConfig.DEBUG)return;
        try{JSONObject packet=new JSONObject(test);int id=packet.optInt("device",-100);if(packet.optBoolean("disconnect")){controllers.remove(id);sendPads();return;}Controller c=controller(id,packet.optString("name","Xbox controller (Android test)"));if(c==null)return;JSONArray buttons=packet.optJSONArray("buttons"),axes=packet.optJSONArray("axes");for(int i=0;i<17;i++)c.buttons[i]=buttons!=null?(float)Math.max(0,Math.min(1,buttons.optDouble(i,0))):0;for(int i=0;i<4;i++)c.axes[i]=axes!=null?ControllerMapping.axis((float)axes.optDouble(i,0),0):0;sendPads();}catch(Exception e){Log.e("BrokenCrossTest","Invalid test controller packet",e);}
    }
    public final class Bridge {
        @JavascriptInterface public String readStorage(){return storage.snapshot();}
        private boolean storageResult(boolean success){
            if(!success&&(lastStorageWarning==0||android.os.SystemClock.elapsedRealtime()-lastStorageWarning>30000)){
                lastStorageWarning=android.os.SystemClock.elapsedRealtime();
                ui.post(()->android.widget.Toast.makeText(MainActivity.this,"Save could not be written. Export your profile and free device storage.",android.widget.Toast.LENGTH_LONG).show());
            }
            return success;
        }
        @JavascriptInterface public boolean initializeStorage(String legacy){return storageResult(storage.initialize(legacy));}
        @JavascriptInterface public boolean writeStorage(String key,String value){return storageResult(storage.write(key,value));}
        @JavascriptInterface public boolean removeStorage(String key){return storageResult(storage.remove(key));}
        @JavascriptInterface public boolean clearStorage(){return storageResult(storage.clear());}
        // Isolated debug QA only. Activity launches correctly clear held input;
        // inject packets without a launch/resume race. Release builds do nothing.
        @JavascriptInterface public void debugController(String packet){if(BuildConfig.DEBUG)ui.post(()->applyDebugController(packet));}
        @JavascriptInterface public void ready(){ui.post(()->{ready=true;refreshControllers();sendPads();sendInsets(web.getRootWindowInsets());});}
        @JavascriptInterface public String information(){try{ActivityManager.MemoryInfo memory=new ActivityManager.MemoryInfo();((ActivityManager)getSystemService(ACTIVITY_SERVICE)).getMemoryInfo(memory);return new JSONObject().put("version",BuildConfig.VERSION_NAME).put("api",Build.VERSION.SDK_INT).put("memoryBytes",memory.totalMem).put("offline",true).toString();}catch(Exception e){return "{}";}}
        @JavascriptInterface public boolean saveProfileText(String code) {
            if(code==null || code.length()>24*1024*1024 || !code.startsWith("BARBELO1.") ||
                !code.matches("BARBELO1[.][0-9a-z]{1,7}[.][A-Za-z0-9+/=]+") || !exporting.compareAndSet(null,code))return false;
            ui.post(()->{
                Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("text/plain").putExtra(Intent.EXTRA_TITLE,"Banner-profile.txt");
                try { startActivityForResult(intent,EXPORT_PROFILE); }
                catch(Exception unavailable){exportResult("failed");}
            });
            return true;
        }
        @JavascriptInterface public boolean copyText(String text){
            // ClipData crosses Binder as UTF-16; reserve room below its transaction limit.
            if(text==null||text.length()>400000)return false;
            try {
                ClipboardManager clipboard=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
                if(clipboard==null)return false;
                // ClipboardManager's Binder call is thread-safe. Report the actual result,
                // not success merely because a UI-thread task was scheduled.
                clipboard.setPrimaryClip(ClipData.newPlainText("Banner save",text));
                return true;
            } catch(Exception ignored) { return false; }
        }
        @JavascriptInterface public void requestExit(){ui.post(()->new AlertDialog.Builder(MainActivity.this).setTitle("Exit Banner of the Broken Cross?").setMessage("Your profile and campaign checkpoint stay on this device.").setNegativeButton("Stay",null).setPositiveButton("Exit",(dialog,which)->finish()).show());}
        @JavascriptInterface public void rumble(int index,float strong,float weak,int duration){ui.post(()->{try{for(int i=0;i<controllers.size();i++){Controller c=controllers.valueAt(i);if(c.index!=index)continue;InputDevice device=InputDevice.getDevice(c.deviceId);Vibrator v=device!=null?device.getVibrator():null;if(v!=null&&v.hasVibrator()){int amplitude=Math.max(1,Math.min(255,(int)(Math.max(strong,weak)*255)));v.vibrate(VibrationEffect.createOneShot(Math.max(1,Math.min(1000,duration)),amplitude));}}}catch(Exception ignored){}});}
    }
}

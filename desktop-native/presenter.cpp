// Native D3D11 presentation of the complete shared game/UI texture. No CPU readback.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <d3d11_1.h>
#include <dxgi1_2.h>
#include <d3dcompiler.h>
#include <wrl/client.h>
#include <string>
#include <deque>
#include <Xinput.h>
using Microsoft::WRL::ComPtr;
static thread_local std::string last_error;
struct InputEvent { unsigned message; uint64_t wp; int64_t lp; };
static std::deque<InputEvent> events;
static HWND native_window=nullptr;
static bool pointer_locked=false;
static bool cursor_clipped=false;
static bool raw_mouse_registered=false;
static void release_pointer() {
  pointer_locked=false;
  if(cursor_clipped) {
    if(ClipCursor(nullptr)) cursor_clipped=false;
    SetCursor(LoadCursor(nullptr,IDC_ARROW));
  }
  if(raw_mouse_registered) {
    RAWINPUTDEVICE raw={1,2,RIDEV_REMOVE,nullptr};
    if(RegisterRawInputDevices(&raw,1,sizeof(raw))) raw_mouse_registered=false;
  }
}
static int pointer_failure(const char* step) {
  const auto error=GetLastError();
  last_error=std::string(step)+": "+std::to_string(error);
  release_pointer();
  return 0;
}
static LRESULT CALLBACK game_proc(HWND hwnd,UINT message,WPARAM wp,LPARAM lp) {
  if(message==WM_ERASEBKGND) return 1;
  if(message==WM_PAINT) { PAINTSTRUCT ps; BeginPaint(hwnd,&ps); EndPaint(hwnd,&ps); return 0; }
  if(message==WM_CLOSE) { events.push_back({message,wp,lp}); return 0; }
  if(message==WM_SETCURSOR&&pointer_locked) { SetCursor(nullptr); return TRUE; }
  if(message==WM_INPUT&&pointer_locked) {
    RAWINPUT raw={}; UINT size=sizeof(raw);
    if(GetRawInputData(reinterpret_cast<HRAWINPUT>(lp),RID_INPUT,&raw,&size,sizeof(RAWINPUTHEADER))!=static_cast<UINT>(-1)
      && raw.header.dwType==RIM_TYPEMOUSE && !(raw.data.mouse.usFlags&MOUSE_MOVE_ABSOLUTE)) {
      const auto dx=static_cast<uint64_t>(static_cast<int64_t>(raw.data.mouse.lLastX));
      const auto dy=static_cast<int64_t>(raw.data.mouse.lLastY);
      // Keep ordering around keys/buttons while combining high polling-rate mouse motion.
      if(dx||dy) {
        if(!events.empty()&&events.back().message==WM_INPUT) { events.back().wp+=dx; events.back().lp+=dy; }
        else if(events.size()<512) events.push_back({WM_INPUT,dx,dy});
      }
    }
  }
  if(message==WM_KILLFOCUS) release_pointer();
  if(message==WM_DPICHANGED) {auto rect=reinterpret_cast<RECT*>(lp);SetWindowPos(hwnd,nullptr,rect->left,rect->top,rect->right-rect->left,rect->bottom-rect->top,SWP_NOZORDER);}
  if(message==WM_MOUSEMOVE&&pointer_locked) return 0;
  // WM_MOUSEWHEEL alone supplies screen coordinates. Preserve signed values
  // on monitors to the left of the primary display before the UI's DPI step.
  if(message==WM_MOUSEWHEEL) {
    POINT point={static_cast<short>(LOWORD(lp)),static_cast<short>(HIWORD(lp))};
    if(ScreenToClient(hwnd,&point)&&events.size()<512)
      events.push_back({message,wp,MAKELPARAM(point.x,point.y)});
    return 0;
  }
  if(message==WM_SIZE||message==WM_DPICHANGED||message==WM_SETFOCUS||message==WM_KILLFOCUS||
    (message>=WM_KEYFIRST&&message<=WM_KEYLAST)||(message>=WM_MOUSEFIRST&&message<=WM_MOUSELAST)) {
    if(events.size()<512) events.push_back({message,wp,lp});
  }
  return DefWindowProcW(hwnd,message,wp,lp);
}
static int fail(HRESULT hr, const char* where) {
  char code[24]; sprintf_s(code,"0x%08X",static_cast<unsigned>(hr));
  last_error=std::string(where)+": "+code; return static_cast<int>(hr);
}
struct Presenter {
  HWND hwnd; ComPtr<ID3D11Device1> device; ComPtr<ID3D11DeviceContext> context;
  ComPtr<IDXGISwapChain1> swap; ComPtr<ID3D11RenderTargetView> target;
  ComPtr<ID3D11VertexShader> vs; ComPtr<ID3D11PixelShader> ps;
  ComPtr<ID3D11SamplerState> sampler; ComPtr<ID3D11Query> fence;
  unsigned width=0,height=0; RECT windowed_bounds={}; bool have_windowed_bounds=false;
  HRESULT resize() {
    RECT rc; GetClientRect(hwnd,&rc); unsigned w=max(1L,rc.right),h=max(1L,rc.bottom);
    if(w==width&&h==height&&target) return S_OK;
    context->OMSetRenderTargets(0,nullptr,nullptr); target.Reset();
    HRESULT hr=swap->ResizeBuffers(0,w,h,DXGI_FORMAT_UNKNOWN,DXGI_SWAP_CHAIN_FLAG_ALLOW_MODE_SWITCH);
    if(FAILED(hr)) return hr;
    ComPtr<ID3D11Texture2D> buffer; hr=swap->GetBuffer(0,IID_PPV_ARGS(&buffer));
    if(FAILED(hr)) return hr;
    hr=device->CreateRenderTargetView(buffer.Get(),nullptr,&target);
    if(SUCCEEDED(hr)) { width=w; height=h; } return hr;
  }
  ~Presenter() { if(swap) swap->SetFullscreenState(FALSE,nullptr); release_pointer(); }
};
#define EXPORT extern "C" __declspec(dllexport)
EXPORT const char* presenter_error() { return last_error.c_str(); }
EXPORT uint64_t presenter_window() {
  WNDCLASSW klass={}; klass.lpfnWndProc=game_proc; klass.hInstance=GetModuleHandleW(nullptr);
  klass.lpszClassName=L"BrokenCrossNativeD3D11"; klass.hCursor=LoadCursor(nullptr,IDC_ARROW);
  wchar_t executable[MAX_PATH]={};GetModuleFileNameW(nullptr,executable,MAX_PATH);
  std::wstring icon(executable);const auto slash=icon.find_last_of(L"\\/");if(slash!=std::wstring::npos)icon.resize(slash);
  icon+=L"\\resources\\app\\icon.ico";klass.hIcon=static_cast<HICON>(LoadImageW(nullptr,icon.c_str(),IMAGE_ICON,0,0,LR_LOADFROMFILE|LR_DEFAULTSIZE));
  RegisterClassW(&klass);
  const auto dpi=GetDpiForSystem(); RECT rc={0,0,static_cast<LONG>(1024*dpi/96),static_cast<LONG>(600*dpi/96)};
  AdjustWindowRectExForDpi(&rc,WS_OVERLAPPEDWINDOW,FALSE,0,dpi);
  native_window=CreateWindowExW(0,klass.lpszClassName,L"Banner of the Broken Cross",WS_OVERLAPPEDWINDOW,
    CW_USEDEFAULT,CW_USEDEFAULT,rc.right-rc.left,rc.bottom-rc.top,nullptr,nullptr,klass.hInstance,nullptr);
  ShowWindow(native_window,SW_SHOW); SetForegroundWindow(native_window);
  return reinterpret_cast<uint64_t>(native_window);
}
EXPORT int presenter_event(unsigned* message,uint64_t* wp,int64_t* lp) {
  MSG msg; while(PeekMessageW(&msg,native_window,0,0,PM_REMOVE)) { TranslateMessage(&msg); DispatchMessageW(&msg); }
  if(events.empty()) return 0; auto e=events.front(); events.pop_front(); *message=e.message; *wp=e.wp; *lp=e.lp; return 1;
}
EXPORT int presenter_width() { RECT rc; GetClientRect(native_window,&rc); return rc.right; }
EXPORT int presenter_height() { RECT rc; GetClientRect(native_window,&rc); return rc.bottom; }
EXPORT void presenter_focus() {if(IsIconic(native_window))ShowWindow(native_window,SW_RESTORE);SetForegroundWindow(native_window);SetFocus(native_window);}
EXPORT void presenter_close_window() { release_pointer(); DestroyWindow(native_window); native_window=nullptr; events.clear(); }
EXPORT int presenter_pad(int index,int32_t* values) {
  if(index<0||index>3)return 0;XINPUT_STATE state={};if(XInputGetState(index,&state)!=ERROR_SUCCESS)return 0;
  const auto& pad=state.Gamepad;values[0]=state.dwPacketNumber;values[1]=pad.wButtons;values[2]=pad.bLeftTrigger;values[3]=pad.bRightTrigger;
  values[4]=pad.sThumbLX;values[5]=pad.sThumbLY;values[6]=pad.sThumbRX;values[7]=pad.sThumbRY;return 1;
}
EXPORT void presenter_rumble(int index,int strong,int weak) {
  if(index<0||index>3)return;XINPUT_VIBRATION value={static_cast<WORD>(strong),static_cast<WORD>(weak)};XInputSetState(index,&value);
}
EXPORT int presenter_pointer(int enabled) {
  if(!enabled) { release_pointer(); return 0; }
  if(!native_window || GetForegroundWindow()!=native_window) {
    release_pointer();
    last_error="Mouse capture requires the foreground game window";
    return 0;
  }
  if(pointer_locked) return 1;
  RECT client={};
  if(!GetClientRect(native_window,&client)) return pointer_failure("GetClientRect");
  POINT top_left={client.left,client.top}, bottom_right={client.right,client.bottom};
  if(!ClientToScreen(native_window,&top_left) || !ClientToScreen(native_window,&bottom_right))
    return pointer_failure("ClientToScreen");
  if(top_left.x>=bottom_right.x || top_left.y>=bottom_right.y) {
    release_pointer();
    last_error="The game client area is empty";
    return 0;
  }
  RAWINPUTDEVICE raw={1,2,0,native_window};
  if(!RegisterRawInputDevices(&raw,1,sizeof(raw))) return pointer_failure("RegisterRawInputDevices");
  raw_mouse_registered=true;
  RECT clip={top_left.x,top_left.y,bottom_right.x,bottom_right.y};
  if(!ClipCursor(&clip)) return pointer_failure("ClipCursor");
  cursor_clipped=true;
  pointer_locked=true;
  SetCursor(nullptr);
  return 1;
}
EXPORT double presenter_dpi() { return static_cast<double>(GetDpiForWindow(native_window))/96.0; }
EXPORT void presenter_size(int width,int height) {
  MONITORINFO info={sizeof(MONITORINFO)};GetMonitorInfoW(MonitorFromWindow(native_window,MONITOR_DEFAULTTONEAREST),&info);
  width=min(width,info.rcWork.right-info.rcWork.left-40);height=min(height,info.rcWork.bottom-info.rcWork.top-80);
  RECT rc={0,0,width,height}; AdjustWindowRectExForDpi(&rc,GetWindowLongW(native_window,GWL_STYLE),FALSE,0,GetDpiForWindow(native_window));
  SetWindowPos(native_window,nullptr,0,0,rc.right-rc.left,rc.bottom-rc.top,SWP_NOMOVE|SWP_NOZORDER);
}
static RECT saved_bounds={}; static bool borderless=false;
EXPORT void presenter_borderless(int enabled) {
  if((enabled!=0)==borderless) return;
  if(enabled) {
    GetWindowRect(native_window,&saved_bounds); MONITORINFO info={sizeof(MONITORINFO)};
    GetMonitorInfoW(MonitorFromWindow(native_window,MONITOR_DEFAULTTONEAREST),&info);
    SetWindowLongW(native_window,GWL_STYLE,WS_POPUP|WS_VISIBLE);
    SetWindowPos(native_window,nullptr,info.rcMonitor.left,info.rcMonitor.top,info.rcMonitor.right-info.rcMonitor.left,info.rcMonitor.bottom-info.rcMonitor.top,SWP_FRAMECHANGED|SWP_NOZORDER);
  } else {
    SetWindowLongW(native_window,GWL_STYLE,WS_OVERLAPPEDWINDOW|WS_VISIBLE);
    SetWindowPos(native_window,nullptr,saved_bounds.left,saved_bounds.top,saved_bounds.right-saved_bounds.left,saved_bounds.bottom-saved_bounds.top,SWP_FRAMECHANGED|SWP_NOZORDER);
  }
  borderless=enabled!=0;
}
EXPORT void* presenter_create(uint64_t window) {
  auto p=new Presenter(); p->hwnd=reinterpret_cast<HWND>(window);
  ComPtr<ID3D11Device> base; HRESULT hr=D3D11CreateDevice(nullptr,D3D_DRIVER_TYPE_HARDWARE,nullptr,
    D3D11_CREATE_DEVICE_BGRA_SUPPORT,nullptr,0,D3D11_SDK_VERSION,&base,nullptr,&p->context);
  if(SUCCEEDED(hr)) hr=base.As(&p->device);
  ComPtr<IDXGIDevice> dxgi; ComPtr<IDXGIAdapter> adapter; ComPtr<IDXGIFactory2> factory;
  if(SUCCEEDED(hr)) hr=p->device.As(&dxgi);
  if(SUCCEEDED(hr)) hr=dxgi->GetAdapter(&adapter);
  if(SUCCEEDED(hr)) hr=adapter->GetParent(IID_PPV_ARGS(&factory));
  DXGI_SWAP_CHAIN_DESC1 desc={}; desc.Width=1; desc.Height=1; desc.Format=DXGI_FORMAT_B8G8R8A8_UNORM;
  desc.SampleDesc.Count=1; desc.BufferUsage=DXGI_USAGE_RENDER_TARGET_OUTPUT; desc.BufferCount=2;
  desc.SwapEffect=DXGI_SWAP_EFFECT_FLIP_DISCARD; desc.Flags=DXGI_SWAP_CHAIN_FLAG_ALLOW_MODE_SWITCH;
  if(SUCCEEDED(hr)) hr=factory->CreateSwapChainForHwnd(p->device.Get(),p->hwnd,&desc,nullptr,nullptr,&p->swap);
  if(SUCCEEDED(hr)) factory->MakeWindowAssociation(p->hwnd,DXGI_MWA_NO_ALT_ENTER);
  const char* shader=R"(
    struct Out { float4 pos:SV_POSITION; float2 uv:TEXCOORD0; };
    Out vertex(uint i:SV_VertexID) { Out o; o.uv=float2((i<<1)&2,i&2); o.pos=float4(o.uv*float2(2,-2)+float2(-1,1),0,1); return o; }
    Texture2D image:register(t0); SamplerState sampleImage:register(s0);
    float4 pixel(Out i):SV_TARGET { return float4(image.Sample(sampleImage,i.uv).rgb,1); }
  )";
  ComPtr<ID3DBlob> code, errors;
  if(SUCCEEDED(hr)) hr=D3DCompile(shader,strlen(shader),nullptr,nullptr,nullptr,"vertex","vs_5_0",0,0,&code,&errors);
  if(SUCCEEDED(hr)) hr=p->device->CreateVertexShader(code->GetBufferPointer(),code->GetBufferSize(),nullptr,&p->vs);
  code.Reset(); errors.Reset();
  if(SUCCEEDED(hr)) hr=D3DCompile(shader,strlen(shader),nullptr,nullptr,nullptr,"pixel","ps_5_0",0,0,&code,&errors);
  if(SUCCEEDED(hr)) hr=p->device->CreatePixelShader(code->GetBufferPointer(),code->GetBufferSize(),nullptr,&p->ps);
  D3D11_SAMPLER_DESC sampler={}; sampler.Filter=D3D11_FILTER_MIN_MAG_MIP_LINEAR;
  sampler.AddressU=sampler.AddressV=sampler.AddressW=D3D11_TEXTURE_ADDRESS_CLAMP; sampler.MaxLOD=D3D11_FLOAT32_MAX;
  if(SUCCEEDED(hr)) hr=p->device->CreateSamplerState(&sampler,&p->sampler);
  D3D11_QUERY_DESC query={D3D11_QUERY_EVENT,0};
  if(SUCCEEDED(hr)) hr=p->device->CreateQuery(&query,&p->fence);
  if(SUCCEEDED(hr)) hr=p->resize();
  if(FAILED(hr)) { fail(hr,"Create native D3D11 presenter"); delete p; return nullptr; }
  return p;
}
EXPORT int presenter_paint(void* instance,uint64_t shared_handle) {
  auto p=static_cast<Presenter*>(instance); if(!p) return fail(E_POINTER,"Presenter");
  HRESULT hr=p->resize(); if(FAILED(hr)) return fail(hr,"ResizeBuffers");
  ComPtr<ID3D11Texture2D> frame; hr=p->device->OpenSharedResource1(reinterpret_cast<HANDLE>(shared_handle),IID_PPV_ARGS(&frame));
  if(FAILED(hr)) return fail(hr,"OpenSharedResource1 (check GPU adapter)");
  ComPtr<ID3D11ShaderResourceView> source; hr=p->device->CreateShaderResourceView(frame.Get(),nullptr,&source);
  if(FAILED(hr)) return fail(hr,"Shared texture view");
  auto target=p->target.Get(); auto view=source.Get(); auto sampler=p->sampler.Get();
  D3D11_VIEWPORT viewport={0,0,static_cast<float>(p->width),static_cast<float>(p->height),0,1};
  p->context->OMSetRenderTargets(1,&target,nullptr); p->context->RSSetViewports(1,&viewport);
  p->context->IASetInputLayout(nullptr); p->context->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
  p->context->VSSetShader(p->vs.Get(),nullptr,0); p->context->PSSetShader(p->ps.Get(),nullptr,0);
  p->context->PSSetShaderResources(0,1,&view); p->context->PSSetSamplers(0,1,&sampler); p->context->Draw(3,0);
  p->context->End(p->fence.Get()); p->context->Flush();
  // Electron may recycle the frame as soon as release() is called. Finish GPU consumption first.
  auto start=GetTickCount64();
  // End + Flush above has already submitted the query. Polling must not
  // trigger more driver flushes or release the shared frame before completion.
  while((hr=p->context->GetData(p->fence.Get(),nullptr,0,D3D11_ASYNC_GETDATA_DONOTFLUSH))==S_FALSE) {
    if(GetTickCount64()-start>1000) return fail(DXGI_ERROR_DEVICE_HUNG,"Shared texture GPU fence");
    // A slow GPU must not make the main/input thread busy-spin for the entire
    // fence wait. Keep a short fast path, then yield a real millisecond; the
    // shared surface still remains owned until GPU consumption completes.
    if(GetTickCount64()-start<1) SwitchToThread(); else Sleep(1);
  }
  ID3D11ShaderResourceView* empty=nullptr; p->context->PSSetShaderResources(0,1,&empty);
  if(FAILED(hr)) return fail(hr,"GPU fence");
  hr=p->swap->Present(1,0); return FAILED(hr)?fail(hr,"Present"):0;
}
EXPORT int presenter_exclusive(void* instance,int enabled) {
  auto p=static_cast<Presenter*>(instance); HRESULT hr=S_OK;
  if(enabled) {
    GetWindowRect(p->hwnd,&p->windowed_bounds);p->have_windowed_bounds=true;
    ComPtr<IDXGIOutput> output;hr=p->swap->GetContainingOutput(&output);
    DXGI_OUTPUT_DESC description={};if(SUCCEEDED(hr))hr=output->GetDesc(&description);
    DEVMODEW desktop={};desktop.dmSize=sizeof(desktop);
    if(SUCCEEDED(hr)&&!EnumDisplaySettingsW(description.DeviceName,ENUM_CURRENT_SETTINGS,&desktop))hr=E_FAIL;
    DXGI_MODE_DESC target={};target.Width=desktop.dmPelsWidth;target.Height=desktop.dmPelsHeight;
    target.Format=DXGI_FORMAT_B8G8R8A8_UNORM;target.RefreshRate.Numerator=desktop.dmDisplayFrequency;target.RefreshRate.Denominator=1;
    if(SUCCEEDED(hr))hr=p->swap->ResizeTarget(&target);
    if(SUCCEEDED(hr))hr=p->swap->SetFullscreenState(TRUE,output.Get());
    if(FAILED(hr)) {p->swap->SetFullscreenState(FALSE,nullptr);SetWindowPos(p->hwnd,nullptr,p->windowed_bounds.left,p->windowed_bounds.top,p->windowed_bounds.right-p->windowed_bounds.left,p->windowed_bounds.bottom-p->windowed_bounds.top,SWP_NOZORDER);}
  } else {
    hr=p->swap->SetFullscreenState(FALSE,nullptr);
    if(SUCCEEDED(hr)&&p->have_windowed_bounds)SetWindowPos(p->hwnd,nullptr,p->windowed_bounds.left,p->windowed_bounds.top,p->windowed_bounds.right-p->windowed_bounds.left,p->windowed_bounds.bottom-p->windowed_bounds.top,SWP_NOZORDER);
  }
  // A transition can change buffers even when the client dimensions are identical.
  p->width=0; if(SUCCEEDED(hr)) hr=p->resize();
  return FAILED(hr)?fail(hr,"Exclusive fullscreen"):0;
}
EXPORT int presenter_is_exclusive(void* instance) {
  BOOL full=FALSE; auto p=static_cast<Presenter*>(instance);
  HRESULT hr=p->swap->GetFullscreenState(&full,nullptr); return SUCCEEDED(hr)&&full?1:0;
}
EXPORT void presenter_destroy(void* instance) { delete static_cast<Presenter*>(instance); }

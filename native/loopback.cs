// Captures what the default output device plays (WASAPI loopback).
//   loopback.exe                  everything
//   loopback.exe --only X.exe     only this app (and its child processes)
//   loopback.exe --except X.exe   everything but this app
//   loopback.exe --list           names of the apps that hold an audio session
// stdout: 4 bytes sample rate (int32), then mono float32 samples.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
  [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
}

[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  void Activate(ref Guid iid, int ctx, IntPtr args, [MarshalAs(UnmanagedType.IUnknown)] out object result);
  void OpenPropertyStore(int access, out IntPtr store);
  void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
}

[ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioClient {
  void Initialize(int shareMode, int flags, long buffer, long period, IntPtr format, IntPtr session);
  void GetBufferSize(out uint frames);
  void GetStreamLatency(out long latency);
  void GetCurrentPadding(out uint padding);
  void IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
  void GetMixFormat(out IntPtr format);
  void GetDevicePeriod(out long def, out long min);
  void Start();
  void Stop();
  void Reset();
  void SetEventHandle(IntPtr handle);
  void GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
}

[ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioCaptureClient {
  void GetBuffer(out IntPtr data, out uint frames, out int flags, out long devicePos, out long qpc);
  void ReleaseBuffer(uint frames);
  void GetNextPacketSize(out uint frames);
}

[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 {
  void GetAudioSessionControl(IntPtr a, int b, out IntPtr c);
  void GetSimpleAudioVolume(IntPtr a, int b, out IntPtr c);
  void GetSessionEnumerator(out IAudioSessionEnumerator sessions);
}

[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator {
  void GetCount(out int count);
  void GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object session);
}

[ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
  void GetState(out int state);
  void GetDisplayName(out IntPtr name);
  void SetDisplayName(IntPtr name, IntPtr context);
  void GetIconPath(out IntPtr path);
  void SetIconPath(IntPtr path, IntPtr context);
  void GetGroupingParam(out Guid param);
  void SetGroupingParam(IntPtr param, IntPtr context);
  void RegisterNotification(IntPtr events);
  void UnregisterNotification(IntPtr events);
  void GetSessionIdentifier(out IntPtr id);
  void GetSessionInstanceIdentifier(out IntPtr id);
  [PreserveSig] int GetProcessId(out uint pid);
}

[ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ICompletionHandler { void ActivateCompleted(IActivateOperation operation); }

[ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IActivateOperation {
  void GetActivateResult(out int result, [MarshalAs(UnmanagedType.IUnknown)] out object activated);
}

// marker: Windows calls the handler from its own thread and insists on this
[ComImport, Guid("94ea2b94-e9cc-49e0-c0ff-ee64ca8f5b90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAgileObject { }

class Completion : ICompletionHandler, IAgileObject {
  public readonly ManualResetEvent Done = new ManualResetEvent(false);
  public void ActivateCompleted(IActivateOperation operation) { Done.Set(); }
}

[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
struct ProcessEntry {
  public uint size, usage, pid;
  public IntPtr heap;
  public uint module, threads, parent;
  public int priority;
  public uint flags;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe;
}

static class Program {
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snapshot, ref ProcessEntry entry);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snapshot, ref ProcessEntry entry);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("Mmdevapi.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void ActivateAudioInterfaceAsync(string path, ref Guid iid, IntPtr args, ICompletionHandler handler, out IActivateOperation operation);

  static Dictionary<uint, ProcessEntry> Processes() {
    var result = new Dictionary<uint, ProcessEntry>();
    var snapshot = CreateToolhelp32Snapshot(2, 0);
    var entry = new ProcessEntry();
    entry.size = (uint)Marshal.SizeOf(typeof(ProcessEntry));
    for (bool ok = Process32FirstW(snapshot, ref entry); ok; ok = Process32NextW(snapshot, ref entry))
      result[entry.pid] = entry;
    CloseHandle(snapshot);
    return result;
  }

  static List<uint> AudioPids() {
    var pids = new List<uint>();
    var all = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDevice device;
    if (all.GetDefaultAudioEndpoint(0, 0, out device) != 0) return pids;
    object o;
    var iid = typeof(IAudioSessionManager2).GUID;
    device.Activate(ref iid, 23, IntPtr.Zero, out o);
    IAudioSessionEnumerator sessions;
    ((IAudioSessionManager2)o).GetSessionEnumerator(out sessions);
    int count;
    sessions.GetCount(out count);
    for (int i = 0; i < count; i++) {
      sessions.GetSession(i, out o);
      uint pid;
      if (((IAudioSessionControl2)o).GetProcessId(out pid) == 0 && pid != 0) pids.Add(pid);
    }
    return pids;
  }

  // apps like Discord or Chrome play from a child process: take the topmost one with the same name
  static uint Root(uint pid, Dictionary<uint, ProcessEntry> all) {
    var seen = new HashSet<uint>();
    while (seen.Add(pid) && all.ContainsKey(pid)) {
      uint parent = all[pid].parent;
      if (!all.ContainsKey(parent) || !string.Equals(all[parent].exe, all[pid].exe, StringComparison.OrdinalIgnoreCase)) break;
      pid = parent;
    }
    return pid;
  }

  // 0 when the app is not running
  static uint Find(string name) {
    var all = Processes();
    foreach (var pid in AudioPids())
      if (all.ContainsKey(pid) && string.Equals(all[pid].exe, name, StringComparison.OrdinalIgnoreCase)) return Root(pid, all);
    foreach (var p in all.Values)
      if (string.Equals(p.exe, name, StringComparison.OrdinalIgnoreCase)) return Root(p.pid, all);
    return 0;
  }

  static IAudioClient ProcessClient(uint pid, bool exclude) {
    IntPtr parameters = Marshal.AllocHGlobal(12);
    Marshal.WriteInt32(parameters, 0, 1); // process loopback
    Marshal.WriteInt32(parameters, 4, (int)pid);
    Marshal.WriteInt32(parameters, 8, exclude ? 1 : 0);
    IntPtr variant = Marshal.AllocHGlobal(24);
    for (int i = 0; i < 24; i += 4) Marshal.WriteInt32(variant, i, 0);
    Marshal.WriteInt16(variant, 0, 65); // VT_BLOB
    Marshal.WriteInt32(variant, 8, 12);
    Marshal.WriteIntPtr(variant, 16, parameters);
    var iid = typeof(IAudioClient).GUID;
    var completion = new Completion();
    IActivateOperation operation;
    ActivateAudioInterfaceAsync("VAD\\Process_Loopback", ref iid, variant, completion, out operation);
    if (!completion.Done.WaitOne(3000)) throw new Exception("Windows не ответила на запрос захвата");
    int result;
    object client;
    operation.GetActivateResult(out result, out client);
    Marshal.ThrowExceptionForHR(result);
    return (IAudioClient)client;
  }

  // process loopback has no mix format of its own: ask for float 48 kHz stereo
  static IntPtr FloatStereo() {
    IntPtr f = Marshal.AllocHGlobal(18);
    Marshal.WriteInt16(f, 0, 3);
    Marshal.WriteInt16(f, 2, 2);
    Marshal.WriteInt32(f, 4, 48000);
    Marshal.WriteInt32(f, 8, 48000 * 8);
    Marshal.WriteInt16(f, 12, 8);
    Marshal.WriteInt16(f, 14, 32);
    Marshal.WriteInt16(f, 16, 0);
    return f;
  }

  static string DefaultId(IMMDeviceEnumerator all, out IMMDevice device) {
    string id = "";
    if (all.GetDefaultAudioEndpoint(0, 0, out device) == 0) device.GetId(out id);
    return id;
  }

  [MTAThread]
  static int Main(string[] args) {
    if (args.Length == 1 && args[0] == "--list") {
      Console.OutputEncoding = new System.Text.UTF8Encoding(false);
      var processes = Processes();
      var names = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
      foreach (var pid in AudioPids()) if (processes.ContainsKey(pid)) names.Add(processes[pid].exe);
      foreach (var name in names) Console.WriteLine(name);
      return 0;
    }

    string mode = args.Length == 2 ? args[0] : "";
    string app = args.Length == 2 ? args[1] : "";
    uint target = 0;
    if (mode != "") {
      target = Find(app);
      // "only" has nothing to listen to until the app starts
      while (target == 0 && mode == "--only") { Thread.Sleep(1500); target = Find(app); }
    }

    var all = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDevice device;
    string id = DefaultId(all, out device);
    object o;
    Guid iid;
    IAudioClient client;
    IntPtr format;
    int flags0 = 0x00020000; // loopback
    // "everything" is "all processes but ourselves": it hears every output device
    bool exclude = mode != "--only";
    bool watching = mode == "--except" && target == 0; // the excluded app is not running yet
    if (target == 0) target = (uint)Process.GetCurrentProcess().Id;
    client = null;
    format = IntPtr.Zero;
    try {
      client = ProcessClient(target, exclude);
      format = FloatStereo();
      flags0 |= unchecked((int)0x80000000); // let Windows convert to our format
    } catch (Exception e) {
      if (mode != "") throw;
      // older Windows: fall back to the default output device
      Console.Error.WriteLine("общий захват через устройство вывода: " + e.Message);
      target = 0;
      if (device == null) { Console.Error.WriteLine("нет устройства вывода"); return 1; }
      iid = typeof(IAudioClient).GUID;
      device.Activate(ref iid, 23, IntPtr.Zero, out o);
      client = (IAudioClient)o;
      client.GetMixFormat(out format);
    }
    int channels = Marshal.ReadInt16(format, 2);
    int rate = Marshal.ReadInt32(format, 4);
    int bits = Marshal.ReadInt16(format, 14);
    if (bits != 32) { Console.Error.WriteLine("неожиданный формат: " + bits + " бит"); return 1; }
    client.Initialize(0, flags0, 2000000, 0, format, IntPtr.Zero);
    iid = typeof(IAudioCaptureClient).GUID;
    client.GetService(ref iid, out o);
    var capture = (IAudioCaptureClient)o;
    client.Start();

    var output = Console.OpenStandardOutput();
    output.Write(BitConverter.GetBytes(rate), 0, 4);
    var mono = new MemoryStream();
    var sample = new float[0];
    int tick = 0;
    while (true) {
      Thread.Sleep(15);
      uint size;
      capture.GetNextPacketSize(out size);
      while (size > 0) {
        IntPtr data; uint frames; int flags; long pos, qpc;
        capture.GetBuffer(out data, out frames, out flags, out pos, out qpc);
        if (sample.Length < frames * channels) sample = new float[frames * channels];
        if ((flags & 2) != 0) Array.Clear(sample, 0, sample.Length); // silent
        else Marshal.Copy(data, sample, 0, (int)frames * channels);
        for (int i = 0; i < frames; i++) {
          float left = sample[i * channels];
          float right = channels > 1 ? sample[i * channels + 1] : left;
          mono.Write(BitConverter.GetBytes((left + right) / 2), 0, 4);
        }
        capture.ReleaseBuffer(frames);
        capture.GetNextPacketSize(out size);
      }
      if (mono.Length > 0) {
        try { output.Write(mono.GetBuffer(), 0, (int)mono.Length); output.Flush(); }
        catch (IOException) { return 0; } // the app is gone
        mono.SetLength(0);
      }
      // something changed under us: exit, the app starts us again
      if (++tick % 100 == 0) {
        if (target == 0) {
          IMMDevice now;
          if (DefaultId(all, out now) != id) return 2; // other headphones/speakers
        } else if (!Processes().ContainsKey(target)) return 2; // the app was closed
        if (watching && Find(app) != 0) return 2; // the excluded app has started
      }
    }
  }
}

using System;
using System.Runtime.InteropServices;
using System.Text;

internal static class OverlayProbe
{
    private delegate bool WindowCallback(IntPtr window, IntPtr parameter);

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll")] private static extern bool EnumWindows(WindowCallback callback, IntPtr parameter);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowTextW(IntPtr window, StringBuilder text, int count);
    [DllImport("user32.dll")] private static extern int GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out RECT rect);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool GetLayeredWindowAttributes(IntPtr window, out uint key, out byte alpha, out uint flags);

    private static string Title(IntPtr window)
    {
        var text = new StringBuilder(512);
        GetWindowTextW(window, text, text.Capacity);
        return text.ToString();
    }

    private static int Find(string title)
    {
        var found = 0;
        EnumWindows((window, parameter) =>
        {
            if (Title(window) != title) return true;
            RECT rect;
            GetWindowRect(window, out rect);
            int process;
            GetWindowThreadProcessId(window, out process);
            Console.WriteLine(string.Join("\t", new[]
            {
                window.ToInt64().ToString(), process.ToString(), IsWindowVisible(window) ? "1" : "0",
                rect.Left.ToString(), rect.Top.ToString(), (rect.Right - rect.Left).ToString(), (rect.Bottom - rect.Top).ToString()
            }));
            found++;
            return true;
        }, IntPtr.Zero);
        return found;
    }

    private static void Windows()
    {
        EnumWindows((window, parameter) =>
        {
            var title = Title(window);
            if (title != "DSH window border" && title != "DSH window pointer") return true;
            int process;
            GetWindowThreadProcessId(window, out process);
            uint key;
            uint flags;
            byte alpha;
            var layered = GetLayeredWindowAttributes(window, out key, out alpha, out flags);
            Console.WriteLine(string.Join("\t", new[]
            {
                process.ToString(), title, IsWindowVisible(window) ? "1" : "0", layered ? alpha.ToString() : "255"
            }));
            return true;
        }, IntPtr.Zero);
    }

    private static void Foreground()
    {
        var window = GetForegroundWindow();
        RECT rect;
        GetWindowRect(window, out rect);
        int process;
        GetWindowThreadProcessId(window, out process);
        Console.WriteLine(string.Join("\t", new[]
        {
            window.ToInt64().ToString(), process.ToString(), Title(window),
            rect.Left.ToString(), rect.Top.ToString(), (rect.Right - rect.Left).ToString(), (rect.Bottom - rect.Top).ToString()
        }));
    }

    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length == 0) return 2;
        if (args[0] == "find" && args.Length == 2) return Find(args[1]) == 0 ? 1 : 0;
        if (args[0] == "windows" && args.Length == 1) { Windows(); return 0; }
        if (args[0] == "foreground" && args.Length == 1) { Foreground(); return 0; }
        return 2;
    }
}

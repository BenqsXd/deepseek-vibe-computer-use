using System;
using System.IO;
using System.Threading;
using System.Windows.Forms;

internal static class ClipboardGuard
{
    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length != 3)
        {
            Console.Error.WriteLine("usage: ClipboardGuard READY_PATH RESTORE_PATH DONE_PATH");
            return 2;
        }
        try
        {
            var original = Clipboard.GetDataObject();
            File.WriteAllText(args[0], "ready");
            while (!File.Exists(args[1])) Thread.Sleep(100);
            if (original == null) Clipboard.Clear();
            else Clipboard.SetDataObject(original, true);
            File.WriteAllText(args[2], "restored");
            return 0;
        }
        catch (Exception error)
        {
            File.WriteAllText(args[2], error.ToString());
            return 1;
        }
    }
}

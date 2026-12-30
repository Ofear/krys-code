# The "person" at the mouse and keyboard on Windows, for focus-desk.js:  click x y | rclick x y | keys text | sleep seconds | shot file | tidy | front
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class U {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
[U]::SetProcessDPIAware() | Out-Null
$i = 0
while ($i -lt $args.Count) {
  switch ($args[$i]) {
    'click' { [U]::SetCursorPos([int]$args[$i + 1], [int]$args[$i + 2]) | Out-Null; Start-Sleep -Milliseconds 150; [U]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [U]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 400; $i += 3 }
    'rclick' { [U]::SetCursorPos([int]$args[$i + 1], [int]$args[$i + 2]) | Out-Null; Start-Sleep -Milliseconds 150; [U]::mouse_event(8, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [U]::mouse_event(16, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 500; $i += 3 }
    'keys' { [System.Windows.Forms.SendKeys]::SendWait([string]$args[$i + 1]); Start-Sleep -Milliseconds 300; $i += 2 }
    'sleep' { Start-Sleep -Milliseconds ([int]([double]$args[$i + 1] * 1000)); $i += 2 }
    'shot' { Add-Type -AssemblyName System.Drawing; $r = [System.Windows.Forms.SystemInformation]::VirtualScreen; $b = New-Object System.Drawing.Bitmap $r.Width, $r.Height; $g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Left, $r.Top, 0, 0, $b.Size); $b.Save([string]$args[$i + 1]); $i += 2 }
    'tidy' { (New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep -Milliseconds 800; $i += 1 }
    'front' { $s = New-Object System.Text.StringBuilder 300; [U]::GetWindowText([U]::GetForegroundWindow(), $s, 300) | Out-Null; Write-Output ('FRONT ' + $s.ToString()); $i += 1 }
    default { $i += 1 }
  }
}

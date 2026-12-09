Add-Type -AssemblyName System.Drawing
function New-Icon([int]$s, [string]$out) {
  $bmp = New-Object System.Drawing.Bitmap $s, $s
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $rect = New-Object System.Drawing.Rectangle 0, 0, $s, $s
  $br = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.Color]::FromArgb(124,156,255)), ([System.Drawing.Color]::FromArgb(94,234,212)), 45
  $g.FillRectangle($br, $rect)
  $k = $s / 64.0
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), (3 * $k)
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
  $lines = @(@(32,52,32,38), @(32,38,20,26), @(32,38,44,26), @(20,26,14,15), @(20,26,26,15), @(44,26,38,15), @(44,26,50,15))
  foreach ($l in $lines) { $g.DrawLine($pen, $l[0]*$k, $l[1]*$k, $l[2]*$k, $l[3]*$k) }
  $dots = @(@(32,52,4), @(20,26,3.2), @(44,26,3.2), @(14,15,2.6), @(26,15,2.6), @(38,15,2.6), @(50,15,2.6))
  foreach ($d in $dots) { $r = $d[2]*$k; $g.FillEllipse([System.Drawing.Brushes]::White, $d[0]*$k - $r, $d[1]*$k - $r, 2*$r, 2*$r) }
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
New-Icon 192 (Join-Path $PSScriptRoot '..\app\icons\icon-192.png')
New-Icon 512 (Join-Path $PSScriptRoot '..\app\icons\icon-512.png')

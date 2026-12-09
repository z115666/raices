# Servidor estatico local + sincronizacion local en private/vault.raices.json (solo localhost).
# Uso: powershell -ExecutionPolicy Bypass -File serve.ps1 [-Port 8080]
param([int]$Port = 8080)
$root = Join-Path $PSScriptRoot 'app'
$privDir = Join-Path $PSScriptRoot 'private'
$vaultFile = Join-Path $privDir 'vault.raices.json'
$mime = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8';
  '.json'='application/json; charset=utf-8'; '.webmanifest'='application/manifest+json'; '.svg'='image/svg+xml'; '.png'='image/png'; '.ico'='image/x-icon' }
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Raices en http://localhost:$Port (sync local: private/vault.raices.json)"
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request
    $res = $ctx.Response
    $res.Headers.Add('X-Content-Type-Options', 'nosniff')
    $res.Headers.Add('Referrer-Policy', 'no-referrer')
    $urlPath = [Uri]::UnescapeDataString($req.Url.AbsolutePath.TrimStart('/'))

    if ($urlPath -eq 'api/vault') {
      $res.Headers.Add('Cache-Control', 'no-store')
      $res.ContentType = 'application/json; charset=utf-8'
      if ($req.HttpMethod -eq 'GET') {
        if (Test-Path $vaultFile -PathType Leaf) {
          $bytes = [IO.File]::ReadAllBytes($vaultFile)
          $res.OutputStream.Write($bytes, 0, $bytes.Length)
        } else { $res.StatusCode = 404 }
      } elseif ($req.HttpMethod -eq 'PUT') {
        if (-not (Test-Path $privDir)) { New-Item -ItemType Directory -Path $privDir | Out-Null }
        $sr = New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8)
        $body = $sr.ReadToEnd()
        $sr.Close()
        $tmp = "$vaultFile.tmp"
        [IO.File]::WriteAllText($tmp, $body, (New-Object Text.UTF8Encoding $false))
        Move-Item -Force $tmp $vaultFile
        $ok = [Text.Encoding]::UTF8.GetBytes('{"ok":true}')
        $res.OutputStream.Write($ok, 0, $ok.Length)
      } elseif ($req.HttpMethod -eq 'DELETE') {
        if (Test-Path $vaultFile) { Remove-Item -Force $vaultFile }
        $ok = [Text.Encoding]::UTF8.GetBytes('{"ok":true}')
        $res.OutputStream.Write($ok, 0, $ok.Length)
      } else { $res.StatusCode = 405 }
      $res.Close()
      continue
    }

    if ([string]::IsNullOrEmpty($urlPath)) { $urlPath = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $urlPath))
    if ($file.StartsWith($root) -and (Test-Path $file -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $ext = [IO.Path]::GetExtension($file).ToLower()
      $res.ContentType = if ($mime[$ext]) { $mime[$ext] } else { 'application/octet-stream' }
      if ($ext -eq '.js' -and $file.EndsWith('sw.js')) { $res.Headers.Add('Cache-Control', 'no-cache') }
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $res.StatusCode = 404 }
    $res.Close()
  }
} finally { $listener.Stop() }

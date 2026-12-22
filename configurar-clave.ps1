$ErrorActionPreference = "Stop"
$archivo = Join-Path $PSScriptRoot "clave-principal.js"
$clave = Read-Host "Escribe la clave para la app principal" -AsSecureString
$confirmacion = Read-Host "Repite la clave" -AsSecureString
$punteroClave = [IntPtr]::Zero
$punteroConfirmacion = [IntPtr]::Zero
$sha = $null
$bytes = $null
try {
  $punteroClave = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($clave)
  $punteroConfirmacion = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($confirmacion)
  $textoClave = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($punteroClave)
  $textoConfirmacion = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($punteroConfirmacion)
  if ([string]::IsNullOrWhiteSpace($textoClave)) {
    throw "La clave no puede estar vacia."
  }
  if ($textoClave -cne $textoConfirmacion) {
    throw "Las claves no coinciden. No se modifico ningun archivo."
  }
  $bytes = [Text.Encoding]::UTF8.GetBytes($textoClave)
  $sha = [Security.Cryptography.SHA256]::Create()
  $huella = -join ($sha.ComputeHash($bytes) | ForEach-Object { $_.ToString("x2") })
  $contenido = [IO.File]::ReadAllText($archivo)
  $patron = '(?m)^  const huellaConfigurada = "(?:[a-f0-9]{64})?";(?=\r?$)'
  if ([regex]::Matches($contenido, $patron).Count -ne 1) {
    throw "No se encontro la configuracion de clave. No se modifico ningun archivo."
  }
  $contenido = [regex]::Replace($contenido, $patron, "  const huellaConfigurada = `"$huella`";")
  [IO.File]::WriteAllText($archivo, $contenido, [Text.UTF8Encoding]::new($false))
  Write-Host "Clave configurada. Confirma los cambios en Git y haz push para publicarla."
} finally {
  if ($punteroClave -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($punteroClave) }
  if ($punteroConfirmacion -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($punteroConfirmacion) }
  if ($bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
  if ($sha) { $sha.Dispose() }
  $textoClave = $null
  $textoConfirmacion = $null
}

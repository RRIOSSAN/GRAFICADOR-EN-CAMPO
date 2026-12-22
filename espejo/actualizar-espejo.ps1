$ErrorActionPreference = "Stop"
$origen = Split-Path -Parent $PSScriptRoot

function Reemplazar-Unico([string]$Texto, [string]$Buscar, [string]$Reemplazo) {
  $primero = $Texto.IndexOf($Buscar, [StringComparison]::Ordinal)
  if ($primero -lt 0 -or $primero -ne $Texto.LastIndexOf($Buscar, [StringComparison]::Ordinal)) {
    throw "No se encontro exactamente una vez el texto esperado: $Buscar"
  }
  return $Texto.Substring(0, $primero) + $Reemplazo + $Texto.Substring($primero + $Buscar.Length)
}

$html = [System.IO.File]::ReadAllText((Join-Path $origen "index.html")).Replace("`r`n", "`n")
$sw = [System.IO.File]::ReadAllText((Join-Path $origen "sw.js")).Replace("`r`n", "`n")
$manifest = [System.IO.File]::ReadAllText((Join-Path $origen "manifest.json")).Replace("`r`n", "`n")

$html = Reemplazar-Unico $html '    <script src="./clave-principal.js"></script>' ''
$scriptLeaflet = '    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>'
$html = Reemplazar-Unico $html $scriptLeaflet "    <script src=`"./acceso.js`"></script>`n$scriptLeaflet"
$inicio = @'
      (async () => {
        "use strict";
        if (typeof window.autorizarPrincipal !== "function") {
          document.body.replaceChildren("No se pudo cargar el control de acceso.");
          document.body.style.visibility = "visible";
          return;
        }
        if (!(await window.autorizarPrincipal())) return;
'@
$inicio = $inicio.Replace("`r`n", "`n")
$bloqueo = @'
      (() => {
        "use strict";
        const vencimiento = window.APP_ESPEJO_VENCE;
        const formatoValido = typeof vencimiento === "string" &&
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-05:00$/.test(vencimiento);
        const fechaLimite = formatoValido ? Date.parse(vencimiento) : NaN;
        const fechaValida = Number.isFinite(fechaLimite) &&
          new Date(fechaLimite - 5 * 60 * 60 * 1000).toISOString().slice(0, 19) === vencimiento.slice(0, 19);
        if (window.APP_ESPEJO_HABILITADA !== true || !fechaValida || Date.now() >= fechaLimite) {
          const mensaje = document.createElement("main");
          mensaje.style.cssText = "max-width:560px;margin:15vh auto;padding:24px;text-align:center;font-family:Arial,sans-serif";
          const titulo = document.createElement("h1");
          titulo.textContent = "Acceso no disponible";
          const detalle = document.createElement("p");
          detalle.textContent = "Esta versi\u00f3n est\u00e1 deshabilitada, vencida o no se pudo cargar su estado de acceso.";
          mensaje.append(titulo, detalle);
          document.body.replaceChildren(mensaje);
          document.body.style.visibility = "visible";
          return;
        }
        document.body.classList.add("version-espejo");
        document.body.style.visibility = "visible";
'@
$bloqueo = $bloqueo.Replace("`r`n", "`n")
$html = Reemplazar-Unico $html $inicio $bloqueo
$html = Reemplazar-Unico $html 'projectsKey = "replanteo_projects"' 'projectsKey = "replanteo_espejo_projects"'
$html = Reemplazar-Unico $html 'activeProjectKey = "replanteo_active_project"' 'activeProjectKey = "replanteo_espejo_active_project"'
$html = Reemplazar-Unico $html 'activeProjectIndex = migrateProjects();' 'activeProjectIndex = -1;'

$versionCache = [regex]::Match($sw, 'const CACHE = "replanteo-pwa-capas-(?<version>[^"]+)";')
if (-not $versionCache.Success) {
  throw "No se encontro la version de cache de la app original."
}
$cacheEspejo = 'const CACHE = "replanteo-espejo-' + $versionCache.Groups["version"].Value + '";'
$sw = Reemplazar-Unico $sw $versionCache.Value $cacheEspejo
$sw = Reemplazar-Unico $sw 'const CACHE_PREFIX = "replanteo-pwa-capas-";' 'const CACHE_PREFIX = "replanteo-espejo-";'
$sw = Reemplazar-Unico $sw "  `"./clave-principal.js`",`n" ""
$sw = Reemplazar-Unico $sw '  "./index.html",' "  `"./index.html`",`n  `"./acceso.js`","
$fetch = "  event.respondWith(`n    fetch(event.request, url.pathname.endsWith(`"/clave-principal.js`") ? { cache: `"no-store`" } : {})`n"
$fetchEspejo = "  event.respondWith(`n    fetch(event.request, url.pathname.endsWith(`"/acceso.js`") ? { cache: `"no-store`" } : {})`n"
$sw = Reemplazar-Unico $sw $fetch $fetchEspejo
$manifest = Reemplazar-Unico $manifest '"name": "APP de Levantamiento"' '"name": "APP de Levantamiento - Cuadrilla"'
$manifest = Reemplazar-Unico $manifest '"short_name": "Levantamiento"' '"short_name": "Cuadrilla"'

$utf8 = [System.Text.UTF8Encoding]::new($false)
[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot "index.html"), $html, $utf8)
[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot "sw.js"), $sw, $utf8)
[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot "manifest.json"), $manifest, $utf8)
foreach ($archivo in @("dxf-referencia.js", "dxf-referencia-worker.js", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-192.png", "icon-maskable-512.png")) {
  Copy-Item -LiteralPath (Join-Path $origen $archivo) -Destination (Join-Path $PSScriptRoot $archivo) -Force
}
Write-Host "Copia actualizada. El estado de acceso no se ha modificado."

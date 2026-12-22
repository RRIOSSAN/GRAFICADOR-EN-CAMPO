(() => {
  const huellaConfigurada = "aff294d11513254b40ba7d3b9494b3cf821f08a02ab16c4e3d8e4f2afededd85";
  const claveSesion = "replanteo_acceso_principal";

  window.autorizarPrincipal = async () => {
    const panel = document.createElement("main");
    panel.style.cssText =
      "visibility:visible;position:fixed;inset:0;z-index:99999;background:#f3f5f7;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Arial,sans-serif";
    panel.innerHTML =
      '<form style="width:100%;max-width:380px;padding:24px;background:white;border-radius:12px;box-shadow:0 4px 20px #0002">' +
      '<h1 style="font-size:22px">Acceso a la aplicación</h1>' +
      '<label for="clavePrincipal">Clave</label>' +
      '<input id="clavePrincipal" type="password" autocomplete="current-password" required style="width:100%;margin:12px 0;padding:12px">' +
      '<button type="submit" style="width:100%;padding:12px">Ingresar</button>' +
      '<p role="status" aria-live="polite"></p></form>';
    document.body.appendChild(panel);
    const form = panel.querySelector("form");
    const input = panel.querySelector("input");
    const status = panel.querySelector("p");
    const boton = panel.querySelector("button");

    if (!/^[a-f0-9]{64}$/.test(huellaConfigurada)) {
      status.textContent = "La clave de acceso aún no está configurada.";
      boton.disabled = true;
      return false;
    }
    if (!window.crypto || !window.crypto.subtle) {
      status.textContent = "Este navegador no permite verificar la clave. Abra la aplicación mediante HTTPS.";
      boton.disabled = true;
      return false;
    }
    try {
      if (sessionStorage.getItem(claveSesion) === huellaConfigurada) {
        panel.remove();
        document.body.style.visibility = "visible";
        return true;
      }
    } catch (error) {
      console.error("No se pudo consultar la sesión de acceso.", error);
      status.textContent = "No se pudo consultar la sesión de acceso en este navegador.";
      boton.disabled = true;
      return false;
    }

    input.focus();
    return new Promise((resolve) => {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        boton.disabled = true;
        try {
          const bytes = new TextEncoder().encode(input.value);
          const digest = await crypto.subtle.digest("SHA-256", bytes);
          bytes.fill(0);
          const huella = Array.from(new Uint8Array(digest), (byte) =>
            byte.toString(16).padStart(2, "0"),
          ).join("");
          input.value = "";
          if (huella !== huellaConfigurada) {
            status.textContent = "Clave incorrecta.";
            boton.disabled = false;
            input.focus();
            return;
          }
          sessionStorage.setItem(claveSesion, huellaConfigurada);
          panel.remove();
          document.body.style.visibility = "visible";
          resolve(true);
        } catch (error) {
          console.error("No se pudo verificar la clave de acceso.", error);
          status.textContent = "No se pudo verificar la clave o guardar la sesión.";
          boton.disabled = false;
        }
      });
    });
  };
})();

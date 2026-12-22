importScripts(
  "https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.11.0/proj4.js",
  "https://unpkg.com/dxf-parser@1.1.2/dist/dxf-parser.js",
  "./dxf-referencia.js",
);

self.onmessage = async (event) => {
  try {
    proj4.defs("EPSG:3116", event.data.projection);
    self.postMessage({ data: await self.leerArchivoDxfReferencia(event.data.file) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};

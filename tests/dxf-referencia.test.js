globalThis.proj4 = (_from, _to, coordinates) => coordinates;
let drawing;
let parsedContents;
globalThis.DxfParser = class {
  parseSync(contents) {
    parsedContents = contents;
    return drawing;
  }
};
if (typeof require === "function") require("../dxf-referencia.js");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const line = (start, end) => ({ type: "LINE", vertices: [start, end] });
drawing = {
  entities: [
    { ...line({ x: -74, y: 6 }, { x: -73, y: 7 }), colorIndex: 1, color: 0xff0000 },
    {
      type: "LWPOLYLINE",
      vertices: [{ x: -74, y: 6, bulge: 1 }, { x: -73, y: 6 }],
    },
    { type: "INSERT", name: "POSTE", position: { x: -74, y: 6 }, rotation: 90, xScale: 2, colorIndex: 3, color: 0x00ff00 },
    { type: "TEXT", startPoint: { x: -74, y: 6 }, text: "Poste", textHeight: 2, rotation: 330 },
    { type: "MTEXT", position: { x: -74, y: 6 }, text: "\\pxt1;Primera\\PSegunda", height: 2 },
    { type: "DIMENSION", block: "*D1" },
    { type: "ELLIPSE", center: { x: -74, y: 6 }, majorAxisEndPoint: { x: 1, y: 0 }, axisRatio: 0.5, startAngle: 0, endAngle: Math.PI },
    { ...line({ x: -74, y: 6 }, { x: -73, y: 7 }), layer: "OCULTA" },
  ],
  blocks: {
    POSTE: { position: { x: 10, y: 20 }, entities: [{ ...line({ x: 10, y: 20 }, { x: 11, y: 20 }), colorIndex: 0 }] },
    "*D1": { entities: [{ type: "TEXT", startPoint: { x: -74, y: 6 }, text: "Cota", textHeight: 1 }] },
  },
  tables: { layer: { layers: { OCULTA: { visible: false } } } },
};
const contents = "0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nNO_USADO\n0\nIMAGE\n0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nHATCH\n0\nENDSEC\n0\nEOF\n";
const result = globalThis.convertirDxfReferencia(contents);
assert(result.paths.length === 4, "Debe omitir las capas ocultas y representar la elipse.");
assert(result.paths[1].length > 2, "Debe representar los arcos de polilínea.");
const block = result.paths[2];
assert(Math.abs(block[0][0] - 6) < 1e-8 && Math.abs(block[0][1] + 74) < 1e-8, "Origen de bloque incorrecto.");
assert(Math.abs(block[1][0] - 8) < 1e-8 && Math.abs(block[1][1] + 74) < 1e-8, "Transformación de bloque incorrecta.");
assert(result.pathColors[0] === 0xff0000 && result.pathColors[2] === 0x00ff00, "Debe conservar los colores de entidad y bloque.");
assert(result.labels[0].text === "Poste", "Debe conservar los textos.");
assert(Math.abs(result.labels[0].rotation + 30) < 1e-8, "Debe conservar la rotación del texto.");
assert(result.labels[1].text === "Primera\nSegunda", "Debe interpretar el formato de MTEXT.");
assert(result.labels[2].text === "Cota", "Debe representar el texto del bloque de cota.");
assert(result.unsupported.includes("HATCH"), "Debe avisar de entidades no compatibles.");
assert(!result.unsupported.includes("IMAGE"), "No debe advertir de entidades en bloques no utilizados.");

drawing = {
  entities: [
    ...Array.from({ length: 20001 }, () => ({ type: "LINE", visible: false })),
    ...Array.from({ length: 501 }, () => ({ type: "TEXT", startPoint: { x: -74, y: 6 }, text: "Texto", textHeight: 1 })),
    { type: "LWPOLYLINE", vertices: Array.from({ length: 200001 }, () => ({ x: -74, y: 6 })) },
  ],
};
const large = globalThis.convertirDxfReferencia("");
assert(large.labels.length === 501 && large.paths[0].length === 200001, "No debe limitar entidades, textos ni vértices.");

globalThis.dxfReferenceTests = (async () => {
  drawing = { entities: [line({ x: -74, y: 6 }, { x: -73, y: 7 })] };
  const legacy = new Blob([
    new TextEncoder().encode("0\nSECTION\n2\nHEADER\n9\n$DWGCODEPAGE\n3\nANSI_1252\n999\n"),
    new Uint8Array([0xe1]),
    new TextEncoder().encode("\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nHATCH\n0\nENDSEC\n0\nEOF\n"),
  ]);
  const decoded = await globalThis.leerArchivoDxfReferencia(legacy);
  assert(parsedContents.includes("á"), "Debe decodificar los DXF antiguos en ANSI.");
  assert(decoded.unsupported.includes("HATCH"), "Debe detectar entidades no compatibles tras leer el archivo.");
  let invalid = false;
  try {
    await globalThis.leerArchivoDxfReferencia(new Blob(["archivo inválido"]));
  } catch (error) {
    invalid = error.message.includes("no es válido");
  }
  assert(invalid, "Debe rechazar archivos DXF inválidos.");
  console.log("Pruebas DXF de referencia correctas.");
})();

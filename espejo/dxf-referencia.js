/* global DxfParser, proj4 */
globalThis.convertirDxfReferencia = function (contents) {
  const drawing = new DxfParser().parseSync(contents);
  if (!drawing || !Array.isArray(drawing.entities))
    throw new Error("El archivo no contiene una sección de entidades DXF válida.");

  const paths = [], pathColors = [], labels = [], unsupported = new Set(),
    unsupportedBlocks = new Map();
  let outsideColombia = false;
  const identity = [1, 0, 0, 1, 0, 0];
  const transform = (m, p) => ({
    x: m[0] * p.x + m[2] * p.y + m[4],
    y: m[1] * p.x + m[3] * p.y + m[5],
  });
  function multiply(a, b) {
    return [
      a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
      a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4],
      a[1] * b[4] + a[3] * b[5] + a[5],
    ];
  }
  function geographic(point, matrix) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
      throw new Error("El DXF contiene coordenadas inválidas.");
    if (point.z) unsupported.add("altura Z (vista 2D)");
    const p = transform(matrix, point);
    const [lon, lat] = proj4("EPSG:3116", "EPSG:4326", [p.x, p.y]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
      throw new Error("No se pudieron convertir las coordenadas del plano.");
    if (lat < -5 || lat > 15 || lon < -85 || lon > -65) outsideColombia = true;
    return [lat, lon];
  }
  function addPath(points, matrix, color) {
    if (points.length > 1) {
      paths.push(points.map((point) => geographic(point, matrix)));
      pathColors.push(color);
    }
  }
  function cadColor(entity, layer, parentColor) {
    if (entity.colorIndex === 0 && parentColor != null) return parentColor;
    if (entity.colorIndex !== 0 && Number.isInteger(entity.color) &&
        entity.color >= 0 && entity.color <= 0xffffff) return entity.color;
    return Number.isInteger(layer?.color) ? layer.color : 0xffffff;
  }
  function plainText(value) {
    return String(value)
      .replace(/\\P/g, "\n")
      .replace(/\\S([^;]+);/g, (_, text) => text.replace(/[#^]/g, "/"))
      .replace(/\\[pPfFhHcCwWtTaAqQ][^;]*;/g, "")
      .replace(/\\[LlOoKk]/g, "")
      .replace(/\\~/g, " ")
      .replace(/\\([{}\\])/g, "$1")
      .replace(/[{}]/g, "")
      .replace(/%%d/gi, "°")
      .replace(/%%p/gi, "±")
      .replace(/%%c/gi, "Ø");
  }
  function curve(center, radius, start, sweep) {
    if (!center || !Number.isFinite(radius) || radius <= 0 ||
        !Number.isFinite(start) || !Number.isFinite(sweep))
      throw new Error("El DXF contiene una curva inválida.");
    const count = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 18)));
    return Array.from({ length: count + 1 }, (_, index) => {
      const angle = start + sweep * index / count;
      return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
    });
  }
  function polyline(entity) {
    const input = entity.vertices || [], result = [];
    if (input.length < 2) return result;
    const count = entity.shape ? input.length : input.length - 1;
    for (let i = 0; i < count; i++) {
      const a = input[i], b = input[(i + 1) % input.length];
      result.push(a);
      if (!a.bulge) continue;
      const dx = b.x - a.x, dy = b.y - a.y, chord = Math.hypot(dx, dy);
      if (!chord || !Number.isFinite(a.bulge)) continue;
      const sweep = 4 * Math.atan(a.bulge),
        offset = chord * (1 - a.bulge * a.bulge) / (4 * a.bulge),
        center = { x: (a.x + b.x) / 2 - dy / chord * offset, y: (a.y + b.y) / 2 + dx / chord * offset },
        arc = curve(center, Math.hypot(a.x - center.x, a.y - center.y), Math.atan2(a.y - center.y, a.x - center.x), sweep);
      result.push(...arc.slice(1, -1));
    }
    result.push(entity.shape ? input[0] : input[input.length - 1]);
    return result;
  }
  function visit(entity, matrix, parentLayer, parentColor, stack) {
    const layerName = entity.layer && entity.layer !== "0" ? entity.layer : parentLayer,
      layer = drawing.tables?.layer?.layers?.[layerName],
      color = cadColor(entity, layer, parentColor);
    if (entity.visible === false || layer?.visible === false || layer?.frozen || entity.inPaperSpace) return;
    if (entity.center?.z || entity.position?.z) unsupported.add("altura Z (vista 2D)");
    const extrusion = entity.extrusionDirection;
    if ((extrusion && (extrusion.x || extrusion.y || (extrusion.z != null && extrusion.z !== 1))) ||
        entity.extrusionDirectionX || entity.extrusionDirectionY ||
        (entity.extrusionDirectionZ != null && entity.extrusionDirectionZ !== 1)) {
      unsupported.add("elementos en planos inclinados");
      return;
    }
    switch (entity.type) {
      case "LINE":
        addPath(entity.vertices || [], matrix, color);
        break;
      case "LWPOLYLINE":
      case "POLYLINE":
        if (entity.is3dPolygonMesh || entity.isPolyfaceMesh) unsupported.add("mallas");
        else addPath(polyline(entity), matrix, color);
        break;
      case "CIRCLE":
      case "ARC": {
        const start = entity.type === "CIRCLE" ? 0 : entity.startAngle,
          end = entity.type === "CIRCLE" ? Math.PI * 2 : entity.endAngle;
        let sweep = end - start;
        if (sweep < 0) sweep += Math.PI * 2;
        addPath(curve(entity.center, entity.radius, start, sweep), matrix, color);
        break;
      }
      case "ELLIPSE": {
        const center = entity.center, axis = entity.majorAxisEndPoint,
          ratio = entity.axisRatio, start = entity.startAngle ?? 0,
          end = entity.endAngle ?? Math.PI * 2;
        if (!center || !axis || !Number.isFinite(axis.x) || !Number.isFinite(axis.y) ||
            !Number.isFinite(ratio) || ratio <= 0 || !Number.isFinite(start) || !Number.isFinite(end))
          throw new Error("El DXF contiene una elipse inválida.");
        let sweep = end - start;
        if (sweep < 0) sweep += Math.PI * 2;
        const count = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 18)));
        addPath(Array.from({ length: count + 1 }, (_, index) => {
          const angle = start + sweep * index / count;
          return {
            x: center.x + axis.x * Math.cos(angle) - axis.y * ratio * Math.sin(angle),
            y: center.y + axis.y * Math.cos(angle) + axis.x * ratio * Math.sin(angle),
          };
        }), matrix, color);
        break;
      }
      case "SOLID":
        if (entity.points?.length >= 3) {
          unsupported.add("rellenos de SOLID");
          addPath([entity.points[0], entity.points[1], entity.points[3] || entity.points[2], entity.points[2], entity.points[0]], matrix, color);
        }
        break;
      case "POINT": {
        const p = entity.position;
        if (p) addPath([{ x: p.x - 0.6, y: p.y }, { x: p.x + 0.6, y: p.y }], matrix, color);
        break;
      }
      case "TEXT":
      case "MTEXT":
      case "ATTDEF": {
        if (entity.type === "ATTDEF" && (!entity.constant || entity.invisible)) break;
        const horizontal = entity.halign ?? entity.horizontalJustification ?? 0,
          vertical = entity.valign ?? entity.verticalJustification ?? 0,
          position = entity.position || ((horizontal || vertical) && entity.endPoint) || entity.startPoint;
        if (entity.text && position) {
          const height = entity.textHeight ?? entity.height;
          if (!Number.isFinite(height) || height <= 0) {
            unsupported.add("textos sin altura");
            break;
          }
          const direction = entity.directionVector,
            angle = Number.isFinite(entity.rotation)
              ? entity.rotation * Math.PI / 180
              : direction ? Math.atan2(direction.y, direction.x) : 0,
            cos = Math.cos(angle), sin = Math.sin(angle),
            dx = matrix[0] * cos + matrix[2] * sin,
            dy = matrix[1] * cos + matrix[3] * sin;
          labels.push({
            position: geographic(position, matrix),
            heightPoint: geographic({ x: position.x - sin * height, y: position.y + cos * height }, matrix),
            directionPoint: geographic({ x: position.x + cos * height, y: position.y + sin * height }, matrix),
            rotation: Math.atan2(dy, dx) * 180 / Math.PI,
            text: plainText(entity.text),
            color, horizontal, vertical,
            attachment: entity.attachmentPoint || 0,
          });
        }
        break;
      }
      case "DIMENSION": {
        const block = drawing.blocks?.[entity.block];
        if (!block || block.xrefPath || stack.includes(entity.block) ||
            entity.insertionPoint?.x || entity.insertionPoint?.y) {
          unsupported.add("cotas sin bloque compatible");
          break;
        }
        (unsupportedBlocks.get(entity.block) || []).forEach((type) => unsupported.add(type));
        (block.entities || []).filter((child) => child.type !== "POINT").forEach((child) =>
          visit(child, matrix, layerName, color, [...stack, entity.block]),
        );
        break;
      }
      case "INSERT": {
        const block = drawing.blocks?.[entity.name];
        if (!block || block.xrefPath || stack.includes(entity.name)) {
          unsupported.add("bloques externos o recursivos");
          break;
        }
        const origin = block.position || { x: 0, y: 0 }, position = entity.position || { x: 0, y: 0 },
          angle = (entity.rotation || 0) * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle),
          sx = entity.xScale ?? 1, sy = entity.yScale ?? 1,
          cols = entity.columnCount || 1, rows = entity.rowCount || 1;
        if (!Number.isSafeInteger(cols) || cols < 1 || !Number.isSafeInteger(rows) || rows < 1)
          throw new Error("El bloque contiene repeticiones inválidas.");
        (unsupportedBlocks.get(entity.name) || []).forEach((type) => unsupported.add(type));
        for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
          const x = col * (entity.columnSpacing || 0), y = row * (entity.rowSpacing || 0),
            local = [c * sx, s * sx, -s * sy, c * sy,
              position.x + c * x - s * y - c * sx * origin.x + s * sy * origin.y,
              position.y + s * x + c * y - s * sx * origin.x - c * sy * origin.y],
            next = multiply(matrix, local);
          (block.entities || []).forEach((child) => visit(child, next, layerName, color, [...stack, entity.name]));
        }
        break;
      }
      default:
        unsupported.add(entity.type);
    }
  }

  // The parser skips unknown DXF entity types, so detect them in the source too.
  const supported = new Set(["LINE", "LWPOLYLINE", "POLYLINE", "CIRCLE", "ARC", "ELLIPSE", "SOLID", "POINT", "TEXT", "MTEXT", "ATTDEF", "DIMENSION", "INSERT", "VERTEX", "SEQEND"]);
  const lines = contents.matchAll(/([^\r\n]*)(?:\r\n|\r|\n|$)/g);
  let section = "", sectionPending = false, blockName = "", blockHeader = false, record = null;
  function finishRecord() {
    if (!record || record.paper || supported.has(record.type)) return;
    if (record.block) {
      if (!unsupportedBlocks.has(record.block)) unsupportedBlocks.set(record.block, new Set());
      unsupportedBlocks.get(record.block).add(record.type);
    } else if (section === "ENTITIES") unsupported.add(record.type);
  }
  while (true) {
    const codeLine = lines.next(), valueLine = lines.next();
    if (codeLine.done || valueLine.done) break;
    const code = codeLine.value[1].trim(), value = valueLine.value[1].trim();
    if (sectionPending) {
      section = code === "2" ? value : "";
      sectionPending = false;
    } else if (code === "0") {
      finishRecord();
      record = null;
      if (value === "SECTION") sectionPending = true;
      else if (value === "ENDSEC") { section = ""; blockName = ""; blockHeader = false; }
      else if (section === "BLOCKS" && value === "BLOCK") { blockName = ""; blockHeader = true; }
      else if (section === "BLOCKS" && value === "ENDBLK") { blockName = ""; blockHeader = false; }
      else if (section === "ENTITIES" || section === "BLOCKS") {
        blockHeader = false;
        record = { type: value, block: section === "BLOCKS" ? blockName : "", paper: false };
      }
    } else if (section === "BLOCKS" && blockHeader && code === "2" && !blockName) blockName = value;
    else if (record && code === "67" && value === "1") record.paper = true;
  }
  finishRecord();
  drawing.entities.forEach((entity) => visit(entity, identity, "0", null, []));
  if (!paths.length && !labels.length)
    throw new Error("El DXF no contiene geometrías 2D compatibles para mostrar.");
  return { paths, pathColors, labels, unsupported: [...unsupported], outsideColombia };
};

globalThis.leerArchivoDxfReferencia = async function (file) {
  const bytes = await file.arrayBuffer();
  let contents;
  try {
    contents = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    const fallback = new TextDecoder("windows-1252").decode(bytes),
      codepage = fallback.match(/\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n([^\r\n]+)/)?.[1]?.trim(),
      number = codepage?.match(/^ANSI_(125[0-8])$/)?.[1];
    if (codepage && !number)
      throw new Error(`Codificación DXF no compatible: ${codepage}. Exporte el plano en UTF-8.`);
    contents = number && number !== "1252"
      ? new TextDecoder(`windows-${number}`).decode(bytes)
      : fallback;
  }
  if (contents.startsWith("AutoCAD Binary DXF"))
    throw new Error("El DXF binario no es compatible. Guárdelo como DXF ASCII.");
  if (!/(?:^|\r?\n)\s*0\s*\r?\nSECTION\s*(?:\r?\n)/.test(contents) ||
      !/(?:^|\r?\n)\s*0\s*\r?\nEOF\s*$/.test(contents))
    throw new Error("El archivo DXF está incompleto o no es válido.");
  return globalThis.convertirDxfReferencia(contents);
};

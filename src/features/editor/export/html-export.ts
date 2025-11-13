import { fabric } from "fabric";

type Matrix = [number, number, number, number, number, number];

interface HtmlExportOptions {
  json: fabric.CanvasJSON;
  width: number;
  height: number;
  backgroundColor?: string;
}

interface RenderContext {
  workspaceBounds: { left: number; top: number };
  width: number;
  height: number;
  offsetMatrix: Matrix;
}

const DEFAULT_BACKGROUND = "#ffffff";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const escapeAttribute = (value: string) =>
  escapeHtml(value).replace(/\n/g, "&#10;");

const formatNumber = (value: number, fractionDigits = 4) =>
  Number.isFinite(value) ? value.toFixed(fractionDigits) : "0";

const normalizeColor = (value?: string | null) => {
  if (!value || value === "transparent") {
    return "transparent";
  }

  return value;
};

const multiplyMatrix = (a: Matrix, b: Matrix): Matrix => {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
};

const matrixToCss = (matrix: Matrix) =>
  `matrix(${formatNumber(matrix[0])}, ${formatNumber(matrix[1])}, ${formatNumber(
    matrix[2],
  )}, ${formatNumber(matrix[3])}, ${formatNumber(matrix[4], 3)}, ${formatNumber(
    matrix[5],
    3,
  )})`;

const getBaseDimensions = (object: fabric.Object) => {
  const width =
    typeof object.get("width") === "number" && object.get("width") !== 0
      ? (object.get("width") as number)
      : Math.max(object.getScaledWidth() / (object.get("scaleX") || 1), 1);
  const height =
    typeof object.get("height") === "number" && object.get("height") !== 0
      ? (object.get("height") as number)
      : Math.max(object.getScaledHeight() / (object.get("scaleY") || 1), 1);

  return { width, height };
};

const buildBaseStyle = (
  object: fabric.Object,
  context: RenderContext,
  zIndex: number,
) => {
  const matrix = multiplyMatrix(
    context.offsetMatrix,
    object.calcTransformMatrix() as Matrix,
  );
  const { width, height } = getBaseDimensions(object);

  const styles = [
    "position:absolute",
    "transform-origin:0 0",
    `transform:${matrixToCss(matrix)}`,
    `width:${formatNumber(width, 3)}px`,
    `height:${formatNumber(height, 3)}px`,
    `z-index:${zIndex}`,
  ];

  if (object.flipX || object.flipY) {
    const scaleX = object.flipX ? -1 : 1;
    const scaleY = object.flipY ? -1 : 1;
    styles.push(`scale(${scaleX}, ${scaleY})`);
  }

  if (!object.evented) {
    styles.push("pointer-events:none");
  }

  return styles.join(";");
};

const buildTextDecoration = (base: fabric.Textbox, overrides?: Record<string, unknown>) => {
  const decorations: string[] = [];
  const underline = overrides?.underline ?? base.underline;
  const linethrough = overrides?.linethrough ?? base.linethrough;

  if (underline) decorations.push("underline");
  if (linethrough) decorations.push("line-through");

  return decorations.join(" ");
};

const buildCharStyle = (
  textbox: fabric.Textbox,
  lineIndex: number,
  charIndex: number,
) => {
  const style =
    textbox.styles?.[lineIndex]?.[charIndex] ?? ({} as Record<string, unknown>);

  const parts = [
    style.fontFamily || textbox.fontFamily
      ? `font-family:${escapeAttribute(
          (style.fontFamily as string) || textbox.fontFamily || "inherit",
        )}`
      : null,
    style.fontSize || textbox.fontSize
      ? `font-size:${formatNumber(
          (style.fontSize as number) || textbox.fontSize || 16,
          2,
        )}px`
      : null,
    style.fontWeight || textbox.fontWeight
      ? `font-weight:${escapeAttribute(
          (style.fontWeight as string) || textbox.fontWeight?.toString() || "400",
        )}`
      : null,
    style.fontStyle || textbox.fontStyle
      ? `font-style:${escapeAttribute(
          (style.fontStyle as string) || textbox.fontStyle || "normal",
        )}`
      : null,
    `text-decoration:${buildTextDecoration(textbox, style) || "none"}`,
    style.fill || textbox.fill
      ? `color:${escapeAttribute(
          normalizeColor((style.fill as string) || (textbox.fill as string) || "#000000"),
        )}`
      : null,
    style.textBackgroundColor
      ? `background:${escapeAttribute(style.textBackgroundColor as string)}`
      : null,
  ].filter(Boolean);

  return parts.join(";");
};

const renderText = (
  textbox: fabric.Textbox,
  context: RenderContext,
  zIndex: number,
) => {
  const style = buildBaseStyle(textbox, context, zIndex);
  const lines = textbox.text.split("\n");
  const baseColor = normalizeColor(textbox.fill as string);
  const baseStyles = [
    style,
    "display:flex",
    "flex-direction:column",
    "justify-content:flex-start",
    `color:${escapeAttribute(baseColor)}`,
    textbox.fontFamily ? `font-family:${escapeAttribute(textbox.fontFamily)}` : null,
    textbox.fontSize ? `font-size:${formatNumber(textbox.fontSize, 2)}px` : null,
    textbox.fontWeight ? `font-weight:${escapeAttribute(textbox.fontWeight.toString())}` : null,
    textbox.fontStyle ? `font-style:${escapeAttribute(textbox.fontStyle)}` : null,
    `text-align:${textbox.textAlign || "left"}`,
    `line-height:${formatNumber((textbox.lineHeight || 1.16) * 1, 3)}`,
    textbox.charSpacing
      ? `letter-spacing:${formatNumber(textbox.charSpacing / 1000, 4)}em`
      : null,
    "white-space:pre",
  ]
    .filter(Boolean)
    .join(";");

  const renderedLines = lines
    .map((line, lineIndex) => {
      const characters = Array.from(line || " ");

      const renderedChars = characters
        .map((char, charIndex) => {
          const charStyle = buildCharStyle(textbox, lineIndex, charIndex);
          const content =
            char === " "
              ? "&nbsp;"
              : char === "<"
              ? "&lt;"
              : char === ">"
              ? "&gt;"
              : char === "&"
              ? "&amp;"
              : escapeHtml(char);

          return `<span style="${charStyle}">${content}</span>`;
        })
        .join("");

      return `<div style="display:block">${renderedChars || "&nbsp;"}</div>`;
    })
    .join("");

  return `<div class="canvas-text" style="${baseStyles}">${renderedLines}</div>`;
};

const renderRectangle = (
  rect: fabric.Rect,
  context: RenderContext,
  zIndex: number,
) => {
  const style = buildBaseStyle(rect, context, zIndex);
  const parts = [style];

  const fill = normalizeColor(rect.fill as string);
  const stroke = normalizeColor(rect.stroke as string);

  if (fill && fill !== "transparent") {
    parts.push(`background:${escapeAttribute(fill)}`);
  }

  if (stroke && stroke !== "transparent" && rect.strokeWidth) {
    parts.push(
      `border:${formatNumber(rect.strokeWidth, 2)}px ${
        rect.strokeDashArray?.length ? "dashed" : "solid"
      } ${escapeAttribute(stroke)}`,
    );
  }

  if (typeof rect.rx === "number" || typeof rect.ry === "number") {
    const radiusX = rect.rx ?? rect.ry ?? 0;
    const radiusY = rect.ry ?? rect.rx ?? 0;
    parts.push(
      `border-radius:${formatNumber(radiusX, 2)}px / ${formatNumber(radiusY, 2)}px`,
    );
  }

  return `<div class="canvas-rect" style="${parts.join(";")}"></div>`;
};

const renderEllipse = (
  ellipse: fabric.Ellipse,
  context: RenderContext,
  zIndex: number,
) => {
  const style = buildBaseStyle(ellipse, context, zIndex);
  const parts = [style, "border-radius:50%"];

  const fill = normalizeColor(ellipse.fill as string);
  const stroke = normalizeColor(ellipse.stroke as string);

  if (fill && fill !== "transparent") {
    parts.push(`background:${escapeAttribute(fill)}`);
  }

  if (stroke && stroke !== "transparent" && ellipse.strokeWidth) {
    parts.push(
      `border:${formatNumber(ellipse.strokeWidth, 2)}px ${
        ellipse.strokeDashArray?.length ? "dashed" : "solid"
      } ${escapeAttribute(stroke)}`,
    );
  }

  return `<div class="canvas-ellipse" style="${parts.join(";")}"></div>`;
};

const renderTriangle = (
  triangle: fabric.Triangle,
  context: RenderContext,
  zIndex: number,
) => {
  const style = buildBaseStyle(triangle, context, zIndex);
  const parts = [style, "clip-path:polygon(50% 0%, 0% 100%, 100% 100%)"];

  const fill = normalizeColor(triangle.fill as string);
  const stroke = normalizeColor(triangle.stroke as string);

  if (fill && fill !== "transparent") {
    parts.push(`background:${escapeAttribute(fill)}`);
  }

  if (stroke && stroke !== "transparent" && triangle.strokeWidth) {
    parts.push(
      `border:${formatNumber(triangle.strokeWidth, 2)}px ${
        triangle.strokeDashArray?.length ? "dashed" : "solid"
      } ${escapeAttribute(stroke)}`,
    );
  }

  return `<div class="canvas-triangle" style="${parts.join(";")}"></div>`;
};

const renderPolygon = (
  polygon: fabric.Polygon,
  context: RenderContext,
  zIndex: number,
) => {
  const style = buildBaseStyle(polygon, context, zIndex);
  const parts = [style];

  const fill = normalizeColor(polygon.fill as string);
  const stroke = normalizeColor(polygon.stroke as string);
  const { width, height } = getBaseDimensions(polygon);
  const points = polygon.get("points") || [];
  const pathOffset = polygon.get("pathOffset") || new fabric.Point(width / 2, height / 2);

  if (fill && fill !== "transparent") {
    parts.push(`background:${escapeAttribute(fill)}`);
  }

  if (stroke && stroke !== "transparent" && polygon.strokeWidth) {
    parts.push(
      `border:${formatNumber(polygon.strokeWidth, 2)}px ${
        polygon.strokeDashArray?.length ? "dashed" : "solid"
      } ${escapeAttribute(stroke)}`,
    );
  }

  if (Array.isArray(points) && points.length > 0) {
    const clip = points
      .map((point) => {
        const x = ((point.x + pathOffset.x) / width) * 100;
        const y = ((point.y + pathOffset.y) / height) * 100;
        return `${formatNumber(x, 3)}% ${formatNumber(y, 3)}%`;
      })
      .join(", ");
    parts.push(`clip-path:polygon(${clip})`);
  }

  return `<div class="canvas-polygon" style="${parts.join(";")}"></div>`;
};

const renderPath = (
  path: fabric.Path,
  context: RenderContext,
  zIndex: number,
) => {
  const style = buildBaseStyle(path, context, zIndex);
  const stroke = normalizeColor(path.stroke as string);
  const fill = normalizeColor(path.fill as string);
  const d = path.path?.map((segment) => segment.join(" ")).join(" ") ?? "";

  return `<svg class="canvas-path" style="${style}" viewBox="0 0 ${formatNumber(
    path.width || path.getScaledWidth(),
    3,
  )} ${formatNumber(path.height || path.getScaledHeight(), 3)}" preserveAspectRatio="none">
    <path d="${d}" fill="${escapeAttribute(fill)}" stroke="${escapeAttribute(stroke)}" stroke-width="${formatNumber(path.strokeWidth || 1, 3)}" />
  </svg>`;
};

const renderImage = (
  image: fabric.Image,
  context: RenderContext,
  zIndex: number,
) => {
  const style = buildBaseStyle(image, context, zIndex);
  const src =
    typeof image.getSrc === "function"
      ? image.getSrc()
      : (image.getElement() as HTMLImageElement | undefined)?.src || "";

  const filterStyles: string[] = [];

  if (Array.isArray(image.filters) && image.filters.length > 0) {
    filterStyles.push("filter:");
    image.filters.forEach((filter) => {
      if (filter && filter.type === "Brightness") {
        filterStyles.push(`brightness(${formatNumber((filter as any).brightness + 1, 3)})`);
      }
      if (filter && filter.type === "Contrast") {
        filterStyles.push(`contrast(${formatNumber((filter as any).contrast + 1, 3)})`);
      }
      if (filter && filter.type === "Saturation") {
        filterStyles.push(`saturate(${formatNumber((filter as any).saturation + 1, 3)})`);
      }
      if (filter && filter.type === "Blur") {
        filterStyles.push(`blur(${formatNumber((filter as any).blur, 3)}px)`);
      }
      if (filter && filter.type === "Tint") {
        filterStyles.push(`sepia(0.6)`);
      }
    });
  }

  const filterString =
    filterStyles.length > 1 ? `${filterStyles.join(" ")};` : "";

  return `<div class="canvas-image" style="${style}">
      <img src="${escapeAttribute(src)}" alt="" style="width:100%;height:100%;object-fit:cover;${filterString}" />
    </div>`;
};

const renderAudio = (
  group: fabric.Group,
  context: RenderContext,
  zIndex: number,
) => {
  const style = buildBaseStyle(group, context, zIndex);
  const url = ((group as unknown as { audioUrl?: string }).audioUrl as string) || "";
  const name = ((group as unknown as { audioName?: string }).audioName as string) || "Audio";

  return `<div class="canvas-audio" style="${style};display:flex;align-items:center;gap:12px;background:#0f172a;color:#f8fafc;padding:16px;border-radius:16px;box-shadow:0 12px 32px rgba(15,23,42,0.28)">
      <div style="flex:1;display:flex;flex-direction:column;gap:4px">
        <span style="font-size:16px;font-weight:600">${escapeHtml(name)}</span>
        <audio controls preload="metadata" style="width:100%">
          <source src="${escapeAttribute(url)}" />
          Your browser does not support audio playback.
        </audio>
      </div>
    </div>`;
};

const renderVideo = (
  group: fabric.Group,
  context: RenderContext,
  zIndex: number,
) => {
  const style = buildBaseStyle(group, context, zIndex);
  const url = ((group as unknown as { videoUrl?: string }).videoUrl as string) || "";
  const name = ((group as unknown as { videoName?: string }).videoName as string) || "Video";

  return `<div class="canvas-video" style="${style};display:flex;flex-direction:column;background:#0f172a;border-radius:20px;overflow:hidden;box-shadow:0 16px 44px rgba(15,23,42,0.28)">
      <video controls preload="metadata" style="width:100%;height:auto;display:block;background:#000">
        <source src="${escapeAttribute(url)}" />
        Your browser does not support video playback.
      </video>
      <div style="padding:16px 20px;color:#f8fafc;font-size:16px;font-weight:600">${escapeHtml(name)}</div>
    </div>`;
};

const renderObject = (
  object: fabric.Object,
  context: RenderContext,
  zIndex: number,
): string => {
  const dataType = (object as unknown as { data?: { type?: string } }).data?.type;

  if (dataType === "audio-player") {
    return renderAudio(object as fabric.Group, context, zIndex);
  }

  if (dataType === "video-player") {
    return renderVideo(object as fabric.Group, context, zIndex);
  }

  switch (object.type) {
    case "textbox":
    case "text":
    case "i-text":
      return renderText(object as fabric.Textbox, context, zIndex);
    case "rect":
      return renderRectangle(object as fabric.Rect, context, zIndex);
    case "circle":
    case "ellipse":
      return renderEllipse(object as fabric.Ellipse, context, zIndex);
    case "triangle":
      return renderTriangle(object as fabric.Triangle, context, zIndex);
    case "polygon":
      return renderPolygon(object as fabric.Polygon, context, zIndex);
    case "path":
      return renderPath(object as fabric.Path, context, zIndex);
    case "image":
      return renderImage(object as fabric.Image, context, zIndex);
    case "group": {
      const group = object as fabric.Group;
      const children = group.getObjects();
      return children
        .map((child, childIndex) => renderObject(child, context, zIndex + childIndex))
        .join("");
    }
    default:
      return "";
  }
};

const buildDocument = (
  content: string,
  options: { width: number; height: number; background: string },
) => {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>The Canvas Export</title>
    <style>
      :root {
        color-scheme: light;
      }
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        min-height: 100vh;
        background: #f5f6f8;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      body {
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 48px;
      }
      #root {
        width: min(100%, ${options.width}px);
      }
      #responsive-wrapper {
        position: relative;
        width: 100%;
      }
      #responsive-inner {
        position: relative;
        width: ${options.width}px;
        height: ${options.height}px;
        transform-origin: top left;
        background: ${escapeAttribute(options.background)};
        overflow: visible;
      }
      .canvas-text, .canvas-rect, .canvas-ellipse, .canvas-triangle, .canvas-polygon, .canvas-image, .canvas-audio, .canvas-video {
        position: absolute;
      }
    </style>
  </head>
  <body>
    <div id="root">
      <div id="responsive-wrapper">
        <div id="responsive-inner">
          ${content}
        </div>
      </div>
    </div>
    <script>
      (function() {
        const WIDTH = ${options.width};
        const HEIGHT = ${options.height};
        const wrapper = document.getElementById("responsive-wrapper");
        const inner = document.getElementById("responsive-inner");

        const resize = () => {
          if (!wrapper || !inner) return;
          const availableWidth = wrapper.clientWidth;
          const scale = availableWidth / WIDTH;
          inner.style.transform = "scale(" + scale + ")";
          wrapper.style.height = HEIGHT * scale + "px";
        };

        resize();
        window.addEventListener("resize", resize);
      })();
    </script>
  </body>
</html>`;
};

export const generateResponsiveHtml = async ({
  json,
  width,
  height,
  backgroundColor = DEFAULT_BACKGROUND,
}: HtmlExportOptions): Promise<string> => {
  const tempCanvas = new fabric.StaticCanvas(null, {
    width,
    height,
    renderOnAddRemove: false,
  });

  const scene = await new Promise<fabric.Canvas>((resolve) => {
    tempCanvas.loadFromJSON(json, () => {
      resolve(tempCanvas);
    });
  });

  const objects = scene.getObjects();
  const workspace = objects.find((object) => (object as any).name === "clip") as
    | fabric.Rect
    | undefined;

  const workspaceBounds = workspace
    ? workspace.getBoundingRect(true, true)
    : { left: 0, top: 0 };

  const offsetMatrix: Matrix = [
    1,
    0,
    0,
    1,
    -workspaceBounds.left,
    -workspaceBounds.top,
  ];

  const renderContext: RenderContext = {
    workspaceBounds: {
      left: workspaceBounds.left,
      top: workspaceBounds.top,
    },
    width,
    height,
    offsetMatrix,
  };

  const rendered = objects
    .map((object, index) => {
      if ((object as any).name === "clip") {
        return "";
      }

      return renderObject(object, renderContext, index);
    })
    .join("");

  const html = buildDocument(rendered, {
    width,
    height,
    background: normalizeColor(
      (workspace?.fill as string) || backgroundColor || DEFAULT_BACKGROUND,
    ),
  });

  scene.dispose();

  return html;
};


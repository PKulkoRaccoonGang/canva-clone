import { fabric } from "fabric";
import { useCallback, useState, useMemo, useRef, useEffect } from "react";

import {
  Editor,
  FILL_COLOR,
  STROKE_WIDTH,
  STROKE_COLOR,
  CIRCLE_OPTIONS,
  DIAMOND_OPTIONS,
  TRIANGLE_OPTIONS,
  BuildEditorProps,
  RECTANGLE_OPTIONS,
  EditorHookProps,
  STROKE_DASH_ARRAY,
  TEXT_OPTIONS,
  FONT_FAMILY,
  FONT_WEIGHT,
  FONT_SIZE,
  JSON_KEYS,
} from "@/features/editor/types";
import { useHistory } from "@/features/editor/hooks/use-history";
import {
  createFilter,
  downloadFile,
  isTextType,
  transformText
} from "@/features/editor/utils";
import { useHotkeys } from "@/features/editor/hooks/use-hotkeys";
import { useClipboard } from "@/features/editor/hooks//use-clipboard";
import { useAutoResize } from "@/features/editor/hooks/use-auto-resize";
import { useCanvasEvents } from "@/features/editor/hooks/use-canvas-events";
import { useWindowEvents } from "@/features/editor/hooks/use-window-events";
import { useLoadState } from "@/features/editor/hooks/use-load-state";
import { generateResponsiveHtml } from "@/features/editor/export/html-export";

type FormatState = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  linethrough: boolean;
  color?: string;
  backgroundColor?: string;
  fontFamily?: string;
  fontSize?: number;
};

type ClipboardStyleRun = {
  start: number;
  end: number;
  style: Record<string, unknown>;
};

type ClipboardFragment = {
  text: string;
  styles: ClipboardStyleRun[];
};

const DEFAULT_FORMAT_STATE: FormatState = {
  bold: false,
  italic: false,
  underline: false,
  linethrough: false,
};

const stripListPrefixes = (value: string) =>
  value
    .split(/\n/)
    .map((line) => line.replace(/^\s*([•\-*]|\d+\.)\s+/u, ""))
    .join("\n");

const normalizeColor = (value?: string | null) => {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed === "inherit" || trimmed === "initial") {
    return undefined;
  }
  return trimmed;
};

const applyElementStyles = (element: HTMLElement, state: FormatState) => {
  const updated = { ...state };

  const inlineStyle = element.style;

  const fontWeight = inlineStyle.fontWeight || element.getAttribute("font-weight");
  if (fontWeight) {
    const lowered = fontWeight.toLowerCase();
    if (lowered === "bold") {
      updated.bold = true;
    } else {
      const numericWeight = parseInt(lowered, 10);
      if (!Number.isNaN(numericWeight) && numericWeight >= 600) {
        updated.bold = true;
      }
    }
  }

  const fontStyle = inlineStyle.fontStyle || element.getAttribute("font-style");
  if (fontStyle && fontStyle.toLowerCase().includes("italic")) {
    updated.italic = true;
  }

  const textDecoration = inlineStyle.textDecoration || element.getAttribute("text-decoration");
  if (textDecoration) {
    const lower = textDecoration.toLowerCase();
    if (lower.includes("underline")) {
      updated.underline = true;
    }
    if (lower.includes("line-through") || lower.includes("strike")) {
      updated.linethrough = true;
    }
  }

  const color =
    normalizeColor(inlineStyle.color) ||
    normalizeColor(element.getAttribute("color"));
  if (color) {
    updated.color = color;
  }

  const background =
    normalizeColor(inlineStyle.backgroundColor) ||
    normalizeColor(element.getAttribute("bgcolor")) ||
    normalizeColor(inlineStyle.background);
  if (background) {
    updated.backgroundColor = background;
  }

  const fontFamily = inlineStyle.fontFamily || element.getAttribute("face");
  if (fontFamily) {
    updated.fontFamily = fontFamily;
  }

  const fontSizeStyle = inlineStyle.fontSize;
  let fontSize: number | undefined;
  if (fontSizeStyle) {
    const parsed = parseFloat(fontSizeStyle);
    if (!Number.isNaN(parsed)) {
      fontSize = parsed;
    }
  } else {
    const sizeAttr = element.getAttribute("size");
    if (sizeAttr) {
      const numeric = parseFloat(sizeAttr);
      if (!Number.isNaN(numeric)) {
        if (numeric > 7) {
          fontSize = numeric;
        } else {
          const htmlFontMap = [0, 10, 13, 16, 18, 24, 32, 48];
          fontSize = htmlFontMap[Math.round(numeric)] ?? FONT_SIZE;
        }
      }
    }
  }
  if (fontSize) {
    updated.fontSize = fontSize;
  }

  return updated;
};

const parseHtmlFragment = (html: string): ClipboardFragment => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const body = doc.body;

  let text = "";
  const styles: ClipboardStyleRun[] = [];
  const listStack: Array<{ type: "bullet" | "number"; index: number }> = [];

  const pushText = (value: string, state: FormatState) => {
    if (!value) return;

    const normalized = value.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
    if (!normalized) return;

    const start = text.length;
    text += normalized;

    const style: Record<string, unknown> = {};
    if (state.bold) style.fontWeight = "700";
    if (state.italic) style.fontStyle = "italic";
    if (state.underline) style.underline = true;
    if (state.linethrough) style.linethrough = true;
    if (state.color) style.fill = state.color;
    if (state.backgroundColor) style.textBackgroundColor = state.backgroundColor;
    if (state.fontFamily) style.fontFamily = state.fontFamily;
    if (state.fontSize) style.fontSize = state.fontSize;

    if (Object.keys(style).length > 0 && /\S/.test(normalized)) {
      styles.push({
        start,
        end: text.length,
        style,
      });
    }
  };

  const ensureNewline = () => {
    if (text.length && !text.endsWith("\n")) {
      text += "\n";
    }
  };

  const traverse = (node: Node, state: FormatState) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const content = node.textContent;
      if (content) {
        pushText(content, state);
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return;
    }

    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    const nextState: FormatState = applyElementStyles(element, state);

    if (tag === "strong" || tag === "b") {
      nextState.bold = true;
    }
    if (tag === "em" || tag === "i") {
      nextState.italic = true;
    }
    if (tag === "u") {
      nextState.underline = true;
    }
    if (tag === "s" || tag === "strike" || tag === "del") {
      nextState.linethrough = true;
    }

    if (tag === "br") {
      pushText("\n", DEFAULT_FORMAT_STATE);
      return;
    }

    if (tag === "ul" || tag === "ol") {
      listStack.push({ type: tag === "ul" ? "bullet" : "number", index: 0 });
      Array.from(element.childNodes).forEach((child) => traverse(child, nextState));
      listStack.pop();
      ensureNewline();
      return;
    }

    if (tag === "li") {
      const listCtx = listStack[listStack.length - 1];
      if (text.length && !text.endsWith("\n")) {
        pushText("\n", DEFAULT_FORMAT_STATE);
      }

      if (listCtx) {
        if (listCtx.type === "number") {
          listCtx.index += 1;
          pushText(`${listCtx.index}. `, DEFAULT_FORMAT_STATE);
        } else {
          pushText("• ", DEFAULT_FORMAT_STATE);
        }
      }

      Array.from(element.childNodes).forEach((child) => traverse(child, nextState));
      return;
    }

    if (["p", "div", "section", "article", "h1", "h2", "h3", "h4", "h5", "h6"].includes(tag)) {
      if (text.length && !text.endsWith("\n")) {
        pushText("\n", DEFAULT_FORMAT_STATE);
      }
      Array.from(element.childNodes).forEach((child) => traverse(child, nextState));
      ensureNewline();
      return;
    }

    Array.from(element.childNodes).forEach((child) => traverse(child, nextState));
  };

  traverse(body, DEFAULT_FORMAT_STATE);

  return {
    text,
    styles,
  };
};

const parseClipboardData = (clipboardData: DataTransfer | null): ClipboardFragment | null => {
  if (!clipboardData) {
    return null;
  }

  const html = clipboardData.getData("text/html");
  if (html) {
    const fragment = parseHtmlFragment(html);
    if (fragment.text.trim().length > 0) {
      return fragment;
    }
  }

  const plain = clipboardData.getData("text/plain");
  if (plain) {
    return {
      text: plain.replace(/\r\n?/g, "\n"),
      styles: [],
    };
  }

  return null;
};

const applyClipboardFragment = (textbox: fabric.Textbox, fragment: ClipboardFragment) => {
  if (!fragment.text) {
    return false;
  }

  const start = textbox.selectionStart ?? 0;
  const end = textbox.selectionEnd ?? start;
  const before = textbox.text.slice(0, start);
  const after = textbox.text.slice(end);
  const insertedText = fragment.text;

  textbox.text = before + insertedText + after;
  textbox.initDimensions();
  textbox.setSelectionStyles({}, start, start + insertedText.length);

  fragment.styles.forEach(({ start: runStart, end: runEnd, style }) => {
    textbox.setSelectionStyles(style, start + runStart, start + runEnd);
  });

  const nextCursor = start + insertedText.length;
  textbox.selectionStart = nextCursor;
  textbox.selectionEnd = nextCursor;
  if (textbox.hiddenTextarea) {
    textbox.hiddenTextarea.value = textbox.text;
  }

  return insertedText.length > 0;
};

const buildEditor = ({
  save,
  undo,
  redo,
  canRedo,
  canUndo,
  autoZoom,
  copy,
  paste,
  canvas,
  fillColor,
  fontFamily,
  setFontFamily,
  setFillColor,
  strokeColor,
  setStrokeColor,
  strokeWidth,
  setStrokeWidth,
  selectedObjects,
  strokeDashArray,
  setStrokeDashArray,
}: BuildEditorProps): Editor => {
  const generateSaveOptions = () => {
    const { width, height, left, top } = getWorkspace() as fabric.Rect;

    return {
      name: "Image",
      format: "png",
      quality: 1,
      width,
      height,
      left,
      top,
    };
  };

  const savePng = () => {
    const options = generateSaveOptions();

    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    const dataUrl = canvas.toDataURL(options);

    downloadFile(dataUrl, "png");
    autoZoom();
  };

  const saveSvg = () => {
    const options = generateSaveOptions();

    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    const dataUrl = canvas.toDataURL(options);

    downloadFile(dataUrl, "svg");
    autoZoom();
  };

  const saveJpg = () => {
    const options = generateSaveOptions();

    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    const dataUrl = canvas.toDataURL(options);

    downloadFile(dataUrl, "jpg");
    autoZoom();
  };

  const saveJson = async () => {
    const dataUrl = canvas.toJSON(JSON_KEYS);

    await transformText(dataUrl.objects);
    const fileString = `data:text/json;charset=utf-8,${encodeURIComponent(
      JSON.stringify(dataUrl, null, "\t"),
    )}`;
    downloadFile(fileString, "json");
  };

  const saveHtml = async () => {
    const workspace = getWorkspace() as fabric.Rect | undefined;
    const width = workspace?.width ?? canvas.getWidth();
    const height = workspace?.height ?? canvas.getHeight();

    const json = canvas.toJSON(JSON_KEYS);
    await transformText(json.objects);

    const html = await generateResponsiveHtml({
      json,
      width,
      height,
      backgroundColor: (workspace?.fill as string) || undefined,
    });

    const fileString = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
    downloadFile(fileString, "html");
  };

  const loadJson = (json: string) => {
    const data = JSON.parse(json);

    canvas.loadFromJSON(data, () => {
      autoZoom();
    });
  };

  const getWorkspace = () => {
    return canvas
    .getObjects()
    .find((object) => object.name === "clip");
  };

  const center = (object: fabric.Object) => {
    const workspace = getWorkspace();
    const center = workspace?.getCenterPoint();

    if (!center) return;

    // @ts-ignore
    canvas._centerObject(object, center);
  };

  const addToCanvas = (object: fabric.Object) => {
    center(object);
    canvas.add(object);
    canvas.setActiveObject(object);
  };

  const parseFontWeight = (value: unknown) => {
    if (typeof value === "number") {
      return value;
    }

    if (typeof value === "string") {
      if (value === "bold") return 700;
      if (value === "normal") return 400;

      const parsed = parseInt(value, 10);
      if (!Number.isNaN(parsed)) {
        return parsed;
      }
    }

    return FONT_WEIGHT;
  };

  const applyFontWeight = (textbox: fabric.Textbox, weight: number) => {
    const start = textbox.selectionStart ?? 0;
    const end = textbox.selectionEnd ?? 0;

    if (textbox.isEditing && start !== end) {
      textbox.setSelectionStyles(
        { fontWeight: weight.toString() },
        start,
        end,
      );
    } else {
      textbox.set({ fontWeight: weight });
    }
  };

  const readFontWeight = (textbox: fabric.Textbox) => {
    const start = textbox.selectionStart ?? 0;
    const end = textbox.selectionEnd ?? 0;

    if (textbox.isEditing && start !== end) {
      const styles = textbox.getSelectionStyles(start, end);
      if (styles.length > 0 && styles[0]?.fontWeight !== undefined) {
        return parseFontWeight(styles[0]?.fontWeight);
      }
    }

    return parseFontWeight(textbox.get("fontWeight"));
  };

  const applyFontStyle = (textbox: fabric.Textbox, style: string) => {
    const start = textbox.selectionStart ?? 0;
    const end = textbox.selectionEnd ?? 0;

    if (textbox.isEditing && start !== end) {
      textbox.setSelectionStyles({ fontStyle: style }, start, end);
    } else {
      textbox.set({ fontStyle: style });
    }
  };

  const readFontStyle = (textbox: fabric.Textbox) => {
    const start = textbox.selectionStart ?? 0;
    const end = textbox.selectionEnd ?? 0;

    if (textbox.isEditing && start !== end) {
      const styles = textbox.getSelectionStyles(start, end);
      if (styles.length > 0 && styles[0]?.fontStyle !== undefined) {
        return styles[0]?.fontStyle as string;
      }
    }

    return (textbox.get("fontStyle") as string) || "normal";
  };

  const applyFontDecoration = (
    textbox: fabric.Textbox,
    key: "underline" | "linethrough",
    value: boolean,
  ) => {
    const start = textbox.selectionStart ?? 0;
    const end = textbox.selectionEnd ?? 0;

    if (textbox.isEditing && start !== end) {
      textbox.setSelectionStyles({ [key]: value }, start, end);
    } else {
      textbox.set({ [key]: value });
    }
  };

  const readFontDecoration = (
    textbox: fabric.Textbox,
    key: "underline" | "linethrough",
  ) => {
    const start = textbox.selectionStart ?? 0;
    const end = textbox.selectionEnd ?? 0;

    if (textbox.isEditing && start !== end) {
      const styles = textbox.getSelectionStyles(start, end);
      if (styles.length > 0 && styles[0]?.[key] !== undefined) {
        return Boolean(styles[0]?.[key]);
      }
    }

    return Boolean(textbox.get(key));
  };

  const applyListStyle = (textbox: fabric.Textbox, style: "none" | "bullet" | "number") => {
    const lines = textbox.text?.split(/\n/) || [];

    if (style === "none") {
      textbox.text = stripListPrefixes(textbox.text);
      return;
    }

    let counter = 0;
    textbox.text = lines
      .map((line) => {
        const cleaned = line.replace(/^\s*([•\-*]|\d+\.)\s+/u, "");
        if (!cleaned.trim()) {
          return "";
        }

        if (style === "bullet") {
          return `• ${cleaned.trimStart()}`;
        }

        counter += 1;
        return `${counter}. ${cleaned.trimStart()}`;
      })
      .join("\n");
  };

  const detectListStyle = (textbox: fabric.Textbox): "none" | "bullet" | "number" => {
    const lines = textbox.text.split(/\n/).filter((line) => line.trim().length > 0);
    if (lines.length === 0) {
      return "none";
    }

    const bulletPattern = /^(\s*[•\-*]\s+)/u;
    const numberPattern = /^(\s*\d+\.\s+)/u;

    const bulletMatches = lines.every((line) => bulletPattern.test(line));
    if (bulletMatches) {
      return "bullet";
    }

    const numberMatches = lines.every((line) => numberPattern.test(line));
    if (numberMatches) {
      return "number";
    }

    return "none";
  };

  return {
    savePng,
    saveJpg,
    saveSvg,
    saveJson,
    saveHtml,
    loadJson,
    canUndo,
    canRedo,
    autoZoom,
    getWorkspace,
    zoomIn: () => {
      let zoomRatio = canvas.getZoom();
      zoomRatio += 0.05;
      const center = canvas.getCenter();
      canvas.zoomToPoint(
        new fabric.Point(center.left, center.top),
        zoomRatio > 1 ? 1 : zoomRatio
      );
    },
    zoomOut: () => {
      let zoomRatio = canvas.getZoom();
      zoomRatio -= 0.05;
      const center = canvas.getCenter();
      canvas.zoomToPoint(
        new fabric.Point(center.left, center.top),
        zoomRatio < 0.2 ? 0.2 : zoomRatio,
      );
    },
    changeSize: (value: { width: number; height: number }) => {
      const workspace = getWorkspace();

      workspace?.set(value);
      autoZoom();
      save();
    },
    changeBackground: (value: string) => {
      const workspace = getWorkspace();
      workspace?.set({ fill: value });
      canvas.renderAll();
      save();
    },
    enableDrawingMode: () => {
      canvas.discardActiveObject();
      canvas.renderAll();
      canvas.isDrawingMode = true;
      canvas.freeDrawingBrush.width = strokeWidth;
      canvas.freeDrawingBrush.color = strokeColor;
    },
    disableDrawingMode: () => {
      canvas.isDrawingMode = false;
    },
    onUndo: () => undo(),
    onRedo: () => redo(),
    onCopy: () => copy(),
    onPaste: () => paste(),
    changeImageFilter: (value: string) => {
      const objects = canvas.getActiveObjects();
      objects.forEach((object) => {
        if (object.type === "image") {
          const imageObject = object as fabric.Image;

          const effect = createFilter(value);

          imageObject.filters = effect ? [effect] : [];
          imageObject.applyFilters();
          canvas.renderAll();
        }
      });
    },
    addImage: (value: string) => {
      fabric.Image.fromURL(
        value,
        (image) => {
          const workspace = getWorkspace();

          image.scaleToWidth(workspace?.width || 0);
          image.scaleToHeight(workspace?.height || 0);

          addToCanvas(image);
        },
        {
          crossOrigin: "anonymous",
        },
      );
    },
    delete: () => {
      canvas.getActiveObjects().forEach((object) => canvas.remove(object));
      canvas.discardActiveObject();
      canvas.renderAll();
    },
    addText: (value, options) => {
      const object = new fabric.Textbox(value, {
        ...TEXT_OPTIONS,
        fill: fillColor,
        ...options,
      });

      addToCanvas(object);
    },
    addAudio: ({ url, name }) => {
      const WIDTH = 320;
      const HEIGHT = 100;
      const BUTTON_CENTER_X = -WIDTH / 2 + 48;

      const background = new fabric.Rect({
        width: WIDTH,
        height: HEIGHT,
        rx: 24,
        ry: 24,
        fill: "#111827",
        stroke: "#1f2937",
        strokeWidth: 2,
        originX: "center",
        originY: "center",
        name: "audio-background",
        evented: false,
      });

      const button = new fabric.Circle({
        radius: 24,
        fill: "#FBBF24",
        originX: "center",
        originY: "center",
        left: BUTTON_CENTER_X,
        top: 0,
        name: "audio-button",
        hoverCursor: "pointer",
      });

      const playIcon = new fabric.Triangle({
        width: 20,
        height: 20,
        fill: "#111827",
        originX: "center",
        originY: "center",
        angle: 90,
        left: BUTTON_CENTER_X + 2,
        top: 0,
        name: "audio-play-icon",
        hoverCursor: "pointer",
      });

      const pauseBarLeft = new fabric.Rect({
        width: 6,
        height: 20,
        rx: 2,
        ry: 2,
        fill: "#111827",
        originX: "center",
        originY: "center",
        left: BUTTON_CENTER_X - 4,
        top: 0,
        name: "audio-pause-left",
        hoverCursor: "pointer",
        visible: false,
      });

      const pauseBarRight = new fabric.Rect({
        width: 6,
        height: 20,
        rx: 2,
        ry: 2,
        fill: "#111827",
        originX: "center",
        originY: "center",
        left: BUTTON_CENTER_X + 6,
        top: 0,
        name: "audio-pause-right",
        hoverCursor: "pointer",
        visible: false,
      });

      const title = new fabric.Textbox(name, {
        fontSize: 18,
        fill: "#F9FAFB",
        width: WIDTH - 140,
        originX: "left",
        originY: "center",
        left: -WIDTH / 2 + 96,
        top: -16,
        name: "audio-title",
        editable: false,
      });

      const status = new fabric.Text("00:00", {
        fontSize: 14,
        fill: "#9CA3AF",
        originX: "left",
        originY: "center",
        left: -WIDTH / 2 + 96,
        top: 20,
        name: "audio-status",
        editable: false,
      });

      const group = new fabric.Group(
        [
          background,
          button,
          playIcon,
          pauseBarLeft,
          pauseBarRight,
          title,
          status,
        ],
        {
          name: "audio",
          hasControls: true,
          hasBorders: true,
          padding: 16,
        },
      ) as fabric.Group & {
        audioUrl?: string;
        audioName?: string;
        audioId?: string;
      };

      group.audioUrl = url;
      group.audioName = name;
      group.audioId = `audio-${Date.now()}-${Math.random()}`;
      group.set("data", {
        type: "audio-player",
        audioId: group.audioId,
      });

      addToCanvas(group);
    },
    addVideo: ({ url, name }) => {
      const container = new fabric.Rect({
        width: 460,
        height: 260,
        rx: 20,
        ry: 20,
        fill: "#111827",
        stroke: "#1f2937",
        strokeWidth: 2,
        name: "video-container",
        evented: true,
      });

      const videoFrame = new fabric.Rect({
        width: 420,
        height: 200,
        rx: 16,
        ry: 16,
        fill: "#0F172A",
        left: -210,
        top: -110,
        originX: "left",
        originY: "top",
        name: "video-frame",
        evented: false,
      });

      const label = new fabric.Textbox(name, {
        width: 420,
        fontSize: 16,
        fill: "#F9FAFB",
        originX: "center",
        originY: "center",
        top: 100,
        name: "video-label",
        editable: false,
      });

      const group = new fabric.Group([container, videoFrame, label], {
        name: "video",
        padding: 16,
        hasControls: true,
        hasBorders: true,
      }) as fabric.Group & {
        videoUrl?: string;
        videoName?: string;
        videoId?: string;
      };

      group.videoUrl = url;
      group.videoName = name;
      group.videoId = `video-${Date.now()}-${Math.random()}`;
      group.set("data", {
        type: "video-player",
        videoId: group.videoId,
      });

      addToCanvas(group);
    },
    getActiveOpacity: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return 1;
      }

      const value = selectedObject.get("opacity") || 1;

      return value;
    },
    changeFontSize: (value: number) => {
      canvas.getActiveObjects().forEach((object) => {
        if (isTextType(object.type)) {
          // @ts-ignore
          // Faulty TS library, fontSize exists.
          object.set({ fontSize: value });
        }
      });
      canvas.renderAll();
    },
    getActiveFontSize: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return FONT_SIZE;
      }

      // @ts-ignore
      // Faulty TS library, fontSize exists.
      const value = selectedObject.get("fontSize") || FONT_SIZE;

      return value;
    },
    changeTextAlign: (value: string) => {
      canvas.getActiveObjects().forEach((object) => {
        if (isTextType(object.type)) {
          // @ts-ignore
          // Faulty TS library, textAlign exists.
          object.set({ textAlign: value });
        }
      });
      canvas.renderAll();
    },
    getActiveTextAlign: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return "left";
      }

      // @ts-ignore
      // Faulty TS library, textAlign exists.
      const value = selectedObject.get("textAlign") || "left";

      return value;
    },
    changeFontUnderline: (value: boolean) => {
      canvas.getActiveObjects().forEach((object) => {
        if (isTextType(object.type)) {
          applyFontDecoration(object as fabric.Textbox, "underline", value);
        }
      });
      canvas.renderAll();
    },
    getActiveFontUnderline: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return false;
      }

      if (isTextType(selectedObject.type)) {
        return readFontDecoration(selectedObject as fabric.Textbox, "underline");
      }

      return false;
    },
    changeFontLinethrough: (value: boolean) => {
      canvas.getActiveObjects().forEach((object) => {
        if (isTextType(object.type)) {
          applyFontDecoration(object as fabric.Textbox, "linethrough", value);
        }
      });
      canvas.renderAll();
    },
    getActiveFontLinethrough: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return false;
      }

      if (isTextType(selectedObject.type)) {
        return readFontDecoration(selectedObject as fabric.Textbox, "linethrough");
      }

      return false;
    },
    changeFontStyle: (value: string) => {
      canvas.getActiveObjects().forEach((object) => {
        if (isTextType(object.type)) {
          applyFontStyle(object as fabric.Textbox, value);
        }
      });
      canvas.renderAll();
    },
    getActiveFontStyle: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return "normal";
      }

      if (isTextType(selectedObject.type)) {
        return readFontStyle(selectedObject as fabric.Textbox);
      }

      return "normal";
    },
    changeFontWeight: (value: number) => {
      canvas.getActiveObjects().forEach((object) => {
        if (isTextType(object.type)) {
          applyFontWeight(object as fabric.Textbox, value);
        }
      });
      canvas.renderAll();
    },
    changeOpacity: (value: number) => {
      canvas.getActiveObjects().forEach((object) => {
        object.set({ opacity: value });
      });
      canvas.renderAll();
    },
    bringForward: () => {
      canvas.getActiveObjects().forEach((object) => {
        canvas.bringForward(object);
      });

      canvas.renderAll();

      const workspace = getWorkspace();
      workspace?.sendToBack();
    },
    sendBackwards: () => {
      canvas.getActiveObjects().forEach((object) => {
        canvas.sendBackwards(object);
      });

      canvas.renderAll();
      const workspace = getWorkspace();
      workspace?.sendToBack();
    },
    changeFontFamily: (value: string) => {
      setFontFamily(value);
      canvas.getActiveObjects().forEach((object) => {
        if (isTextType(object.type)) {
          // @ts-ignore
          // Faulty TS library, fontFamily exists.
          object.set({ fontFamily: value });
        }
      });
      canvas.renderAll();
    },
    changeFillColor: (value: string) => {
      setFillColor(value);
      canvas.getActiveObjects().forEach((object) => {
        object.set({ fill: value });
      });
      canvas.renderAll();
    },
    changeStrokeColor: (value: string) => {
      setStrokeColor(value);
      canvas.getActiveObjects().forEach((object) => {
        // Text types don't have stroke
        if (isTextType(object.type)) {
          object.set({ fill: value });
          return;
        }

        object.set({ stroke: value });
      });
      canvas.freeDrawingBrush.color = value;
      canvas.renderAll();
    },
    changeStrokeWidth: (value: number) => {
      setStrokeWidth(value);
      canvas.getActiveObjects().forEach((object) => {
        object.set({ strokeWidth: value });
      });
      canvas.freeDrawingBrush.width = value;
      canvas.renderAll();
    },
    changeStrokeDashArray: (value: number[]) => {
      setStrokeDashArray(value);
      canvas.getActiveObjects().forEach((object) => {
        object.set({ strokeDashArray: value });
      });
      canvas.renderAll();
    },
    changeListType: (style: "none" | "bullet" | "number") => {
      canvas.getActiveObjects().forEach((object) => {
        if (isTextType(object.type)) {
          applyListStyle(object as fabric.Textbox, style);
        }
      });
      canvas.renderAll();
    },
    clearFormatting: () => {
      let updated = false;
      canvas.getActiveObjects().forEach((object) => {
        if (!isTextType(object.type)) {
          return;
        }

        const textbox = object as fabric.Textbox;
        const resetStyle = {
          fontWeight: FONT_WEIGHT.toString(),
          fontStyle: "normal",
          underline: false,
          linethrough: false,
          fill: FILL_COLOR,
          textBackgroundColor: "",
          fontFamily: FONT_FAMILY,
          fontSize: FONT_SIZE,
        };

        if (textbox.isEditing) {
          const start = textbox.selectionStart ?? 0;
          const end = textbox.selectionEnd ?? start;

          if (start !== end) {
            textbox.setSelectionStyles(resetStyle, start, end);
          } else {
            textbox.set({
              fontWeight: FONT_WEIGHT,
              fontStyle: "normal",
              fill: FILL_COLOR,
              textBackgroundColor: "",
              fontFamily: FONT_FAMILY,
              fontSize: FONT_SIZE,
            });
            textbox.setSelectionStyles(resetStyle, 0, textbox.text.length);
            textbox.text = stripListPrefixes(textbox.text);
            textbox.initDimensions();
          }
        } else {
          textbox.set({
            fontWeight: FONT_WEIGHT,
            fontStyle: "normal",
            fill: FILL_COLOR,
            textBackgroundColor: "",
            fontFamily: FONT_FAMILY,
            fontSize: FONT_SIZE,
          });
          textbox.setSelectionStyles(resetStyle, 0, textbox.text.length);
          textbox.text = stripListPrefixes(textbox.text);
          textbox.initDimensions();
        }

        if (textbox.hiddenTextarea) {
          textbox.hiddenTextarea.value = textbox.text;
        }

        updated = true;
      });

      if (updated) {
        canvas.renderAll();
        save();
      }
    },
    addCircle: () => {
      const object = new fabric.Circle({
        ...CIRCLE_OPTIONS,
        fill: fillColor,
        stroke: strokeColor,
        strokeWidth: strokeWidth,
        strokeDashArray: strokeDashArray,
      });

      addToCanvas(object);
    },
    addSoftRectangle: () => {
      const object = new fabric.Rect({
        ...RECTANGLE_OPTIONS,
        rx: 50,
        ry: 50,
        fill: fillColor,
        stroke: strokeColor,
        strokeWidth: strokeWidth,
        strokeDashArray: strokeDashArray,
      });

      addToCanvas(object);
    },
    addRectangle: () => {
      const object = new fabric.Rect({
        ...RECTANGLE_OPTIONS,
        fill: fillColor,
        stroke: strokeColor,
        strokeWidth: strokeWidth,
        strokeDashArray: strokeDashArray,
      });

      addToCanvas(object);
    },
    addTriangle: () => {
      const object = new fabric.Triangle({
        ...TRIANGLE_OPTIONS,
        fill: fillColor,
        stroke: strokeColor,
        strokeWidth: strokeWidth,
        strokeDashArray: strokeDashArray,
      });

      addToCanvas(object);
    },
    addInverseTriangle: () => {
      const HEIGHT = TRIANGLE_OPTIONS.height;
      const WIDTH = TRIANGLE_OPTIONS.width;

      const object = new fabric.Polygon(
        [
          { x: 0, y: 0 },
          { x: WIDTH, y: 0 },
          { x: WIDTH / 2, y: HEIGHT },
        ],
        {
          ...TRIANGLE_OPTIONS,
          fill: fillColor,
          stroke: strokeColor,
          strokeWidth: strokeWidth,
          strokeDashArray: strokeDashArray,
        }
      );

      addToCanvas(object);
    },
    addDiamond: () => {
      const HEIGHT = DIAMOND_OPTIONS.height;
      const WIDTH = DIAMOND_OPTIONS.width;

      const object = new fabric.Polygon(
        [
          { x: WIDTH / 2, y: 0 },
          { x: WIDTH, y: HEIGHT / 2 },
          { x: WIDTH / 2, y: HEIGHT },
          { x: 0, y: HEIGHT / 2 },
        ],
        {
          ...DIAMOND_OPTIONS,
          fill: fillColor,
          stroke: strokeColor,
          strokeWidth: strokeWidth,
          strokeDashArray: strokeDashArray,
        }
      );
      addToCanvas(object);
    },
    canvas,
    getActiveFontWeight: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return FONT_WEIGHT;
      }

      if (isTextType(selectedObject.type)) {
        return readFontWeight(selectedObject as fabric.Textbox);
      }

      return FONT_WEIGHT;
    },
    getActiveFontFamily: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return fontFamily;
      }

      // @ts-ignore
      // Faulty TS library, fontFamily exists.
      const value = selectedObject.get("fontFamily") || fontFamily;

      return value;
    },
    getActiveFillColor: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return fillColor;
      }

      const value = selectedObject.get("fill") || fillColor;

      // Currently, gradients & patterns are not supported
      return value as string;
    },
    getActiveStrokeColor: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return strokeColor;
      }

      const value = selectedObject.get("stroke") || strokeColor;

      return value;
    },
    getActiveStrokeWidth: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return strokeWidth;
      }

      const value = selectedObject.get("strokeWidth") || strokeWidth;

      return value;
    },
    getActiveStrokeDashArray: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject) {
        return strokeDashArray;
      }

      const value = selectedObject.get("strokeDashArray") || strokeDashArray;

      return value;
    },
    getActiveListType: () => {
      const selectedObject = selectedObjects[0];

      if (!selectedObject || !isTextType(selectedObject.type)) {
        return "none";
      }

      return detectListStyle(selectedObject as fabric.Textbox);
    },
    selectedObjects,
  };
};

export const useEditor = ({
  defaultState,
  defaultHeight,
  defaultWidth,
  clearSelectionCallback,
  saveCallback,
}: EditorHookProps) => {
  const initialState = useRef(defaultState);
  const initialWidth = useRef(defaultWidth);
  const initialHeight = useRef(defaultHeight);

  const [canvas, setCanvas] = useState<fabric.Canvas | null>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [selectedObjects, setSelectedObjects] = useState<fabric.Object[]>([]);

  const [fontFamily, setFontFamily] = useState(FONT_FAMILY);
  const [fillColor, setFillColor] = useState(FILL_COLOR);
  const [strokeColor, setStrokeColor] = useState(STROKE_COLOR);
  const [strokeWidth, setStrokeWidth] = useState(STROKE_WIDTH);
  const [strokeDashArray, setStrokeDashArray] = useState<number[]>(STROKE_DASH_ARRAY);

  useWindowEvents();

  const {
    save,
    canRedo,
    canUndo,
    undo,
    redo,
    canvasHistory,
    setHistoryIndex,
  } = useHistory({
    canvas,
    saveCallback
  });

  const { copy, paste } = useClipboard({ canvas });

  const { autoZoom } = useAutoResize({
    canvas,
    container,
  });

  useCanvasEvents({
    save,
    canvas,
    setSelectedObjects,
    clearSelectionCallback,
  });

  useHotkeys({
    undo,
    redo,
    copy,
    paste,
    save,
    canvas,
  });

  useLoadState({
    canvas,
    autoZoom,
    initialState,
    canvasHistory,
    setHistoryIndex,
  });

  useEffect(() => {
    if (!canvas) {
      return;
    }

    const handleEditingEntered = (event: fabric.IEvent<Event>) => {
      const textbox = event.target as fabric.Textbox | undefined;
      if (!textbox || !textbox.hiddenTextarea) {
        return;
      }

      const onPaste = (e: ClipboardEvent) => {
        const fragment = parseClipboardData(e.clipboardData);
        if (!fragment) {
          return;
        }

        e.preventDefault();
        const applied = applyClipboardFragment(textbox, fragment);
        if (applied) {
          textbox.canvas?.requestRenderAll();
          save();
        }
      };

      const textarea = textbox.hiddenTextarea;
      textarea.addEventListener("paste", onPaste);

      const cleanup = () => {
        textarea.removeEventListener("paste", onPaste);
        textbox.off("editing:exited", cleanup);
      };

      textbox.on("editing:exited", cleanup);
    };

    canvas.on("text:editing:entered", handleEditingEntered);

    return () => {
      canvas.off("text:editing:entered", handleEditingEntered);
    };
  }, [canvas, save]);

  const editor = useMemo(() => {
    if (canvas) {
      return buildEditor({
        save,
        undo,
        redo,
        canUndo,
        canRedo,
        autoZoom,
        copy,
        paste,
        canvas,
        fillColor,
        strokeWidth,
        strokeColor,
        setFillColor,
        setStrokeColor,
        setStrokeWidth,
        strokeDashArray,
        selectedObjects,
        setStrokeDashArray,
        fontFamily,
        setFontFamily,
      });
    }

    return undefined;
  },
  [
    canRedo,
    canUndo,
    undo,
    redo,
    save,
    autoZoom,
    copy,
    paste,
    canvas,
    fillColor,
    strokeWidth,
    strokeColor,
    selectedObjects,
    strokeDashArray,
    fontFamily,
  ]);

  const init = useCallback(
    ({
      initialCanvas,
      initialContainer,
    }: {
      initialCanvas: fabric.Canvas;
      initialContainer: HTMLDivElement;
    }) => {
      fabric.Object.prototype.set({
        cornerColor: "#FFF",
        cornerStyle: "circle",
        borderColor: "#3b82f6",
        borderScaleFactor: 1.5,
        transparentCorners: false,
        borderOpacityWhenMoving: 1,
        cornerStrokeColor: "#3b82f6",
      });

      const initialWorkspace = new fabric.Rect({
        width: initialWidth.current,
        height: initialHeight.current,
        name: "clip",
        fill: "white",
        selectable: false,
        hasControls: false,
        shadow: new fabric.Shadow({
          color: "rgba(0,0,0,0.8)",
          blur: 5,
        }),
      });

      initialCanvas.setWidth(initialContainer.offsetWidth);
      initialCanvas.setHeight(initialContainer.offsetHeight);

      initialCanvas.add(initialWorkspace);
      initialCanvas.centerObject(initialWorkspace);
      initialCanvas.clipPath = initialWorkspace;

      setCanvas(initialCanvas);
      setContainer(initialContainer);

      const currentState = JSON.stringify(
        initialCanvas.toJSON(JSON_KEYS)
      );
      canvasHistory.current = [currentState];
      setHistoryIndex(0);
    },
    [
      canvasHistory, // No need, this is from useRef
      setHistoryIndex, // No need, this is from useState
    ]
  );

  return { init, editor };
};

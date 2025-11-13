import { fabric } from "fabric";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { generateResponsiveHtml } from "@/features/editor/export/html-export";

const STORAGE_KEY = "canvas-editor-state";
const DEFAULT_DIMENSION = 1080;

type StoredProject = {
  json?: string | object;
  width?: number;
  height?: number;
};

type FabricState = {
  json: fabric.CanvasJSON;
  width: number;
  height: number;
};

const decodeBase64Json = (value: string): StoredProject | null => {
  try {
    const normalized = value.replace(/\s/g, "");
    const decoded = atob(normalized);
    return JSON.parse(decoded);
  } catch {
    return null;
  }
};

const coerceProject = (raw: StoredProject | fabric.CanvasJSON | string | null): FabricState => {
  if (!raw) {
    throw new Error("Failed to retrieve slide data.");
  }

  if (typeof raw === "string") {
    return coerceProject({ json: raw });
  }

  if (Array.isArray((raw as fabric.CanvasJSON).objects)) {
    const scene = raw as fabric.CanvasJSON;
    return {
      json: scene,
      width: (scene as unknown as { width?: number }).width ?? DEFAULT_DIMENSION,
      height: (scene as unknown as { height?: number }).height ?? DEFAULT_DIMENSION,
    };
  }

  if (typeof raw === "object" && raw !== null) {
    const project = raw as StoredProject;
    let jsonString: string | undefined;

    if (typeof project.json === "string") {
      jsonString = project.json;
    } else if (project.json && typeof project.json === "object") {
      jsonString = JSON.stringify(project.json);
    }

    if (!jsonString) {
      throw new Error("The project does not contain canvas JSON data.");
    }

    const parsed = JSON.parse(jsonString) as fabric.CanvasJSON;

    return {
      json: parsed,
      width:
        project.width ??
        (parsed as unknown as { width?: number }).width ??
        DEFAULT_DIMENSION,
      height:
        project.height ??
        (parsed as unknown as { height?: number }).height ??
        DEFAULT_DIMENSION,
    };
  }

  throw new Error("Unsupported slide data format.");
};

const getStoredProject = (): StoredProject | null => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const SlideViewer = () => {
  const [searchParams] = useSearchParams();
  const [html, setHtml] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const paramsKey = useMemo(() => searchParams.toString(), [searchParams]);

  useEffect(() => {
    let cancelled = false;

    const resolveProject = async () => {
      setLoading(true);
      setError(null);

      try {
        let project: StoredProject | fabric.CanvasJSON | string | null = null;

        const stateParam = searchParams.get("state");
        const urlParam = searchParams.get("url");

        if (stateParam) {
          const decoded = decodeBase64Json(stateParam);
          if (!decoded) {
            throw new Error("Error decoding state parameter.");
          }
          project = decoded;
        } else if (urlParam) {
          const response = await fetch(urlParam);
          if (!response.ok) {
            throw new Error(`Error loading data from ${urlParam}.`);
          }

          const remote = await response.json();
          project = remote;
        } else {
          project = getStoredProject();
        }

        const scene = coerceProject(project);
        const htmlOutput = await generateResponsiveHtml({
          json: scene.json,
          width: scene.width,
          height: scene.height,
          backgroundColor: undefined,
        });

        if (!cancelled) {
          setHtml(htmlOutput);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : "Error loading slide.";
          setError(message);
          setLoading(false);
        }
      }
    };

    void resolveProject();

    return () => {
      cancelled = true;
    };
  }, [paramsKey, searchParams]);

  return (
    <div className="w-full min-h-screen flex flex-col items-center justify-center bg-muted/60 px-6 py-12">
      <div className="w-full max-w-5xl flex flex-col gap-6">
        {loading && (
          <div className="flex flex-col items-center justify-center gap-4 bg-white border rounded-lg py-16 shadow-sm">
            <div className="h-12 w-12 border-4 border-slate-900/20 border-t-slate-900 rounded-full animate-spin" />
            <p className="text-sm text-slate-600">Rendering slide…</p>
          </div>
        )}

        {!loading && !error && html && (
          <div className="bg-white border rounded-xl shadow-lg overflow-hidden">
            <iframe
              title="Slide preview"
              srcDoc={html}
              sandbox="allow-scripts allow-same-origin"
              className="w-full h-[80vh]"
            />
          </div>
        )}
      </div>
    </div>
  );
};


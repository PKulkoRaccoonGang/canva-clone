"use client";

import { fabric } from "fabric";
import debounce from "lodash.debounce";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  ActiveTool,
  selectionDependentTools,
} from "@/features/editor/types";
import { Navbar } from "@/features/editor/components/navbar";
import { Footer } from "@/features/editor/components/footer";
import { useEditor } from "@/features/editor/hooks/use-editor";
import { Sidebar } from "@/features/editor/components/sidebar";
import { Toolbar } from "@/features/editor/components/toolbar";
import { ShapeSidebar } from "@/features/editor/components/shape-sidebar";
import { FillColorSidebar } from "@/features/editor/components/fill-color-sidebar";
import { StrokeColorSidebar } from "@/features/editor/components/stroke-color-sidebar";
import { StrokeWidthSidebar } from "@/features/editor/components/stroke-width-sidebar";
import { OpacitySidebar } from "@/features/editor/components/opacity-sidebar";
import { TextSidebar } from "@/features/editor/components/text-sidebar";
import { FontSidebar } from "@/features/editor/components/font-sidebar";
import { FilterSidebar } from "@/features/editor/components/filter-sidebar";
import { DrawSidebar } from "@/features/editor/components/draw-sidebar";
import { SettingsSidebar } from "@/features/editor/components/settings-sidebar";
import { AudioSidebar } from "@/features/editor/components/audio-sidebar";
import { VideoSidebar } from "@/features/editor/components/video-sidebar";
import { ImageSidebar } from "@/features/editor/components/image-sidebar";

type SaveStatus = "idle" | "saving" | "saved" | "error";

interface StoredProject {
  id: string;
  json?: string;
  height: number;
  width: number;
}

const DEFAULT_PROJECT: StoredProject = {
  id: "local-project",
  height: 1080,
  width: 1080,
};

const STORAGE_KEY = "canvas-editor-state";

export const Editor = () => {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const statusTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [initialData] = useState<StoredProject>(() => {
    if (typeof window === "undefined") {
      return DEFAULT_PROJECT;
    }

    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);

      if (stored) {
        const parsed = JSON.parse(stored);
        return {
          id: parsed.id ?? DEFAULT_PROJECT.id,
          json: parsed.json,
          height: parsed.height ?? DEFAULT_PROJECT.height,
          width: parsed.width ?? DEFAULT_PROJECT.width,
        };
      }
    } catch {
      // ignore parsing errors and fall back to defaults
    }

    return DEFAULT_PROJECT;
  });

  const saveToStorage = useCallback(
    (values: { json: string; height: number; width: number }) => {
      if (typeof window === "undefined") {
        return;
      }

      setSaveStatus("saving");

      try {
        const payload: StoredProject = {
          id: initialData.id,
          json: values.json,
          height: values.height,
          width: values.width,
        };

        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));

        if (statusTimeoutRef.current) {
          clearTimeout(statusTimeoutRef.current);
        }

        statusTimeoutRef.current = setTimeout(() => {
          setSaveStatus("saved");
        }, 300);
      } catch {
        setSaveStatus("error");
      }
    },
    [initialData.id],
  );

  const debouncedSave = useMemo(
    () =>
      debounce(
        (values: { json: string; height: number; width: number }) => {
          saveToStorage(values);
        },
        500,
      ),
    [saveToStorage],
  );

  useEffect(() => {
    if (initialData.json) {
      setSaveStatus("saved");
    }
  }, [initialData.json]);

  useEffect(
    () => () => {
      debouncedSave.cancel();

      if (statusTimeoutRef.current) {
        clearTimeout(statusTimeoutRef.current);
      }
    },
    [debouncedSave],
  );

  const [activeTool, setActiveTool] = useState<ActiveTool>("select");

  const onClearSelection = useCallback(() => {
    if (selectionDependentTools.includes(activeTool)) {
      setActiveTool("select");
    }
  }, [activeTool]);

  const { init, editor } = useEditor({
    defaultState: initialData.json,
    defaultWidth: initialData.width ?? DEFAULT_PROJECT.width,
    defaultHeight: initialData.height ?? DEFAULT_PROJECT.height,
    clearSelectionCallback: onClearSelection,
    saveCallback: debouncedSave,
  });

  const onChangeActiveTool = useCallback((tool: ActiveTool) => {
    if (tool === "draw") {
      editor?.enableDrawingMode();
    }

    if (activeTool === "draw") {
      editor?.disableDrawingMode();
    }

    if (tool === activeTool) {
      return setActiveTool("select");
    }

    setActiveTool(tool);
  }, [activeTool, editor]);

  const canvasRef = useRef(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = new fabric.Canvas(canvasRef.current, {
      controlsAboveOverlay: true,
      preserveObjectStacking: true,
    });

    init({
      initialCanvas: canvas,
      initialContainer: containerRef.current!,
    });

    return () => {
      canvas.dispose();
    };
  }, [init]);

  return (
    <div className="h-full flex flex-col">
      <Navbar
        editor={editor}
        activeTool={activeTool}
        onChangeActiveTool={onChangeActiveTool}
        saveStatus={saveStatus}
      />
      <div className="absolute h-[calc(100%-68px)] w-full top-[68px] flex">
        <Sidebar
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <ShapeSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <FillColorSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <StrokeColorSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <StrokeWidthSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <OpacitySidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <TextSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <FontSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <FilterSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <DrawSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <AudioSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <ImageSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <VideoSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <SettingsSidebar
          editor={editor}
          activeTool={activeTool}
          onChangeActiveTool={onChangeActiveTool}
        />
        <main className="bg-muted flex-1 overflow-auto relative flex flex-col">
          <Toolbar
            editor={editor}
            activeTool={activeTool}
            onChangeActiveTool={onChangeActiveTool}
            key={JSON.stringify(editor?.canvas.getActiveObject())}
          />
          <div className="flex-1 h-[calc(100%-124px)] bg-muted" ref={containerRef}>
            <canvas ref={canvasRef} />
          </div>
          <Footer editor={editor} />
        </main>
      </div>
    </div>
  );
};

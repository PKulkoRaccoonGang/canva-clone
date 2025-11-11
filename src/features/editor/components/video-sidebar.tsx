import { useRef, useState } from "react";

import { ActiveTool, Editor } from "@/features/editor/types";
import { ToolSidebarClose } from "@/features/editor/components/tool-sidebar-close";
import { ToolSidebarHeader } from "@/features/editor/components/tool-sidebar-header";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface VideoSidebarProps {
  editor: Editor | undefined;
  activeTool: ActiveTool;
  onChangeActiveTool: (tool: ActiveTool) => void;
}

export const VideoSidebar = ({
  editor,
  activeTool,
  onChangeActiveTool,
}: VideoSidebarProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [urlValue, setUrlValue] = useState("");

  const onClose = () => {
    onChangeActiveTool("select");
  };

  const addVideo = (url: string, name: string) => {
    if (!editor) return;
    editor.addVideo({ url, name });
  };

  const onSubmitUrl = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = urlValue.trim();
    if (!trimmed) return;

    addVideo(trimmed, trimmed);
    setUrlValue("");
  };

  const onUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const url = URL.createObjectURL(file);
    addVideo(url, file.name);
    event.target.value = "";
  };

  return (
    <aside
      className={cn(
        "bg-white relative border-r z-[40] w-[360px] h-full flex flex-col",
        activeTool === "video" ? "visible" : "hidden",
      )}
    >
      <ToolSidebarHeader
        title="Video"
        description="Upload a video file or paste a URL."
      />

      <div className="p-4 space-y-6">
        <form className="space-y-3" onSubmit={onSubmitUrl}>
          <div className="space-y-2">
            <label className="text-sm font-medium">Paste video URL</label>
            <Input
              value={urlValue}
              onChange={(event) => setUrlValue(event.target.value)}
              placeholder="https://…"
            />
          </div>
          <Button type="submit" className="w-full" disabled={!urlValue.trim()}>
            Add from URL
          </Button>
        </form>

        <div className="space-y-3">
          <label className="text-sm font-medium">Upload video file</label>
          <input
            type="file"
            accept="video/*"
            ref={fileInputRef}
            onChange={onUpload}
            className="hidden"
          />
          <Button className="w-full" onClick={() => fileInputRef.current?.click()}>
            Upload video
          </Button>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Supported formats depend on the browser. After adding, click the video block on the canvas to play it.
          </p>
        </div>
      </div>

      <ToolSidebarClose onClick={onClose} />
    </aside>
  );
};


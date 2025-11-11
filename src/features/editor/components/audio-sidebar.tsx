import { useRef } from "react";

import { ActiveTool, Editor } from "@/features/editor/types";
import { ToolSidebarClose } from "@/features/editor/components/tool-sidebar-close";
import { ToolSidebarHeader } from "@/features/editor/components/tool-sidebar-header";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface AudioSidebarProps {
  editor: Editor | undefined;
  activeTool: ActiveTool;
  onChangeActiveTool: (tool: ActiveTool) => void;
}

export const AudioSidebar = ({
  editor,
  activeTool,
  onChangeActiveTool,
}: AudioSidebarProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const onClose = () => {
    onChangeActiveTool("select");
  };

  const onUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const url = URL.createObjectURL(file);
    editor?.addAudio({
      url,
      name: file.name,
    });

    event.target.value = "";
  };

  return (
    <aside
      className={cn(
        "bg-white relative border-r z-[40] w-[360px] h-full flex flex-col",
        activeTool === "audio" ? "visible" : "hidden",
      )}
    >
      <ToolSidebarHeader
        title="Audio"
        description="Upload audio files and place them on the canvas"
      />
      <div className="p-4 space-y-4">
        <input
          type="file"
          accept="audio/*"
          className="hidden"
          ref={fileInputRef}
          onChange={onUpload}
        />
        <Button className="w-full" onClick={() => fileInputRef.current?.click()}>
          Upload audio
        </Button>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Click the player block on the canvas to play or pause your track.
        </p>
      </div>
      <ToolSidebarClose onClick={onClose} />
    </aside>
  );
};

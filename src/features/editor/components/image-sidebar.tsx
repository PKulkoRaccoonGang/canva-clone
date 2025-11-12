import { useRef, useState } from "react";

import { ActiveTool, Editor } from "@/features/editor/types";
import { ToolSidebarClose } from "@/features/editor/components/tool-sidebar-close";
import { ToolSidebarHeader } from "@/features/editor/components/tool-sidebar-header";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ImageSidebarProps {
  editor: Editor | undefined;
  activeTool: ActiveTool;
  onChangeActiveTool: (tool: ActiveTool) => void;
}

export const ImageSidebar = ({
  editor,
  activeTool,
  onChangeActiveTool,
}: ImageSidebarProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [urlValue, setUrlValue] = useState("");

  const onClose = () => {
    onChangeActiveTool("select");
  };

  const onUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string | null;
      if (result) {
        editor?.addImage(result);
      }
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const onSubmitUrl = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = urlValue.trim();
    if (!value) {
      return;
    }

    editor?.addImage(value);
    setUrlValue("");
  };

  return (
    <aside
      className={cn(
        "bg-white relative border-r z-[40] w-[360px] h-full flex flex-col",
        activeTool === "image" ? "visible" : "hidden",
      )}
    >
      <ToolSidebarHeader
        title="Images"
        description="Upload an image or add one by URL."
      />
      <div className="p-4 space-y-6">
        <form onSubmit={onSubmitUrl} className="space-y-3">
          <div className="space-y-2">
            <label className="text-sm font-medium">Paste image URL</label>
            <Input
              value={urlValue}
              onChange={(event) => setUrlValue(event.target.value)}
              placeholder="https://example.com/image.png"
            />
          </div>
          <Button type="submit" className="w-full" disabled={!urlValue.trim()}>
            Add from URL
          </Button>
        </form>

        <div className="space-y-3">
          <label className="text-sm font-medium">Upload image file</label>
          <input
            type="file"
            accept="image/*"
            ref={fileInputRef}
            onChange={onUpload}
            className="hidden"
          />
          <Button className="w-full" onClick={() => fileInputRef.current?.click()}>
            Upload image
          </Button>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Після додавання зображення можна масштабувати та переміщувати його прямо на полотні.
          </p>
        </div>
      </div>
      <ToolSidebarClose onClick={onClose} />
    </aside>
  );
};


import { Routes, Route } from "react-router-dom";

import { Editor } from "@/features/editor/components/editor";
import { Toaster } from "@/components/ui/sonner";
import { SlideViewer } from "@/features/viewer/components/slide-viewer";

const EditorPage = () => (
  <div className="h-screen">
    <Editor />
    <Toaster />
  </div>
);

const ViewerPage = () => (
  <div className="min-h-screen bg-muted">
    <SlideViewer />
  </div>
);

const App = () => {
  return (
    <Routes>
      <Route path="/" element={<EditorPage />} />
      <Route path="/viewer" element={<ViewerPage />} />
    </Routes>
  );
};

export default App;


import { Editor } from "@/features/editor/components/editor";
import { Toaster } from "@/components/ui/sonner";

const App = () => {
  return (
    <div className="h-screen">
      <Editor />
      <Toaster />
    </div>
  );
};

export default App;


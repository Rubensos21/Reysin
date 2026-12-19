import { StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import "@/index.css";
import { Capture } from "./workbook.story";

let root: Root | undefined;
Object.assign(window, {
  async mount({ story, props }: { story: string; props?: { name?: string } }) {
    if (story !== "workbook/Capture") throw new Error("Componente desconocido");
    const target = (root ??= createRoot(document.getElementById("root")!));
    flushSync(() =>
      target.render(
        <StrictMode>
          <Capture {...props} />
        </StrictMode>,
      ),
    );
  },
  async unmount() {
    root?.unmount();
    root = undefined;
  },
});

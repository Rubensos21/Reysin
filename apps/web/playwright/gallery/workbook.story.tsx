import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DownloadWorkbook, WorkbookCapture } from "@/routes/workbook-capture";
import { ApiRequestError } from "@/lib/api";

// Only this isolated gallery uses the test transport. It has no business API or credentials.
async function request<T>(
  path: string,
  init?: RequestInit,
  binary = false,
): Promise<T> {
  const response = await fetch("/__playwright__/" + path, {
    ...init,
    credentials: "omit",
  });
  if (!response.ok)
    throw new ApiRequestError(
      await response.text(),
      response.status,
      "TEST_RESPONSE",
    );
  return binary
    ? ((await response.blob()) as T)
    : ((await response.json()) as T);
}

export function Capture({ name = "CONSECUTIVO DE NOTAS" }: { name?: string }) {
  const [cache] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [row, setRow] = useState<number>();
  return (
    <QueryClientProvider client={cache}>
      <main className="page-content">
        <h1>{name}</h1>
        <div className="book-toolbar">
          <DownloadWorkbook request={request} />
        </div>
        <WorkbookCapture
          key={name}
          name={name}
          request={request}
          showRow={setRow}
        />
        <output hidden data-testid="saved-row">
          {row}
        </output>
      </main>
    </QueryClientProvider>
  );
}

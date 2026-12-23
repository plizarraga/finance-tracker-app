import { QueryClientProvider } from "@tanstack/react-query";
import { type ComponentProps, useState } from "react";
import { RouterProvider } from "react-router";
import { UpdateNotice } from "@/core/pwa/UpdateNotice";
import { createQueryClient } from "./query-client.ts";

export function App({ router }: { router: ComponentProps<typeof RouterProvider>["router"] }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <UpdateNotice />
    </QueryClientProvider>
  );
}

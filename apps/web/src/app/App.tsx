import { QueryClientProvider } from "@tanstack/react-query";
import { type ComponentProps, useEffect, useState } from "react";
import { RouterProvider } from "react-router";
import { UpdateNotice } from "@/core/pwa/UpdateNotice";
import { IconBubble } from "@/features/notifications/IconBubble";
import { outboxOf } from "@/features/templates/outbox/outbox";
import { createQueryClient } from "./query-client.ts";

export function App({ router }: { router: ComponentProps<typeof RouterProvider>["router"] }) {
  const [queryClient] = useState(createQueryClient);
  useEffect(() => outboxOf(queryClient).start(), [queryClient]);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <UpdateNotice />
      <IconBubble />
    </QueryClientProvider>
  );
}

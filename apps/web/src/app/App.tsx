import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ComponentProps, useState } from "react";
import { RouterProvider } from "react-router";
import { ApiError } from "@/core/http/client";
import { UpdateNotice } from "@/core/pwa/UpdateNotice";

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Repetir una petición que el servidor ya rechazó da lo mismo; una caída suya sí puede pasar.
        retry: (failures, error) =>
          error instanceof ApiError && error.status >= 500 && failures < 2,
        // Sin conexión la petición falla y se dice, en vez de quedarse esperando sin avisar.
        networkMode: "always",
      },
      mutations: { networkMode: "always" },
    },
  });
}

export function App({ router }: { router: ComponentProps<typeof RouterProvider>["router"] }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <UpdateNotice />
    </QueryClientProvider>
  );
}

import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vite-plus/test";

window.scrollTo = () => {};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

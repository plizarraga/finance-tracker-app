import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vite-plus/test";
import { FakeIntersectionObserver } from "./intersection-observer.ts";

window.scrollTo = () => {};
window.IntersectionObserver = FakeIntersectionObserver as unknown as typeof IntersectionObserver;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

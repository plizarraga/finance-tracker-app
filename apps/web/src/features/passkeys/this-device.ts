import type { PasskeyDevice } from "contract";
import { isAppleMobile } from "@/shared/utils/apple-mobile";

/** El dispositivo en que se abrió la app, según el navegador. `null` si no se reconoce. */
export function thisDevice(): PasskeyDevice | null {
  const { userAgent } = navigator;
  if (/iPhone|iPod/.test(userAgent)) return "iPhone";
  if (isAppleMobile()) return "iPad";
  // Android también dice que es Linux.
  if (/Android/.test(userAgent)) return "Android";
  if (/Macintosh/.test(userAgent)) return "Mac";
  if (/Windows/.test(userAgent)) return "Windows";
  return /Linux/.test(userAgent) ? "Linux" : null;
}

import { z } from "zod";
import { MAX_CENTS } from "./money.ts";

/** Dinero en centavos enteros, con signo. */
export const centsSchema = z.int().min(-MAX_CENTS).max(MAX_CENTS);

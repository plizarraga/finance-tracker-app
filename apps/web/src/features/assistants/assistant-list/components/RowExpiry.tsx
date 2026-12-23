import { ExpiryNotice } from "../../components/ExpiryNotice.tsx";
import { useNow } from "../../hooks/useNow.ts";
import { describeExpiry, needsNewToken } from "../../utils/expiry.ts";

/** Cuándo caduca el token, tras lo que el asistente puede hacer. Si no caduca no dice nada. */
export function RowExpiry({ expiresAt }: { expiresAt: number | null }) {
  const expiry = describeExpiry(expiresAt, useNow());
  if (expiry.state === "never") return null;
  const text = expiry.state === "expired" ? "Token caducado" : expiry.text;
  return (
    <>
      {" · "}
      {needsNewToken(expiry) ? (
        <ExpiryNotice text={text} />
      ) : (
        <span className="whitespace-nowrap">{text}</span>
      )}
    </>
  );
}

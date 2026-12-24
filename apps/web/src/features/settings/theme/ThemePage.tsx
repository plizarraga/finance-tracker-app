import { Check } from "lucide-react";
import { useState } from "react";
import { BackButton } from "@/shared/components/BackButton";
import { Card } from "@/shared/components/Card";
import { IconCircle } from "@/shared/components/IconCircle";
import { RowText } from "@/shared/components/RowText";
import { Screen } from "@/shared/components/Screen";
import { SETTINGS_PATH } from "../settings-path.ts";
import { currentTheme, type Theme, THEMES } from "./theme.ts";

export function ThemePage() {
  const [chosen, setChosen] = useState(currentTheme);

  function choose(theme: Theme) {
    window.appTheme?.set(theme);
    setChosen(theme);
  }

  return (
    <Screen title="Apariencia" back={<BackButton fallback={SETTINGS_PATH} />}>
      <Card role="radiogroup" aria-label="Apariencia" className="mt-3">
        {THEMES.map(({ theme, label, detail, icon }) => (
          <label
            key={theme}
            className="relative flex min-h-16 cursor-pointer items-center gap-3 transition-opacity active:opacity-55 has-focus-visible:rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
          >
            <IconCircle icon={icon} />
            <RowText title={label} detail={detail} />
            <input
              type="radio"
              name="theme"
              // Invisible, pero del tamaño de la fila: es lo que se toca. Con su apariencia nativa, las
              // esquinas quedarían fuera.
              className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
              aria-label={label}
              checked={chosen === theme}
              onChange={() => choose(theme)}
            />
            {chosen === theme && (
              <Check aria-hidden className="size-5 shrink-0 text-primary" strokeWidth={1.8} />
            )}
          </label>
        ))}
      </Card>
    </Screen>
  );
}

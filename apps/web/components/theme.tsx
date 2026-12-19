"use client";

import { useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";
const KEY = "mirror-theme";

/**
 * Runs before the page paints (see app/layout.tsx), so there's no flash of the
 * wrong colours. "system" follows the phone or computer's own setting.
 */
export const themeScript = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

function readChoice(): ThemeChoice {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

function applyChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked (private mode): the choice still applies until the page reloads.
  }
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
}

const options: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "Match my device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function ThemePicker() {
  const [choice, setChoice] = useState<ThemeChoice>(readChoice);
  return (
    <div role="radiogroup" aria-label="Appearance" className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={choice === o.value}
          onClick={() => {
            setChoice(o.value);
            applyChoice(o.value);
          }}
          className={`min-h-10 rounded-full border px-4 text-sm ${
            choice === o.value ? "border-heading bg-heading font-medium text-bg" : "border-stroke bg-field text-ink hover:bg-bg"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

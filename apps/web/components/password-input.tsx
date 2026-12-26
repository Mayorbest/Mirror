"use client";

import { useState } from "react";
import { Icon, icons } from "./icons";
import { inputClass } from "./ui";

/** A password field with an eye button to show or hide what's typed. */
export function PasswordInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? "text" : "password"} className={`${inputClass} pr-12 ${props.className ?? ""}`} />
      <button type="button" onClick={() => setShow((x) => !x)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
        className="absolute inset-y-0 right-1 my-auto flex h-10 w-10 items-center justify-center rounded-full text-muted hover:text-ink">
        <Icon d={show ? icons.eyeOff : icons.eye} size={18} />
      </button>
    </div>
  );
}

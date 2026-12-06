"use client";

import { Check, Moon, Sun } from "lucide-react";
import { useOptimistic, useTransition } from "react";

import { setTheme } from "@/lib/ats/actions";
import { THEMES, type ThemeId } from "@/lib/ats/types";

import { cx } from "./ui";

export function ThemePicker({ current }: { current: ThemeId }) {
  const [selected, setSelected] = useOptimistic(current);
  const [pending, startTransition] = useTransition();

  function choose(id: ThemeId) {
    startTransition(async () => {
      setSelected(id);
      await setTheme(id);
    });
  }

  return (
    <div className="space-y-8" aria-busy={pending}>
      {(["night", "light"] as const).map((mode) => (
        <section key={mode}>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            {mode === "night" ? <Moon aria-hidden className="size-4" /> : <Sun aria-hidden className="size-4" />}
            {mode === "night" ? "Night" : "Light"}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {THEMES.filter((t) => t.mode === mode).map((t) => {
              const on = selected === t.id;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => choose(t.id)}
                    aria-pressed={on}
                    className={cx(
                      "group relative block aspect-[16/10] w-full overflow-hidden rounded-2xl border text-left",
                      on ? "border-brand ring-2 ring-brand" : "border-line hover:border-brand/60",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- small local thumbnails */}
                    <img src={t.photo} alt="" className="absolute inset-0 size-full object-cover transition group-hover:scale-105" />
                    <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-3 pt-8 pb-2.5 text-sm font-medium text-white">
                      {t.label}
                      {on && (
                        <span className="inline-flex size-6 items-center justify-center rounded-full bg-brand text-brand-foreground">
                          <Check aria-hidden className="size-4" />
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

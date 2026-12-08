"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";

export function CareersNavigationMotion() {
  const pathname = usePathname();
  const previous = useRef(pathname);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    if (from === pathname) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionPreference.matches) return;

    // Cache Components can keep prior routes mounted but hidden.
    const page = [...document.querySelectorAll("#main [data-careers-route]")]
      .find((route) => route.getClientRects().length > 0);
    if (!page?.animate) return;

    let offset = "translateY(6px)";
    if (from === "/jobs" && pathname.startsWith("/jobs/")) {
      offset = "translateX(12px)";
    } else if (from.startsWith("/jobs/") && pathname === "/jobs") {
      offset = "translateX(-12px)";
    }

    const animation = page.animate(
      [{ opacity: 0.8, transform: offset }, { opacity: 1, transform: "none" }],
      { duration: 220, easing: "cubic-bezier(0.2, 0.72, 0.22, 1)" },
    );

    const stopForReducedMotion = () => {
      if (motionPreference.matches) animation.cancel();
    };
    motionPreference.addEventListener("change", stopForReducedMotion);
    return () => {
      animation.cancel();
      motionPreference.removeEventListener("change", stopForReducedMotion);
    };
  }, [pathname]);

  return null;
}

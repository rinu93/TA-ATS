import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "ATS", template: "%s · ATS" },
  robots: { index: false, follow: false },
};

/** Everything under /ats uses the neutral ATS theme, not the careers brand. */
export default function AtsRootLayout({ children }: LayoutProps<"/ats">) {
  return <div className="ats flex min-h-screen flex-1 flex-col font-sans">{children}</div>;
}

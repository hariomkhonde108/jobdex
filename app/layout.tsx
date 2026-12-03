import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Jobdex — Every company. One index.",
  description: "The open index of company career pages. Find your next opportunity and apply directly.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}

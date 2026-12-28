import type { Metadata } from "next";
import VocaPage from "@/components/VocaPage";

export const metadata: Metadata = { title: "해커스 보카", manifest: "/voca.webmanifest", icons: "/voca.png", robots: { index: false } };

export default function Page() {
  return <VocaPage />;
}

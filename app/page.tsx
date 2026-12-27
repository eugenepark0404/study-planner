"use client";

import dynamic from "next/dynamic";

// "Today" depends on the device's clock, so nothing is rendered on the server.
const App = dynamic(() => import("@/components/App"), { ssr: false });

export default function Page() {
  return <App />;
}

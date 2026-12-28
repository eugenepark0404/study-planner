"use client";

import dynamic from "next/dynamic";

// Who is signed in and what was learned are known only on the device.
export default dynamic(() => import("./Voca"), { ssr: false });

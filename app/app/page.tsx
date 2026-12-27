"use client";

import { useEffect, useRef } from "react";

/** The browser lands here after signing in for the Android app, and goes back to it. */
export default function ReturnToApp() {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const { search, hash, pathname } = window.location;
    // Naming the package keeps other apps from receiving this.
    const target = `intent://return?search=${encodeURIComponent(search.slice(1))}&hash=${encodeURIComponent(hash.slice(1))}#Intent;scheme=studyplanner;package=app.studyplanner;end`;
    window.history.replaceState(null, "", pathname);
    link.current!.href = target;
    window.location.assign(target);
  }, []);
  return (
    <main className="login">
      <a ref={link} className="button primary">
        플래너 앱으로 돌아가기
      </a>
    </main>
  );
}

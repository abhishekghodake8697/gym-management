'use client';

import React, { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

export function ScrollResetContainer({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [pathname]);

  return (
    <div
      ref={scrollRef}
      data-scroll-container="protected"
      className="glass-scroll min-h-0 w-full flex-1 overflow-y-auto"
    >
      {children}
    </div>
  );
}

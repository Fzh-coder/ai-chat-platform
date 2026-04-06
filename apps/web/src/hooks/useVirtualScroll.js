import { useEffect, useMemo, useRef, useState } from 'react';

export function useVirtualScroll({ list, itemHeight = 80, containerHeight = 600, buffer = 5 }) {
  const [scrollTop, setScrollTop] = useState(0);
  const containerRef = useRef(null);

  const totalHeight = useMemo(() => list.length * itemHeight, [list.length, itemHeight]);
  const visibleCount = useMemo(
    () => Math.ceil(containerHeight / itemHeight) + buffer * 2,
    [containerHeight, itemHeight, buffer]
  );

  const startIndex = useMemo(
    () => Math.max(0, Math.floor(scrollTop / itemHeight) - buffer),
    [scrollTop, itemHeight, buffer]
  );

  const endIndex = useMemo(
    () => Math.min(list.length, startIndex + visibleCount),
    [startIndex, visibleCount, list.length]
  );

  const visibleList = useMemo(() => list.slice(startIndex, endIndex), [list, startIndex, endIndex]);
  const offsetY = useMemo(() => startIndex * itemHeight, [startIndex, itemHeight]);

  const rafIdRef = useRef(null);
  const onScroll = (e) => {
    if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    rafIdRef.current = requestAnimationFrame(() => {
      setScrollTop(e.target.scrollTop);
    });
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.addEventListener('scroll', onScroll);
    return () => {
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
      container.removeEventListener('scroll', onScroll);
    };
  }, [onScroll]);

  return {
    containerRef,
    totalHeight,
    offsetY,
    visibleList,
    startIndex,
  };
}

import { useEffect, useRef } from 'react';
import { useLauncher } from '@/context/LauncherContext';

const SCROLL_CONTAINER_ID = 'lz-scroll';

/**
 * Saves the main scroll container's position into the current history
 * entry's view state (continuously) and restores it once `ready` flips
 * true. Fresh entries (no saved position) start at the top. Used so
 * Back from a game detail returns to the exact list position.
 */
export function useRouteScrollRestoration(ready: boolean): void {
  const { routeUid, getViewState, setViewState } = useLauncher();
  const uidRef = useRef(routeUid);
  const savedRef = useRef<number | undefined>(
    typeof getViewState(routeUid).scrollTop === 'number'
      ? (getViewState(routeUid).scrollTop as number)
      : undefined
  );
  const restoredRef = useRef(false);

  useEffect(() => {
    const el = document.getElementById(SCROLL_CONTAINER_ID);
    if (!el) return;
    const uid = uidRef.current;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setViewState({ scrollTop: el.scrollTop }, uid);
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
      setViewState({ scrollTop: el.scrollTop }, uid);
    };
  }, [setViewState]);

  useEffect(() => {
    if (!ready || restoredRef.current) return;
    restoredRef.current = true;
    const target = savedRef.current ?? 0;
    const raf = requestAnimationFrame(() => {
      document.getElementById(SCROLL_CONTAINER_ID)?.scrollTo({ top: target });
    });
    return () => cancelAnimationFrame(raf);
  }, [ready]);
}

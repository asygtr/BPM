"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

export function useNotificationStream() {
  const router = useRouter();

  React.useEffect(() => {
    const maxRetryAttempts = 10;
    let eventSource: EventSource;
    let retryTimeout: number | undefined;
    let retryAttempt = 0;
    let refreshTimeout: number | null = null;
    let closedByCleanup = false;

    function scheduleRefresh() {
      if (refreshTimeout) {
        return;
      }

      refreshTimeout = window.setTimeout(() => {
        refreshTimeout = null;
        router.refresh();
      }, 250);
    }

    function connect() {
      if (closedByCleanup) {
        return;
      }

      eventSource = new EventSource("/api/notifications/stream");

      eventSource.onmessage = () => {
        retryAttempt = 0;
        scheduleRefresh();
      };

      eventSource.onerror = () => {
        eventSource.close();
        if (closedByCleanup) {
          return;
        }

        retryAttempt += 1;
        if (retryAttempt > maxRetryAttempts) {
          return;
        }

        const retryDelay = Math.min(30000, 1000 * 2 ** Math.min(retryAttempt, 5));
        retryTimeout = window.setTimeout(connect, retryDelay);
      };
    }

    function handleVisibilityChange() {
      if (document.visibilityState !== "visible" || closedByCleanup || retryAttempt <= maxRetryAttempts) {
        return;
      }

      retryAttempt = 0;
      window.clearTimeout(retryTimeout);
      connect();
    }

    connect();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      closedByCleanup = true;
      eventSource?.close();
      window.clearTimeout(retryTimeout);
      if (refreshTimeout) {
        window.clearTimeout(refreshTimeout);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [router]);
}

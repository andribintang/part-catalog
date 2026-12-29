import { useEffect } from 'react';

const APP = 'PART KATALOG HONDA';

export function useTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} | ${APP}` : APP;
  }, [title]);
}

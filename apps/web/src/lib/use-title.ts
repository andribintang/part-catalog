import { useEffect } from 'react';
import { useBrand } from './config.ts';

export function useTitle(title?: string) {
  const { appName } = useBrand();
  useEffect(() => {
    document.title = title ? `${title} | ${appName}` : appName;
  }, [title, appName]);
}

import type { EasyDocApi } from '@shared/types';

declare global {
  interface Window {
    easydoc: EasyDocApi;
  }
}

export {};

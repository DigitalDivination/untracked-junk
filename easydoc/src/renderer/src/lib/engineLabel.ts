import type { EngineSource } from '@shared/types';

export function engineSourceLabel(source: EngineSource): string {
  switch (source) {
    case 'bundled':
      return '应用内置引擎';
    case 'env':
      return '环境变量指定';
    case 'system':
      return '系统安装';
    case 'manual':
      return '手动指定';
    default:
      return '未找到';
  }
}

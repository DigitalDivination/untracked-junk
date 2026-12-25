import { AlignLeft, FileText, FileType, Image as ImageIcon } from 'lucide-react';
import type { FileKind } from '@shared/types';

export function KindIcon({ kind, size = 16 }: { kind: FileKind; size?: number }) {
  const common = { size, strokeWidth: 1.9 };
  switch (kind) {
    case 'docx':
    case 'word':
      return <FileText {...common} />;
    case 'pdf':
      return <FileType {...common} />;
    case 'text':
    case 'markdown':
      return <AlignLeft {...common} />;
    case 'image':
      return <ImageIcon {...common} />;
  }
}

export function kindColorClass(kind: FileKind): string {
  switch (kind) {
    case 'docx':
    case 'word':
      return 'kind-word';
    case 'pdf':
      return 'kind-pdf';
    case 'text':
    case 'markdown':
      return 'kind-text';
    case 'image':
      return 'kind-image';
  }
}

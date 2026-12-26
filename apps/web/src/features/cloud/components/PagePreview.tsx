import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { API_PREFIX, cloudPaths, type CloudNode } from '@slider/shared';
import { api } from '@/lib/api-client';
import { PageStrip } from '@/components/page-strip';

const pagePath = (nodeId: string, page: number | null, versionId: string | null) =>
  `/cloud/nodes/${encodeURIComponent(nodeId)}/pages${page ? `/${page}` : ''}${
    versionId ? `?v=${encodeURIComponent(versionId)}` : ''
  }`;

/** Whether the file has pages to show: a PDF, or an office file already drawn (its small picture). */
export const hasPagePreview = (node: CloudNode) =>
  node.kind === 'file' && !node.deleted && (node.fileType === 'pdf' || node.thumbnail);

/** The small picture the list shows of a file – the first of its pages here. */
const smallSrc = (node: CloudNode) =>
  `${API_PREFIX}${cloudPaths.thumbnail(node.id, node.versionId)}`;

/**
 * The shape (width / height) of a file's small picture, read before its details slide in: the box
 * stands in its final shape at once, no jump while the panel moves. `undefined` while it loads,
 * `null` where there is none to read; nothing to wait for where the file has no pages to show.
 */
export function usePreviewShape(node: CloudNode | null): number | null | undefined {
  const src = node && hasPagePreview(node) ? smallSrc(node) : null;
  const [shape, setShape] = useState<{ src: string; ratio: number | null } | null>(null);
  useEffect(() => {
    if (!src) return;
    let live = true;
    const image = new Image();
    const done = (ratio: number | null) => {
      if (live) setShape({ src, ratio });
    };
    image.onload = () =>
      done(
        image.naturalWidth && image.naturalHeight ? image.naturalWidth / image.naturalHeight : null,
      );
    image.onerror = () => done(null);
    // The list drew it a moment ago: from the browser's cache.
    image.src = src;
    return () => {
      live = false;
    };
  }, [src]);
  if (!src) return null;
  return shape?.src === src ? shape.ratio : undefined;
}

/**
 * The file's pages at the top of its details (`PageStrip`). The first page is the small picture
 * the list already shows, the sharp one drawn over it; the box takes that picture's shape –
 * `shape` when it was read before (`usePreviewShape`).
 */
export function PagePreview({ node, shape }: { node: CloudNode; shape?: number | null }) {
  const pages = useQuery({
    queryKey: ['cloud', 'pages', node.id, node.versionId],
    queryFn: () => api.get<{ pages: number }>(pagePath(node.id, null, node.versionId)),
    staleTime: Infinity,
    retry: false,
    // A picture or a film is its small picture alone: no pages to ask for (the server has none).
    enabled: node.fileType !== 'image' && node.fileType !== 'video',
  });
  // Until the small picture says otherwise: a slide's shape, else an upright page's.
  const [ratio, setRatio] = useState(
    shape ?? (node.fileType === 'presentation' ? 16 / 9 : 210 / 297),
  );
  return (
    <div
      className="shrink-0"
      // Whole rows of the grid, as many as the page takes: what follows stands on it again.
      style={{
        height: `calc(round(up, (var(--spacing-panel) - 1.5rem) / ${ratio} + var(--spacing), var(--row-height) + var(--spacing)) - var(--spacing))`,
      }}
    >
      <PageStrip
        count={pages.data?.pages ?? 1}
        ratio={ratio}
        pageSrc={(index) =>
          pages.data ? `${API_PREFIX}${pagePath(node.id, index + 1, node.versionId)}` : null
        }
        small={smallSrc(node)}
        onShape={setRatio}
        counted={false}
      />
    </div>
  );
}

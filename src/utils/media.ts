export interface ParsedVideoEmbed {
  kind: 'iframe' | 'video' | 'external';
  embedUrl: string;
  provider: string;
}

/**
 * Converte links comuns (YouTube, Vimeo, Loom, Google Drive ou MP4 direto)
 * em URLs de embed limpas para o player da aula.
 */
export function parseVideoUrl(rawUrl: string): ParsedVideoEmbed | null {
  const url = rawUrl.trim();
  if (!url) return null;

  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    // YouTube (watch?v=, youtu.be/, embed/, shorts/)
    if (host.includes('youtube.com') || host.includes('youtu.be')) {
      let videoId = '';
      if (host.includes('youtu.be')) {
        videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.replace('/embed/', '').split('/')[0] || '';
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.replace('/shorts/', '').split('/')[0] || '';
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
      if (videoId) {
        return {
          kind: 'iframe',
          embedUrl: `https://www.youtube.com/embed/${videoId}?rel=0`,
          provider: 'YouTube',
        };
      }
    }

    // Vimeo
    if (host.includes('vimeo.com')) {
      const segments = parsed.pathname.split('/').filter(Boolean);
      const id = segments[segments.length - 1];
      if (id && /^\d+$/.test(id)) {
        return {
          kind: 'iframe',
          embedUrl: `https://player.vimeo.com/video/${id}`,
          provider: 'Vimeo',
        };
      }
    }

    // Loom
    if (host.includes('loom.com')) {
      const match = parsed.pathname.match(/\/(share|embed)\/([a-zA-Z0-9]+)/);
      if (match?.[2]) {
        return {
          kind: 'iframe',
          embedUrl: `https://www.loom.com/embed/${match[2]}`,
          provider: 'Loom',
        };
      }
    }

    // Google Drive
    if (host.includes('drive.google.com')) {
      const match = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      if (match?.[1]) {
        return {
          kind: 'iframe',
          embedUrl: `https://drive.google.com/file/d/${match[1]}/preview`,
          provider: 'Google Drive',
        };
      }
    }

    // Direct video file (.mp4, .webm, .ogg)
    if (/\.(mp4|webm|ogg)$/i.test(parsed.pathname)) {
      return {
        kind: 'video',
        embedUrl: url,
        provider: 'Vídeo Direto',
      };
    }

    return {
      kind: 'external',
      embedUrl: url,
      provider: parsed.hostname,
    };
  } catch {
    return null;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

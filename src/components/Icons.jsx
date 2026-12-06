import React from 'react';

const base = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

export function Icon({ name, size = 20, className = '' }) {
  const props = { ...base, width: size, height: size, className: `icon ${className}` };
  switch (name) {
    case 'home':
      return (
        <svg {...props}>
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V21h14V9.5" />
          <path d="M9.5 21v-6h5v6" />
        </svg>
      );
    case 'terminal':
      return (
        <svg {...props}>
          <rect x="2.5" y="4" width="19" height="16" rx="3" />
          <path d="m7 9 3 3-3 3M13 15h4" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5.5l3.2 2" />
        </svg>
      );
    case 'note':
      return (
        <svg {...props}>
          <path d="M6 3h8l4 4v14H6z" />
          <path d="M14 3v4h4M9 12h6M9 16h4" />
        </svg>
      );
    case 'grid':
      return (
        <svg {...props}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
        </svg>
      );
    case 'download':
      return (
        <svg {...props}>
          <path d="M12 3v11m0 0 4-4m-4 4-4-4" />
          <path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3.2" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.11A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.7 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.11A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06A2 2 0 1 1 7.13 4.1l.06.06a1.7 1.7 0 0 0 1.87.34H9.1A1.7 1.7 0 0 0 10.13 3V3a2 2 0 1 1 4 0v.11a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.1a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.11a1.7 1.7 0 0 0-1.49 1.03z" />
        </svg>
      );
    case 'search':
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.6-3.6" />
        </svg>
      );
    case 'plus':
      return (
        <svg {...props}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case 'play':
      return (
        <svg {...props}>
          <path d="M7 4.8v14.4l12-7.2z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'pause':
      return (
        <svg {...props}>
          <rect x="6.5" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none" />
          <rect x="13.5" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'stop':
      return (
        <svg {...props}>
          <rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'save':
      return (
        <svg {...props}>
          <path d="M5 3h11l3 3v15H5z" />
          <path d="M8 3v6h7V3M8 15h8" />
        </svg>
      );
    case 'folder':
      return (
        <svg {...props}>
          <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h4l2 2.5h7A2.5 2.5 0 0 1 21 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
        </svg>
      );
    case 'file':
      return (
        <svg {...props}>
          <path d="M6 2.5h8l4.5 4.5v14.5H6z" />
          <path d="M14 2.5V7h4.5M9 12h6M9 16h4" />
        </svg>
      );
    case 'pdf':
      return (
        <svg {...props}>
          <path d="M6 2.5h8l4.5 4.5v14.5H6z" />
          <path d="M14 2.5V7h4.5" />
          <path d="M8.5 17c1.3-2.6 1.9-5.2 1.6-6.6-.2-.9-1.4-.6-1.3.6.2 2.4 2 5 4.4 5.4 1 .2 1.4-.8.4-1.1-1.6-.5-3.6.2-4.6 1.2" />
        </svg>
      );
    case 'code':
      return (
        <svg {...props}>
          <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />
        </svg>
      );
    case 'database':
      return (
        <svg {...props}>
          <ellipse cx="12" cy="5.5" rx="8" ry="3" />
          <path d="M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
          <path d="M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
        </svg>
      );
    case 'trash':
      return (
        <svg {...props}>
          <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5" />
        </svg>
      );
    case 'edit':
      return (
        <svg {...props}>
          <path d="M4 20h4L20 8l-4-4L4 16z" />
          <path d="m14 6 4 4" />
        </svg>
      );
    case 'sun':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />
        </svg>
      );
    case 'moon':
      return (
        <svg {...props}>
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
        </svg>
      );
    case 'check':
      return (
        <svg {...props}>
          <path d="m5 12.5 4.5 4.5L19 7" />
        </svg>
      );
    case 'x':
      return (
        <svg {...props}>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      );
    case 'chevron':
      return (
        <svg {...props}>
          <path d="m9 6 6 6-6 6" />
        </svg>
      );
    case 'arrowLeft':
      return (
        <svg {...props}>
          <path d="M19 12H5m0 0 6-6m-6 6 6 6" />
        </svg>
      );
    case 'arrowUpRight':
      return (
        <svg {...props}>
          <path d="M7 17 17 7M8 7h9v9" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...props}>
          <path d="M12 3 4.5 6v6c0 4.4 3 7.6 7.5 9 4.5-1.4 7.5-4.6 7.5-9V6z" />
          <path d="m8.5 12 2.5 2.5 4.5-4.5" />
        </svg>
      );
    case 'rocket':
      return (
        <svg {...props}>
          <path d="M5 15c-1.5 1.5-2 6-2 6s4.5-.5 6-2c1-1 1-2.5 0-3.5s-3-1-4-.5z" />
          <path d="M9 15s-1-4 2-7c3.5-3.5 9-4 9-4s-.5 5.5-4 9c-3 3-7 2-7 2z" />
          <circle cx="15" cy="9" r="1.5" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...props}>
          <path d="M20 11a8 8 0 1 0-2.3 6.3" />
          <path d="M20 4v7h-7" />
        </svg>
      );
    case 'external':
      return (
        <svg {...props}>
          <path d="M14 4h6v6M20 4l-8 8" />
          <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
        </svg>
      );
    case 'monitor':
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8M12 16v4" />
        </svg>
      );
    case 'phone':
      return (
        <svg {...props}>
          <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
          <path d="M10.5 5.5h3M11 18.5h2" />
        </svg>
      );
    case 'linux':
      return (
        <svg {...props}>
          <path d="M12 3c-2.5 0-3.8 2-3.8 5 0 1.6-.6 2.6-1.4 4-.9 1.5-1.3 2.7-1.3 4 0 2.5 2.9 4 6.5 4s6.5-1.5 6.5-4c0-1.3-.4-2.5-1.3-4-.8-1.4-1.4-2.4-1.4-4 0-3-1.3-5-3.8-5z" />
          <path d="M10 12h.01M14 12h.01M10.5 15.5c.9.7 2.1.7 3 0" />
        </svg>
      );
    case 'windows':
      return (
        <svg {...props}>
          <path d="M3 5.5 10.5 4.5v6.7H3zM12.5 4.2 21 3v8.2h-8.5zM3 12.8h7.5V20L3 19zM12.5 12.8H21V21l-8.5-1.2z" />
        </svg>
      );
    case 'apple':
      return (
        <svg {...props}>
          <path d="M15.5 3c.2 1.5-.5 2.8-1.4 3.7-.9.9-2.2 1.5-3.4 1.4-.2-1.4.6-2.9 1.4-3.7.9-.9 2.4-1.4 3.4-1.4z" />
          <path d="M18.8 16.7c-.5 1.2-.8 1.7-1.5 2.8-1 1.5-2.4 3.4-4.1 3.4-1.5 0-1.9-1-4-1s-2.6 1-4 1c-1.7 0-3-1.7-4-3.2-2.8-4.3-3.1-9.4-1.4-12 1.2-1.8 3.1-2.9 4.9-2.9 1.8 0 3 1 4.5 1 1.5 0 2.4-1 4.5-1 1.6 0 3.3.9 4.5 2.4-4 2.2-3.3 7.9.6 9.5z" />
        </svg>
      );
    case 'sparkle':
      return (
        <svg {...props}>
          <path d="M12 3.5 13.8 9l5.7 1.7-5.7 1.8L12 18l-1.8-5.5L4.5 10.7 10.2 9z" />
        </svg>
      );
    case 'info':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 7.5h.01" />
        </svg>
      );
    default:
      return null;
  }
}

export function LogoMark({ size = 40 }) {
  return (
    <div className="logo-mark" style={{ width: size, height: size, borderRadius: size * 0.26 }}>
      <svg width={size * 0.68} height={size * 0.68} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15.85 8.3a7.7 7.7 0 1 0 0 15.4" />
        <path d="M15.85 23.7V8.3l8 15.4V8.3" />
      </svg>
    </div>
  );
}

export function collectionInitials(name) {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '';
  if (words.length === 1) {
    const word = words[0];
    return (word.length > 1 ? word[0] + word[word.length - 1] : word[0]).toUpperCase();
  }
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function CollectionGlyph({ icon, color, size = 42, initials = '' }) {
  const colors = color || '#2563eb';
  const label = {
    docker: 'DK',
    git: 'GIT',
    linux: 'LX',
    python: 'PY',
    windows: 'CMD',
    powershell: 'PS',
    sql: 'SQL',
    network: 'NET',
  }[icon] || initials || '••';
  return (
    <div
      className="collection-glyph"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: `${colors}1a`,
        color: colors,
        fontSize: size * 0.3,
        border: `1px solid ${colors}33`,
      }}
    >
      {label}
    </div>
  );
}

import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type AppIconName =
  | 'home'
  | 'splits'
  | 'receipt'
  | 'bell'
  | 'search'
  | 'close'
  | 'send'
  | 'shield-check'
  | 'check'
  | 'check-circle'
  | 'alert-circle'
  | 'warning'
  | 'eye-off'
  | 'lock'
  | 'backspace'
  | 'trash'
  | 'plus'
  | 'chevron-right'
  | 'arrow-forward'
  | 'arrow-down-left'
  | 'arrow-up-right'
  | 'checkbox-checked'
  | 'checkbox-unchecked'
  | 'wallet'
  | 'server'
  | 'logout'
  | 'copy'
  | 'sms'
  | 'qr-scan'
  | 'user';

interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
}

export function AppIcon({ name, size = 20, color = '#1F1F1F' }: AppIconProps) {
  const strokeProps = {
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none' as const,
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {renderPaths(name, color, strokeProps)}
    </Svg>
  );
}

function renderPaths(
  name: AppIconName,
  color: string,
  strokeProps: {
    stroke: string;
    strokeWidth: number;
    strokeLinecap: 'round';
    strokeLinejoin: 'round';
    fill: 'none';
  }
) {
  switch (name) {
    case 'home':
      return (
        <>
          <Path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z" {...strokeProps} />
        </>
      );
    case 'splits':
      return (
        <>
          <Circle cx="6" cy="6" r="2.5" {...strokeProps} />
          <Circle cx="18" cy="8" r="2.5" {...strokeProps} />
          <Circle cx="6" cy="18" r="2.5" {...strokeProps} />
          <Path d="M6 8.5v7M8.5 17c4 0 5-2 7-6.5" {...strokeProps} />
        </>
      );
    case 'receipt':
      return (
        <>
          <Path d="M6 3h12a1 1 0 0 1 1 1v17l-3-2-2 2-2-2-2 2-2-2-3 2V4a1 1 0 0 1 1-1z" {...strokeProps} />
          <Path d="M9 8h6M9 12h6M9 16h4" {...strokeProps} />
        </>
      );
    case 'bell':
      return (
        <>
          <Path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" {...strokeProps} />
          <Path d="M10.3 20a2 2 0 0 0 3.4 0" {...strokeProps} />
        </>
      );
    case 'search':
      return (
        <>
          <Circle cx="11" cy="11" r="7" {...strokeProps} />
          <Path d="m20 20-3.8-3.8" {...strokeProps} />
        </>
      );
    case 'close':
      return <Path d="M18 6 6 18M6 6l12 12" {...strokeProps} />;
    case 'send':
      return (
        <>
          <Path d="M22 2 11 13" {...strokeProps} />
          <Path d="m22 2-7 20-4-9-9-4 20-7z" {...strokeProps} />
        </>
      );
    case 'shield-check':
      return (
        <>
          <Path d="M12 2 4 5.5v5.5c0 5.2 3.4 9.7 8 11 4.6-1.3 8-5.8 8-11V5.5L12 2z" {...strokeProps} />
          <Path d="m9 12 2 2 4-4" {...strokeProps} />
        </>
      );
    case 'check':
      return <Path d="m5 12.5 4.5 4.5L19 7.5" {...strokeProps} strokeWidth={2.5} />;
    case 'check-circle':
      return (
        <>
          <Circle cx="12" cy="12" r="9.5" {...strokeProps} />
          <Path d="m8.5 12.5 2.5 2.5 4.5-5" {...strokeProps} />
        </>
      );
    case 'alert-circle':
      return (
        <>
          <Circle cx="12" cy="12" r="9.5" {...strokeProps} />
          <Path d="M12 7.5v5.5M12 16.5h.01" {...strokeProps} />
        </>
      );
    case 'warning':
      return (
        <>
          <Path d="M10.3 3.9 2.3 18a2 2 0 0 0 1.7 3h16a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" {...strokeProps} />
          <Path d="M12 9.5v4.5M12 17.5h.01" {...strokeProps} />
        </>
      );
    case 'eye-off':
      return (
        <>
          <Path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-5 0-9-4.5-10-7a16.8 16.8 0 0 1 4.2-5.1M9.9 4.2A9.7 9.7 0 0 1 12 4c5 0 9 4.5 10 7a16.5 16.5 0 0 1-2.5 3.8M3 3l18 18" {...strokeProps} />
        </>
      );
    case 'lock':
      return (
        <>
          <Rect x="5" y="11" width="14" height="10" rx="2" {...strokeProps} />
          <Path d="M8 11V7a4 4 0 1 1 8 0v4" {...strokeProps} />
        </>
      );
    case 'backspace':
      return (
        <>
          <Path d="M21 5H9l-7 7 7 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" {...strokeProps} />
          <Path d="m17 9-6 6M11 9l6 6" {...strokeProps} />
        </>
      );
    case 'trash':
      return (
        <>
          <Path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" {...strokeProps} />
        </>
      );
    case 'plus':
      return <Path d="M12 5v14M5 12h14" {...strokeProps} strokeWidth={2.4} />;
    case 'chevron-right':
      return <Path d="m9 6 6 6-6 6" {...strokeProps} />;
    case 'arrow-forward':
      return <Path d="M5 12h14m-6-6 6 6-6 6" {...strokeProps} />;
    case 'arrow-down-left':
      return <Path d="M17 7 7 17M16 17H7V8" {...strokeProps} />;
    case 'arrow-up-right':
      return <Path d="M7 17 17 7M8 7h9v9" {...strokeProps} />;
    case 'checkbox-checked':
      return (
        <>
          <Rect x="3.5" y="3.5" width="17" height="17" rx="4" fill={color} />
          <Path d="m8 12.2 2.8 2.8L16.5 9" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      );
    case 'checkbox-unchecked':
      return <Rect x="3.5" y="3.5" width="17" height="17" rx="4" {...strokeProps} />;
    case 'wallet':
      return (
        <>
          <Rect x="3" y="5" width="18" height="14" rx="3" {...strokeProps} />
          <Path d="M15 12h6M16.5 12h.01M3 9h18" {...strokeProps} />
        </>
      );
    case 'server':
      return (
        <>
          <Rect x="3" y="4" width="18" height="7" rx="2" {...strokeProps} />
          <Rect x="3" y="13" width="18" height="7" rx="2" {...strokeProps} />
          <Path d="M7 7.5h.01M7 16.5h.01" {...strokeProps} strokeWidth={2.5} />
        </>
      );
    case 'logout':
      return (
        <>
          <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" {...strokeProps} />
          <Path d="m16 17 5-5-5-5M21 12H9" {...strokeProps} />
        </>
      );
    case 'copy':
      return (
        <>
          <Rect x="9" y="9" width="11" height="11" rx="2" {...strokeProps} />
          <Path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" {...strokeProps} />
        </>
      );
    case 'sms':
      return (
        <>
          <Path d="M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8l-5 3V7a2 2 0 0 1 2-2z" {...strokeProps} />
          <Path d="M8 10h8M8 13.5h5" {...strokeProps} />
        </>
      );
    case 'qr-scan':
      return (
        <>
          <Path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5A1.5 1.5 0 0 1 18.5 20H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" {...strokeProps} />
          <Rect x="7.5" y="7.5" width="3.5" height="3.5" rx="0.6" {...strokeProps} />
          <Rect x="13" y="7.5" width="3.5" height="3.5" rx="0.6" {...strokeProps} />
          <Rect x="7.5" y="13" width="3.5" height="3.5" rx="0.6" {...strokeProps} />
          <Path d="M13 13h3.5v3.5H13" {...strokeProps} />
        </>
      );
    case 'user':
      return (
        <>
          <Circle cx="12" cy="8" r="4" {...strokeProps} />
          <Path d="M4.5 20a7.5 7.5 0 0 1 15 0" {...strokeProps} />
        </>
      );
  }
}

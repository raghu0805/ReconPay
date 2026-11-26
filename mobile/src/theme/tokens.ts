export const Colors = {
  googleBlue: '#1A73E8',
  googleBlueDark: '#1557B0',
  googleBlueTint: '#E8F0FE',
  googleBlueSoft: '#D2E3FC',
  canvas: '#F8F9FA',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F3F4',
  border: '#E0E3E7',
  borderStrong: '#DADCE0',
  textPrimary: '#1F1F1F',
  textSecondary: '#5F6368',
  textTertiary: '#80868B',
  creditGreen: '#1E8E3E',
  creditGreenBg: '#E6F4EA',
  debitRed: '#D93025',
  debitRedBg: '#FCE8E6',
  pendingAmber: '#B06000',
  pendingAmberBg: '#FEF7E0',
  pinOverlayBg: '#0F172A',
  white: '#FFFFFF',
} as const;

export const Radii = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export const Shadows = {
  card: '0 1px 3px rgba(60, 64, 67, 0.08), 0 1px 2px rgba(60, 64, 67, 0.04)',
  elevated: '0 6px 20px rgba(26, 115, 232, 0.14)',
  floating: '0 8px 24px rgba(32, 33, 36, 0.16)',
} as const;

export const AVATAR_PALETTE = [
  '#1A73E8',
  '#1E8E3E',
  '#E37400',
  '#9334E6',
  '#D93025',
  '#00897B',
  '#3949AB',
] as const;

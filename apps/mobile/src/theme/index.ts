import { Platform, TextStyle, ViewStyle } from 'react-native';

// RoadMan "Fresh" design tokens — forest ink, warm cream, citrus lime & coral.
export const colors = {
  green: '#0E6B4F',
  greenDark: '#0A4837',
  greenDeep: '#082A20',
  greenSoft: '#E4F3EA',
  greenTint: '#F1F9F4',
  lime: '#D9F27C',
  limeSoft: '#F3FADC',
  coral: '#FF6B3D',
  coralSoft: '#FFECE4',
  ink: '#12241C',
  cream: '#FAF7F0',
  teal: '#0F766E',
  tealSoft: '#E3F4F2',
  amber: '#B86E0C',
  amberSoft: '#FCF1DF',
  red: '#C4332A',
  redSoft: '#FDECEA',
  blue: '#2E67D1',
  blueSoft: '#EAF1FF',
  purple: '#6B46C1',
  purpleSoft: '#F1ECFF',
  gold: '#F2C14E',
  bg: '#F7F5EF',
  card: '#FFFFFF',
  soft: '#F0EEE6',
  surfaceMuted: '#F2F0E9',
  text: '#12241C',
  textSecondary: '#4C5C53',
  textMuted: '#77837B',
  border: '#E7E4DA',
  borderStrong: '#D2D2C5',
  white: '#FFFFFF',
  black: '#081711',
  overlay: 'rgba(8,23,17,0.55)',
  skeleton: '#E9E7DD',
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  xxl: 30,
  full: 999,
} as const;

// Bricolage Grotesque gives headings an editorial, friendly personality.
// DM Sans keeps body copy and numbers crisp and warm.
export const fonts = {
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  extrabold: 'DMSans_800ExtraBold',
  display: 'BricolageGrotesque_800ExtraBold',
  displayBold: 'BricolageGrotesque_700Bold',
  heading: 'BricolageGrotesque_600SemiBold',
} as const;

export const typography = {
  display: {
    fontFamily: fonts.display,
    fontSize: 36,
    lineHeight: 40,
    letterSpacing: -1.3,
    color: colors.text,
  } satisfies TextStyle,
  h1: {
    fontFamily: fonts.displayBold,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -0.8,
    color: colors.text,
  } satisfies TextStyle,
  h2: {
    fontFamily: fonts.displayBold,
    fontSize: 21,
    lineHeight: 26,
    letterSpacing: -0.4,
    color: colors.text,
  } satisfies TextStyle,
  h3: {
    fontFamily: fonts.heading,
    fontSize: 17,
    lineHeight: 23,
    letterSpacing: -0.2,
    color: colors.text,
  } satisfies TextStyle,
  body: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  } satisfies TextStyle,
  bodyStrong: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  } satisfies TextStyle,
  small: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  } satisfies TextStyle,
  smallStrong: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  } satisfies TextStyle,
  caption: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
  } satisfies TextStyle,
  label: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.textMuted,
  } satisfies TextStyle,
  button: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
  } satisfies TextStyle,
} as const;

export const shadows = {
  card: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#1B2A20',
      shadowOpacity: 0.07,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
    },
    android: { elevation: 2 },
    default: {},
  }) as ViewStyle,
  soft: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#1B2A20',
      shadowOpacity: 0.05,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
    },
    android: { elevation: 1 },
    default: {},
  }) as ViewStyle,
  floating: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#0C2017',
      shadowOpacity: 0.18,
      shadowRadius: 26,
      shadowOffset: { width: 0, height: 14 },
    },
    android: { elevation: 10 },
    default: {},
  }) as ViewStyle,
};

export const gradients = {
  forest: ['#0A3B2C', '#0E6B4F', '#128A63'] as const,
  ink: ['#0A1F18', '#123529'] as const,
} as const;

export type AppColors = typeof colors;

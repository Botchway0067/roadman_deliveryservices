import { Platform, TextStyle, ViewStyle } from 'react-native';

export const colors = {
  green: '#087F5B',
  greenDark: '#045C43',
  greenSoft: '#E9F5EF',
  greenTint: '#F3FAF6',
  amber: '#B86F16',
  amberSoft: '#FBF0DF',
  red: '#B42318',
  redSoft: '#FDECEA',
  blue: '#2563EB',
  blueSoft: '#EBF2FF',
  purple: '#6D28D9',
  purpleSoft: '#F3EEFF',
  bg: '#F6F8F4',
  card: '#FFFFFF',
  soft: '#EEF5EF',
  text: '#17211B',
  textSecondary: '#566159',
  textMuted: '#7B847D',
  border: '#E2E7E0',
  borderStrong: '#CDD6CE',
  white: '#FFFFFF',
  black: '#0B1A14',
  overlay: 'rgba(11,26,20,0.45)',
  skeleton: '#E8EDE6',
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
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 26,
  full: 999,
} as const;

export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

export const typography = {
  display: {
    fontFamily: fonts.extrabold,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -1.1,
    color: colors.text,
  } satisfies TextStyle,
  h1: {
    fontFamily: fonts.extrabold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.6,
    color: colors.text,
  } satisfies TextStyle,
  h2: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
    color: colors.text,
  } satisfies TextStyle,
  h3: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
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
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.9,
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
      shadowColor: '#0B241A',
      shadowOpacity: 0.06,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
    },
    android: { elevation: 2 },
    default: {},
  }) as ViewStyle,
  floating: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#0B241A',
      shadowOpacity: 0.14,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 12 },
    },
    android: { elevation: 8 },
    default: {},
  }) as ViewStyle,
};

export type AppColors = typeof colors;

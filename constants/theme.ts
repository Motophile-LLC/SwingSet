export const Colors = {
  background: {
    black: '#0A0A10',
    darkSteel: '#12121C',
    card: '#161622',
    inputBg: '#0E0E16',
  },
  border: {
    steelGray: '#33354D',
    brushedSteel: '#5262FF',
  },
  accent: {
    copper: '#5262FF',
    copperHover: '#7B89FF',
    crimson: '#DC3553',
    emerald: '#34D399',
  },
  text: {
    primary: '#FFFFFF',
    secondary: '#CDD0E4',
    muted: '#9AA0BC',
    copper: '#A4B0FF',
    onEmerald: '#052E20',
  },
};

export const Typography = {
  header: {
    fontSize: 28,
    fontWeight: '800' as const,
    color: Colors.text.primary,
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 22,
    fontWeight: '700' as const,
    color: Colors.text.primary,
  },
  subtitle: {
    fontSize: 17,
    fontWeight: '600' as const,
    color: Colors.text.secondary,
  },
  body: {
    fontSize: 16,
    fontWeight: '400' as const,
    color: Colors.text.primary,
  },
  caption: {
    fontSize: 14,
    fontWeight: '500' as const,
    color: Colors.text.secondary,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '700' as const,
    color: Colors.text.primary,
  },
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const BorderRadius = {
  sm: 6,
  md: 12,
  lg: 16,
  full: 9999,
};

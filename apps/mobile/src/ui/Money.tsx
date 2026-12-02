import { formatCents, type Cents } from '@clarity/shared';
import { StyleSheet, type TextProps, type TextStyle } from 'react-native';
import { T } from './Text';
import { type as scale } from './theme';

/** Every amount on screen: tabular figures, true minus sign, and a spoken label for screen readers. */
export function Money({ cents, currency, sign = 'auto', variant = 'body', color, splitCents, ...rest }: { cents: Cents; currency: string; sign?: 'auto' | 'always' | 'never'; variant?: Parameters<typeof T>[0]['variant']; color?: Parameters<typeof T>[0]['color']; /** Headline figures: the cents smaller, in the same colour as the dollars (Phase 11A, owner; was grey in 10L). */ splitCents?: boolean } & TextProps) {
  const text = formatCents(cents, currency, { sign });
  const spoken = `${cents < 0 ? 'minus ' : sign === 'always' && cents > 0 ? 'plus ' : ''}${formatCents(Math.abs(cents), currency)}`;
  const dot = splitCents ? text.lastIndexOf('.') : -1;
  // Phase 12C: the cents follow a colour set through `style` too (white on the blue Safe to Spend card)
  const styleColor = (StyleSheet.flatten(rest.style) as TextStyle | undefined)?.color;
  return (
    <T num variant={variant} color={color ?? 'text'} accessibilityLabel={spoken} {...rest}>
      {dot > 0 ? <>{text.slice(0, dot)}<T num variant={variant} color={color ?? 'text'} style={{ fontSize: Math.max(13, Math.round(scale[variant].size * 0.55)), fontFamily: 'Inter_600SemiBold', letterSpacing: 0, ...(styleColor ? { color: styleColor } : {}) }}>{text.slice(dot)}</T></> : text}
    </T>
  );
}

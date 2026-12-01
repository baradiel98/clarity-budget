import { render } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';
import { T } from '../src/ui/Text';
import { FONT, font, ROUNDED, withFont } from '../src/ui/theme';

/**
 * Phase 12B (owner-approved): iPhone uses the system rounded face (SF Pro Rounded, `ui-rounded`) instead of Inter;
 * Android keeps Inter. Component tests in Node (jest-expo renders as iOS); the face itself is checked on a device.
 */
describe('rounded font on iPhone', () => {
  it('maps every Inter weight to ui-rounded at the matching weight (bold a step heavier); Android keeps Inter', () => {
    expect([FONT.regular, FONT.medium, FONT.semibold, FONT.bold].map((n) => font(n, true))).toEqual([
      { fontFamily: 'ui-rounded', fontWeight: '400' },
      { fontFamily: 'ui-rounded', fontWeight: '500' },
      { fontFamily: 'ui-rounded', fontWeight: '600' },
      { fontFamily: 'ui-rounded', fontWeight: '800' },
    ]);
    expect(font(FONT.semibold, false)).toEqual({ fontFamily: 'Inter_600SemiBold' });
    expect(font('Menlo', true)).toEqual({ fontFamily: 'Menlo' }); // other faces are left alone
  });

  it('withFont swaps the face inside merged styles and keeps the rest', () => {
    expect(withFont([{ fontSize: 16, fontFamily: FONT.regular }, { fontFamily: FONT.bold, color: 'red' }], true)).toEqual({ fontSize: 16, fontFamily: 'ui-rounded', fontWeight: '800', color: 'red' });
    expect(withFont([{ fontSize: 16, fontFamily: FONT.bold }], false)).toEqual({ fontSize: 16, fontFamily: 'Inter_700Bold' });
  });

  it('T renders the rounded face on iOS, including an override such as Inter_600SemiBold', async () => {
    expect(Platform.OS).toBe('ios');
    expect(ROUNDED).toBe(true);
    const ui = await render(<><T testID="a">Body</T><T testID="b" style={{ fontFamily: FONT.semibold }}>Label</T></>);
    expect(StyleSheet.flatten(ui.getByTestId('a').props.style)).toMatchObject({ fontFamily: 'ui-rounded', fontWeight: '400' });
    expect(StyleSheet.flatten(ui.getByTestId('b').props.style)).toMatchObject({ fontFamily: 'ui-rounded', fontWeight: '600' });
  });
});

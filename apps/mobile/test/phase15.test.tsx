import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: {} }));

import { light } from '@clarity/design-system';
import { Button } from '../src/ui/Button';

/** Phase 23 (direction A): flat fills, 14 pt corners (12 small), no shadow; secondary is a quiet grey without an outline. */
const style = (ui: Awaited<ReturnType<typeof render>>) => StyleSheet.flatten(ui.getByRole('button').props.style);

describe('Button › shape', () => {
  it('primary: 14 pt corners, the accent, no shadow', async () => {
    const s = style(await render(<Button title="Save" onPress={() => {}} />));
    expect(s).toMatchObject({ borderRadius: 14, minHeight: 50, backgroundColor: light.accent });
    expect(s.shadowOpacity).toBeUndefined();
  });
  it('small: 12 pt corners; secondary: quiet grey, no outline; disabled primary: no shadow', async () => {
    expect(style(await render(<Button title="Edit" small kind="secondary" onPress={() => {}} />)).borderRadius).toBe(12);
    expect(style(await render(<Button title="Edit" kind="secondary" onPress={() => {}} />))).toMatchObject({ backgroundColor: light.surfaceMuted });
    expect(style(await render(<Button title="Edit" kind="secondary" onPress={() => {}} />)).borderWidth).toBeUndefined();
    expect(style(await render(<Button title="Save" disabled onPress={() => {}} />)).shadowOpacity).toBeUndefined();
  });
});

import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: {} }));

import { Button } from '../src/ui/Button';

/** Phase 27: flat fills, round ends, no shadow; the main action in the colour's ink; secondary is a clearer pane of the sky without an outline. */
const style = (ui: Awaited<ReturnType<typeof render>>) => StyleSheet.flatten(ui.getByRole('button').props.style);

describe('Button › shape', () => {
  it('primary: round ends, dark ink, no shadow', async () => {
    const s = style(await render(<Button title="Save" onPress={() => {}} />));
    expect(s).toMatchObject({ borderRadius: 25, minHeight: 50, backgroundColor: '#1C1930' });
    expect(s.shadowOpacity).toBeUndefined();
  });
  it('small: 18 pt corners; secondary: a clear pane, no outline; disabled primary: no shadow', async () => {
    expect(style(await render(<Button title="Edit" small kind="secondary" onPress={() => {}} />)).borderRadius).toBe(18);
    expect(style(await render(<Button title="Edit" kind="secondary" onPress={() => {}} />))).toMatchObject({ backgroundColor: 'rgba(255, 255, 255, 0.5)' });
    expect(style(await render(<Button title="Edit" kind="secondary" onPress={() => {}} />)).borderWidth).toBeUndefined();
    expect(style(await render(<Button title="Save" disabled onPress={() => {}} />)).shadowOpacity).toBeUndefined();
  });
});

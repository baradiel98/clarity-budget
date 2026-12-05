import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: {} }));

import { Button } from '../src/ui/Button';

/** Phase 15 (owner-approved, BoardUI reference): 10 px corners (8 small), a hairline shadow on an enabled primary only. */
const style = (ui: Awaited<ReturnType<typeof render>>) => StyleSheet.flatten(ui.getByRole('button').props.style);

describe('Button › BoardUI shape', () => {
  it('primary: 10 px corners and a hairline shadow', async () => {
    const s = style(await render(<Button title="Save" onPress={() => {}} />));
    expect(s.borderRadius).toBe(10);
    expect(s.shadowOpacity).toBe(0.18);
    expect(s.shadowOffset).toEqual({ width: 0, height: 1 });
  });
  it('small: 8 px corners; secondary and disabled primary: no shadow', async () => {
    expect(style(await render(<Button title="Edit" small kind="secondary" onPress={() => {}} />)).borderRadius).toBe(8);
    expect(style(await render(<Button title="Edit" kind="secondary" onPress={() => {}} />)).shadowOpacity).toBeUndefined();
    expect(style(await render(<Button title="Save" disabled onPress={() => {}} />)).shadowOpacity).toBeUndefined();
  });
});

import { act, fireEvent, type render } from '@testing-library/react-native';

/** Planning on phones starts short (Phase 25): open everything a test looks inside. */
export async function openPlanning(ui: Awaited<ReturnType<typeof render>>) {
  for (const id of ['low-point-fold', 'tl-more', 'paydays-more', 'plan-fold-income', 'plan-fold-bill', 'plan-fold-savings']) {
    const b = ui.queryByTestId(id);
    if (b && b.props.accessibilityState?.expanded === false) await act(async () => { fireEvent.press(ui.getByTestId(id)); });
  }
}

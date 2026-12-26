import { NOT_IN_SAMPLE } from '@clarity/shared';
import { useStore } from '../state/session';

/** Phase 64 (review L16): said beside a control that is off in the sample; nothing in a real budget. `id` links it to the control. */
export function NotInSample({ id }: { id?: string }) {
  const { demo } = useStore();
  return demo ? <p className="off-note" id={id} data-testid="not-in-sample">{NOT_IN_SAMPLE()}</p> : null;
}

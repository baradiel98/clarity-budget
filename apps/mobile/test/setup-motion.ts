// Phase 21b: charts draw at once in tests (as under Reduce Motion); test/motion.test.tsx covers the motion itself.
import { setReducedMotionForTests } from '../src/ui/motion';

setReducedMotionForTests(true);

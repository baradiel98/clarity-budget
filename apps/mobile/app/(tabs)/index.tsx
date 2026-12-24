import { router } from 'expo-router';
import { formatLongWeekdayDate } from '@clarity/shared';
import { backupDue } from '@clarity/data';
import { HomeView } from '../../src/features/Home';
import { useInsightCount } from '../../src/state/insights';
import { openTx, setAddPrefill, setExplain } from '../../src/state/nav';
import { useData, useSession, useStore } from '../../src/state/session';
import { Screen } from '../../src/ui/Screen';

export default function Home() {
  const data = useData();
  const { today } = useSession();
  const { demo } = useStore();
  const insightCount = useInsightCount();
  const backup = demo ? { due: false, reason: null } : backupDue(data, Date.now());
  return (
    <Screen title={formatLongWeekdayDate(today)}>
      <HomeView
        data={data}
        today={today}
        backup={backup}
        insightCount={insightCount}
        actions={{
          explain: (ex) => { setExplain(ex); router.push('/explain'); },
          open: (path) => router.push(path),
          add: (p) => { if (p?.editId) return openTx(p.editId); setAddPrefill(p); router.push('/add'); },
        }}
      />
    </Screen>
  );
}

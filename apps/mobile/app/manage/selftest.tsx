import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { runEngineSelfTest } from '@clarity/engine';
import { runCryptoSelfTest, type SelfTestResult } from '@clarity/security';
import { tr } from '@clarity/shared';
import { provider } from '../../src/platform/crypto';
import { Badge, Card } from '../../src/ui/Card';
import { FoldRow } from '../../src/ui/FoldRow';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';
import { Unfold } from '../../src/ui/Unfold';

/** Recomputes the golden scenarios and crypto vectors on this device. Phase 64 (review L15): said in plain words, as the web; the list is under Technical details. */
export default function SelfTest() {
  const [engine] = useState(() => runEngineSelfTest());
  const [crypto, setCrypto] = useState<SelfTestResult[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => void runCryptoSelfTest(provider).then(setCrypto), 50);
    return () => clearTimeout(t);
  }, []);
  const all = [...engine.map((e) => ({ name: `Engine: ${e.name}`, ok: e.ok, detail: e.detail })), ...(crypto ?? []).map((x) => ({ name: `Crypto: ${x.name}`, ok: x.ok, detail: x.ok ? `${Math.round(x.ms)} ms` : x.detail }))];
  const passed = crypto && all.every((r) => r.ok);
  return (
    <SubScreen title={tr('Self-test', 'Autoprueba')}>
      <T color="textSecondary">{tr('Clarity works out known examples here and compares the answers. Your own records are not used or changed.', 'Clarity resuelve aquí ejemplos conocidos y compara las respuestas. Tus registros no se usan ni se cambian.')}</T>
      <Card>
        <T testID="selftest-status" color={!crypto ? 'textSecondary' : passed ? 'positive' : 'negative'} style={{ fontFamily: 'Inter_600SemiBold' }}>{!crypto ? tr('Running… (this can take several seconds on a phone)', 'Ejecutando… (puede tardar varios segundos en un teléfono)') : passed ? tr('All checks passed', 'Todas las pruebas pasaron') : tr('Some checks failed', 'Algunas pruebas fallaron')}</T>
        <FoldRow title={tr('Technical details', 'Detalles técnicos')} open={open} onPress={() => setOpen((v) => !v)} />
        <Unfold open={open}>{() => all.map((r) => (
          <View key={r.name} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, gap: 8 }}>
            <T style={{ flex: 1 }}>{r.name}</T>
            <Badge label={`${r.ok ? tr('Pass', 'Pasa') : tr('Fail', 'Falla')}${r.detail ? ` · ${r.detail}` : ''}`} tone={r.ok ? 'pos' : 'neg'} />
          </View>
        ))}</Unfold>
      </Card>
    </SubScreen>
  );
}

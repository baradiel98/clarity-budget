import { TERMS, tr } from '@clarity/shared';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { runEngineSelfTest } from '@clarity/engine';
import { runCryptoSelfTest, type SelfTestResult } from '@clarity/security';
import { provider } from '../platform/crypto';
import { Fold } from '../ui/Fold';
import { PageBack } from '../ui/PageBack';

/** Check this browser (Settings, Privacy & data, Advanced): recompute the golden scenarios and crypto vectors here. */
export function SelfTest() {
  const [engine] = useState(() => runEngineSelfTest());
  const [crypto, setCrypto] = useState<SelfTestResult[] | null>(null);
  useEffect(() => {
    void runCryptoSelfTest(provider, () => performance.now()).then(setCrypto);
  }, []);
  const all = [...engine.map((e) => ({ name: `Engine: ${e.name}`, ok: e.ok, detail: e.detail })), ...(crypto ?? []).map((c) => ({ name: `Crypto: ${c.name}`, ok: c.ok, detail: c.ok ? `${Math.round(c.ms)} ms` : c.detail }))];
  const passed = crypto && all.every((r) => r.ok);
  return (
    <div>
      <PageBack to="/settings#data" label={TERMS.tabs.settings} />
      <div className="page-head">
        <div>
          <h1 className="t-title1">{tr('Check this browser', 'Revisar este navegador')}</h1>
          <div className="sub muted t-callout">{tr('Clarity works out known examples here and compares the answers. Your own records are not used or changed.', 'Clarity resuelve aquí ejemplos conocidos y compara las respuestas. Tus registros no se usan ni se cambian.')}</div>
        </div>
      </div>
      <div className="card">
        <div className={`row ${passed ? 'pos' : crypto ? 'neg' : 'muted'}`} style={{ fontWeight: 600, marginBottom: 8 }} data-testid="selftest-status" role="status">
          {!crypto ? tr('Running…', 'Ejecutando…') : passed ? <><CheckCircle2 size={18} /> {tr('All checks passed', 'Todas las pruebas pasaron')}</> : <><CircleAlert size={18} /> {tr('Some checks failed', 'Algunas pruebas fallaron')}</>}
        </div>
        {crypto && <p className="t-callout" style={{ margin: '0 0 8px' }}>{passed ? tr(`${all.length} examples came out right: the sums and the encryption work as they should in this browser.`, `Los ${all.length} ejemplos salieron bien: las cuentas y el cifrado funcionan como deben en este navegador.`) : tr('Something in this browser gives a wrong answer. Update the browser and run the check again before you rely on the figures here.', 'Algo en este navegador da una respuesta equivocada. Actualiza el navegador y repite la revisión antes de confiar en las cifras.')}</p>}
        <Fold title={tr('Technical details', 'Detalles técnicos')} testId="selftest-details">
          <p className="hint" data-testid="selftest-agent">{navigator.userAgent}</p>
          <div className="list">
            {all.map((r) => (
              <div key={r.name} className="kv">
                <span>{r.name}</span>
                <span className={`badge wrap ${r.ok ? 'pos' : 'neg'}`}>{r.ok ? tr('Pass', 'Pasa') : tr('Fail', 'Falla')}{r.detail ? ` · ${r.detail}` : ''}</span>
              </div>
            ))}
          </div>
        </Fold>
      </div>
    </div>
  );
}

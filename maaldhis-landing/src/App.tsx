import { useEffect, useState } from 'react';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import IndustrySwitcher from './components/IndustrySwitcher';
import AccountingShowcase from './components/AccountingShowcase';
import MultiStoreGovernance from './components/MultiStoreGovernance';
import PricingAndFaq from './components/PricingAndFaq';
import LegalDocumentView, { type LegalDocType } from './components/LegalDocumentView';
import {
  DEFAULT_LANDING_CONFIG,
  FALLBACK_PLANS,
  fetchLandingData,
  type LandingPageConfig,
  type PublicPlan,
} from './lib/landingApi';

function resolveLegalFromLocation(): LegalDocType | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (path === '/privacy-policy' || hash === '#privacy-policy') return 'privacy';
  if (path === '/terms-and-conditions' || hash === '#terms-and-conditions') return 'terms';
  return null;
}

export default function App() {
  const [config, setConfig] = useState<LandingPageConfig>(DEFAULT_LANDING_CONFIG);
  const [plans, setPlans] = useState<PublicPlan[]>(FALLBACK_PLANS);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(() => resolveLegalFromLocation());

  useEffect(() => {
    const onPopOrHash = () => setLegalDoc(resolveLegalFromLocation());
    window.addEventListener('popstate', onPopOrHash);
    window.addEventListener('hashchange', onPopOrHash);
    return () => {
      window.removeEventListener('popstate', onPopOrHash);
      window.removeEventListener('hashchange', onPopOrHash);
    };
  }, []);

  const openLegalDoc = (doc: LegalDocType) => {
    const targetPath = doc === 'privacy' ? '/privacy-policy' : '/terms-and-conditions';
    try {
      window.history.pushState({}, '', targetPath);
    } catch {
      window.location.hash = doc === 'privacy' ? '#privacy-policy' : '#terms-and-conditions';
    }
    setLegalDoc(doc);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeLegalDoc = () => {
    try {
      window.history.pushState({}, '', '/');
    } catch {
      window.location.hash = '';
    }
    setLegalDoc(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    let cancelled = false;
    fetchLandingData().then(({ config: nextConfig, plans: nextPlans }) => {
      if (cancelled) return;
      setConfig(nextConfig);
      setPlans(nextPlans);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-ivory text-ink font-sans">
      <Navbar />
      <main>
        {legalDoc ? (
          <LegalDocumentView
            docType={legalDoc}
            onSelectDoc={openLegalDoc}
            onBackHome={closeLegalDoc}
          />
        ) : (
          <>
            <Hero config={config} />
            <IndustrySwitcher />
            <AccountingShowcase />
            <MultiStoreGovernance />
            <PricingAndFaq config={config} plans={plans} onOpenLegal={openLegalDoc} />
          </>
        )}
      </main>
    </div>
  );
}

interface MaaldhisMarkProps {
  variant?: 'dark' | 'light';
  showTagline?: boolean;
}

/**
 * Official Maaldhis M Monogram (descending center stroke with balanced clear space)
 * paired with the Georgia wordmark.
 */
export default function MaaldhisMark({
  variant = 'dark',
  showTagline = false,
}: MaaldhisMarkProps) {
  const isLight = variant === 'light';

  return (
    <div className="inline-flex items-center gap-3 select-none shrink-0">
      {/* Monogram with generous clear space inside viewBox */}
      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
          isLight
            ? 'bg-ivory border-brass/50'
            : 'bg-forest border-forest'
        }`}
      >
        <svg
          viewBox="0 0 48 48"
          className="w-7 h-7"
          fill="none"
          aria-hidden="true"
        >
          {/* Left & Right stems + descending center stroke */}
          <path
            d="M10 36V12h4.8L24 31.5 33.2 12H38v24h-4.4V20.2L25.8 37.5h-3.6L14.4 20.2V36H10z"
            fill={isLight ? '#173C35' : '#F6F1E7'}
          />
          {/* Brass tip accent on descending center vertex */}
          <path
            d="M22.2 37.5L24 31.5l1.8 6h-3.6z"
            fill="#BEA270"
          />
        </svg>
      </div>

      <div className="leading-none">
        <span
          className={`font-serif text-xl font-bold tracking-tight block ${
            isLight ? 'text-ivory' : 'text-forest'
          }`}
        >
          Maaldhis
        </span>
        {showTagline && (
          <span
            className={`font-sans text-[10px] font-semibold uppercase tracking-[0.18em] block mt-1 ${
              isLight ? 'text-brass' : 'text-brass'
            }`}
          >
            Multi-Industry ERP
          </span>
        )}
      </div>
    </div>
  );
}


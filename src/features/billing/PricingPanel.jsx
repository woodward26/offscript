const packages = [
  { key: "single", quantity: 1, price: "$4.99", perTrip: "$4.99 per trip", note: "A quick city escape" },
  { key: "three", quantity: 3, price: "$11.99", perTrip: "$4.00 per trip", note: "Best value for most trips", recommended: true },
  { key: "ten", quantity: 10, price: "$29.99", perTrip: "$3.00 per trip", note: "For frequent travelers" },
];

export function PricingPanel({ onChoose, busyKey = "", error = "" }) {
  const busy = Boolean(busyKey);
  return (
    <section className="offscript-pricing" aria-labelledby="offscript-pricing-title" aria-busy={busy}>
      <style>{pricingCss}</style>
      <div className="offscript-pricing-heading">
        <div>
          <span className="offscript-pricing-kicker">TRIP CREDITS</span>
          <h2 id="offscript-pricing-title">Where should we take you next?</h2>
        </div>
        <span className="offscript-pricing-secure" aria-label="Secure payment">Secure checkout</span>
      </div>
      <p className="offscript-pricing-intro">
        Every credit unlocks one complete, live-researched itinerary plus two revisions.
      </p>
      <div className="offscript-pricing-grid">
        {packages.map((item) => {
          const itemBusy = busyKey === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={`offscript-price-card${item.recommended ? " is-recommended" : ""}`}
              onClick={() => onChoose(item.key)}
              disabled={busy}
              aria-label={itemBusy
                ? `Opening checkout for ${item.quantity} trips`
                : `Buy ${item.quantity} ${item.quantity === 1 ? "trip" : "trips"} for ${item.price}`}
              aria-busy={itemBusy ? "true" : undefined}
            >
              {item.recommended && <span className="offscript-price-badge">RECOMMENDED</span>}
              <span className="offscript-price-quantity">{item.quantity} {item.quantity === 1 ? "trip" : "trips"}</span>
              <strong>{item.price}</strong>
              <span className="offscript-price-unit">{item.perTrip}</span>
              <span className="offscript-price-note">{itemBusy ? "Opening secure checkout…" : item.note}</span>
              <span className="offscript-price-action" aria-hidden="true">Choose pack <b>→</b></span>
            </button>
          );
        })}
      </div>
      <p className="offscript-pricing-wallets">
        Pay by card. Apple Pay, Google Pay, and Link appear automatically when eligible.
      </p>
      {busy && <p role="status" aria-live="polite" className="offscript-pricing-status">Opening secure checkout…</p>}
      {error && <p role="alert" aria-live="assertive" className="offscript-pricing-error">{error}</p>}
    </section>
  );
}

const pricingCss = `
  .offscript-pricing{position:relative;overflow:hidden;margin:0 0 1.25rem;padding:clamp(1rem,4vw,1.4rem);border:1px solid rgba(139,108,255,.38);border-radius:1.25rem;background:linear-gradient(145deg,rgba(36,28,61,.96),rgba(28,22,48,.9));box-shadow:0 22px 60px rgba(0,0,0,.3);font-family:'Space Grotesk',sans-serif;color:#F2EDFF}
  .offscript-pricing:before{content:"";position:absolute;right:-6rem;top:-7rem;width:15rem;height:15rem;border-radius:50%;background:radial-gradient(circle,rgba(255,107,74,.2),transparent 68%);pointer-events:none}
  .offscript-pricing-heading{position:relative;display:flex;align-items:flex-start;justify-content:space-between;gap:1rem}
  .offscript-pricing-kicker{display:block;margin-bottom:.3rem;color:#FF9B84;font-size:.68rem;font-weight:800;letter-spacing:.18em}
  .offscript-pricing h2{margin:0;font-family:'Unbounded',sans-serif;font-size:clamp(1.1rem,4vw,1.55rem);line-height:1.25}
  .offscript-pricing-secure{flex:0 0 auto;border:1px solid rgba(139,108,255,.45);border-radius:999px;padding:.4rem .65rem;color:#C9BCFF;background:rgba(139,108,255,.1);font-size:.7rem;font-weight:700}
  .offscript-pricing-intro{position:relative;margin:.6rem 0 1rem;max-width:36rem;color:#C8BFE5;font-size:.87rem;line-height:1.5}
  .offscript-pricing-grid{position:relative;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.7rem}
  .offscript-price-card{position:relative;display:flex;min-width:0;min-height:44px;flex-direction:column;align-items:flex-start;border:1px solid #4A406D;border-radius:1rem;padding:1rem;background:rgba(18,14,30,.72);color:#F2EDFF;text-align:left;cursor:pointer;transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease}
  .offscript-price-card:hover:not(:disabled){transform:translateY(-2px);border-color:#B5A4FF;box-shadow:0 12px 30px rgba(0,0,0,.28)}
  .offscript-price-card:focus-visible{outline:3px solid #FFC24B;outline-offset:3px}
  .offscript-price-card:disabled{cursor:wait;opacity:.7}
  .offscript-price-card.is-recommended{border-color:#8B6CFF;background:linear-gradient(155deg,rgba(139,108,255,.2),rgba(18,14,30,.82));box-shadow:inset 0 1px 0 rgba(255,255,255,.08)}
  .offscript-price-badge{margin:-.35rem 0 .55rem;border-radius:999px;padding:.24rem .45rem;background:linear-gradient(120deg,#FF6B4A,#8B6CFF);color:#fff;font-size:.58rem;font-weight:900;letter-spacing:.1em}
  .offscript-price-quantity{color:#C8BFE5;font-size:.82rem;font-weight:700}
  .offscript-price-card strong{margin:.22rem 0 0;font-family:'Unbounded',sans-serif;font-size:1.35rem}
  .offscript-price-unit{margin-top:.2rem;color:#A79DC9;font-size:.72rem}
  .offscript-price-note{min-height:2.5rem;margin-top:.7rem;color:#FFB09D;font-size:.75rem;line-height:1.35}
  .offscript-price-action{display:flex;width:100%;align-items:center;justify-content:space-between;margin-top:auto;padding-top:.75rem;color:#C9BCFF;font-size:.76rem;font-weight:800}
  .offscript-pricing-wallets,.offscript-pricing-status,.offscript-pricing-error{position:relative;margin:.9rem 0 0;text-align:center;font-size:.75rem;line-height:1.4}
  .offscript-pricing-wallets{color:#A79DC9}.offscript-pricing-status{color:#FFC24B}.offscript-pricing-error{color:#FF9B84}
  @media(max-width:640px){.offscript-pricing-heading{display:grid}.offscript-pricing-secure{justify-self:start}.offscript-pricing-grid{grid-template-columns:1fr}.offscript-price-card{min-height:9.5rem}.offscript-price-note{min-height:0}}
  @media(prefers-reduced-motion:reduce){.offscript-price-card{transition:none}.offscript-price-card:hover:not(:disabled){transform:none}}
`;

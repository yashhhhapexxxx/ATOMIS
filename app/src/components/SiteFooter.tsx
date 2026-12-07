export default function SiteFooter() {
  return (
    <footer className="border-t border-line px-4 sm:px-6 py-7">
      <div className="max-w-[1600px] mx-auto grid sm:grid-cols-[1fr_auto] gap-4 items-end">
        <div>
          <div className="font-bold">
            Atomis <span className="text-muted font-normal">· The real economy, made tradable.</span>
          </div>
          <p className="text-xs text-muted mt-2 max-w-3xl">
            Zillow Research (ZHVI, ZORI) · Realtor.com® Economic Research · FHFA HPI · S&amp;P CoreLogic
            Case-Shiller via FRED · Inside Airbnb (CC BY 4.0). Indexed values include source hashes. Demo USDC
            is used on devnet/localnet; bots and replay runs are labelled.
          </p>
        </div>
        <div className="flex gap-4 text-xs text-muted">
          <a href="/markets" className="hover:text-text">Markets</a>
          <a href="/predict" className="hover:text-text">Predict</a>
          <a href="/earn" className="hover:text-text">Earn</a>
          <a href="/shield" className="hover:text-text">Shield</a>
          <a href="/council" className="hover:text-text">Oracle</a>
          <a href="/numbers" className="hover:text-text">Research</a>
        </div>
      </div>
    </footer>
  );
}

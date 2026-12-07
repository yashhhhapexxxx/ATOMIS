export const HEADLINE = "Housing is the world's largest asset. You still can't trade it.";

export const SUB =
  "US homes are worth more than households’ stocks and bonds combined, yet there is no simple way to get exposure, earn its rent, or hedge it.";

export const STEPS = [
  {
    n: "01",
    tagline: "You can't buy 3% of a house.",
    body: "Owning means a whole property, a mortgage and months to sell. Tokenized homes stay illiquid.",
    data: "$22.4T · 39% OF US HOUSEHOLD ASSETS (SHILLER 2008)",
  },
  {
    n: "02",
    tagline: "Housing data moves once a month.",
    body: "Indexes print monthly, so price-only housing perps go quiet between prints and liquidity leaves.",
    data: "PARCL TVL ~$33M → $0.77M (DEFILLAMA, OCT 2026)",
  },
  {
    n: "03",
    tagline: "Owners can't hedge their home.",
    body: "Housing futures died for lack of market makers. A homeowner still has no way to protect against a crash.",
    data: "CME HOUSING FUTURES OI PEAKED AT $109M (2007) · MERCED −70% IN 2006–09",
  },
] as const;

export const EASE = [0.25, 0.8, 0.25, 1] as const;
export const NUM_GRADIENT = "linear-gradient(135deg,#e0b45c 0%,#af8e5b 55%,#f6b8a0 100%)";
export const BAR_GRADIENT = "linear-gradient(180deg,#e0b45c 0%,#af8e5b 100%)";

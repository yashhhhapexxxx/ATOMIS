# Localnet validation, final (2026-12-08, replay feeds only; real-data MIAMI-HOME not used)

## A. Winning parlay: PASS
- Legs: R3:MIAMI-HOME ≥0% round 1 and R3:NYC-HOME ≥0% round 1, picks [NO, NO].
- Outcome from history before the print: Miami 203,955.86 → 199,424.57 (−2.2%), NYC 421,859.12 → 418,500.79 (−0.8%). Both NO.
- Print published by hand at 13:02:28 / 13:02:31 (publish --replay, REPLAY_TAG=3).
- keepers: `resolved 7fN53w → NO` 13:02:57, `resolved HZWF2s → NO` 13:02:59, `parlay 5Ms77Q settled` 13:03:02 (autopilot-2.log).
- Event decoded from the settle transaction: ParlaySettled { won: true, payout: 19.399999 }.
- USDC before placing the stake: 990.000000; after: 1004.399999 (delta +14.399999 = payout 19.399999 − stake 5). No click.
- Files: parlay-check.json, e2e-winning-parlay.json.

## B. 3-minute outage with catch-up: PASS
- Demo started with REPLAY_TAG=4 (fresh feed R4:MIAMI-HOME), log autopilot-outage-pre.log.
- Round-2 print 13:04:50; round-3 market 7Qe4vA opened 13:04:53.
- NO $10 bet on 7Qe4vA placed 13:04:57 (19.926089 NO shares), outage-bet.log.
- Outage start: SIGINT to autopilot, replay and keepers at 13:05:03 UTC (outage-start.txt). Clean `[autopilot] stopping`.
- Round-3 print published by hand during the outage at 13:05:19: `R4:MIAMI-HOME round 3: value=256781.912461` (outage-manual-print.log). Market was still unresolved (`resolved: false`) with the keepers down.
- Outage end: restart at 13:08:08 UTC, 185 s after the stop (≥180 s).
- Restart with the same demo args (REPLAY_TAG=4), autopilot-3-restart.log:
  - `13:08:09 [keepers] keepers up · tick 30s · 216 perp tiles`
  - `13:08:10 [keepers] resolved 7Qe4vA → NO` (2 s after restart)
  - `13:08:12 [keepers] paid 1 holder(s) in market 7Qe4vA`
- USDC: before bet 1000.055111, after $10 stake and 19.926089 payout, now 1009.9812 (= 1000.055111 − 10 + 19.926089). Shares account closed.
- Note: the replay's restart re-published the history month 2008-02 as round 4 (268,184) at 13:08:11. The market resolved NO, which matches round-3 value 256,781 (< 262,251), not round 4. The resolution used the round it targeted.

## Caveats
- Earlier trades on the real-data MIAMI-HOME market (from the first attempt) remain locked until the real Zillow print. Not part of these tests.
- The winning-parlay and outage tests use R3/R4 replay feeds; they ran on the same localnet validator.
- Demo restart semantics: the autopilot's replay continues from the feed's last value and re-publishes history from the --from month.

## Stopped cleanly
- autopilot, keepers and replay processes were stopped with SIGINT; no processes remain (check at 13:08:24: `[autopilot] stopping`).
- Validator left running. Helper scripts left in keepers/src (untracked): e2e-demo-trade.ts, e2e-catchup-bet.ts, e2e-winning-parlay.ts, e2e-check-parlay.ts, e2e-outage-bet.ts.

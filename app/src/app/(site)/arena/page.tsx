"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Buffer, PROGRAM_IDS, programs, PublicKey } from "@/chain";
import { useTiles, cityName, usd } from "@/lib/data";
import { useSigner, SYS } from "@/lib/wallet";
import { Stat } from "@/components/ui";

const handleText = (bytes: number[]) => String.fromCharCode(...bytes).replace(/\0/g, "").trim();
const count = (value: { toString(): string } | number) => Number(value.toString());

const MIN_FORECASTS_TO_RANK = 5;

export default function ArenaPage() {
  const signer = useSigner();
  const tiles = useTiles();
  const cache = useQueryClient();
  const [handle, setHandle] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const playersQuery = useQuery({
    queryKey: ["arena", "players"], refetchInterval: 15_000,
    queryFn: async () => (await programs()).game.account.player.all() as any[],
  });
  const duelsQuery = useQuery({
    queryKey: ["arena", "duels"], refetchInterval: 15_000,
    queryFn: async () => (await programs()).game.account.duel.all() as any[],
  });
  const players = useMemo(() => (playersQuery.data ?? []).map(({ publicKey, account }) => ({
    key: publicKey.toBase58(), authority: account.authority.toBase58(), handle: handleText(account.handle),
    bot: account.isBot, xp: count(account.xp), streak: count(account.streak),
    forecasts: count(account.nForecasts), brier: count(account.brierSum), guesses: count(account.guesses), wins: count(account.duelWins),
  })).filter((p) => !p.bot).sort((a, b) => {
    // P6: a lucky single call must not top the board. Only players with >= 5 scored forecasts are ranked by Brier.
    const qa = a.forecasts >= MIN_FORECASTS_TO_RANK, qb = b.forecasts >= MIN_FORECASTS_TO_RANK;
    if (qa !== qb) return qa ? -1 : 1;
    const ab = a.forecasts ? a.brier / a.forecasts : Infinity;
    const bb = b.forecasts ? b.brier / b.forecasts : Infinity;
    return (qa ? ab - bb : 0) || b.xp - a.xp;
  }), [playersQuery.data]);
  const wallet = signer?.owner.toBase58();
  const me = players.find((p) => p.authority === wallet);
  const duels = duelsQuery.data ?? [];
  const activeDuels = duels.filter(({ account }) => !account.settled && !account.b.equals(PublicKey.default));

  const register = async () => {
    if (!signer || !handle.trim()) return;
    setBusy(true); setNotice("");
    try {
      const bytes = [...new TextEncoder().encode(handle.trim()).slice(0, 16)];
      while (bytes.length < 16) bytes.push(0);
      const [config] = PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_IDS.game);
      const [player] = PublicKey.findProgramAddressSync([Buffer.from("player"), signer.owner.toBuffer()], PROGRAM_IDS.game);
      await signer.p.game.methods.register(bytes).accountsPartial({ authority: signer.owner, config, player, systemProgram: SYS }).rpc();
      await cache.invalidateQueries({ queryKey: ["arena"] });
      setNotice("Player profile registered on-chain.");
    } catch (error) { setNotice(String((error as Error).message ?? error).slice(0, 180)); }
    finally { setBusy(false); }
  };

  const tileByFeed = new Map((tiles.data?.tiles ?? []).map((t) => [t.id, t]));

  return <div className="space-y-8">
    <header className="grid lg:grid-cols-[1.2fr_.8fr] gap-6 items-end">
      <div><div className="eyebrow mb-3">Accuracy is the game</div><h1 className="text-4xl sm:text-6xl font-extrabold tracking-[-.05em] leading-[.98]">Be right.<br/><span className="text-up">Get remembered.</span></h1>
        <p className="text-muted mt-4 max-w-xl">Forecast real monthly housing prints, guess a city index, or put a tile on the line in a head-to-head duel. Scores come from oracle outcomes, not trading volume.</p>
        <div className="flex gap-2 mt-5"><Link className="btn bg-[#173c2b] text-white" href="/events">Make a forecast</Link><Link className="btn bg-panel" href="/perps">Explore the tiles</Link></div>
      </div>
      <div className="surface-dark rounded-2xl p-5 sm:p-7 grid grid-cols-2 gap-3">
        <Stat label="Players" value={String(players.length)} sub="human profiles" />
        <Stat label="Live duels" value={String(activeDuels.length)} sub="escrowed head-to-heads" />
        <Stat label="Ranked by" value="Brier" sub="lower forecast error wins" />
        <Stat label="Bots" value="Excluded" sub="flagged accounts omitted" />
      </div>
    </header>

    {!me && <section className="card p-5 sm:p-6 grid md:grid-cols-[1fr_auto] gap-4 items-end">
      <div><div className="eyebrow">Join the arena</div><h2 className="text-xl font-bold mt-1">Create your on-chain player card</h2><p className="text-sm text-muted mt-1">A wallet is required to register and earn forecast scores.</p></div>
      <div className="flex gap-2"><input value={handle} maxLength={16} onChange={(e) => setHandle(e.target.value)} placeholder="Choose a handle" className="bg-bg border border-line rounded-lg px-3 py-2"/><button className="btn bg-[#173c2b] text-white" disabled={!signer || !handle.trim() || busy} onClick={register}>{busy ? "Confirm…" : signer ? "Register" : "Connect wallet"}</button></div>
      {notice && <p className="md:col-span-2 text-sm text-muted">{notice}</p>}
    </section>}

    {me && <section className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
      <Stat label="Your rank" value={`#${players.findIndex((p) => p.authority === wallet) + 1}`} sub={me.handle || "Atomis player"}/>
      <Stat label="Experience" value={me.xp.toLocaleString()} sub={`${me.streak} day streak`}/>
      <Stat label="Forecasts scored" value={String(me.forecasts)} sub={me.forecasts ? `avg Brier ${(me.brier / me.forecasts / 1e8).toFixed(3)}` : "Make your first forecast"}/>
      <Stat label="Price guesses" value={String(me.guesses)}/>
      <Stat label="Duel wins" value={String(me.wins)}/>
    </section>}

    <section className="grid lg:grid-cols-[1fr_.72fr] gap-5">
      <div className="card overflow-hidden">
        <div className="p-5 border-b border-line flex justify-between items-end"><div><div className="eyebrow">Season leaderboard</div><h2 className="section-title mt-1">The most accurate</h2></div><span className="chip">Bots excluded</span></div>
        {players.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-xs uppercase tracking-wide text-muted"><tr>{["Rank", "Player", "Brier score", "Forecasts", "XP", "Streak"].map((x) => <th key={x} className="text-left px-4 py-3 font-medium">{x}</th>)}</tr></thead><tbody>{players.map((p, i) => <tr key={p.key} className="border-t border-line market-row"><td className="px-4 py-3 num text-muted">{String(i + 1).padStart(2, "0")}</td><td className="px-4 py-3 font-semibold">{p.handle || `${p.authority.slice(0, 5)}…${p.authority.slice(-4)}`}{p.authority === wallet && <span className="chip ml-2">You</span>}</td><td className="px-4 py-3 num">{p.forecasts >= MIN_FORECASTS_TO_RANK ? (p.brier / p.forecasts / 1e8).toFixed(4) : p.forecasts ? `unranked (${p.forecasts}/${MIN_FORECASTS_TO_RANK})` : "—"}</td><td className="px-4 py-3 num">{p.forecasts}</td><td className="px-4 py-3 num">{p.xp}</td><td className="px-4 py-3 num">{p.streak}d</td></tr>)}</tbody></table></div> : <div className="p-8 text-sm text-muted">{playersQuery.isLoading ? "Reading player accounts…" : "No player profiles found on this cluster yet."}</div>}
      </div>
      <div className="space-y-5">
        <div className="card p-5"><div className="eyebrow">Playbook</div><h2 className="section-title mt-1">Three ways to compete</h2><ol className="mt-4 space-y-4">{[["01", "Forecast", "Set a probability before the oracle print. Scored with the Brier rule."], ["02", "Guess the index", "Name the next city value. Smaller percentage error earns more XP."], ["03", "Duel", "Back one housing tile against another player. Funds are escrowed on-chain."]].map(([n, title, copy]) => <li key={n} className="flex gap-3"><span className="num text-up text-sm">{n}</span><div><h3 className="font-bold">{title}</h3><p className="text-sm text-muted">{copy}</p></div></li>)}</ol><Link href="/events" className="btn bg-panel-2 w-full mt-5">Browse print markets</Link></div>
        <div className="surface-dark rounded-2xl p-5"><div className="eyebrow text-white/70">Open duels</div><h2 className="text-xl font-bold mt-1">Tile versus tile</h2>{activeDuels.length ? activeDuels.slice(0, 5).map(({ publicKey, account }) => { const a = tileByFeed.get(account.feedA.toBase58()); const b = tileByFeed.get(account.feedB.toBase58()); return <div key={publicKey.toBase58()} className="border-t border-white/15 mt-3 pt-3 flex justify-between text-sm"><span>{a ? cityName(a) : "Tile A"} <span className="text-white/50">vs</span> {b ? cityName(b) : "awaiting opponent"}</span><span className="num">{usd(count(account.stake) / 1e6)}</span></div>; }) : <p className="text-sm text-muted mt-3">No accepted duels yet. New challenges appear here when players join.</p>}</div>
      </div>
    </section>
  </div>;
}

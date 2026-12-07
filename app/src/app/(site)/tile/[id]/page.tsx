import TileView from "./TileView";

// The tile sheet loads its market state from the client (chain + indexer data),
// so allow the route to block rather than trying to prerender an empty shell.
export const instant = false;

export default async function TilePage({ params }: PageProps<"/tile/[id]">) {
  const { id } = await params;
  return <TileView id={decodeURIComponent(id)} />;
}

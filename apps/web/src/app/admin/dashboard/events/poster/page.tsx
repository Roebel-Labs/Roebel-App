import { PosterOverview } from "./_components/PosterOverview";
import { PosterSubmissions } from "./_components/PosterSubmissions";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export default function PosterOverviewPage() {
  return (
    <>
      <PosterSubmissions />
      <PosterOverview />
    </>
  );
}

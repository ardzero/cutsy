import { lazy } from "react";
import type { Action, Snapshot } from "../../shared/model";
import { useRoute } from "../lib/store";
import { Home } from "./home/Home";
import { Composer } from "./composer/Composer";
import { JobList } from "./jobs/JobList";
import { WhatsNew } from "./WhatsNew";

const Styles = lazy(() => import("./styles/Styles").then((m) => ({ default: m.Styles })));
const AIScreen = lazy(() =>
	import("./AI").then(({ AIForm, Usage }) => ({
		default: ({ ai, act }: { ai: Snapshot["ai"]; act: Props["act"] }) => (
			<div className="mx-auto grid max-w-6xl gap-5 p-6">
				<AIForm ai={ai} act={act} />
				<Usage />
			</div>
		),
	})),
);
const Settings = lazy(() => import("./Settings").then((m) => ({ default: m.Settings })));
const Schedule = lazy(() => import("./Schedule").then((m) => ({ default: m.Schedule })));
const Streamers = lazy(() =>
	import("./discover/Streamers").then((m) => ({ default: m.Streamers })),
);
const CreatorPage = lazy(() =>
	import("./creator/CreatorPage").then((m) => ({ default: m.CreatorPage })),
);
const Campaigns = lazy(() =>
	import("./campaigns/Campaigns").then((m) => ({ default: m.Campaigns })),
);

type Props = { data: Snapshot; act: (action: Action) => Promise<unknown> };

export const Screen = ({ data, act }: Props) => {
	const route = useRoute();
	switch (route.view) {
		case "ai":
			return <AIScreen ai={data.ai} act={act} />;
		case "home":
			return <Home />;
		case "library":
			return (
				<div className="mx-auto grid w-full max-w-[1180px] gap-6 px-7 pt-5 pb-14">
					<Composer variant="compact" />
					<JobList />
				</div>
			);
		case "styles":
			return <Styles />;
		case "settings":
			return <Settings data={data} />;
		case "schedule":
			return <Schedule />;
		case "discover":
			return <Streamers />;
		case "creator":
			return <CreatorPage />;
		case "campaigns":
			return <Campaigns />;
		case "updates":
			return <WhatsNew />;
	}
};

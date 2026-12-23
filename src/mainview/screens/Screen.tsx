import { lazy } from "react";
import type { Action, Snapshot } from "../../shared/model";
import { useRoute } from "../lib/store";
import { Page } from "../ui/kit";
import { Home } from "./home/Home";
import { Composer } from "./composer/Composer";
import { JobList } from "./jobs/JobList";
import { WhatsNew } from "./WhatsNew";

const Styles = lazy(() => import("./styles/Styles").then((m) => ({ default: m.Styles })));
const AIScreen = lazy(() =>
	import("./AI").then(({ AIForm, Usage }) => ({
		default: ({ ai, act }: { ai: Snapshot["ai"]; act: Props["act"] }) => (
			<Page className="grid gap-5">
				<AIForm ai={ai} act={act} />
				<Usage />
			</Page>
		),
	})),
);
const Settings = lazy(() => import("./Settings").then((m) => ({ default: m.Settings })));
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
				<Page className="grid gap-6">
					<Composer variant="compact" />
					<JobList />
				</Page>
			);
		case "styles":
			return <Styles />;
		case "settings":
			return <Settings data={data} />;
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

import type { Action, Snapshot } from "../../shared/model";
import { useRoute } from "../lib/store";
import { Page } from "../ui/kit";
import { Home } from "./home/Home";
import { Composer } from "./composer/Composer";
import { JobList } from "./jobs/JobList";
import { WhatsNew } from "./WhatsNew";
import { Styles } from "./styles/Styles";
import { AIForm, Usage } from "./AI";
import { Settings } from "./Settings";
import { Streamers } from "./discover/Streamers";
import { CreatorPage } from "./creator/CreatorPage";
import { Campaigns } from "./campaigns/Campaigns";

type Props = { data: Snapshot; act: (action: Action) => Promise<unknown> };

/* Screens ship in the main bundle: they load from disk, so splitting them only adds a wait. */
export const Screen = ({ data, act }: Props) => {
	const route = useRoute();
	switch (route.view) {
		case "ai":
			return (
				<Page className="grid gap-5">
					<AIForm ai={data.ai} act={act} />
					<Usage />
				</Page>
			);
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

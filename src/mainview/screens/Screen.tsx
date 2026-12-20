import type { Action, Snapshot } from "../../shared/model";
import { useRoute } from "../lib/store";
import { Styles } from "./styles/Styles";
import { AIForm, Usage } from "./AI";
import { Settings } from "./Settings";
import { WhatsNew } from "./WhatsNew";
import { Schedule } from "./Schedule";
import { Home } from "./home/Home";
import { Composer } from "./composer/Composer";
import { JobList } from "./jobs/JobList";
import { Streamers } from "./discover/Streamers";
import { CreatorPage } from "./creator/CreatorPage";
import { Campaigns } from "./campaigns/Campaigns";

type Props = { data: Snapshot; act: (action: Action) => Promise<unknown> };

export const Screen = ({ data, act }: Props) => {
	const route = useRoute();
	switch (route.view) {
		case "ai":
			return (
				<div className="mx-auto grid max-w-6xl gap-5 p-6">
					<AIForm ai={data.ai} act={act} />
					<Usage />
				</div>
			);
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

import type { Action, Snapshot } from "../../shared/model";
import { useRoute } from "../lib/store";
import { Styles } from "./styles/Styles";
import { AIForm, Usage } from "./AI";
import { Settings } from "../components/Settings";
import { Empty } from "../ui/kit";
import { Schedule } from "./Schedule";
import { Home } from "./home/Home";
import { Library } from "./Library";
import { Streamers } from "./discover/Streamers";
import { CreatorPage } from "./creator/CreatorPage";
import { Campaigns } from "./campaigns/Campaigns";

type Props = { data: Snapshot; act: (action: Action) => Promise<unknown> };

const Legacy = ({ children }: { children: React.ReactNode }) => (
	<div className="legacy-screen content">{children}</div>
);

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
			return <Library />;
		case "styles":
			return <Styles />;
		case "settings":
			return (
				<Legacy>
					<Settings data={data} act={act} />
				</Legacy>
			);
		case "schedule":
			return <Schedule />;
		case "discover":
			return <Streamers />;
		case "creator":
			return <CreatorPage />;
		case "campaigns":
			return <Campaigns />;
		default:
			return (
				<div className="p-8">
					<Empty icon="clock" title="Being rebuilt">
						This screen is part of the current UI rebuild.
					</Empty>
				</div>
			);
	}
};

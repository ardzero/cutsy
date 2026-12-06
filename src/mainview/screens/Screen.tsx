import type { Action, Snapshot } from "../../shared/model";
import { useRoute, openClip, useOpenClip } from "../lib/store";
import { ClipEditor } from "../components/ClipEditor";
import { Styles } from "../components/Styles";
import { Settings } from "../components/Settings";
import { Creators } from "../components/Creators";
import { Empty } from "../ui/kit";
import { Schedule } from "./Schedule";
import { Home } from "./home/Home";
import { Library } from "./Library";

type Props = { data: Snapshot; act: (action: Action) => Promise<unknown> };

const Legacy = ({ children }: { children: React.ReactNode }) => (
	<div className="legacy-screen content">{children}</div>
);

export const Screen = ({ data, act }: Props) => {
	const route = useRoute();
	const clipId = useOpenClip();
	const clip = data.clips.find((item) => item.id === clipId);
	if (clip)
		return (
			<Legacy>
				<ClipEditor key={clip.id} clip={clip} act={act} onClose={() => openClip(null)} />
			</Legacy>
		);
	switch (route.view) {
		case "home":
			return <Home />;
		case "library":
			return <Library />;
		case "styles":
			return (
				<Legacy>
					<Styles templates={data.templates} act={act} />
				</Legacy>
			);
		case "settings":
			return (
				<Legacy>
					<Settings data={data} act={act} />
				</Legacy>
			);
		case "schedule":
			return <Schedule />;
		case "discover":
			return (
				<Legacy>
					<Creators creators={data.creators} act={act} />
				</Legacy>
			);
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

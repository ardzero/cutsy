import { navigate, useRoute } from "../../lib/store";
import { Button, Empty } from "../../ui/kit";
import { useCreators } from "../../app/data";
import { CampaignTab } from "./CampaignTab";
import { ClipsTab } from "./ClipsTab";
import { SetupTab } from "./SetupTab";

export const CreatorPage = () => {
	const route = useRoute();
	const creators = useCreators();
	const creator = creators.data?.find((item) => item.id === route.id);
	if (!creator) {
		if (!creators.data) return null;
		return (
			<div className="p-8">
				<Empty
					icon="users"
					title="That streamer isn't here any more"
					action={
						<Button onClick={() => navigate({ view: "discover", tab: "mine" })}>
							My streamers
						</Button>
					}
				/>
			</div>
		);
	}
	return (
		<div className="mx-auto w-full max-w-[1180px] px-7 pt-5 pb-14">
			{route.tab === "setup" ? (
				<SetupTab key={creator.id} creator={creator} />
			) : route.tab === "campaign" ? (
				<CampaignTab creator={creator} />
			) : (
				<ClipsTab creator={creator} />
			)}
		</div>
	);
};
